# 浮窗「小白」绘画代码交接说明

> 用途：把「桌面浮窗小女使/小白」的**绘画代码范围**交给前端 AI 重画。
> 行为层（拖动/贴边/点击）由 pet.js 负责，**请勿修改**；画完后交回，由我方验收并做 Tauri 本地打包。

## 一、代码范围（三个文件，行号以当前版本为准）

| 文件 | 行号 | 内容 | 可否改 |
|---|---|---|---|
| `index.html` | **668 ~ 854** | 浮窗 SVG 本体（`<div class="desk-pet" id="desk-pet">` 内整个 svg：渐变 defs + 底衬 + 伞 + 全身 + 头部） | ✅ **全部可重画** |
| `main.css` | **2472 ~ 2588** | 第十四节「桌面浮窗 · 小白」：`.desk-pet` 本体 + 全部 `.xb-*` 动画类与 keyframes | ✅ 动画可重写（注意下面的「必须保留」） |
| `index.html` | 1480 ~ 1481 | `<script src="pet.js">` 引入 | ❌ 勿动 |
| `pet.js` | 1 ~ 150（全文件） | 行为层：拖动、贴边吸附、悬停浮现、点击开页、位置记忆 | ❌ **勿动** |

其他文件（app.js / particles.js / microfx.js 及 main.css 其余部分）与浮窗无关，不要碰。

## 二、必须保留的接口合同（改了会破坏行为层）

pet.js 依赖以下结构，重画时**必须原样保留**：

### 1. HTML 骨架（外层 3 行结构不变，内部 svg 随意）

```html
<div class="desk-pet" id="desk-pet" title="小白 · 拖动贴边可藏起，点击打开手帐">
  <svg class="任意" viewBox="0 0 宽 高" aria-hidden="true">
    <!-- 内部：defs 渐变 + 任意内容，全部自由发挥 -->
  </svg>
</div>
```

- `id="desk-pet"` 和 class `desk-pet` 必须保留；
- svg 根元素 class 可改名（如沿用 `xb-svg`），但 CSS 里出场/沉浮动画要跟着改。

### 2. CSS 必须保留的规则（main.css 第 14 节内）

```css
.desk-pet {
  position: fixed;
  width: 124px;                 /* 可改，见「贴边参数公式」 */
  z-index: 80;                  /* 压在页面之上、启动遮罩(100)之下 */
  cursor: grab;
  touch-action: none;
  filter: drop-shadow(0 10px 14px rgba(57, 52, 44, 0.28)); /* 阴影可换样式 */
  transition: left 0.5s var(--jelly), top 0.5s var(--jelly),
              opacity 0.3s ease, filter 0.3s ease;
}
.desk-pet.is-dragging { transition: none; cursor: grabbing; }
.desk-pet svg { display: block; width: 100%; height: auto; pointer-events: none; }
```

- `.desk-pet svg { pointer-events: none; }` **绝对不能删**——否则 svg 会把拖动/点击事件截走；
- `transition` 的 left/top/opacity 三段不能删（贴边滑出动画靠它）。

### 3. 状态类钩子（pet.js 会动态加这些类，CSS 必须响应）

| 类名 | 何时出现 | 必须实现 |
|---|---|---|
| `.desk-pet.is-dragging` | 拖动中 | `transition: none; cursor: grabbing;` |
| `.desk-pet.is-hop` | 点击时（0.65s 后自动移除） | 挂一个蹦跳 animation（keyframes 名任意，例如 `pet-hop` 果冻 squash） |
| `.desk-pet.docked-left/right/top/bottom` | 贴边隐藏态 | 藏到只剩一条（约 30px 露边），`opacity: 0.82` |
| `.desk-pet.docked-*:hover` 与 `.desk-pet.docked-*.is-peek` | 鼠标悬停浮现 | 滑出到完全可见，`opacity: 1` |

### 4. 贴边参数公式（改 viewBox 后必须同步改数值）

显示高度 H = `124 × (viewBox高 / viewBox宽)`。
以当前 viewBox `0 0 120 184` 为例：H = 124 × 184/120 ≈ 190px，于是：

