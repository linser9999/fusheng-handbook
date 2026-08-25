# 交接提示词 · 浮生·手账（给下一个 AI 无缝续接）

## 身份与任务
你是「数字造境师」，继续开发/修复桌面软件「浮生 · 手账」。工作目录 `E:\project\plan`。
系统记忆文件 `C:\Users\18115\.claude\projects\E--project-plan\memory\fusheng-plan-project.md` 会自动加载，含全部历史（改号到六十六改）；本文件为当务之急交接。

## 已解决：两个浮窗缺陷 + 交互定型（六十八/六十九改，2026-08-15）

### 缺陷 1 黑框 —— 已修（三重）
- 根因：①tauri WindowConfig 默认 shadow:true → CS_DROPSHADOW，DWM 给透明窗画一圈阴影=「方方正正的黑色边框」；②Win11 圆角/边框。修复：widget 窗 `"shadow": false` + Rust setup 里 `fix_widget_frame`（windows-sys 0.61 Graphics_Dwm：DWMWA_WINDOW_CORNER_PREFERENCE=DONOTROUND、DWMWA_BORDER_COLOR=0x00FFFFFF；hwnd 取 `w.hwnd().0`——tauri 返回 windows crate 的 HWND newtype）。用户装包后未再提黑框，视为已修。

### 缺陷 2 拖动 —— 已修
- 根因：tauri drag.js 中裸 `data-tauri-drag-region` 只在 mousedown 直接命中**元素本身**时生效（`el === composedPath[0]`）——卡片被子元素铺满按不到本体，翼 img 本身才拖得动。修复：**pet.js 延迟拖动**——pointerdown 只记起点，pointermove 位移>4px 才 `win.startDragging()`（系统模态拖动，自带鼠标捕获松手即止）；<4px pointerup 视为点击分派（贴边条=滑出/诗笺=换句/其余=FushengWidgetClick）。残余 click 用「pointerup 置位、下次 pointerdown 解除」沿边抑制（定时抑制会误吞「拖后立即点击收纳」的新手势）。
- 教训：**勿用 JS 直驱 set_win_pos 拖动**——窗口移动后松手若光标已出窗，pointerup 丢失 → 状态卡死 → 窗口跟着鼠标跑、点击全失效（用户实测「鼠标失效」）。系统 startDragging 才是正解。

### 贴边 —— 根因与最终交互（点击制 v5）
- **DPI 根因**：窗口位置/尺寸是物理像素，卡片偏移（CARD_X 390 等）是 CSS 逻辑像素，混算导致 150% 缩放下贴边判定永远差 300+px。修复：widget-main.js 全部几何 ×`window.devicePixelRatio`。
- **顶边根因**：系统拖动钳制窗口 y≥0，卡片顶部最近只能到 CARD_Y×dpr（60×1.5=90px 空隙）。修复：**CARD_Y 60→10**（卡片贴窗口顶，10px 留给 pet-bob 沉浮动画不裁边）→ 拖到顶时卡片与屏幕顶齐平无空隙。
- **最终交互（用户要求点击制，无悬停、无自动）**：
  - 自由态点击卡片：卡片距屏边 ≤48px（逻辑）→ 收纳贴边只露 40px 条；否则开关主窗
  - 贴边条点击 → 滑出浮现（不开关主窗）
  - 浮现态点击 → 开关主窗；主窗收起时 Rust emit `fusheng-widget-shown` → 浮现态自动收回贴边条
  - 贴边/浮现态被拖动离位 >16px → 取消收纳（自由浮窗）
  - 顶边点击判定阈值放宽到 `CARD_Y*dpr+12`（系统钳制的可及距离）

### 主窗/浮窗互斥显示（新需求）
toggle_main：主窗显→隐主窗+显浮窗（emit fusheng-widget-shown）；主窗隐/最小化→显主窗+隐浮窗。主窗 CloseRequested→prevent_close+隐主窗+显浮窗（X=收起为浮窗不退出）；Focused(true) 且可见→隐浮窗（任务栏唤回时让位）。启动：主窗显、浮窗隐。退出只有浮窗「退」钮 exit_app。

