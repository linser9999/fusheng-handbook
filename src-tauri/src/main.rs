// 浮生 · 手账 —— Tauri 2.0 后端
// 职责：config.json 读写（数据/照片/音效目录）、data.json 读写、
//       原生文件夹选择、媒体目录扫描、主窗口显隐、浮窗窗口定位/悬停检测。
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use tauri::{Emitter, Manager};

/// 应用配置（存于 exe 同目录 config.json；用户可在设置面板修改）
#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(default)]
struct AppConfig {
    /// 数据保存目录（空 = exe 同目录 data.json）
    data_dir: String,
    /// 照片文件夹（空 = 未设置，用内置 photos/）
    photos_dir: String,
    /// 音效文件夹（空 = 未设置，用内置 sounds/）
    sounds_dir: String,
}
impl Default for AppConfig {
    fn default() -> Self {
        AppConfig {
            data_dir: String::new(),
            photos_dir: String::new(),
            sounds_dir: String::new(),
        }
    }
}

fn exe_dir() -> PathBuf {
    std::env::current_exe()
        .ok()
        .and_then(|p| p.parent().map(|d| d.to_path_buf()))
        .unwrap_or_default()
}

fn load_config() -> AppConfig {
    fs::read_to_string(exe_dir().join("config.json"))
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_default()
}

fn save_config(cfg: &AppConfig) -> Result<(), String> {
    let s = serde_json::to_string_pretty(cfg).map_err(|e| e.to_string())?;
    fs::write(exe_dir().join("config.json"), s).map_err(|e| e.to_string())
}

/// data.json 绝对路径（自定义目录优先）
fn data_file(cfg: &AppConfig) -> PathBuf {
    if cfg.data_dir.trim().is_empty() {
        exe_dir().join("data.json")
    } else {
        PathBuf::from(cfg.data_dir.trim()).join("data.json")
    }
}

/* ── 配置 ── */
#[tauri::command]
fn get_config() -> AppConfig {
    load_config()
}

#[tauri::command]
fn save_config_app(cfg: AppConfig) -> Result<(), String> {
    save_config(&cfg)
}

#[tauri::command]
fn exe_dir_str() -> String {
    exe_dir().to_string_lossy().to_string()
}

/* ── 数据读写（用户可自定义保存位置） ── */
#[tauri::command]
fn read_data() -> Result<String, String> {
    let p = data_file(&load_config());
    if !p.exists() {
        return Ok(String::new());
    }
    fs::read_to_string(&p).map_err(|e| e.to_string())
}

#[tauri::command]
fn write_data(content: String) -> Result<(), String> {
    let p = data_file(&load_config());
    if let Some(dir) = p.parent() {
        let _ = fs::create_dir_all(dir);
    }
    fs::write(&p, content).map_err(|e| e.to_string())
}

/* ── 原生文件夹选择（数据保存位置 / 照片夹 / 音效夹共用） ── */
#[tauri::command]
fn pick_folder(app: tauri::AppHandle) -> Option<String> {
    use tauri_plugin_dialog::DialogExt;
    app.dialog()
        .file()
        .blocking_pick_folder()
        .and_then(|f| f.into_path().ok())
        .map(|p| p.to_string_lossy().to_string())
}

/* ── 媒体目录扫描（照片/音效：按扩展名列文件名） ── */
#[tauri::command]
fn scan_media(dir: String, exts: Vec<String>) -> Vec<String> {
    let mut out = Vec::new();
    if let Ok(rd) = fs::read_dir(&dir) {
        for e in rd.flatten() {
            let p = e.path();
            if !p.is_file() {
                continue;
            }
            let ext = p
                .extension()
                .map(|x| x.to_string_lossy().to_lowercase())
                .unwrap_or_default();
            if exts.iter().any(|x| x == &ext) {
                out.push(
                    p.file_name()
                        .map(|n| n.to_string_lossy().to_string())
                        .unwrap_or_default(),
                );
            }
        }
    }
    out.sort();
    out
}

/* ── 主窗口显隐（浮窗点击开关主页；主窗与浮窗互斥显示，不同时占屏） ──
   主窗显示中 → 收起主窗、浮窗回来（并通知浮窗收回贴边条）；主窗隐藏/最小化 → 打开主窗、浮窗让位。 */
#[tauri::command]
fn toggle_main(app: tauri::AppHandle) -> bool {
    let Some(main) = app.get_webview_window("main") else {
        return false;
    };
    let Some(widget) = app.get_webview_window("widget") else {
        return false;
    };
    let vis = main.is_visible().unwrap_or(true);
    let minimized = main.is_minimized().unwrap_or(false);
    if vis && !minimized {
        let _ = main.hide();
        let _ = widget.show();
        let _ = widget.emit("fusheng-widget-shown", ());
        false
    } else {
        let _ = main.show();
        let _ = main.unminimize();
        let _ = main.set_focus();
        let _ = widget.hide();
        true
    }
}

/* 注：widget_geometry 命令已于 v5 点击制贴边改造时移除（悬停浮现不再需要） */

#[tauri::command]
fn set_win_pos(app: tauri::AppHandle, label: String, x: f64, y: f64) {
    if let Some(w) = app.get_webview_window(&label) {
        let _ = w.set_position(tauri::PhysicalPosition::new(x as i32, y as i32));
    }
}

/* ── 主显示器尺寸（浮窗贴边计算用） ── */
#[tauri::command]
fn screen_size(app: tauri::AppHandle) -> Option<(u32, u32)> {
    app.primary_monitor()
        .ok()
        .flatten()
        .map(|m| {
            let s = m.size();
            (s.width, s.height)
        })
}

