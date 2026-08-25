/* ═══════════════════════════════════════════════════════════════
   浮生 · 手账 —— 桌面浮窗「浮生今务」（网页预览版 + 桌面版双模式）
   · 纸笺卡片：每日诗句 + 当前任务 + 计时（开始/暂停/继续/结束）
   · 网页预览版：页内拖动、贴边只露一条、悬停滑出浮现、点击打开今日页
   · 桌面浮窗版（IS_WIDGET）：延迟拖动（位移>4px 交系统拖动）；点击制贴边——
     自由态移到桌边点击=收纳只露一条、贴边条点击=滑出、浮现态点击=开关主窗
   · 数据经 window.FushengApp 读写：cur=当前任务、dur=已计秒数
   · 计时每秒累加到任务 dur（刷新/重启不丢）；「结束」= 任务完成 + 退出当前
   ═══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var pet = document.getElementById('desk-pet');
  if (!pet) return;

  /* 桌面浮窗模式（widget.html 由 widget-main.js 置位）：拖动=整窗移动、点击=换句/开合主窗、不做页内贴边 */
  var IS_WIDGET = window.FUSHENG_WIDGET === true;
  /* Tauri 主窗内的页内浮窗（.is-tauri 隐藏显示）：计时等行为哑化——
     真正的计时由独立浮窗窗口承担，否则主窗+浮窗会双倍累加 dur */
  var IS_INERT_PET = !!window.__TAURI__ && !IS_WIDGET;

  var KEY = 'fusheng-pet-pos';
  var DOCK_EDGES = ['docked-left', 'docked-right', 'docked-top', 'docked-bottom'];
  var dragging = false;
  var wasDock = null;
  var downInPoem = false;
  var startX = 0, startY = 0, origL = 0, origT = 0;
  var running = false;

  /* 桌面浮窗拖动状态（延迟拖动：pointermove 位移>4px 判定为拖动，交给系统
     startDragging 模态拖动——系统级鼠标捕获，松手必定结束，无「松手后还跟鼠标」问题） */
  var widgetWin = null;
  var widgetInvoke = null;
  if (IS_WIDGET && window.__TAURI__ && window.__TAURI__.window) {
    widgetWin = window.__TAURI__.window.getCurrentWindow();
    widgetInvoke = window.__TAURI__.core.invoke;
  }
  var wDown = false;          /* 按着鼠标中 */
  var wDragStarted = false;   /* 本次手势已判定为拖动 */
  var wSuppressClick = false; /* 吞掉 pointerup 处理之后系统补发的 click（下次 pointerdown 解除） */
  var wDownInPoem = false;    /* 按点是否落在诗笺区 */
  var W_DRAG_THRESHOLD = 4;   /* 位移超过 4px 判定为拖动 */
  /** 告知 widget-main.js 手势拖动状态（贴边判定避开拖动过程） */
  function wMarkDrag(on) {
    window.__fushengDrag = { active: !!on, lastEnd: on ? 0 : Date.now() };
  }
  /** 手势异常中断（pointercancel/窗口失焦）：复位，防止「松手后窗口还跟鼠标」 */
  function wResetGesture() {
    if (wDown || wDragStarted) {
      wDown = false;
      wDragStarted = false;
      wMarkDrag(false);
    }
  }

  /* ── 每日诗句（优先读浮生文库，与右上诗签错位轮换；无文库时回退内置三首） ── */
  var PET_POEMS = [
    { lines: ['浮生若梦', '为欢几何'], src: '—— 李白 · 春夜宴桃李园序' },
    { lines: ['水光潋滟晴方好', '山色空蒙雨亦奇'], src: '—— 苏轼 · 饮湖上初晴后雨' },
    { lines: ['满纸荒唐言', '一把辛酸泪'], src: '—— 石头记 · 题石头记诗' }
  ];
  var poemL1 = document.getElementById('pet-poem-l1');
  var poemL2 = document.getElementById('pet-poem-l2');
  var poemSrc = document.getElementById('pet-poem-src');
  var taskEl = document.getElementById('pet-task');
  var poemIdx = -1;   /* 当前诗句下标；换句时随机跳，不与当前重复 */
  function poemPool() {
    return (window.FUSHENG_WENKU && window.FUSHENG_WENKU.list && window.FUSHENG_WENKU.list.length)
      ? window.FUSHENG_WENKU.list : PET_POEMS;
  }
  /** 更新诗句 */
  function updatePoem() {
    var pool = poemPool();
    if (poemIdx < 0 || poemIdx >= pool.length) poemIdx = Math.floor(Math.random() * pool.length);
    var poem = pool[poemIdx];
    if (poemL1) poemL1.textContent = poem.lines[0];
    if (poemL2) poemL2.textContent = poem.lines[1];
    if (poemSrc) poemSrc.textContent = poem.src;
  }
  /** 随机换一句（不与当前重复） */
  function nextPoem() {
    var pool = poemPool();
    if (pool.length > 1) {
      var n = Math.floor(Math.random() * pool.length);
      while (n === poemIdx) n = Math.floor(Math.random() * pool.length);
      poemIdx = n;
    }
    updatePoem();
  }
  var timerEl = document.getElementById('pet-timer');
  var toggleBtn = document.getElementById('pet-toggle');
  var finishBtn = document.getElementById('pet-finish');

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  /** 秒 → mm:ss（超一小时显示 h:mm:ss） */
  function fmtDur(s) {
    s = Math.max(0, s | 0);
    var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), ss = s % 60;
    var mm = (m < 10 ? '0' : '') + m, sss = (ss < 10 ? '0' : '') + ss;
    return (h > 0 ? h + ':' : '') + mm + ':' + sss;
  }
  /** 秒 → 「X时Y分」 */
  function fmtDurH(s) { s = Math.max(0, s | 0); var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return h > 0 ? h + '时' + m + '分' : m + '分'; }

  /* ── 刷新浮窗内容（诗句/任务/计时/按钮态） ── */
  function refresh() {
    updatePoem();
    var cur = window.FushengApp ? FushengApp.getCurrent() : null;
    if (cur) {
      taskEl.textContent = cur.task.text;
      taskEl.classList.remove('is-empty');
      timerEl.querySelector('b').textContent = fmtDur(cur.task.dur);
      /* 预计时间 */
      var estEl = document.getElementById('pet-est');
      if (estEl) {
        if (cur.task.est > 0) {
          estEl.textContent = '预计' + Math.round(cur.task.est / 60) + '分';
          estEl.style.display = '';
        } else {
          estEl.style.display = 'none';
        }
      }
      toggleBtn.textContent = running ? '暂停' : '继续';
      toggleBtn.disabled = false;
      finishBtn.disabled = false;
      pet.classList.add('has-task');
    } else {
      taskEl.textContent = '今日无事，且听风吟';
      taskEl.classList.add('is-empty');
      timerEl.querySelector('b').textContent = '--:--';
      var estEl = document.getElementById('pet-est');
      if (estEl) estEl.style.display = 'none';
      toggleBtn.textContent = '开始';
      toggleBtn.disabled = true;
      finishBtn.disabled = true;
      pet.classList.remove('has-task');
      running = false;
    }
    pet.classList.toggle('is-running', running);
  }

  /* ── 计时心跳：每秒累加到任务 dur（数据即时落盘） ── */
  window.setInterval(function () {
    if (IS_INERT_PET) return;   /* Tauri 主窗哑浮窗：不重复计时 */
    if (!running || !window.FushengApp) return;
    FushengApp.tick(1);
    var cur = FushengApp.getCurrent();
    if (cur) {
      timerEl.querySelector('b').textContent = fmtDur(cur.task.dur);
      /* 今日花签「已计」随浮窗实时刷新（.task-dur:empty 自动隐藏 0 值） */
      var durEl = document.querySelector('.task-item[data-id="' + cur.task.id + '"] .task-dur');
      if (durEl) {
        var est = cur.task.est || 0;
        if (est > 0) {
          var d = cur.task.dur;
          var diff = d - est;
          var diffStr = Math.abs(diff) < 60 ? ' · 恰如所料' : (diff > 0 ? ' · 多花 ' + Math.round(Math.abs(diff) / 60) + '分' : ' · 省下 ' + Math.round(Math.abs(diff) / 60) + '分');
          durEl.innerHTML = '预计 ' + Math.round(est / 60) + '分 · 已计 ' + Math.round(d / 60) + '分<i class="' + (Math.abs(diff) < 60 ? 'est-ok' : (diff > 0 ? 'est-over' : 'est-under')) + '">' + diffStr + '</i>';
        } else {
          durEl.textContent = '已计 ' + Math.round(cur.task.dur / 60) + '分';
        }
      }
      /* 页头「今日共计时」实时刷新 */
      var totalEl = document.getElementById('day-work-total-val');
      if (totalEl) totalEl.textContent = fmtDurH(FushengApp.todayWork());
    } else {
      refresh();   /* 任务没了（被删/被完成）→ 归位 */
    }
  }, 1000);

  /* 暂停 / 继续 */
  toggleBtn.addEventListener('click', function () {
    var cur = window.FushengApp ? FushengApp.getCurrent() : null;
    if (!cur) return;
    running = !running;
    refresh();
  });
  /* 结束：任务完成 + 退出当前 → 交棒主窗（主窗打开并结算庆祝） */
  finishBtn.addEventListener('click', function () {
    if (!window.FushengApp || !FushengApp.finishCurrent) return;
    Promise.resolve(FushengApp.finishCurrent()).then(function (ok) {
      if (!ok) return;
      running = false;
      hop();
      refresh();
      if (widgetInvoke) {
        widgetInvoke('open_main_after_finish').catch(function () { /* 静默 */ });
      }
    });
  });

  /* 今日花签里改设「今务」→ 浮窗自动开始计时；无当前任务（完成/删除）→ 停表归位 */
  document.addEventListener('fusheng-current', function () {
    if (IS_INERT_PET) return;   /* Tauri 主窗哑浮窗：由独立浮窗窗口响应 */
    var cur = window.FushengApp ? FushengApp.getCurrent() : null;
    running = !!cur;
    refresh();
  });
  /* 桌面浮窗：共享数据就绪后刷新（保持暂停，不自动开计） */
  document.addEventListener('fusheng-ready', function () {
    refresh();
  });

  /* 点诗笺区域：顺延下一条诗句（pointerup 里判定，见下） */

  /* ── 位置记忆 / 拖动 / 贴边 / 点击开页 ── */
  function restore() {
    if (IS_WIDGET) return;   /* 桌面浮窗：位置由窗口自身管理 */
    var pos = null;
    try { pos = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* 忽略损坏记录 */ }
    if (pos && typeof pos.l === 'number' && typeof pos.t === 'number') {
      if (DOCK_EDGES.indexOf(pos.edge) >= 0) {
        pet.classList.add(pos.edge);
        if (pos.edge === 'docked-left' || pos.edge === 'docked-right') {
          pet.style.top = clamp(pos.t, 0, window.innerHeight - pet.offsetHeight) + 'px';
        } else {
          pet.style.left = clamp(pos.l, 0, window.innerWidth - pet.offsetWidth) + 'px';
        }
      } else {
        pet.style.left = clamp(pos.l, 0, window.innerWidth - pet.offsetWidth) + 'px';
        pet.style.top = clamp(pos.t, 0, window.innerHeight - pet.offsetHeight) + 'px';
      }
    } else {
      pet.style.left = Math.max(8, window.innerWidth - pet.offsetWidth - 40) + 'px';
      pet.style.top = Math.max(8, window.innerHeight - pet.offsetHeight - 32) + 'px';
    }
  }
  /** 果冻蹦跳反馈（连续点击也能重播） */
  function hop() {
    pet.classList.remove('is-hop');
    void pet.offsetWidth;   /* 强制回流，重置动画 */
    pet.classList.add('is-hop');
  }
  /** 点击卡片开合手帐：页面在 → 收合只留浮窗；页面不在 → 打开今日花签 */
  function toggleApp() {
    hop();
    if (document.body.classList.contains('app-hidden')) {
      document.body.classList.remove('app-hidden');
      var btn = document.querySelector('#side-menu [data-target="day"]');
      if (btn) btn.click();
    } else {
      if (window.FushengApp && FushengApp.closeOverlays) FushengApp.closeOverlays();
      document.body.classList.add('app-hidden');
    }
  }
  function persist(l, t, edge) {
    try {
      localStorage.setItem(KEY, JSON.stringify({ l: l, t: t, edge: edge || null }));
    } catch (e) { /* 静默 */ }
  }
  function dockClass() {
    for (var i = 0; i < DOCK_EDGES.length; i++) {
      if (pet.classList.contains(DOCK_EDGES[i])) return DOCK_EDGES[i];
    }
    return null;
  }

  pet.addEventListener('pointerdown', function (e) {
    if (e.button !== 0) return;
    if (e.target.closest && (e.target.closest('.pet-btn') || e.target.closest('.pet-quit'))) return;   /* 按钮不参与拖动 */
    if (IS_WIDGET) {
      /* 桌面浮窗：延迟拖动——先记起点，位移超阈值再 startDragging（点击不被吞） */
      wDown = true;
      wDragStarted = false;
      wSuppressClick = false;   /* 新手势：允许本次的点击生效 */
      wDownInPoem = !!(e.target.closest && e.target.closest('.pet-poem'));
      startX = e.clientX; startY = e.clientY;
      return;
    }
    downInPoem = !!(e.target.closest && e.target.closest('.pet-poem'));   /* 记下按点是否落在诗笺区 */
    if (dockClass() && !pet.matches(':hover')) return;             /* 贴边隐藏中：悬停浮现 */
    wasDock = dockClass();
    var r = pet.getBoundingClientRect();
    DOCK_EDGES.forEach(function (c) { pet.classList.remove(c); });
    pet.classList.add('is-dragging');
    pet.style.left = r.left + 'px';
    pet.style.top = r.top + 'px';
    dragging = true;
    startX = e.clientX; startY = e.clientY;
    origL = r.left; origT = r.top;
    pet.setPointerCapture(e.pointerId);
  });
  pet.addEventListener('pointermove', function (e) {
    if (IS_WIDGET) {
      if (!wDown) return;
      if (!(e.buttons & 1)) { wResetGesture(); return; }   /* 按键已松（事件丢失的保险） */
      if (wDragStarted) return;
      if (Math.hypot(e.clientX - startX, e.clientY - startY) <= W_DRAG_THRESHOLD) return;
      /* 判定为拖动：交给系统模态拖动（自带鼠标捕获，松手即止） */
      wDragStarted = true;
      wMarkDrag(true);
      if (widgetWin) {
        widgetWin.startDragging().catch(function () { wMarkDrag(false); });
      } else {
        wMarkDrag(false);
      }
      return;
    }
    if (!dragging) return;
    var l = clamp(origL + e.clientX - startX, 0, window.innerWidth - pet.offsetWidth);
    var t = clamp(origT + e.clientY - startY, 0, window.innerHeight - pet.offsetHeight);
    pet.style.left = l + 'px';
    pet.style.top = t + 'px';
  });
  pet.addEventListener('pointerup', function (e) {
    if (IS_WIDGET) {
      if (!wDown) return;
      wDown = false;
      if (wDragStarted) {
        /* 拖动结束：吞掉本次拖动的残余 click（下次 pointerdown 才解除，不误吞随后新点击） */
        wSuppressClick = true;
        wMarkDrag(false);
        return;
      }
      /* 位移不足阈值 = 点击：清选区 → 贴边条=滑出 / 诗笺=随机换句 / 其余交给 widget-main（近边收纳或开关主窗） */
      if (window.getSelection) window.getSelection().removeAllRanges();
      wSuppressClick = true;  /* 动作已在 pointerup 处理，吞掉随后的 click */
      if (dockClass() && !pet.classList.contains('is-peek')) {
        window.FushengWidgetClick();
      } else if (wDownInPoem) {
        nextPoem();
      } else if (window.FushengWidgetClick) {
        window.FushengWidgetClick();
      }
      return;
    }
    if (!dragging) return;
    dragging = false;
    pet.classList.remove('is-dragging');
    var moved = Math.hypot(e.clientX - startX, e.clientY - startY);
    if (moved < 6) {
      /* 清掉可能残留的文字选区（防蓝底高亮） */
      if (window.getSelection) window.getSelection().removeAllRanges();
      /* 视为点击：若原为贴边则贴回原边 */
      if (wasDock) {
        pet.classList.add(wasDock);
        if (wasDock === 'docked-left' || wasDock === 'docked-right') pet.style.left = '';
        else pet.style.top = '';
        persist(origL, origT, wasDock);
      } else {
        persist(origL, origT, null);
      }
      /* 诗笺区=随机换句；其余=开合主页 */
      if (downInPoem) {
        nextPoem();
      } else {
        toggleApp();
      }
      return;
    }
    /* 贴边吸附：与哪条边最近且 <40px 就贴上 */
    var r = pet.getBoundingClientRect();
    var dL = r.left, dR = window.innerWidth - r.right;
    var dT = r.top, dB = window.innerHeight - r.bottom;
    var min = Math.min(dL, dR, dT, dB);
    var edge = null;
    if (min < 40) {
      edge = min === dL ? 'docked-left' : min === dR ? 'docked-right' : min === dT ? 'docked-top' : 'docked-bottom';
      pet.classList.add(edge);
      if (edge === 'docked-left' || edge === 'docked-right') pet.style.left = '';
      else pet.style.top = '';
    }
    persist(r.left, r.top, edge);
  });
  pet.addEventListener('animationend', function (e) {
    if (e.target === pet && e.animationName === 'pet-hop') pet.classList.remove('is-hop');
  });

  /* 手势异常中断保险（桌面浮窗）：复位拖动状态，防止「松手后窗口还跟鼠标」 */
  if (IS_WIDGET) {
    document.addEventListener('pointercancel', wResetGesture);
    window.addEventListener('blur', wResetGesture);
  }

  /* 桌面浮窗：点击=滑出 / 换句 / 收纳 / 开合主窗（动作已在 pointerup 处理，此处兜底吞掉残余 click） */
  if (IS_WIDGET) {
    pet.addEventListener('click', function (e) {
      if (wSuppressClick) return;   /* pointerup 已处理 / 拖动后的残余 click */
      if (e.target.closest && (e.target.closest('.pet-btn') || e.target.closest('.pet-quit'))) return;
      if (e.target.closest && e.target.closest('.pet-poem')) {
        nextPoem();
        return;
      }
      if (window.FushengWidgetClick) window.FushengWidgetClick();
    });
  }

  /* 窗口变化：自由状态钳在视口内（贴边轴不干预） */
  window.addEventListener('resize', function () {
    if (IS_WIDGET) return;
    if (!pet.classList.contains('docked-left') && !pet.classList.contains('docked-right')) {
      pet.style.left = clamp(pet.offsetLeft, 0, window.innerWidth - pet.offsetWidth) + 'px';
    }
    if (!pet.classList.contains('docked-top') && !pet.classList.contains('docked-bottom')) {
      pet.style.top = clamp(pet.offsetTop, 0, window.innerHeight - pet.offsetHeight) + 'px';
    }
  });

  restore();
  refresh();
})();