## 浮窗架构（v6 窗口=卡片，改的时候不要破坏）
- **窗口**：label=`widget`，config 240×300，**启动时按卡片实测尺寸 setSize 收缩**（实测 240×319 逻辑；卡片归零定位）——窗口多大浮窗就多大，透明区不挡文件拖动、四边贴边零空隙；transparent、decorations:false、**shadow:false**、alwaysOnTop、skipTaskbar、resizable:false、backgroundColor #00000000；启动定位桌面右上角（screenW-WIN_W×dpr-16, 16）
- **页面** widget.html：`#desk-pet` absolute **left0/top0**；仅 .pet-card（题头含「退」钮 pet-quit；诗笺 pet-poem 点击换句；任务/计时/暂停结束按钮）。立绘翼已删；**pet-bob 沉浮与 drop-shadow 投影在桌面版关闭**（出盒会被窗口边缘裁掉），保留入场缩放 pet-appear 与点击蹦跳 pet-hop
- **布局常量**：CARD_X0 CARD_Y0，CARD_W/CARD_H/WIN_W/WIN_H=卡片实测尺寸（240×319），SLIVER40 DOCK_NEAR48；全部几何乘 dpr；窗口缩放需 capability core:window:allow-set-size
- **产品名**：浮生手账（用户要求去「古风」；安装包 浮生手账_1.0.0_x64-setup.exe，release 冒烟用 target/release/fusheng-handbook.exe 原始二进制）
- **widget-main.js**：window.FushengApp（直读 data.json 与主窗共享）；FushengWidgetClick（贴边条=滑出/近边=收纳/浮现=开关主窗/其余=开关主窗）；setPos 程序化移动（progMove 抑制拖离取消收纳）；onMoved 只做「拖离贴边位→取消收纳」；监听 fusheng-widget-shown 收回贴边条；pet-quit→exit_app
- **pet.js**：IS_WIDGET 桌面模式=延迟拖动+点击分派；网页预览版不动（点击滑出仍保留）
- **Rust 命令**：get_config/save_config_app/exe_dir_str/read_data/write_data/pick_folder/scan_media/toggle_main/set_win_pos/screen_size/exit_app/log_msg（widget_geometry/mouse_down 已随悬停逻辑删除）；config.json 在 exe 同目录
- **主窗口**：.is-tauri 隐藏页内浮窗；focus 重读 data.json 重绘（防共享数据覆盖）

## 构建链（必读）
1. 前端改动后：`node scripts/build-dist.js`（拷贝 index.html/widget.html/css/js/assets/photos/sounds 到 dist/，排除 _ref/node_modules）
2. 打包：`cd src-tauri && npx tauri build --bundles nsis`（增量约 1~3 分钟；build.rs 已加 `cargo:rerun-if-changed=../dist`，改前端后 cargo 能感知重嵌；保险起见可 `touch src/main.rs` 再 build）
3. 冒烟：直接跑 `src-tauri/target/release/fusheng-handbook.exe`，`tasklist | findstr fusheng` 验证存活后 `taskkill /IM fusheng-handbook.exe /F`
4. **自动化验证资产**：_ref/dragtest2.ps1（拖动→贴边全流程）、dragtest3.ps1（顶边）、dragtest4.ps1（点击制交互）——按 PID 枚举窗口+SetProcessDPIAware+物理坐标模拟鼠标；**PowerShell 脚本必须纯 ASCII**（无 BOM 中文注释会被 GBK 误解析报错）。widget-main.js 有 dlog → Rust log_msg 写 exe 同目录 fusheng-debug.log

## 环境与版本
Windows 11（中国版 26200）、Rust 1.97.1（stable-x86_64-pc-windows-msvc）、Node v20.19.6、npm 10.8.2、@tauri-apps/cli ^2、WebView2 运行时已装、sharp 可用（_ref/node_modules 内，立绘/图标处理用）

## 关键文件索引
- 前端：index.html（主窗）、widget.html（浮窗窗）、main.css（全部样式，浮窗=十四节+后补）、app.js（业务+双模式存储+设置页）、pet.js（浮窗卡片行为双模式）、widget-main.js（桌面浮窗壳）、particles.js（开场/骤雨+照片音效 Tauri 化）、microfx.js（诗签/涟漪/古筝）、wenku.js+wenku-poems.js（556 条文库）
- Tauri：src-tauri/tauri.conf.json、Cargo.toml、src/main.rs、capabilities/default.json
- 脚本：scripts/build-dist.js、scripts/download-fonts.js
- 产物：src-tauri/target/release/bundle/nsis/浮生手账_1.0.0_x64-setup.exe（39MB，含 37MB 本地字体）
- 素材：assets/chara-{xu,bai}.webp（×4 实色+雾区清除，浮窗翼用）、assets/chara-{xu,bai}-soft.webp（×2.2 淡影，主窗开场/今日页用）、_ref/（官网原图与参考）

## 用户红线（不可违反）
- 视觉：不要荷花；不要深黑蓝；笔触稚拙、色彩氤氲、动效 Q 弹（--jelly）；纹理代码生成（立绘图除外）；中文注释
- 浮窗语义：**只要不点「退」，浮窗永不消失**；点卡片=关/开主窗；贴墙只露一条、点击滑出
- 每处交付后问用户满意否；改样式删残留旧规则；改动后提醒 Ctrl+F5（网页预览）或重装（exe）

## 已定型勿回退
五步全流程完成：启动粒子成伞、荷叶/白纸伞、诗签阵风、功过格（走势图范围/横轴/纵轴可选+定位）、浮窗今务（计时/暂停/结束/换句/开合/贴边）、谋明日、设置面板、556 条文库、节气通用算法、字体本地化、双模式存储、NSIS 安装包。详见系统记忆 fusheng-plan-project.md 全部改号。