/* ── 退出整个软件（杀掉全部后台线程与两个窗口） ── */
#[tauri::command]
fn exit_app(app: tauri::AppHandle) {
    app.exit(0);
}

/* ── 调试日志（浮窗行为排查用；追加写 exe 同目录 fusheng-debug.log，正常使用无影响） ── */
#[tauri::command]
fn log_msg(msg: String) {
    use std::io::Write;
    if let Ok(mut f) = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(exe_dir().join("fusheng-debug.log"))
    {
        let _ = writeln!(f, "{msg}");
    }
}

/* ── 「今务」交棒浮窗：主窗收起、浮窗现身并携带当前任务开始计时。
   任务数据由主窗直接传入（不读 data.json）——主窗的读-改-写保存是异步的，
   读文件会与落盘抢时序，勾完再取消勾的场景会取到旧数据。 ── */
#[tauri::command]
fn handover_current(app: tauri::AppHandle, date: String, task: Option<serde_json::Value>) {
    if let Some(main) = app.get_webview_window("main") {
        let _ = main.hide();
    }
    if let Some(widget) = app.get_webview_window("widget") {
        let _ = widget.show();
        let _ = widget.emit("fusheng-current", serde_json::json!({ "date": date, "task": task }));
    }
}

/* ── 主窗侧当前任务变化（勾选完成/删除）→ 同步浮窗停表归位（不开关窗口） ── */
#[tauri::command]
fn notify_widget_current(app: tauri::AppHandle) {
    if let Some(widget) = app.get_webview_window("widget") {
        let _ = widget.emit("fusheng-current", serde_json::json!({ "date": null, "task": null }));
    }
}

/* ── 浮窗「结束」交棒主窗：主窗打开（浮窗让位隐藏），主窗重读数据重绘并结算庆祝 ── */
#[tauri::command]
fn open_main_after_finish(app: tauri::AppHandle) {
    if let Some(main) = app.get_webview_window("main") {
        let _ = main.show();
        let _ = main.unminimize();
        let _ = main.set_focus();
        let _ = main.emit("fusheng-finished", ());
    }
    if let Some(widget) = app.get_webview_window("widget") {
        let _ = widget.hide();
    }
}

/* 注：mouse_down 命令已于 v5 点击制贴边改造时移除（不再有拖动中自动判定） */

/* ── 修浮窗窗口的 Win11 黑框：
     ① shadow:false 已在 tauri.conf 配置（CS_DROPSHADOW 会让 DWM 给透明窗画一圈阴影=黑框）
     ② 此处再补 DWM 属性：禁用 Win11 圆角（圆角区域在透明窗上会留深色轮廓）、
        窗框颜色设全透明（DWM 不再绘制窗框线） ── */
#[cfg(target_os = "windows")]
fn fix_widget_frame(app: &tauri::AppHandle) {
    use windows_sys::Win32::Graphics::Dwm::{
        DwmSetWindowAttribute, DWMWA_BORDER_COLOR, DWMWA_WINDOW_CORNER_PREFERENCE,
        DWMWCP_DONOTROUND,
    };

    let Some(w) = app.get_webview_window("widget") else {
        return;
    };
    // hwnd() 返回 tao 顶层窗口句柄（windows crate 的 HWND newtype，.0 即裸指针）
    let Ok(hwnd) = w.hwnd() else { return };
    let hwnd = hwnd.0;
    unsafe {
        let corner: u32 = DWMWCP_DONOTROUND as u32;
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_WINDOW_CORNER_PREFERENCE as u32,
            &corner as *const u32 as *const core::ffi::c_void,
            std::mem::size_of::<u32>() as u32,
        );
        // COLORREF 0x00FFFFFF：alpha=0 → DWM 视为「不绘制窗框」
        let border: u32 = 0x00FF_FFFF;
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_BORDER_COLOR as u32,
            &border as *const u32 as *const core::ffi::c_void,
            std::mem::size_of::<u32>() as u32,
        );
    }
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let handle = app.handle().clone();

            /* 主窗与浮窗互斥显示：主窗点 X = 隐为浮窗（不真正退出，浮窗「退」钮才退） */
            if let Some(main) = handle.get_webview_window("main") {
                let widget = handle.get_webview_window("widget");
                main.clone().on_window_event(move |e| {
                    use tauri::WindowEvent;
                    match e {
                        WindowEvent::CloseRequested { api, .. } => {
                            api.prevent_close();
                            let _ = main.hide();
                            if let Some(w) = &widget {
                                let _ = w.show();
                                let _ = w.emit("fusheng-widget-shown", ());
                            }
                        }
                        WindowEvent::Focused(true) => {
                            /* 主窗获得焦点（如从任务栏唤回）→ 浮窗让位，避免两窗同屏 */
                            if main.is_visible().unwrap_or(false) {
                                if let Some(w) = &widget {
                                    let _ = w.hide();
                                }
                            }
                        }
                        _ => {}
                    }
                });
            }

            /* 启动：主窗展示、浮窗先隐（点浮窗开主页 / 关主页回浮窗） */
            if let Some(widget) = handle.get_webview_window("widget") {
                let _ = widget.hide();
            }

            // 浮窗创建完成后即修 DWM 边框（此时两个窗口均已按 config 建好）
            #[cfg(target_os = "windows")]
            fix_widget_frame(&handle);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_config,
            save_config_app,
            exe_dir_str,
            read_data,
            write_data,
            pick_folder,
            scan_media,
            toggle_main,
            set_win_pos,
            screen_size,
            exit_app,
            log_msg,
            handover_current,
            notify_widget_current,
            open_main_after_finish
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
