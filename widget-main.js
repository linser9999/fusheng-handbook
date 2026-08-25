/* ═══════════════════════════════════════════════════════════════
   浮生今务 · 桌面浮窗壳 v6（仅 Tauri widget 窗口加载）
   · 窗口=卡片同尺寸（启动时按卡片实测尺寸 setSize；卡片归零定位）——
     窗口多大浮窗就多大，透明区不挡文件拖动、四边贴边零空隙
   · 数据：直读 data.json（invoke read/write），与主窗口共享
   · 拖动：pet.js 延迟拖动——pointermove 位移>4px 判定为拖动，交给系统
     startDragging 模态拖动（系统级鼠标捕获，松手即止）；点击由 pet.js
     pointerup 分派（换句 / 开关主窗 / 贴边）
   · 贴边（点击制，无悬停、无自动）：
     - 自由态点击卡片：卡片距屏边 ≤48px → 收纳贴边（只露 40px 卡片条）
     - 贴边条点击 → 滑出浮现（不开关主窗）
     - 浮现态点击 → 开关主窗；主窗收起、浮窗回来时自动收回贴边条
     - 贴边/浮现态被拖动离位 → 取消收纳（成为自由浮窗）
   · 「退」按钮 → 退出整个软件；除退出外，浮窗永不消失
   ═══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  if (!window.__TAURI__) return;
  window.FUSHENG_WIDGET = true;   /* pet.js 据此切换桌面模式 */

  var core = window.__TAURI__.core;
  var win = window.__TAURI__.window.getCurrentWindow();
  var invoke = core.invoke;
  var pet = document.getElementById('desk-pet');

  /* ── 调试日志（invoke log_msg 写 exe 同目录 fusheng-debug.log，供排查） ── */
  var LOG = true;
  function dlog(m) {
    if (!LOG) return;
    var t = new Date();
    var p2 = function (n) { return (n < 10 ? '0' : '') + n; };
    var ts = p2(t.getHours()) + ':' + p2(t.getMinutes()) + ':' + p2(t.getSeconds()) + '.' + (t.getMilliseconds() < 100 ? '0' : '') + (t.getMilliseconds() < 10 ? '0' : '') + t.getMilliseconds();
    invoke('log_msg', { msg: ts + ' ' + m }).catch(function () {});
  }

  /* 布局常量（与 widget.html 内 #desk-pet 定位一致，CSS 逻辑像素）。
     窗口已收缩为卡片同尺寸：卡片归零贴窗口顶——系统拖动钳制窗口 y≥0 时
     卡片即与屏幕顶齐平零空隙，透明区也不再挡住附近文件拖动。 */
  var CARD_X = 0, CARD_Y = 0, CARD_W = 240, CARD_H = 300;
  var WIN_W = 240, WIN_H = 300;
  var SLIVER = 40;      /* 贴边露出卡片条宽度 */
  var DOCK_NEAR = 48;   /* 距屏边多近的点击视为「移到桌边」（收纳判定） */
  /* 屏幕缩放：窗口位置/尺寸是物理像素，卡片偏移是逻辑像素，必须乘 dpr 换算
     （用户 150% 缩放屏上此前因漏乘导致贴边判定永远差 300+px） */
  var dpr = window.devicePixelRatio || 1;

  var screen = null;
  var docked = null;
  var hiddenPos = null, revealPos = null;
  var progMove = false, progTimer = null;

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

  /* ── 数据层（与主窗口共享 data.json） ── */
  var cache = null;
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function todayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }
  async function loadData() {
    try {
      var raw = await invoke('read_data');
      cache = raw ? JSON.parse(raw) : { version: 2, tasks: {} };
    } catch (e) {
      cache = { version: 2, tasks: {} };
    }
    document.dispatchEvent(new CustomEvent('fusheng-ready'));
  }
  /* 注：整表覆写已废弃——主窗与浮窗共享 data.json，一方整表覆写会吞掉
     另一方的新改动（浮窗计时中主窗保存会把 dur 倒退回旧值，反之亦然）。
     tick/finishCurrent 一律读-改-写，只动当前任务字段。 */
  window.FushengApp = {
    getCurrent: function () {
      if (!cache) return null;
      for (var k in cache.tasks) {
        var arr = cache.tasks[k];
        for (var i = 0; i < arr.length; i++) {
          if (arr[i].cur && !arr[i].done) return { date: k, task: arr[i] };
        }
      }
      return null;
    },
    setCurrent: function () { return null; },
    /** 按主窗交棒/同步的 payload 更新本地缓存（date/task 为 null=清空当前） */
    setCurrentFromPayload: function (date, task) {
      if (!cache) cache = { version: 2, tasks: {} };
      /* 先清掉所有旧 cur 标记 */
      for (var k in cache.tasks) {
        var arr = cache.tasks[k] || [];
        for (var i = 0; i < arr.length; i++) arr[i].cur = false;
      }
      if (!date || !task) return;
      var list = cache.tasks[date] = cache.tasks[date] || [];
      for (var j = 0; j < list.length; j++) {
        if (list[j].id === task.id) { list[j] = task; return; }
      }
      list.push(task);
    },
    tick: function (sec) {
      /* 读-改-写：只累加文件里当前任务的 dur，保留主窗同时写入的其他改动 */
      invoke('read_data').then(function (raw) {
        var data = raw ? JSON.parse(raw) : { version: 2, tasks: {} };
        for (var k in data.tasks) {
          var arr = data.tasks[k];
          for (var i = 0; i < arr.length; i++) {
            if (arr[i].cur && !arr[i].done) {
              arr[i].dur = (arr[i].dur | 0) + sec;
              /* 同步本地缓存（计时显示不跳变） */
              if (cache && cache.tasks[k]) {
                for (var j = 0; j < cache.tasks[k].length; j++) {
                  if (cache.tasks[k][j].id === arr[i].id) cache.tasks[k][j] = arr[i];
                }
              }
              invoke('write_data', { content: JSON.stringify(data) }).catch(function () {});
              return;
            }
          }
        }
      }).catch(function () { /* 读失败跳过本秒，下秒重试 */ });
    },
    finishCurrent: function () {
      var self = this;
      /* 读-改-写：把文件里的当前任务标记完成并退出，保留主窗同时写入的其他改动 */
      return invoke('read_data').then(function (raw) {
        var data = raw ? JSON.parse(raw) : { version: 2, tasks: {} };
        for (var k in data.tasks) {
          var arr = data.tasks[k];
          for (var i = 0; i < arr.length; i++) {
            if (arr[i].cur && !arr[i].done) {
              arr[i].done = true;
              arr[i].cur = false;
              invoke('write_data', { content: JSON.stringify(data) }).catch(function () {});
              self.setCurrentFromPayload(null, null);   /* 本地缓存同步归位 */
              return true;
            }
          }
        }
        return false;
      }).catch(function () { return false; });
    },
    rerenderDay: function () {},
    todayWork: function () {
      var arr = cache ? (cache.tasks[todayStr()] || []) : [];
      var s = 0;
      for (var i = 0; i < arr.length; i++) s += arr[i].dur | 0;
      return s;
    },
    workOf: function () { return 0; },
    closeOverlays: function () {}
  };

  /* ── 程序化移动窗口（不触发「拖离取消收纳」判定） ── */
  function setPos(x, y) {
    progMove = true;
    if (progTimer) clearTimeout(progTimer);
    progTimer = setTimeout(function () { progMove = false; }, 800);
    return invoke('set_win_pos', { label: 'widget', x: Math.round(x), y: Math.round(y) });
  }

  function cardRect(wx, wy) {
    return {
      l: wx + CARD_X * dpr, t: wy + CARD_Y * dpr,
      r: wx + (CARD_X + CARD_W) * dpr, b: wy + (CARD_Y + CARD_H) * dpr
    };
  }

  /** 以卡片为锚点计算贴边收纳/展开坐标（全物理像素）。
      窗口=卡片：四边判定同阈值，拖到哪边点一下即贴哪边。 */
  function computeDock(wx, wy) {
    if (!screen) return null;
    var c = cardRect(wx, wy);
    var near = DOCK_NEAR * dpr;
    var dL = c.l, dT = c.t, dR = screen[0] - c.r, dB = screen[1] - c.b;
    var min = Math.min(dL, dR, dT, dB);
    if (min > near) return null;
    var edge = min === dL ? 'left' : min === dR ? 'right' : min === dT ? 'top' : 'bottom';
    var sl = SLIVER * dpr;
    var hx, hy;
    if (edge === 'left')       { hx = -(CARD_X + CARD_W - SLIVER) * dpr; hy = wy; }
    else if (edge === 'right') { hx = screen[0] - (CARD_X + CARD_W) * dpr + (CARD_W - SLIVER) * dpr; hy = wy; }
    else if (edge === 'top')   { hx = wx; hy = -(CARD_Y + CARD_H - SLIVER) * dpr; }
    else                       { hx = wx; hy = screen[1] - (CARD_Y + CARD_H) * dpr + (CARD_H - SLIVER) * dpr; }
    return {
      edge: edge,
      hidden: { x: Math.round(hx), y: Math.round(hy) },
      reveal: {
        x: Math.round(clamp(hx, -CARD_X * dpr, Math.max(-CARD_X * dpr, screen[0] - (CARD_X + CARD_W) * dpr))),
        y: Math.round(clamp(hy, -CARD_Y * dpr, Math.max(-CARD_Y * dpr, screen[1] - (CARD_Y + CARD_H) * dpr)))
      }
    };
  }

  /** 收纳（贴边） */
  function doDock(g) {
    docked = g.edge;
    hiddenPos = g.hidden;
    revealPos = g.reveal;
    pet.classList.remove('is-peek');
    pet.classList.add('docked-' + g.edge);
    setPos(g.hidden.x, g.hidden.y);
    dlog('click → DOCK ' + g.edge);
  }

  /** 滑出浮现（贴边条点击） */
  function doReveal() {
    pet.classList.add('is-peek');
    setPos(revealPos.x, revealPos.y);
    dlog('click sliver → reveal');
  }

  /** 取消收纳（贴边/浮现态被拖离） */
  function doUndock() {
    docked = null;
    hiddenPos = null;
    revealPos = null;
    pet.classList.remove('docked-left', 'docked-right', 'docked-top', 'docked-bottom', 'is-peek');
    dlog('undock（拖离贴边位）');
  }

  /* ── 点击卡片主区（pet.js 分派）：
       贴边条 → 滑出浮现；浮现态 → 开关主窗；
       自由态 → 近屏边=收纳贴边 / 其余=开关主窗 ── */
  window.FushengWidgetClick = function () {
    if (docked) {
      if (pet.classList.contains('is-peek')) {
        invoke('toggle_main').catch(function () {});   /* 浮现态：开关主窗 */
      } else {
        doReveal();
      }
      return;
    }
    win.outerPosition().then(function (p) {
      var g = computeDock(p.x, p.y);
      if (g) {
        doDock(g);   /* 已移到桌边：点击收纳隐藏 */
      } else {
        invoke('toggle_main').catch(function () {});
      }
    }).catch(function () {
      invoke('toggle_main').catch(function () {});
    });
  };

  /* 主窗收起、浮窗回来（Rust 侧 emit）：浮现态收回贴边条 */
  if (window.__TAURI__.event && window.__TAURI__.event.listen) {
    window.__TAURI__.event.listen('fusheng-widget-shown', function () {
      if (docked && pet.classList.contains('is-peek')) {
        pet.classList.remove('is-peek');
        setPos(hiddenPos.x, hiddenPos.y);
        dlog('main closed → tuck to sliver');
      }
    });
    /* 「今务」交棒/同步（Rust 侧 emit，跨窗口）：更新本地缓存后转 DOM 事件给 pet.js；
       贴边收纳中则先滑出，让用户看到浮窗开始计时 */
    window.__TAURI__.event.listen('fusheng-current', function (e) {
      var p = (e && e.payload) || {};
      if (window.FushengApp.setCurrentFromPayload) {
        FushengApp.setCurrentFromPayload(p.date, p.task);
      }
      if (docked && !pet.classList.contains('is-peek')) doReveal();
      document.dispatchEvent(new CustomEvent('fusheng-current'));
      dlog('fusheng-current payload date=' + (p.date || 'null'));
      resizeWindowToCard();
    });
  }

  /* 窗口随卡片内容自适应尺寸（任务文本变化后重测） */
  var resizeTimer = null;
  function resizeWindowToCard() {
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(async function () {
      var cardEl = pet.querySelector('.pet-card');
      /* 先解除 overflow 限制，把窗口撑到一个足够大的临时高度，
         让内容自由展开，才能测出真实高度 */
      if (cardEl) cardEl.style.overflow = 'visible';
      var LS = window.__TAURI__.window.LogicalSize;
      await win.setSize(new LS(CARD_W, 500)).catch(function () {});
      /* 强制 reflow，让浏览器重新布局 */
      void pet.offsetWidth;
      var pw = pet.offsetWidth, ph = pet.offsetHeight;
      if (pw > 0 && ph > 0) {
        CARD_W = pw; CARD_H = ph; WIN_W = pw; WIN_H = ph;
        await win.setSize(new LS(pw, ph)).catch(function () {});
        dlog('window resized to card ' + pw + 'x' + ph);
      }
      if (cardEl) cardEl.style.overflow = '';
    }, 50);
  }

  /* 贴边/浮现态被拖动离位 → 取消收纳（程序化移动不触发） */
  win.onMoved(function (e) {
    if (progMove || !docked) return;
    var expect = pet.classList.contains('is-peek') ? revealPos : hiddenPos;
    var p = e.payload;
    if (expect && (Math.abs(p.x - expect.x) > 16 || Math.abs(p.y - expect.y) > 16)) {
      doUndock();
    }
  });

  /* 「退」：退出整个软件 */
  var quitBtn = document.getElementById('pet-quit');
  if (quitBtn) {
    quitBtn.addEventListener('click', function () {
      invoke('exit_app').catch(function () {});
    });
  }

  (async function () {
    screen = await invoke('screen_size').catch(function () { return null; });
    dlog('startup screen=' + (screen ? screen[0] + 'x' + screen[1] : 'null'));
    /* 窗口收缩到与卡片同尺寸：窗口多大浮窗就多大，
       透明区不再挡文件拖动、四边贴边零空隙 */
    var pw = pet.offsetWidth, ph = pet.offsetHeight;
    if (pw > 0 && ph > 0) {
      CARD_W = pw; CARD_H = ph; WIN_W = pw; WIN_H = ph;
      var LS = window.__TAURI__.window.LogicalSize;
      await win.setSize(new LS(pw, ph)).catch(function () {});
      dlog('window resized to card ' + pw + 'x' + ph);
      /* 调试：按钮实测位置（自动化测试用） */
      var fb = document.getElementById('pet-finish');
      var tb = document.getElementById('pet-toggle');
      if (fb && tb) {
        var fr = fb.getBoundingClientRect(), tr = tb.getBoundingClientRect();
        dlog('btn finish=' + fr.x + ',' + fr.y + '+' + fr.width + 'x' + fr.height +
             ' toggle=' + tr.x + ',' + tr.y + '+' + tr.width + 'x' + tr.height);
      }
    }
    if (screen) {
      /* 启动定位：桌面右上角（物理像素），不与主窗中央区重叠 */
      setPos(screen[0] - WIN_W * dpr - 16, 16);
    }
    loadData();
    setTimeout(function () { resizeWindowToCard(); }, 100);
  })();
})();