```css
.desk-pet.docked-left  { left: -94px; }                 /* 露出 30px（与宽度无关） */
.desk-pet.docked-left:hover, .desk-pet.docked-left.is-peek  { left: 8px; }
.desk-pet.docked-right { left: calc(100vw - 30px); }
.desk-pet.docked-right:hover, .desk-pet.docked-right.is-peek { left: calc(100vw - 132px); } /* 132 = 124 + 8 */
.desk-pet.docked-top   { top: calc(0px - (H - 27px)); } /* 只露 27px */
.desk-pet.docked-top:hover, .desk-pet.docked-top.is-peek   { top: 8px; }
.desk-pet.docked-bottom { top: calc(100vh - 27px); }
.desk-pet.docked-bottom:hover, .desk-pet.docked-bottom.is-peek { top: calc(100vh - (27px + H)); }
```

### 5. 动画建议保留的「活气」（自由实现）

出场果冻弹出、呼吸起伏、**眨眼**、发饰/丝带/束带/袖口轻飘、悬停微歪头、油纸伞以手为轴轻晃。动画部件旋转轴用 `transform-box: view-box; transform-origin: <x>px <y>px;`（viewBox 坐标系）定位。

## 三、目标形象（按官方参考图复刻《白蛇·浮生》小白）

参考图已备好（见下节），要点：

- **发型**：宋式**高髻大发包**——发包是头部绝对主体（实测发包高 ≈ 1.8 倍脸高、宽 ≈ 1.3~2.5 倍脸宽），脸小且低、藏于发包下沿；中分八字刘海；鬓前两缕长发垂胸；**黑长发垂过右肩至胸**；发包上：白花饰 + 粉花点 + **金珠钗（斜出髻右、垂珠）** + 白丝带尾
- **脸**：小瓜子脸（尖下巴）；**追光式大杏眼**（双眼皮线、深眼线、外眼角上扬长睫、大瞳仁双高光、会轻眨）；柳叶眉；樱唇浅笑；极淡笑靥
- **服装**：白色交领长襦（**青碧内衬领口**）、广袖**青边袖口**、**青碧高腰束带垂双长带**、白色长裙带**蓝灰衣影**、裙摆绣**淡雅竹纹**（青碧色小竹叶）
- **道具**：象牙白油纸伞（断桥伞，扛在右肩，白纸面+竹骨线+朱顶珠）
- **底衬**：青白月色圆盘（双圈描边 + 月中淡云影）
- **配色**（全站主色板）：宣纸 #f7f1e2 / 墨 #39342c / 黛蓝 #3d5a76 / 胭脂 #c95c74 / 朱砂 #c13f2f / 竹青 #5f8763 / 洒金 #b98a3e；肤 #fdf4e8→#f3dcc6；发 #45362d→#2a201a

**视觉铁律**：不要荷花；不要深黑蓝；笔触稚拙、色彩氤氲、动效 Q 弹（缓动 `cubic-bezier(0.34,1.56,0.64,1)`，全站变量 `var(--jelly)`）；纹理全代码生成、禁外部图片；SVG defs 的 id 请带前缀（如 `xb-`）避免与全站 id 冲突。

## 四、参考素材（E:\project\plan\_ref\）

| 文件 | 说明 |
|---|---|
| `xb1.webp` / `xb1.png` | 用户指定官方角色图（white-snake.movie 的 73.webp，官网确认是小白） |
| `chara1.webp` / `chara2.webp`（+png） | 官网角色立绘（半透明幽灵风；chara2 大发包造型最接近目标） |
| `analysis.js` | **自查工具**：`cd E:\project\plan\_ref && npm i sharp && node analysis.js`——把你画的 SVG 渲染成「颜色分类文字地图」并打印，可对照参考图检查发包/脸比例、发型轮廓、配色分布（本环境无法直接看图，全靠它自查） |

## 五、测试方式

- 直接浏览器打开 `E:\project\plan\index.html`（file:// 即可运行，字体走 CDN 离线则回退楷体）；
- 改动后 **Ctrl+F5 强刷**（有缓存教训）；
- 行为验证：拖动不跟丢、甩到窗口任一边缘 40px 内松手自动贴边只剩一条、鼠标划过去果冻滑出、移开缩回、点击蹦跳并打开「今日花签」页、刷新后位置还在（localStorage）。

## 六、交回流程

画完把 `index.html`、`main.css` 改好的版本交回给我：
1. 我验收行为层（拖动/贴边/点击）与全站视觉一致性；
2. 融合回项目并走查；
3. 由我做第五步 **Tauri 2.0 本地打包**（届时浮窗迁成真正的桌面悬浮窗：置顶、任意桌面位置、点击呼出主窗口）。
