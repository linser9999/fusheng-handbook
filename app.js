/* ═══════════════════════════════════════════════════════════════
   浮生 · 手账 —— 业务逻辑（第三步）
   · 日视图：今日花签（增删改、勾选、水墨进度环联动、全完成触发骤雨庆祝）
   · 谋明日：竹简抽屉逐枚添卡片，日期强制锁定「明天」，次日自动衔接
   · 周视图：七日屏风（墨点 + 条数），点任意一天下钻当日全部原文
   · 月视图：国风月历 6x7，点任意日期在右侧展开纵向卷轴
   · 昨日/明日：主舞台临时预览（切走即回到今天）
   · 存储层：本步用 localStorage（浏览器预览）；第五步替换为 Tauri 读写
     exe 同目录 data.json，数据结构保持一致：
     { "version": 1, "tasks": { "2026-08-14": [ { id, text, done, flower } ] } }
   ═══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  /* ═══ 一、工具 ═══ */
  /** 补零 */
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  /** Date → 'YYYY-MM-DD' */
  function fmtDate(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  /** 'YYYY-MM-DD' → Date（本地时区零点） */
  function parseDate(s) { return new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)); }
  /** 加 n 天 */
  function addDays(d, n) { var r = new Date(d.getTime()); r.setDate(r.getDate() + n); return r; }
  /** 今天字符串 */
  function todayStr() { return fmtDate(new Date()); }
  /** 干支年，如 2026 → 丙午 */
  function ganzhiYear(y) {
    var GAN = ['甲', '乙', '丙', '丁', '戊', '己', '庚', '辛', '壬', '癸'];
    var ZHI = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
    return GAN[(y - 4) % 10] + ZHI[(y - 4) % 12];
  }
  var WEEK_NAMES = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  /** HTML 转义 */
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  /** 任务唯一 id */
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }
  /** 秒 → mm:ss（浮窗计时显示） */
  function fmtDur(s) { s = Math.max(0, s | 0); var m = Math.floor(s / 60); var ss = s % 60; return (m < 10 ? '0' : '') + m + ':' + (ss < 10 ? '0' : '') + ss; }
  /** 秒 → 「N 分」（历史各处显示已计时长） */
  function fmtDurMin(s) { return Math.round(s / 60) + '分'; }
  /** 秒 → 「X时Y分」（工时统计显示） */
  function fmtDurH(s) { s = Math.max(0, s | 0); var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60); return h > 0 ? h + '时' + m + '分' : m + '分'; }
  /** 某日全部任务已计时长（秒） */
  function dayWorkSec(dateStr) {
    var arr = Store.data.tasks[dateStr] || [];
    var s = 0;
    for (var i = 0; i < arr.length; i++) s += arr[i].dur | 0;
    return s;
  }

  /* 八枚《红楼梦》花签 */
  var FLOWERS = [
    { key: 'peony',     name: '牡丹',   verse: '艳冠群芳', char: '牡' },
    { key: 'apricot',   name: '杏花',   verse: '瑶池仙品', char: '杏' },
    { key: 'plum',      name: '老梅',   verse: '霜晓寒姿', char: '梅' },
    { key: 'begonia',   name: '海棠',   verse: '香梦沉酣', char: '棠' },
    { key: 'hibiscus',  name: '芙蓉',   verse: '风露清愁', char: '蓉' },
    { key: 'peach',     name: '桃花',   verse: '武陵别景', char: '桃' },
    { key: 'tumi',      name: '荼蘼',   verse: '韶华胜极', char: '荼' },
    { key: 'twinlotus', name: '并蒂花', verse: '联春绕瑞', char: '蒂' }
  ];
  /** 随机抽一枚花签 */
  function randomFlower() { return FLOWERS[Math.floor(Math.random() * FLOWERS.length)]; }
  /** 按 key 找花签（找不到回退牡丹） */
  function flowerByKey(key) {
    for (var i = 0; i < FLOWERS.length; i++) if (FLOWERS[i].key === key) return FLOWERS[i];
    return FLOWERS[0];
  }

  /* 运行环境：Tauri 桌面壳 / 浏览器预览 */
  var IS_TAURI = !!window.__TAURI__;
  function tauriInvoke(cmd, args) { return window.__TAURI__.core.invoke(cmd, args); }

  /* 旧版种子演示数据的任务原文（v2 迁移时清除——账本只保留用户亲手写的真实任务；
     若用户曾改写过任务文字，则视为其自有数据，不在此列） */
  var SEED_TEXTS = [
    '临一幅《白蛇·浮生》断桥残雪线稿',
    '抄《红楼梦》菊花诗一首，装进花签盒',
    '给窗台的荷花换水，数一数新发的叶芽',
    '写明日花签：游湖听雨，带一把油纸伞',
    '收拾旧书，晒一晒梅雨季积下的霉味',
    '整理下周的读书清单',
    '给「海棠诗社」回信',
    '晨起打一套八段锦',
    '临《快雪时晴帖》三页',
    '给旧书修补书脊',
    '去湖边看荷，写生两幅',
    '买宣纸与松烟墨',
    '整理诗稿旧作',
    '给友人寄一封信',
    '夜读《红楼梦》第三十八回',
    '抄《金刚经》一页',
    '为猫洗澡',
    '大扫除，晒被褥',
    '给荷花缸换新泥',
    '临摹扇面一把',
    '去戏园听一出《游园惊梦》',
    '给「明日计划」添三件事',
    '重读《红楼梦》宝黛初会',
    '去虎跑汲一壶泉水'
  ];

  /* ═══ 二、存储层（第五步换成 Tauri 读写 exe 同目录 data.json） ═══ */
  var Store = {
    KEY: 'fusheng-handbook-data',
    data: { version: 1, tasks: {} },
    /** 读取；无数据时从空账本开始（不造演示数据） */
    load: function () {
      try {
        var raw = localStorage.getItem(this.KEY);
        if (raw) {
          var parsed = JSON.parse(raw);
          if (parsed && typeof parsed === 'object' && parsed.tasks && typeof parsed.tasks === 'object') {
            this.data = parsed;
            this.normalize();
            /* v1 → v2 迁移：清除旧版种子演示数据（只保留用户自己写的真实任务） */
            if ((this.data.version | 0) < 2) {
              this.data.version = 2;
              if (this.cleanSeed()) this.save();
            }
            /* v2 → v3 迁移：新增周期计字段 */
            if ((this.data.version | 0) < 3) {
              this.data.version = 3;
              if (!this.data.cyclePlans || !Array.isArray(this.data.cyclePlans)) this.data.cyclePlans = [];
              this.normalizeCyclePlans();
              this.save();
            }
            return;
          }
        }
      } catch (e) { /* 损坏数据 → 重置 */ }
      this.data = { version: 3, tasks: {}, summaries: {}, cyclePlans: [] };
      this.save();
    },
    /** 落盘（Tauri 写 data.json；浏览器写 localStorage）。
        Tauri 下读-改-写：浮窗计时中实时累加 dur，主窗若整表覆写会把计时倒退回
        旧值——先回填文件里当前任务的 dur（仅当本地仍是同一当前任务），再落盘。 */
    save: function () {
      if (IS_TAURI) {
        var data = this.data;
        tauriInvoke('read_data').then(function (raw) {
          var file = null;
          try { file = raw ? JSON.parse(raw) : null; } catch (e) { /* 忽略 */ }
          if (file && file.tasks && data.tasks) {
            for (var fk in file.tasks) {
              var farr = file.tasks[fk] || [];
              for (var fi = 0; fi < farr.length; fi++) {
                if (farr[fi].cur && !farr[fi].done && data.tasks[fk]) {
                  for (var di = 0; di < data.tasks[fk].length; di++) {
                    if (data.tasks[fk][di].id === farr[fi].id) {
                      data.tasks[fk][di].dur = farr[fi].dur;   /* 保留浮窗已计的秒数 */
                    }
                  }
                }
              }
            }
          }
          tauriInvoke('write_data', { content: JSON.stringify(data) }).catch(function () { /* 静默 */ });
        }).catch(function () {
          tauriInvoke('write_data', { content: JSON.stringify(data) }).catch(function () { /* 静默 */ });
        });
        return;
      }
      try { localStorage.setItem(this.KEY, JSON.stringify(this.data)); } catch (e) { /* 静默 */ }
    },
    /** 该日任务数组（不存在则创建空数组） */
    day: function (dateStr) {
      if (!this.data.tasks[dateStr]) this.data.tasks[dateStr] = [];
      return this.data.tasks[dateStr];
    },
    /** 该日总结（不存在返回空字符串） */
    summary: function (dateStr) {
      if (!this.data.summaries) this.data.summaries = {};
      return this.data.summaries[dateStr] || '';
    },
    /** 设置该日总结 */
    setSummary: function (dateStr, text) {
      if (!this.data.summaries) this.data.summaries = {};
      this.data.summaries[dateStr] = text;
      this.save();
    },
    /** 字段补齐：cur（当前任务）/ dur（已计秒数）/ est（预计秒数）/ summary（今日总结）——旧数据自动迁移 */
    normalize: function () {
      var T = this.data.tasks;
      for (var k in T) {
        for (var i = 0; i < T[k].length; i++) {
          if (typeof T[k][i].cur !== 'boolean') T[k][i].cur = false;
          if (typeof T[k][i].dur !== 'number' || !isFinite(T[k][i].dur)) T[k][i].dur = 0;
          if (typeof T[k][i].est !== 'number' || !isFinite(T[k][i].est)) T[k][i].est = 0;
        }
      }
      if (!this.data.summaries || typeof this.data.summaries !== 'object') this.data.summaries = {};
      if (!this.data.cyclePlans || !Array.isArray(this.data.cyclePlans)) this.data.cyclePlans = [];
      this.normalizeCyclePlans();
    },
    /** 周期计字段补齐 */
    normalizeCyclePlans: function () {
      var P = this.data.cyclePlans;
      for (var i = 0; i < P.length; i++) {
        if (!P[i].completions || typeof P[i].completions !== 'object') P[i].completions = {};
        if (!P[i].flower) P[i].flower = randomFlower().key;
        if (!P[i].createdAt) P[i].createdAt = P[i].startDate || todayStr();
      }
    },
    /** 获取某日处于活跃期的周期计划（startDate <= dateStr <= endDate） */
    activeCyclePlans: function (dateStr) {
      var P = this.data.cyclePlans;
      var result = [];
      for (var i = 0; i < P.length; i++) {
        if (P[i].startDate <= dateStr && P[i].endDate >= dateStr) result.push(P[i]);
      }
      return result;
    },
    /** 获取某日为结束日的周期计划 */
    endingCyclePlans: function (dateStr) {
      var P = this.data.cyclePlans;
      var result = [];
      for (var i = 0; i < P.length; i++) {
        if (P[i].endDate === dateStr) result.push(P[i]);
      }
      return result;
    },
    /** 获取跨某段日期范围的周期计划（用于月历展示） */
    cyclePlansInRange: function (startDateStr, endDateStr) {
      var P = this.data.cyclePlans;
      var result = [];
      for (var i = 0; i < P.length; i++) {
        if (P[i].startDate <= endDateStr && P[i].endDate >= startDateStr) result.push(P[i]);
      }
      return result;
    },
    /** 自动将已过截止日但未勾选的周期计划标记为未完成 */
    autoMarkPastCyclePlans: function () {
      var P = this.data.cyclePlans;
      var today = todayStr();
      var changed = false;
      for (var i = 0; i < P.length; i++) {
        if (P[i].endDate < today && !(P[i].completions && P[i].endDate in P[i].completions)) {
          if (!P[i].completions) P[i].completions = {};
          P[i].completions[P[i].endDate] = false;
          changed = true;
        }
      }
      if (changed) this.save();
    },
    /** v2 迁移：剔除与旧版种子原文完全一致的任务；返回是否有变动 */
    cleanSeed: function () {
      var T = this.data.tasks;
      var changed = false;
      for (var k in T) {
        var kept = [];
        for (var i = 0; i < T[k].length; i++) {
          if (SEED_TEXTS.indexOf(T[k][i].text) >= 0) { changed = true; continue; }
          kept.push(T[k][i]);
        }
        if (kept.length !== T[k].length) {
          if (kept.length) T[k] = kept;
          else delete T[k];
        }
      }
      return changed;
    },
    /** 启动装载（双模式）：浏览器走 localStorage 同步；Tauri 异步读 data.json */
    init: function (done) {
      if (!IS_TAURI) {
        this.load();
        done();
        return;
      }
      tauriInvoke('read_data')
        .then(function (raw) {
          if (raw) {
            var parsed = null;
            try { parsed = JSON.parse(raw); } catch (e) { /* 损坏则重建 */ }
            if (parsed && parsed.tasks && typeof parsed.tasks === 'object') {
              Store.data = parsed;
              Store.normalize();
            }
          }
          if ((Store.data.version | 0) < 2) {
            Store.data.version = 2;
            if (Store.cleanSeed()) Store.save();
          }
          if ((Store.data.version | 0) < 3) {
            Store.data.version = 3;
            if (!Store.data.cyclePlans || !Array.isArray(Store.data.cyclePlans)) Store.data.cyclePlans = [];
            Store.normalizeCyclePlans();
            Store.save();
          }
          done();
        })
        .catch(function () {
          Store.data = { version: 3, tasks: {}, summaries: {}, cyclePlans: [] };
          done();
        });
    }
  };

  /* ═══ 二·五、浮窗公共接口（pet.js 调用） ═══ */
  window.FushengApp = {
    /** 当前任务（cur=true 且未完成；跨日期查找） */
    getCurrent: function () {
      var T = Store.data.tasks;
      for (var k in T) {
        for (var i = 0; i < T[k].length; i++) {
          if (T[k][i].cur && !T[k][i].done) return { date: k, task: T[k][i] };
        }
      }
      return null;
    },
    /** 设某任务为当前（其余全部取消）；返回该任务 */
    setCurrent: function (dateStr, id) {
      var T = Store.data.tasks, target = null;
      for (var k in T) {
        for (var i = 0; i < T[k].length; i++) {
          if (k === dateStr && T[k][i].id === id) { T[k][i].cur = true; target = T[k][i]; }
          else if (T[k][i].cur) T[k][i].cur = false;
        }
      }
      Store.save();
      return target;
    },
    /** 计时：当前任务累加 sec 秒并落盘 */
    tick: function (sec) {
      var c = this.getCurrent();
      if (c) { c.task.dur = (c.task.dur | 0) + sec; Store.save(); }
    },
    /** 结束：当前任务标记完成并退出当前；返回是否执行 */
    finishCurrent: function () {
      var c = this.getCurrent();
      if (!c) return false;
      c.task.done = true;
      c.task.cur = false;
      Store.save();
      return true;
    },
    /** 今日视图重绘（浮窗结束任务后同步勾选态） */
    rerenderDay: function () { renderDay(todayStr()); },
    /** 收合浮层（浮窗收合软件页面时，先清理抽屉/旧账本等） */
    closeOverlays: function () {
      closeDrawer();
      if (state.monthSelected) closeMonthScroll();
    },
    /** 某日工时合计（秒） */
    workOf: function (dateStr) { return dayWorkSec(dateStr); },
    /** 今日工时合计（秒）——浮窗实时刷新页头总工时 */
    todayWork: function () { return dayWorkSec(todayStr()); }
  };

  /** 当前任务变化同步浮窗（Tauri：经 Rust 事件跨窗口；网页预览走 DOM 事件）。
      handover=true：点「今务」交棒——主窗收起、浮窗现身并开始计时
      （任务对象直接传给 Rust，不读 data.json——主窗保存是异步读-改-写，
      读文件会与落盘抢时序）；handover=false：完成/删除当前任务，
      仅同步浮窗停表归位（不开关窗口）。 */
  function syncWidgetCurrent(handover, dateStr, task) {
    if (IS_TAURI) {
      if (handover) {
        tauriInvoke('handover_current', { date: dateStr || '', task: task || null }).catch(function () { /* 静默 */ });
      } else {
        tauriInvoke('notify_widget_current').catch(function () { /* 静默 */ });
      }
    }
    document.dispatchEvent(new CustomEvent('fusheng-current'));   /* 网页预览模式（Tauri 主窗内的哑浮窗已忽略） */
  }

  /* ═══ 三、状态 ═══ */
  var state = {
    view: 'day',          /* day / week / month */
    offset: 0,            /* 昨日 -1 / 今日 0 / 明日 +1 */
    monthAnchor: null,    /* 月视图锚点（当月 1 号） */
    weekSelected: null,   /* 周视图当前下钻的日期 */
    monthSelected: null,  /* 月视图侧卷轴打开的日期 */
    weekPoemIdx: -1,      /* 屏风当前展示的诗（避免连续两次同诗） */
    trend: {               /* 走势图选择：范围/横轴/纵轴 */
      comp: { range: 90, x: 'day', y: 'pct' },
      work: { range: 90, x: 'day', y: 'min' }
    }
  };

  /* ═══ 四、模板 ═══ */
  var BRUSH_PATH = 'M3,7 C9,4.6 30,3.4 52,4 C74,4.6 93,4 96.6,8 C97.8,26 98,54 97.2,82 C96.7,92 95,95.4 86,96 C62,95.2 30,96 8,95.2 C4.4,94.8 2.4,93 3.2,86 C3.8,60 2.6,32 3,7 Z';
  var CHECK_SVG = '<svg class="check-svg" viewBox="0 0 34 34">' +
    '<path class="check-ring-b" fill="none" d="M15.5,6.5 C19.5,5.9 25,7.4 27,11.2 C29.2,15.4 28.6,20.9 25.5,24.8 C22.3,28.8 17,29.7 12.7,27.9"/>' +
    '<path class="check-ring-a" fill="none" d="M16.5,5 C20.5,4.3 26.5,6 28.6,10.2 C30.8,14.7 30.1,20.4 26.8,24.6 C23.3,28.9 17.6,29.9 12.9,27.8 C8.1,25.7 5.2,20.9 5.3,16 C5.4,11.2 8.5,6.9 13.3,5.8 C14.7,5.4 15.8,5.1 16.9,5.4"/>' +
    '<g class="check-dot" filter="url(#fInkRough)">' +
    '<circle cx="16.8" cy="16.2" r="8.6" fill="url(#gInkDot)"/>' +
    '<circle cx="20.8" cy="13.6" r="1.6" fill="#b23c2c" opacity="0.75"/>' +
    '<circle cx="11.8" cy="20.4" r="1.1" fill="#b23c2c" opacity="0.6"/>' +
    '<circle cx="22.4" cy="19.8" r="0.9" fill="#b23c2c" opacity="0.5"/></g></svg>';

  /** 毛笔描边画框 */
  function brushFrameHTML() {
    return '<svg class="brush-frame" preserveAspectRatio="none" viewBox="0 0 100 100">' +
      '<path class="bf-ghost" vector-effect="non-scaling-stroke" d="' + BRUSH_PATH + '"/>' +
      '<path class="bf-main" vector-effect="non-scaling-stroke" d="' + BRUSH_PATH + '"/></svg>';
  }
  /** 花签印章 */
  function flowerSealHTML(f) {
    return '<div class="flower-seal" data-flower="' + f.key + '" title="' + f.name + ' · ' + f.verse + '">' +
      '<svg class="seal-svg" viewBox="0 0 46 46">' +
      '<g filter="url(#fSealRough)"><rect x="4" y="4" width="38" height="38" rx="3" fill="url(#gSeal)"/></g>' +
      '<text x="23" y="29.5" text-anchor="middle" fill="#f8f1df" font-size="22">' + f.char + '</text></svg>' +
      '<span class="seal-verse">' + f.verse + '</span></div>';
  }
  /* ═══ 五、DOM 引用 ═══ */
  var $ = function (id) { return document.getElementById(id); };
  var stage = $('stage');
  var taskList = $('task-list');
  var emptyHint = $('empty-hint');
  var addBtn = $('add-task');
  var ringProgress = $('ring-progress');
  var doneCount = $('done-count');
  var totalCount = $('total-count');
  var doneText = $('done-text');
  var todoText = $('todo-text');
  var dayDate = $('day-date');
  var dayCaption = $('day-caption');
  var shuttleLabel = $('shuttle-label');
  var weekScreen = $('week-screen');
  var weekCaption = $('week-caption');
  var weekDetail = $('week-detail');
  var monthCaption = $('month-caption');
  var monthCalendar = $('month-calendar');
  var monthScroll = $('month-scroll');
  var msTitle = $('ms-title');
  var msList = $('ms-list');
  var msEmpty = $('ms-empty');
  var msSummary = $('ms-summary');
  var drawer = $('scroll-drawer');
  var drawerMask = $('drawer-mask');
  var tomorrowList = $('tomorrow-list');
  var tomorrowEmpty = $('tomorrow-empty');
  var tomorrowInput = $('tomorrow-input');
  var dayWorkTotalVal = $('day-work-total-val');
  var msWorkEl = $('ms-work');
  var daySummary = $('day-summary-text');
  var daySummarySave = $('day-summary-save');
  var cycleList = $('cycle-list');
  var cycleEmpty = $('cycle-empty');
  var addCycleBtn = $('add-cycle');

  var RING_C = 326.7;   /* 进度环周长 2π×52 */

  /* ═══ 六、日视图 ═══ */
  /** 当前主舞台展示的日期（含昨日/明日预览偏移） */
  function activeDay() { return fmtDate(addDays(parseDate(todayStr()), state.offset)); }
  /** 找任务 */
  function findTask(items, id) {
    for (var i = 0; i < items.length; i++) if (items[i].id === id) return items[i];
    return null;
  }

  /** 渲染 dateStr 的花签清单与页头 */
  function renderDay(dateStr) {
    var d = parseDate(dateStr);
    dayDate.textContent = (d.getMonth() + 1) + '月' + d.getDate() + '日';
    dayCaption.textContent = ganzhiYear(d.getFullYear()) + '年 · 宜读书听雨';
    var items = Store.day(dateStr);
    taskList.innerHTML = '';
    /* 重绘即恢复「添花签」按钮：若上次点开输入行后未提交/未取消就切了页，
       输入行随清单被清掉，按钮若不复位将永久消失 */
    addBtn.hidden = false;
    items.forEach(function (t, i) {
      var li = document.createElement('li');
      li.className = 'task-item' + (t.done ? ' is-done' : '');
      li.dataset.id = t.id;
      li.style.animationDelay = Math.min(i * 0.06, 0.6) + 's';
      /* 预计时间与实际时间对比 */
      var durHtml = '';
      if (t.est > 0) {
        var estStr = '预计 ' + fmtDurMin(t.est);
        if (t.dur > 0) {
          var diff = t.dur - t.est;
          var diffStr = '';
          if (Math.abs(diff) < 60) diffStr = ' · 恰如所料';
          else if (diff > 0) diffStr = ' · 多花 ' + fmtDurMin(Math.abs(diff));
          else diffStr = ' · 省下 ' + fmtDurMin(Math.abs(diff));
          var diffCls = Math.abs(diff) < 60 ? 'est-ok' : (diff > 0 ? 'est-over' : 'est-under');
          durHtml = '<p class="task-dur">' + estStr + ' · 已计 ' + fmtDurMin(t.dur) + '<i class="' + diffCls + '">' + diffStr + '</i></p>';
        } else {
          durHtml = '<p class="task-dur">' + estStr + '</p>';
        }
      } else if (t.dur > 0) {
        durHtml = '<p class="task-dur">已计 ' + fmtDurMin(t.dur) + '</p>';
      }
      li.innerHTML = brushFrameHTML() +
        '<button class="check" aria-label="标记完成">' + CHECK_SVG + '</button>' +
        '<div class="task-body"><p class="task-text">' + esc(t.text) + '</p>' +
        durHtml + '</div>' +
        '<div class="task-actions">' +
        '<button class="mini-btn" data-act="edit" title="修改">改</button>' +
        '<button class="mini-btn" data-act="del" title="删除">删</button></div>' +
        (dateStr === todayStr()
          ? '<button class="cur-btn' + (t.cur ? ' is-cur' : '') + '" data-act="cur" title="设为当前任务，浮窗将显示并计时">今务</button>'
          : '') +
        (dateStr === todayStr() && !t.done
          ? '<button class="move-tomorrow-btn" data-act="movetomorrow" title="今日未完，移至明日">移明</button>'
          : '') +
        flowerSealHTML(flowerByKey(t.flower));
      li.querySelector('.check').addEventListener('click', function () { toggleTask(dateStr, t.id); });
      if (dateStr === todayStr()) {
        li.querySelector('[data-act="cur"]').addEventListener('click', function () {
          FushengApp.setCurrent(dateStr, t.id);
          renderDay(dateStr);
          syncWidgetCurrent(true, dateStr, t);   /* 交棒浮窗：主窗收起、浮窗现身开始计时（直传任务对象防时序竞态） */
        });
        var moveBtn = li.querySelector('[data-act="movetomorrow"]');
        if (moveBtn) {
          moveBtn.addEventListener('click', function () { moveToTomorrow(dateStr, t.id); });
        }
      }
      li.querySelector('[data-act="edit"]').addEventListener('click', function () { editTask(li, dateStr, t.id); });
      li.querySelector('[data-act="del"]').addEventListener('click', function () { deleteTask(dateStr, t.id); });
      taskList.appendChild(li);
    });
    emptyHint.hidden = items.length > 0;
    updateProgress(dateStr);
    /* 加载今日总结 */
    var summaryText = Store.summary(dateStr);
    daySummary.value = summaryText;
    daySummarySave.hidden = (summaryText === '' && dateStr !== todayStr());
    /* 非今日的总结只读 */
    if (dateStr !== todayStr()) {
      daySummary.readOnly = true;
      daySummarySave.hidden = true;
      daySummary.classList.add('is-readonly');
    } else {
      daySummary.readOnly = false;
      daySummary.classList.remove('is-readonly');
    }
    renderDayCyclePlans(dateStr);
  }

  /** 水墨进度环与计数联动 */
  function updateProgress(dateStr) {
    var items = Store.day(dateStr);
    var total = items.length;
    var done = items.filter(function (t) { return t.done; }).length;
    ringProgress.style.strokeDashoffset = String(RING_C * (1 - (total ? done / total : 0)));
    doneCount.textContent = String(done);
    totalCount.textContent = String(total);
    doneText.textContent = String(done);
    todoText.textContent = String(total - done);
    /* 今日总工时（浮窗计时中由 pet.js 实时刷新） */
    dayWorkTotalVal.textContent = fmtDurH(dayWorkSec(dateStr));
  }

  /** 勾选/取消（原地更新，不重播入场动画） */
  function toggleTask(dateStr, id) {
    var items = Store.day(dateStr);
    var t = findTask(items, id);
    if (!t) return;
    t.done = !t.done;
    /* 完成即退出「当前」，浮窗同步归位 */
    if (t.done && t.cur) {
      t.cur = false;
      syncWidgetCurrent(false);
    }
    Store.save();
    var li = taskList.querySelector('.task-item[data-id="' + id + '"]');
    if (li) li.classList.toggle('is-done', t.done);
    updateProgress(dateStr);
    /* 高光时刻：仅「今天」全部完成时触发西湖骤雨 */
    if (t.done && dateStr === todayStr() && items.length > 0 &&
        items.every(function (x) { return x.done; })) {
      if (window.FushengFX && typeof FushengFX.celebrate === 'function') {
        FushengFX.celebrate();
      }
    }
  }

  /** 修改任务文字 */
  function editTask(li, dateStr, id) {
    var items = Store.day(dateStr);
    var t = findTask(items, id);
    if (!t) return;
    var body = li.querySelector('.task-body');
    var old = body.innerHTML;
    var curEstMin = t.est > 0 ? Math.round(t.est / 60) : '';
    body.innerHTML = '<input class="task-input" maxlength="120" value="' + esc(t.text) + '" />' +
      '<input class="est-input" type="number" min="0" max="999" placeholder="预计分" value="' + curEstMin + '" title="预计耗时（分钟），留空不设" />';
    var input = body.querySelector('.task-input');
    var estInput = body.querySelector('.est-input');
    var done = false;
    /** 提交修改 */
    function commit() {
      if (done) return;
      done = true;
      var v = input.value.trim();
      var estMin = parseInt(estInput.value, 10);
      var estSec = (estMin > 0 && isFinite(estMin)) ? estMin * 60 : 0;
      if (v && (v !== t.text || estSec !== t.est)) {
        t.text = v;
        t.est = estSec;
        Store.save();
        renderDay(dateStr);
      } else {
        body.innerHTML = old;
      }
    }
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') commit();
      else if (e.key === 'Escape') { done = true; body.innerHTML = old; }
    });
    estInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') commit();
      else if (e.key === 'Escape') { done = true; body.innerHTML = old; }
    });
    input.addEventListener('blur', commit);
    input.focus();
    input.select();
  }

  /** 删除任务 */
  function deleteTask(dateStr, id) {
    var items = Store.day(dateStr);
    var idx = -1;
    for (var i = 0; i < items.length; i++) if (items[i].id === id) { idx = i; break; }
    if (idx < 0) return;
    var removed = items[idx];
    items.splice(idx, 1);
    if (removed.cur) syncWidgetCurrent(false);
    Store.save();
    renderDay(dateStr);
  }

  /** 移至明日：今日未完的任务移到明天计划中 */
  function moveToTomorrow(dateStr, id) {
    var items = Store.day(dateStr);
    var idx = -1;
    for (var i = 0; i < items.length; i++) if (items[i].id === id) { idx = i; break; }
    if (idx < 0) return;
    var removed = items[idx];
    /* 移到明天时保留未完成状态，但清除当前任务标记 */
    removed.cur = false;
    items.splice(idx, 1);
    var tomorrow = fmtDate(addDays(new Date(), 1));
    Store.day(tomorrow).push(removed);
    if (removed.cur) syncWidgetCurrent(false);
    Store.save();
    renderDay(dateStr);
  }

  /** 添花签：按钮变输入行（含预计时间） */
  function openAddRow() {
    if (addBtn.hidden) return;
    addBtn.hidden = true;
    emptyHint.hidden = true;
    var li = document.createElement('li');
    li.className = 'add-row';
    li.innerHTML = '<input class="task-input" maxlength="120" placeholder="写下一件今天要做的事…" />' +
      '<input class="est-input" type="number" min="0" max="999" placeholder="预计分" title="预计耗时（分钟），留空不设" />' +
      '<button class="mini-ok">存</button><button class="mini-no">弃</button>';
    var input = li.querySelector('.task-input');
    var estInput = li.querySelector('.est-input');
    var done = false;
    /** 收尾：提交或放弃 */
    function finish(commit) {
      if (done) return;
      done = true;
      li.remove();
      addBtn.hidden = false;
      var v = input.value.trim();
      if (commit && v) {
        var estMin = parseInt(estInput.value, 10);
        var estSec = (estMin > 0 && isFinite(estMin)) ? estMin * 60 : 0;
        Store.day(activeDay()).push({ id: uid(), text: v, done: false, flower: randomFlower().key, est: estSec });
        Store.save();
        renderDay(activeDay());
      } else {
        emptyHint.hidden = Store.day(activeDay()).length > 0;
      }
    }
    li.querySelector('.mini-ok').addEventListener('click', function () { finish(true); });
    li.querySelector('.mini-no').addEventListener('click', function () { finish(false); });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') finish(true);
      else if (e.key === 'Escape') finish(false);
    });
    estInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') finish(true);
      else if (e.key === 'Escape') finish(false);
    });
    taskList.appendChild(li);
    input.focus();
    input.select();
  }

  /* ═══ 七、昨日 / 明日预览 ═══ */
  function updateShuttle() {
    shuttleLabel.textContent = state.offset === -1 ? '昨 日' : (state.offset === 1 ? '明 日' : '今 日');
  }
  function setOffset(n) {
    state.offset = Math.max(-1, Math.min(1, n));
    updateShuttle();
    renderDay(activeDay());
  }

  /* ═══ 八、周视图：七日屏风 ═══ */
  /* 七折屏风诗库：每首拆成七段，自右向左排布（右起第一句） */
  var SCREEN_POEMS = [
    { title: '饮湖上初晴后雨', parts: ['水光潋滟', '晴方好', '山色空蒙', '雨亦奇', '欲把西湖', '比西子', '淡妆浓抹总相宜'] },
    { title: '晓出净慈寺', parts: ['毕竟西湖', '六月中', '风光不与', '四时同', '接天莲叶', '无穷碧', '映日荷花别样红'] },
    { title: '钱塘湖春行', parts: ['孤山寺北', '贾亭西', '水面初平', '云脚低', '几处早莺', '争暖树', '谁家新燕啄春泥'] },
    { title: '题临安邸', parts: ['山外青山', '楼外楼', '西湖歌舞', '几时休', '暖风熏得', '游人醉', '直把杭州作汴州'] },
    { title: '葬花吟', parts: ['花谢花飞', '花满天', '红消香断', '有谁怜', '游丝软系', '飘春榭', '落絮轻沾扑绣帘'] },
    { title: '白蛇·浮生', parts: ['断桥残雪', '立千年', '雷峰塔下', '锁情缘', '西湖水干', '伞不落', '人间几度又炊烟'] },
    { title: '望湖楼醉书', parts: ['黑云翻墨', '未遮山', '白雨跳珠', '乱入船', '卷地风来', '忽吹散', '望湖楼下水如天'] },
    { title: '枫桥夜泊', parts: ['月落乌啼', '霜满天', '江枫渔火', '对愁眠', '姑苏城外', '寒山寺', '夜半钟声到客船'] },
    { title: '泊船瓜洲', parts: ['京口瓜洲', '一水间', '钟山只隔', '数重山', '春风又绿', '江南岸', '明月何时照我还'] },
    { title: '早春呈水部张十八员外', parts: ['天街小雨', '润如酥', '草色遥看', '近却无', '最是一年', '春好处', '绝胜烟柳满皇都'] },
    { title: '春题湖上', parts: ['湖上春来', '似画图', '乱峰围绕', '水平铺', '松排山面', '千重翠', '月点波心一颗珠'] },
    { title: '山行', parts: ['远上寒山', '石径斜', '白云生处', '有人家', '停车坐爱', '枫林晚', '霜叶红于二月花'] },
    { title: '乌衣巷', parts: ['朱雀桥边', '野草花', '乌衣巷口', '夕阳斜', '旧时王谢', '堂前燕', '飞入寻常百姓家'] },
    { title: '咏柳', parts: ['碧玉妆成', '一树高', '万条垂下', '绿丝绦', '不知细叶', '谁裁出', '二月春风似剪刀'] },
    { title: '清明', parts: ['清明时节', '雨纷纷', '路上行人', '欲断魂', '借问酒家', '何处有', '牧童遥指杏花村'] },
    { title: '忆江南', parts: ['江南好', '风景旧曾谙', '日出江花', '红胜火', '春来江水', '绿如蓝', '能不忆江南'] },
    { title: '白蛇·缘起', parts: ['缘起千年', '共一伞', '前世今生', '再续缘', '断桥未断', '情难断', '西湖烟雨又一年'] },
    { title: '白蛇·浮生·婚约', parts: ['赤绳早系', '白首永偕', '纵然浮生如梦', '年华如露', '此情海枯石烂', '谨订此约', '铭记不忘永不后悔'] },
    { title: '越剧·白蛇传', parts: ['西湖山水', '还依旧', '憔悴难对', '满眼秋', '山边枫叶', '红似染', '不堪回首忆旧游'] },
    { title: '好了歌', parts: ['世人都晓', '神仙好', '惟有功名', '忘不了', '古今将相', '在何方', '荒冢一堆草没了'] },
    { title: '秋窗风雨夕', parts: ['秋花惨淡', '秋草黄', '耿耿秋灯', '秋夜长', '已觉秋窗', '秋不尽', '那堪风雨助凄凉'] },
    { title: '白蛇·缘起·何须问', parts: ['何须问', '浮生情', '原知浮生', '是梦中', '何须问', '浮生情', '只此浮生是梦中'] },
    { title: '渡情', parts: ['西湖美景', '三月天', '春雨如酒', '柳如烟', '有缘千里', '来相会', '无缘对面手难牵'] },
    { title: '红豆词', parts: ['滴不尽', '相思血泪', '抛红豆', '开不完', '春柳春花', '满画楼', '睡不稳纱窗风雨黄昏后'] },
    { title: '咏白海棠', parts: ['半卷湘帘', '半掩门', '碾冰为土', '玉为盆', '偷来梨蕊', '三分白', '借得梅花一缕魂'] },
    { title: '葬花吟·后', parts: ['试看春残', '花渐落', '便是红颜', '老死时', '一朝春尽', '红颜老', '花落人亡两不知'] },
    { title: '春江花月夜', parts: ['春江潮水', '连海平', '海上明月', '共潮生', '滟滟随波', '千万里', '何处春江无月明'] },
    { title: '锦瑟', parts: ['锦瑟无端', '五十弦', '一弦一柱', '思华年', '庄生晓梦', '迷蝴蝶', '望帝春心托杜鹃'] },
    { title: '长恨歌·尾', parts: ['在天愿作', '比翼鸟', '在地愿为', '连理枝', '天长地久', '有时尽', '此恨绵绵无绝期'] },
    { title: '鹊桥仙', parts: ['纤云弄巧', '飞星传恨', '银汉迢迢', '暗度', '金风玉露', '一相逢', '便胜却人间无数'] },
    { title: '石上偈', parts: ['无材可去', '补苍天', '枉入红尘', '若许年', '此系身前', '身后事', '倩谁记去作奇传'] }
  ];
  /* 七折各自的景画（固定位置，与诗无关） */
  var SCREEN_ICONS = [
    { title: '断桥残雪', icon: 'sight-bridge' },
    { title: '雷峰夕照', icon: 'sight-pagoda' },
    { title: '柳浪闻莺', icon: 'sight-willow' },
    { title: '曲院风荷', icon: 'sight-lotus' },
    { title: '平湖秋月', icon: 'sight-moon' },
    { title: '三潭印月', icon: 'sight-pagodas' },
    { title: '苏堤春晓', icon: 'sight-boat' }
  ];
  function renderWeek() {
    var end = parseDate(todayStr());
    var start = addDays(end, -6);
    var todayS = todayStr();
    /* 本周工作时长统计（屏风页头） */
    var weekWorkSec = 0;
    for (var wd = 0; wd < 7; wd++) weekWorkSec += dayWorkSec(fmtDate(addDays(start, wd)));
    /* 每次打开屏风换一首诗（不与上次重复） */
    var poemIdx;
    do {
      poemIdx = Math.floor(Math.random() * SCREEN_POEMS.length);
    } while (poemIdx === state.weekPoemIdx && SCREEN_POEMS.length > 1);
    state.weekPoemIdx = poemIdx;
    var poem = SCREEN_POEMS[poemIdx];
    weekCaption.textContent = (start.getMonth() + 1) + '月' + start.getDate() + '日 — ' +
      (end.getMonth() + 1) + '月' + end.getDate() + '日 · ' +
      ganzhiYear(end.getFullYear()) + '年 · 《' + poem.title + '》' +
      ' · 本周寸阴 ' + fmtDurH(weekWorkSec);
    /* 清掉旧面板，保留折缝暗纹层 */
    Array.prototype.forEach.call(weekScreen.querySelectorAll('.fold-panel'), function (el) { el.remove(); });
    for (var i = 0; i < 7; i++) {
      var d = addDays(start, i);
      var ds = fmtDate(d);
      var items = Store.data.tasks[ds] || [];
      var doneN = items.filter(function (t) { return t.done; }).length;
      var dotCls = items.length === 0 ? 'none' : (doneN === items.length ? 'full' : 'part');
      var p = document.createElement('div');
      p.className = 'fold-panel' + (ds === todayS ? ' is-today' : '') + (state.weekSelected === ds ? ' is-selected' : '');
      p.dataset.date = ds;
      /* 每折独立 3D 折角：18° → 0° → -18°，七折扇面展开 */
      var ANG = [18, 12, 6, 0, -6, -12, -18];
      p.style.setProperty('--fold-ang', ANG[i] + 'deg');
      var sight = SCREEN_ICONS[i];
      /* 诗句自右向左读：最右折（今天）为第一段 */
      var verse = poem.parts[6 - i];
      var workSec = dayWorkSec(ds);
      p.innerHTML = '<span class="fold-week">' + WEEK_NAMES[d.getDay()] + '</span>' +
        '<span class="fold-date">' + (d.getMonth() + 1) + '·' + d.getDate() + '</span>' +
        '<span class="ink-dot ' + dotCls + '"></span>' +
        '<span class="fold-count">' + items.length + ' 件事</span>' +
        (workSec > 0 ? '<span class="fold-work">寸阴 ' + fmtDurH(workSec) + '</span>' : '') +
        '<svg class="fold-pic" title="' + sight.title + '"><use href="#ico-' + sight.icon + '"/></svg>' +
        '<span class="fold-verse">' + verse + '</span>' +
        (ds === todayS ? '<span class="fold-today-seal">今</span>' : '');
      /* 用 this.dataset.date 取当日日期，避免 var 循环闭包共享变量 */
      p.addEventListener('click', function () { toggleWeekDetail(this.dataset.date); });
      weekScreen.appendChild(p);
    }
    /* 下钻日期若已不在本周，收起卷轴 */
    if (state.weekSelected && !weekScreen.querySelector('.fold-panel[data-date="' + state.weekSelected + '"]')) {
      state.weekSelected = null;
      weekDetail.classList.remove('is-open');
    } else if (state.weekSelected) {
      renderWeekDetail(state.weekSelected);
    }
  }

  /** 点击某天：展开/收起该日手写卷轴（上滑浮层） */
  function toggleWeekDetail(ds) {
    if (state.weekSelected === ds) {
      state.weekSelected = null;
      weekDetail.classList.remove('is-open');
    } else {
      state.weekSelected = ds;
      renderWeekDetail(ds);
    }
    Array.prototype.forEach.call(weekScreen.querySelectorAll('.fold-panel'), function (el) {
      el.classList.toggle('is-selected', el.dataset.date === state.weekSelected);
    });
  }

  /** 下钻竹简册：第一片为日期，其后每片一个计划，竖排文字、自右向左读。
      拉出动画（Web Animations）：新竹片自右侧捆边滑出，
      既有竹片整组左移一格——1 → 1左滑+2出 → 12左滑+3出 → … */
  function renderWeekDetail(ds) {
    var items = Store.data.tasks[ds] || [];
    var d = parseDate(ds);
    var todayS = todayStr();
    var total = items.length + 1;            /* 片数（含日期片） */
    var dayWorkTotal = dayWorkSec(ds);       /* 当日工时（日期片上显示） */
    var html = '<div class="slips">';
    /* 第一片：日期（竖排 + 当日工时 + 今日朱印） */
    html += '<div class="bamboo-slip is-date">' +
      '<span class="slip-text">' + (d.getMonth() + 1) + '月' + d.getDate() + '日 · ' + WEEK_NAMES[d.getDay()] + '</span>' +
      (dayWorkTotal > 0 ? '<span class="slip-dur">寸阴' + fmtDurH(dayWorkTotal) + '</span>' : '') +
      (ds === todayS ? '<span class="slip-seal">今</span>' : '') +
      '</div>';
    /* 每片一个计划 */
    if (!items.length) {
      html += '<div class="bamboo-slip"><span class="slip-text slip-empty">这日无事，且听风吟</span></div>';
    } else {
      items.forEach(function (t) {
        html += '<div class="bamboo-slip' + (t.done ? ' is-done' : '') + (t.cur ? ' is-cur' : '') + '">' +
          '<span class="slip-text">' + esc(t.text) + '</span>' +
          (t.cur ? '<span class="slip-seal">今</span>' : '') +
          (t.est > 0 ? '<span class="slip-dur">预计' + fmtDurMin(t.est) + '</span>' : '') +
          (t.dur > 0 ? '<span class="slip-dur">计' + fmtDurMin(t.dur) + '</span>' : '') +
          (t.done ? '<span class="slip-mark"></span>' : '') +
          '</div>';
      });
    }
    /* 小结竹片 */
    var summary = Store.summary(ds);
    if (summary) {
      html += '<div class="bamboo-slip is-summary"><span class="slip-text">' + esc(summary) + '</span></div>';
    }
    html += '</div>';
    weekDetail.innerHTML = html;
    weekDetail.classList.add('is-open');
    /* 拉出编排：DOM 顺序 = 最终自右向左的阅读顺序（日期最右）；
       出场顺序相反——最左的竹片先出，日期片最后出（落在最右） */
    var slipEls = Array.prototype.slice.call(weekDetail.querySelectorAll('.bamboo-slip'));
    var STEP = 300;                          /* 每拉出一片的节奏 */
    var EASE = 'cubic-bezier(0.22, 0.9, 0.3, 1)';
    slipEls.forEach(function (el, idx) {
      var seg = 1 / (idx + 1);               /* 每格占自身时长的比例 */
      var kf = [];
      /* 等待：整组左滑腾出位置前保持隐形（scaleX≈0） */
      kf.push({ transform: 'translateX(' + (idx * 51) + 'px) scaleX(0.001)', offset: 0 });
      kf.push({ transform: 'translateX(' + (idx * 51) + 'px) scaleX(0.001)', offset: 0.22 * seg, easing: EASE });
      /* 位置腾出后：从左到右慢慢现形（以左缘为轴展开） */
      kf.push({ transform: 'translateX(' + (idx * 51) + 'px) scaleX(1)', offset: 0.72 * seg });
      /* 随后每格：停顿 76%，与新竹片出场同步平滑左滑一格 */
      for (var m = idx; m >= 1; m--) {
        var t0 = (idx - m + 1) * seg;
        if (m !== idx) {
          kf.push({ transform: 'translateX(' + (m * 51) + 'px) scaleX(1)', offset: t0 });
        }
        kf.push({ transform: 'translateX(' + (m * 51) + 'px) scaleX(1)', offset: t0 + 0.76 * seg, easing: EASE });
        kf.push({ transform: 'translateX(' + ((m - 1) * 51) + 'px) scaleX(1)', offset: t0 + seg });
      }
      el.style.transformOrigin = 'left center';
      el.animate(kf, {
        duration: (idx + 1) * STEP,
        delay: (total - 1 - idx) * STEP,
        fill: 'both'                        /* 延迟期间也保持首帧：隐形，不提前全露 */
      });
    });
  }

  /* ═══ 九、月视图：国风日历 ═══ */
  /* 二十四节气通用算法（1900–2100 有效）：以 1900-01-06 02:05 小寒为基准的分钟偏移表，
     加回归年递推，任意年份可用（经典寿星简化式，误差 ±1 分钟） */
  var TERM_NAMES = ['小寒', '大寒', '立春', '雨水', '惊蛰', '春分', '清明', '谷雨',
    '立夏', '小满', '芒种', '夏至', '小暑', '大暑', '立秋', '处暑',
    '白露', '秋分', '寒露', '霜降', '立冬', '小雪', '大雪', '冬至'];
  var TERM_OFFSET_MIN = [0, 21208, 42467, 63836, 85337, 107014, 128867, 150921,
    173149, 195551, 218072, 240693, 263343, 285989, 308563, 331033,
    353350, 375494, 397447, 419210, 440795, 462224, 483532, 504758];
  var TERM_BASE_MS = new Date(1900, 0, 6, 2, 5).getTime();
  /** 某年全部节气：返回 { 'YYYY-MM-DD': '节气名', ... } */
  function solarTermsOf(y) {
    var map = {};
    for (var i = 0; i < 24; i++) {
      var t = new Date(TERM_BASE_MS + TERM_OFFSET_MIN[i] * 60000 + (y - 1900) * 31556925974.7);
      map[fmtDate(t)] = TERM_NAMES[i];
    }
    return map;
  }
  function renderMonth() {
    var a = state.monthAnchor;
    var y = a.getFullYear(), m = a.getMonth();
    /* 页头注明当月节气（通用算法，任意年份可用） */
    var termMap = solarTermsOf(y);
    var monthKey = y + '-' + pad2(m + 1);
    var monthTerms = [];
    for (var tk in termMap) {
      if (tk.slice(0, 7) === monthKey) monthTerms.push(termMap[tk]);
    }
    /* 本月工作时长统计（页头） */
    var monthWorkSec = 0;
    for (var wd2 = 1; wd2 <= new Date(y, m + 1, 0).getDate(); wd2++) monthWorkSec += dayWorkSec(fmtDate(new Date(y, m, wd2)));
    monthCaption.textContent = ganzhiYear(y) + '年 · ' + (m + 1) + '月' +
      (monthTerms.length ? ' · ' + monthTerms.join(' · ') : '') +
      ' · 本月寸阴 ' + fmtDurH(monthWorkSec);
    monthCalendar.innerHTML = '';
    ['日', '一', '二', '三', '四', '五', '六'].forEach(function (n) {
      var c = document.createElement('div');
      c.className = 'cal-cell cal-head' + (n === '日' || n === '六' ? ' is-weekend' : '');
      c.textContent = n;
      monthCalendar.appendChild(c);
    });
    var lead = new Date(y, m, 1).getDay();       /* 首格前补的上月天数 */
    var daysInMonth = new Date(y, m + 1, 0).getDate();
    var todayS = todayStr();
    /* 收集本月涉及的周期计划 */
    var monthStart = fmtDate(new Date(y, m, 1));
    var monthEnd = fmtDate(new Date(y, m + 1, 0));
    var monthCycles = Store.cyclePlansInRange(monthStart, monthEnd);
    var cycleColors = ['#c95c74', '#5b7a96', '#5f8763', '#b98a3e', '#8e6db0', '#c13f2f'];
    for (var i = 0; i < 42; i++) {
      var day = i - lead + 1;
      var cd = new Date(y, m, day);
      var ds = fmtDate(cd);
      var ghost = day < 1 || day > daysInMonth;
      var items = Store.data.tasks[ds] || [];
      var doneN = items.filter(function (t) { return t.done; }).length;
      var dot = items.length === 0 ? '' : (doneN === items.length ? 'full' : 'part');
      var term = termMap[ds] || '';
      var c = document.createElement('div');
      c.className = 'cal-cell day-cell' + (ghost ? ' is-ghost' : '') +
        (ds === todayS ? ' is-today' : '') + (term ? ' is-term' : '');
      c.dataset.date = ds;
      var workSec2 = ghost ? 0 : dayWorkSec(ds);
      /* 周期计划指示器 */
      var cycleHtml = '';
      if (!ghost && monthCycles.length > 0) {
        for (var ci = 0; ci < monthCycles.length; ci++) {
          var cp = monthCycles[ci];
          if (ds >= cp.startDate && ds <= cp.endDate) {
            var colorIdx = ci % cycleColors.length;
            var isStart = ds === cp.startDate;
            var isEnd = ds === cp.endDate;
            var cls = 'cal-cp-dot';
            if (isStart && isEnd) cls += ' cal-cp-both';
            else if (isStart) cls += ' cal-cp-start';
            else if (isEnd) cls += ' cal-cp-end';
            cycleHtml += '<span class="' + cls + '" style="background:' + cycleColors[colorIdx] + '" title="' + esc(cp.text) + '"></span>';
          }
        }
      }
      c.innerHTML = '<span class="cell-num">' + cd.getDate() + '</span>' +
        (term ? '<span class="cal-term-seal" title="' + term + '">' + term + '</span>' : '') +
        (ghost ? '' : (dot ? '<span class="ink-dot ' + dot + '"></span>' : '')) +
        (workSec2 > 0 ? '<span class="cal-work">' + fmtDurH(workSec2) + '</span>' : '') +
        (ds === todayS ? '<span class="cal-today-seal">今</span>' : '') +
        cycleHtml;
      /* 用 this.dataset.date 取当日日期，避免 var 循环闭包共享变量 */
      c.addEventListener('click', function () { openMonthScroll(this.dataset.date); });
      monthCalendar.appendChild(c);
    }
    /* 周期计划图例 */
    var calLegend = $('cal-cycle-legend');
    if (calLegend) {
      var legendHtml = '';
      for (var li = 0; li < monthCycles.length; li++) {
        var lcp = monthCycles[li];
        legendHtml += '<span class="cal-legend-item" style="color:' + cycleColors[li % cycleColors.length] + '">' +
          '● ' + esc(lcp.text) + '（' + lcp.startDate.slice(5) + '—' + lcp.endDate.slice(5) + '）</span>';
      }
      calLegend.innerHTML = legendHtml;
      calLegend.hidden = monthCycles.length === 0;
    }
    monthScroll.classList.remove('is-open');
    state.monthSelected = null;
  }

  /** 收起月侧卷轴 */
  function closeMonthScroll() {
    monthScroll.classList.remove('is-open');
    state.monthSelected = null;
    Array.prototype.forEach.call(monthCalendar.querySelectorAll('.day-cell'), function (el) {
      el.classList.remove('is-selected');
    });
  }

  /** 右侧纵向卷轴：该日全部任务原文 + 状态（同一天再点即收起） */
  function openMonthScroll(ds) {
    if (state.monthSelected === ds) {
      closeMonthScroll();
      return;
    }
    var items = Store.data.tasks[ds] || [];
    var d = parseDate(ds);
    msTitle.textContent = (d.getMonth() + 1) + '月' + d.getDate() + '日 · 旧账本';
    msWorkEl.textContent = '当日寸阴 ' + fmtDurH(dayWorkSec(ds));
    msList.innerHTML = '';
    msEmpty.hidden = items.length > 0;
    items.forEach(function (t) {
      var li = document.createElement('li');
      li.className = 'ms-item' + (t.done ? ' is-done' : '');
      li.innerHTML = '<span class="detail-mark ' + (t.done ? 'done' : 'todo') + '"></span><span>' + esc(t.text) +
        (t.est > 0 ? '<i class="ms-dur">预计 ' + fmtDurMin(t.est) + '</i>' : '') +
        (t.dur > 0 ? '<i class="ms-dur">计 ' + fmtDurMin(t.dur) + '</i>' : '') +
        (t.cur ? '<i class="ms-cur">今务</i>' : '') + '</span>';
      msList.appendChild(li);
    });
    /* 当日小结 */
    var summary = Store.summary(ds);
    if (summary) {
      msSummary.textContent = summary;
      msSummary.hidden = false;
    } else {
      msSummary.hidden = true;
    }
    state.monthSelected = ds;
    /* 高亮选中的日子格 */
    Array.prototype.forEach.call(monthCalendar.querySelectorAll('.day-cell'), function (el) {
      el.classList.toggle('is-selected', el.dataset.date === ds);
    });
    monthScroll.classList.add('is-open');
  }

  /* ═══ 九·五、功过格：周/月完成进度总结 ═══ */
  /** 渲染总览页：本月墨迹格 + 本周七墨条 + 统计总账 */
  function renderReport() {
    Store.autoMarkPastCyclePlans();
    var today = new Date();
    var y = today.getFullYear(), m = today.getMonth();
    var todayS = todayStr();
    /* 页头 */
    $('report-caption').textContent = ganzhiYear(y) + '年 · ' + (m + 1) + '月 · 功过自省';
    $('report-month-label').textContent = (m + 1) + '月';

    /* 本月墨迹格：6x7，每日黛蓝墨块按完成度自底注满（全程展示） */
    var grid = $('report-month-grid');
    grid.innerHTML = '';
    var lead = new Date(y, m, 1).getDay();
    var dim = new Date(y, m + 1, 0).getDate();
    for (var i = 0; i < 42; i++) {
      var day = i - lead + 1;
      var ghost = day < 1 || day > dim;
      var ds = ghost ? '' : fmtDate(new Date(y, m, day));
      var items = ghost ? [] : (Store.data.tasks[ds] || []);
      var doneN = ghost ? 0 : items.filter(function (t) { return t.done; }).length;
      var pct2 = items.length ? Math.round(doneN / items.length * 100) : 0;
      var cls = 'rg-day' + (ghost ? ' is-ghost' : '') +
        (ghost ? '' : (items.length === 0 ? ' is-none' : '')) +
        (!ghost && pct2 >= 50 ? ' is-high' : '') +
        (ds === todayS ? ' is-today' : '');
      var el = document.createElement('div');
      el.className = cls;
      el.innerHTML = ghost ? '' :
        '<span class="rg-fill" style="height:' + pct2 + '%"></span>' +
        '<span class="rg-daynum">' + day + '</span>' +
        (items.length ? '<span class="rg-val">' + doneN + '/' + items.length + '</span>' : '');
      if (!ghost) {
        el.dataset.date = ds;
        /* 点击日期格：跳到月历该月并展开当日旧账本（取 this.dataset.date 防闭包错位） */
        el.addEventListener('click', function () {
          state.monthAnchor = new Date(y, m, 1);
          switchView('month');
          openMonthScroll(this.dataset.date);
        });
        if (items.length) {
          var workSec3 = dayWorkSec(ds);
          el.title = day + '日 · 完成 ' + doneN + '/' + items.length + '（' + pct2 + '%）' +
            (workSec3 > 0 ? ' · 计 ' + fmtDurH(workSec3) : '');
        }
      }
      grid.appendChild(el);
    }

    /* 完成/工时走势：范围·横轴·纵轴可选，renderTrendCharts 统一渲染 */
    renderTrendCharts();

    /* 本周墨条：周一至周日，每件事一段竹节 */
    var bars = $('report-week-bars');
    bars.innerHTML = '';
    var mon = addDays(today, -((today.getDay() + 6) % 7));   /* 本周一 */
    for (var k = 0; k < 7; k++) {
      var d = addDays(mon, k);
      var ds2 = fmtDate(d);
      var its = Store.data.tasks[ds2] || [];
      var dn = its.filter(function (t) { return t.done; }).length;
      var segs = '';
      var shown = its.slice(0, 12);                          /* 最多画 12 节，防溢出 */
      for (var s2 = 0; s2 < shown.length; s2++) {
        segs += '<span class="rg-seg' + (shown[s2].done ? ' is-done' : '') + '"></span>';
      }
      if (its.length > 12) segs += '<span class="rg-week-empty">…</span>';
      var col = document.createElement('div');
      col.className = 'rg-week-col';
      col.innerHTML = '<span class="rg-week-count">' + dn + '/' + its.length + '</span>' +
        '<div class="rg-week-stick">' + (its.length ? segs : '<span class="rg-week-empty">闲</span>') + '</div>' +
        '<span class="rg-week-day">' + WEEK_NAMES[d.getDay()] + '</span>';
      bars.appendChild(col);
    }

    /* 统计总账：本月 / 本周 / 累计 / 连成天数 */
    var monthDone = 0, monthTotal = 0, weekDone = 0, weekTotal = 0, allDone = 0, allTotal = 0;
    var monthKey = y + '-' + pad2(m + 1);
    for (var key in Store.data.tasks) {
      var arr = Store.data.tasks[key];
      allTotal += arr.length;
      for (var a = 0; a < arr.length; a++) if (arr[a].done) allDone++;
      if (key.slice(0, 7) === monthKey) {
        monthTotal += arr.length;
        for (var b = 0; b < arr.length; b++) if (arr[b].done) monthDone++;
      }
      var dt = parseDate(key);
      if (dt >= mon && dt <= addDays(mon, 6)) {
        weekTotal += arr.length;
        for (var c = 0; c < arr.length; c++) if (arr[c].done) weekDone++;
      }
    }
    /* 连成：自今日往前数，每日有任务且全部完成的天数 */
    var streak = 0;
    var cur = parseDate(todayS);
    for (;;) {
      var ca = Store.data.tasks[fmtDate(cur)] || [];
      if (ca.length > 0 && ca.every(function (t) { return t.done; })) {
        streak++;
        cur = addDays(cur, -1);
      } else break;
    }
    var stats = $('report-stats');
    stats.innerHTML = '';
    /** 一行统计：标签 + 数字 + 研墨进度条 */
    function statRow(label, done, total) {
      var pct = total ? Math.round(done / total * 100) : 0;
      var li = document.createElement('li');
      li.innerHTML = '<span class="rg-stat-label">' + label + '</span>' +
        '<span class="rg-stat-num"><b>' + done + '</b> / ' + total + '（' + pct + '%）</span>' +
        '<span class="rg-stat-bar"><i style="width:' + pct + '%"></i></span>';
      stats.appendChild(li);
    }
    statRow('本月', monthDone, monthTotal);
    statRow('本周', weekDone, weekTotal);
    statRow('累计', allDone, allTotal);
    /* 工时统计（纯数字行，无进度条） */
    var todayW = dayWorkSec(todayS);
    var weekW = 0;
    for (var w2 = 0; w2 < 7; w2++) weekW += dayWorkSec(fmtDate(addDays(mon, w2)));
    var monthW = 0;
    for (var m2 = 1; m2 <= dim; m2++) monthW += dayWorkSec(fmtDate(new Date(y, m, m2)));
    function timeRow(label, sec) {
      var li3 = document.createElement('li');
      li3.innerHTML = '<span class="rg-stat-label">' + label + '</span>' +
        '<span class="rg-stat-num"><b>' + fmtDurH(sec) + '</b></span>';
      stats.appendChild(li3);
    }
    timeRow('今日寸阴', todayW);
    timeRow('本周寸阴', weekW);
    timeRow('本月寸阴', monthW);
    var li2 = document.createElement('li');
    li2.innerHTML = '<span class="rg-stat-label">连成</span>' +
      '<span class="rg-stat-num"><b>' + streak + '</b> 天</span>' +
      '<span class="rg-stat-bar"><i style="width:' + Math.min(100, streak * 14) + '%"></i></span>' +
      '<span style="font-size:13px;color:var(--ink-faint);letter-spacing:1px">每日皆全成</span>';
    stats.appendChild(li2);
    /* 周期计统计 */
    var cpTotal = Store.data.cyclePlans.length;
    var cpDone = 0, cpUndone = 0, cpActive = 0, cpFuture = 0;
    for (var ci = 0; ci < Store.data.cyclePlans.length; ci++) {
      var cp2 = Store.data.cyclePlans[ci];
      var cpc = getCyclePlanCompletion(cp2, cp2.endDate);
      if (cp2.endDate < todayS) { if (cpc === true) cpDone++; else cpUndone++; }
      else if (cp2.startDate <= todayS) cpActive++;
      else cpFuture++;
    }
    if (cpTotal > 0) {
      var li3 = document.createElement('li');
      li3.className = 'rg-stat-cycle';
      li3.innerHTML = '<span class="rg-stat-label">周期计</span>' +
        '<span class="rg-stat-num"><b>' + cpTotal + '</b> 项（成 ' + cpDone + ' · 未成 ' + cpUndone + ' · 进行 ' + cpActive + ' · 待启 ' + cpFuture + '）</span>';
      stats.appendChild(li3);
    }
  }

  /* ═══ 九·六、走势图统一渲染（范围/横轴/纵轴可选） ═══ */
  /* 走势图几何缓存（「定位」跳转用） */
  var trendGeo = { comp: null, work: null };
  /** 跳到某日期所在桶：滚动到视口中央 + 钉住指示线与浮签 */
  function jumpTrend(chart, dateStr) {
    var g = trendGeo[chart];
    if (!g || !dateStr) return;
    var d = parseDate(dateStr);
    var idx = -1;
    for (var i = 0; i < g.N; i++) {
      if (d >= g.buckets[i].start && d <= g.buckets[i].end) { idx = i; break; }
    }
    if (idx < 0) idx = d < g.buckets[0].start ? 0 : g.N - 1;
    g.pinned = idx;
    var frac = (idx + 0.5) / g.N;
    g.scroll.scrollLeft = frac * g.inner.scrollWidth - g.scroll.clientWidth / 2;
    g.showTip(idx);
  }

  /** 走势图统一渲染器
   *  opts: { chart:'comp'|'work', H(画布高), svgId, areaId, lineId, ylabelsId,
   *          axisId, innerId, scrollId, todayId, hoverId, tipId, detailId(仅comp) } */
  function renderTrend(opts) {
    var t = state.trend[opts.chart];
    var isComp = opts.chart === 'comp';
    var todayD = parseDate(todayStr());
    var startD = addDays(todayD, -(t.range - 1));
    /** 区间聚合：完成数/总数/工时 */
    function agg(a, b) {
      var done = 0, total = 0, work = 0;
      for (var d = a; d <= b; d = addDays(d, 1)) {
        var its = Store.data.tasks[fmtDate(d)] || [];
        total += its.length;
        for (var j = 0; j < its.length; j++) { if (its[j].done) done++; work += its[j].dur | 0; }
      }
      return { done: done, total: total, work: work };
    }
    /* 建桶（日/周/月） */
    var buckets = [];
    if (t.x === 'day') {
      for (var i = 0; i < t.range; i++) {
        var dd = addDays(startD, i);
        var a1 = agg(dd, dd);
        buckets.push({ start: dd, end: dd, done: a1.done, total: a1.total, work: a1.work });
      }
    } else if (t.x === 'week') {
      var ws = addDays(startD, -((startD.getDay() + 6) % 7));   /* 覆盖起点所在周的周一 */
      while (ws <= todayD) {
        var we = addDays(ws, 6);
        var a2 = agg(ws, we);
        buckets.push({ start: ws, end: we, done: a2.done, total: a2.total, work: a2.work });
        ws = addDays(ws, 7);
      }
    } else {
      var ms = new Date(startD.getFullYear(), startD.getMonth(), 1);
      while (ms <= todayD) {
        var me = new Date(ms.getFullYear(), ms.getMonth() + 1, 0);
        var a3 = agg(ms, me);
        buckets.push({ start: ms, end: me, done: a3.done, total: a3.total, work: a3.work });
        ms = new Date(ms.getFullYear(), ms.getMonth() + 1, 1);
      }
    }
    var N = buckets.length;
    /* 数值与纵轴上限 */
    var vals = [], max = 0;
    for (var i2 = 0; i2 < N; i2++) {
      var bk = buckets[i2];
      var v = isComp
        ? (t.y === 'pct' ? (bk.total ? bk.done / bk.total * 100 : 0) : bk.done)
        : bk.work;
      vals.push(v);
      if (v > max) max = v;
    }
    if (isComp && t.y === 'pct') {
      max = 100;
    } else if (isComp) {
      max = Math.max(1, Math.ceil(max));   /* 件数取整即可 */
    } else {
      /* 工时：就近取整分钟档（10~1440 分） */
      var mMax = Math.ceil(max / 60);
      var steps = [10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 300, 360, 480, 600, 720, 900, 1200, 1440];
      var hit = false;
      for (var si = 0; si < steps.length; si++) {
        if (mMax <= steps[si]) { max = steps[si] * 60; hit = true; break; }
      }
      if (!hit) max = Math.ceil(mMax / 1440) * 1440 * 60;
    }
    /** 纵轴标签文字 */
    function fmtValLabel(v) {
      if (isComp) return t.y === 'pct' ? Math.round(v) + '%' : String(Math.round(v));
      return t.y === 'hour' ? (Math.round(v / 360) / 10) + '时' : Math.round(v / 60) + '分';
    }
    /** 桶标签（悬停/明细用） */
    function bucketLabel(bk) {
      if (t.x === 'day') return (bk.start.getMonth() + 1) + '月' + bk.start.getDate() + '日';
      if (t.x === 'week') return (bk.start.getMonth() + 1) + '/' + bk.start.getDate() + '~' + (bk.end.getMonth() + 1) + '/' + bk.end.getDate();
      return bk.start.getFullYear() + '年' + (bk.start.getMonth() + 1) + '月';
    }
    /* 几何：桶宽随数量自适应，长范围可横滑 */
    var H = opts.H || 120;
    var bw = N <= 13 ? 72 : (N <= 31 ? 34 : (N <= 90 ? 20 : 14));
    var TW = N * bw;
    var yTop = 4, yBot = H - 4;
    var pts = [];
    for (var i3 = 0; i3 < N; i3++) {
      var px = (i3 + 0.5) * bw;
      var py = yTop + (1 - vals[i3] / max) * (yBot - yTop);
      pts.push(px + ',' + py.toFixed(1));
    }
    var inner = $(opts.innerId);
    inner.style.width = TW + 'px';
    /* svg：五条横导 + 面积 + 折线 */
    var g = '';
    for (var k = 0; k < 5; k++) {
      var gy = yTop + k * (yBot - yTop) / 4;
      g += '<line class="rt-guide" x1="0" y1="' + gy.toFixed(1) + '" x2="' + TW + '" y2="' + gy.toFixed(1) + '" />';
    }
    var dotsHtml = '';
    var dotR = N > 180 ? 1.6 : (N > 90 ? 2 : 2.4);
    for (var d3 = 0; d3 < N; d3++) {
      var dy = yTop + (1 - vals[d3] / max) * (yBot - yTop);
      dotsHtml += '<circle cx="' + ((d3 + 0.5) * bw) + '" cy="' + dy.toFixed(1) + '" r="' + dotR + '" />';
    }
    var svg = $(opts.svgId);
    svg.setAttribute('viewBox', '0 0 ' + TW + ' ' + H);
    svg.innerHTML = g +
      '<polygon class="rt-area' + (isComp ? '' : ' rt-area-work') + '" points="0,' + yBot + ' ' + pts.join(' ') + ' ' + TW + ',' + yBot + '" />' +
      '<polyline class="rt-line' + (isComp ? '' : ' rt-line-work') + '" points="' + pts.join(' ') + '" vector-effect="non-scaling-stroke" />' +
      '<g class="rt-dots' + (isComp ? '' : ' rt-dots-work') + '">' + dotsHtml + '</g>';
    /* 纵轴标签（五档，与横导等距） */
    var yl = $(opts.ylabelsId);
    yl.innerHTML = '';
    for (var k2 = 0; k2 < 5; k2++) {
      var sp = document.createElement('span');
      sp.textContent = fmtValLabel(max * (1 - k2 / 4));
      yl.appendChild(sp);
    }
    /* 横轴标签（按桶数密度智能标注） */
    var axis = $(opts.axisId);
    axis.innerHTML = '';
    var marks = [];
    if (t.x === 'day') {
      for (var i4 = 0; i4 < N; i4++) {
        var d0 = buckets[i4].start;
        var isMark = N <= 40 ? (i4 % 5 === 0 || i4 === N - 1)
          : (N <= 130 ? (d0.getDay() === 1 || d0.getDate() === 1 || i4 === N - 1)
          : (d0.getDate() === 1 || i4 === N - 1));
        if (isMark) marks.push(i4);
      }
    } else if (t.x === 'week') {
      var step2 = N <= 16 ? 1 : (N <= 30 ? 2 : 4);
      for (var i5 = 0; i5 < N; i5++) if (i5 % step2 === 0 || i5 === N - 1) marks.push(i5);
    } else {
      for (var i6 = 0; i6 < N; i6++) marks.push(i6);
    }
    for (var i7 = 0; i7 < marks.length; i7++) {
      var bi = marks[i7];
      var b2 = buckets[bi];
      var lab = document.createElement('span');
      lab.style.left = ((bi + 0.5) / N * 100) + '%';
      if (t.x === 'day') lab.textContent = (b2.start.getMonth() + 1) + '/' + b2.start.getDate();
      else if (t.x === 'week') lab.textContent = (b2.start.getMonth() + 1) + '/' + b2.start.getDate() + '周';
      else lab.textContent = (b2.start.getMonth() + 1) + '月' + ((b2.start.getMonth() === 0 || bi === 0) ? '（' + b2.start.getFullYear() + '）' : '');
      /* 点击横轴标签：同步「定位」输入并跳到该桶 */
      (function (bi0) {
        lab.addEventListener('click', function () {
          var bj = buckets[bi0];
          var jp = $(opts.jumpId);
          if (jp) jp.value = fmtDate(bj.start);
          jumpTrend(opts.chart, fmtDate(bj.start));
        });
      })(bi);
      axis.appendChild(lab);
    }
    axis.style.width = (TW + 10) + 'px';
    /* 今日朱点（最后一桶） */
    var td = $(opts.todayId);
    td.style.left = ((N - 0.5) / N * 100) + '%';
    td.style.top = ((yTop + (1 - vals[N - 1] / max) * (yBot - yTop)) / H * 100) + '%';
    td.hidden = false;
    /* 交互：拖拽左滑 / 悬停读值 / 点选钉住（重复渲染先摘旧监听） */
    var scrollBox = $(opts.scrollId);
    scrollBox.scrollLeft = scrollBox.scrollWidth;
    var hoverEl = $(opts.hoverId);
    var tipEl = $(opts.tipId);
    var downX = 0, downScroll = 0, downTime = 0, dragging = false, moved = false;
    /* 几何与钉住状态缓存（供「定位」与横轴标签点击跳转） */
    var geo = { buckets: buckets, N: N, inner: inner, scroll: scrollBox, showTip: showTip, pinned: -1 };
    trendGeo[opts.chart] = geo;
    function idxAt(cx) {
      var rect = inner.getBoundingClientRect();
      var frac = Math.max(0, Math.min(1, (cx - rect.left) / rect.width));
      return Math.min(N - 1, Math.floor(frac * N));
    }
    function showTip(i8) {
      var frac = (i8 + 0.5) / N * 100;
      hoverEl.style.left = frac + '%';
      hoverEl.hidden = false;
      var bk2 = buckets[i8];
      var pct = bk2.total ? Math.round(bk2.done / bk2.total * 1000) / 10 : 0;
      tipEl.textContent = bucketLabel(bk2) + ' · ' +
        (isComp
          ? (t.y === 'pct' ? pct + '%' : '完成 ' + bk2.done + ' 件（' + pct + '%）')
          : '寸阴 ' + fmtDurH(bk2.work));
      tipEl.style.left = Math.max(6, Math.min(94, frac)) + '%';
      tipEl.hidden = false;
    }
    /** 点选钉住明细（仅完成走势） */
    function selectBucket(i8) {
      var det = $(opts.detailId);
      if (!det) return;
      var bk2 = buckets[i8];
      var pct = bk2.total ? Math.round(bk2.done / bk2.total * 1000) / 10 : 0;   /* 一位小数=真实完成度 */
      /* 寸阴走势：点选显示所费寸阴 */
      if (!isComp) {
        det.innerHTML = '<b>' + bucketLabel(bk2) + '</b> · 所费寸阴 ' + fmtDurH(bk2.work) +
          ' · 其间 ' + bk2.total + ' 事，成 ' + bk2.done + ' 件';
        det.hidden = false;
        return;
      }
      var head = '<b>' + bucketLabel(bk2) + '</b> · 功成 ' + pct + '%（成 ' + bk2.done + ' / 共 ' + bk2.total + ' 事）' +
        ' · 所费寸阴 ' + fmtDurH(bk2.work);
      if (t.x === 'day') {
        var its = Store.data.tasks[fmtDate(bk2.start)] || [];
        var tks = '';
        for (var q = 0; q < its.length; q++) {
          tks += '<span class="rt-task' + (its[q].done ? ' is-done' : '') + '">' + esc(its[q].text) +
            (its[q].dur > 0 ? '（计 ' + fmtDurMin(its[q].dur) + '）' : '') +
            (its[q].cur ? ' ［今务］' : '') + '</span>';
        }
        det.innerHTML = head + (its.length ? '：' + tks : ' · 这日无事');
      } else {
        det.innerHTML = head;
      }
      det.hidden = false;
    }
    if (opts.detailId) $(opts.detailId).hidden = true;
    function rebind(el, type, fn) {
      if (el._trendHandlers && el._trendHandlers[type]) el.removeEventListener(type, el._trendHandlers[type]);
      el.addEventListener(type, fn);
      if (!el._trendHandlers) el._trendHandlers = {};
      el._trendHandlers[type] = fn;
    }
    rebind(inner, 'pointerdown', function (e) {
      downX = e.clientX;
      downScroll = scrollBox.scrollLeft;
      downTime = Date.now();
      dragging = true;
      moved = false;
      inner.setPointerCapture(e.pointerId);
    });
    rebind(inner, 'pointermove', function (e) {
      if (dragging) {
        var dx = e.clientX - downX;
        if (Math.abs(dx) > 8) moved = true;
        if (moved) scrollBox.scrollLeft = downScroll - dx;
      } else {
        showTip(idxAt(e.clientX));
      }
    });
    rebind(inner, 'pointerup', function (e) {
      if (dragging && !moved && Date.now() - downTime < 500) {
        var i8 = idxAt(e.clientX);
        geo.pinned = i8;
        showTip(i8);
        if (opts.detailId) selectBucket(i8);
      }
      dragging = false;
    });
    rebind(inner, 'pointerleave', function () {
      if (dragging) return;
      if (geo.pinned >= 0) showTip(geo.pinned);
      else { hoverEl.hidden = true; tipEl.hidden = true; }
    });
    rebind(scrollBox, 'wheel', function (e) {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        scrollBox.scrollLeft += e.deltaY;
      }
    }, { passive: false });
  }

  /** 两张走势图按 state.trend 重绘（控制按钮点亮态同步） */
  function renderTrendCharts() {
    ['comp', 'work'].forEach(function (c) {
      var ctl = document.querySelector('.rt-controls[data-chart="' + c + '"]');
      if (!ctl) return;
      var t = state.trend[c];
      ctl.querySelectorAll('button').forEach(function (b) {
        var k2 = b.getAttribute('data-k');
        var v2 = b.getAttribute('data-v');
        var on = k2 === 'range' ? (parseInt(v2, 10) === t.range) : (v2 === t[k2]);
        b.classList.toggle('is-on', on);
      });
    });
    renderTrend({
      chart: 'comp', H: 120,
      svgId: 'rt-svg', areaId: 'rt-area', lineId: 'rt-line',
      ylabelsId: 'rt-ylabels', axisId: 'rt-axis', innerId: 'rt-inner',
      scrollId: 'rt-scroll', todayId: 'rt-today', hoverId: 'rt-hover', tipId: 'rt-tip',
      detailId: 'rt-detail', jumpId: 'rt-jump-comp'
    });
    renderTrend({
      chart: 'work', H: 160,
      svgId: 'rtw-svg', areaId: 'rtw-area', lineId: 'rtw-line',
      ylabelsId: 'rtw-ylabels', axisId: 'rtw-axis', innerId: 'rtw-inner',
      scrollId: 'rtw-scroll', todayId: 'rtw-today', hoverId: 'rtw-hover', tipId: 'rtw-tip',
      detailId: 'rtw-detail', jumpId: 'rt-jump-work'
    });
    /* 「定位」输入已有值时，重绘后自动跳回 */
    var jc = $('rt-jump-comp');
    if (jc && jc.value) jumpTrend('comp', jc.value);
    var jw = $('rt-jump-work');
    if (jw && jw.value) jumpTrend('work', jw.value);
  }

  /* ═══ 九·七、设置页（数据保存位置 / 照片夹 / 音效夹；仅打包版可用） ═══ */
  var settingsCfg = null;
  function renderSettings() {
    $('settings-browser-note').hidden = IS_TAURI;
    if (!IS_TAURI) {
      $('set-data-path').textContent = '浏览器预览 · 数据存于浏览器 localStorage';
      $('set-photos-path').textContent = '打包后可选照片文件夹';
      $('set-sounds-path').textContent = '打包后可选音效文件夹';
      return;
    }
    tauriInvoke('get_config').then(function (cfg) {
      settingsCfg = cfg || {};
      $('set-data-path').textContent = settingsCfg.data_dir ? settingsCfg.data_dir + '\\data.json' : '软件同目录 · data.json';
      $('set-photos-path').textContent = settingsCfg.photos_dir || '未设置 · 用内置照片';
      $('set-sounds-path').textContent = settingsCfg.sounds_dir || '未设置 · 用内置音效';
    });
  }
  /** 选文件夹并写配置 */
  function settingsPick(field) {
    tauriInvoke('pick_folder').then(function (dir) {
      if (!dir) return;
      settingsCfg = settingsCfg || {};
      settingsCfg[field] = dir;
      tauriInvoke('save_config_app', { cfg: settingsCfg }).then(function () {
        renderSettings();
        if (field === 'data_dir') {
          /* 数据搬家：按新位置重载账本并重绘当前视图 */
          Store.init(function () {
            if (state.view === 'day') renderDay(todayStr());
            else if (state.view === 'week') renderWeek();
            else if (state.view === 'month') renderMonth();
            else if (state.view === 'report') renderReport();
            else if (state.view === 'cycle') renderCyclePlans();
          });
        }
      });
    });
  }
  /** 清空某项配置（恢复默认） */
  function settingsClear(field) {
    settingsCfg = settingsCfg || {};
    settingsCfg[field] = '';
    tauriInvoke('save_config_app', { cfg: settingsCfg }).then(function () {
      renderSettings();
      if (field === 'data_dir') {
        Store.init(function () { renderDay(todayStr()); });
      }
    });
  }

  /* ═══ 十、谋明日：竹简抽屉 ═══ */
  function renderDrawer() {
    var tomorrow = fmtDate(addDays(new Date(), 1));
    var items = Store.day(tomorrow);
    tomorrowList.innerHTML = '';
    items.forEach(function (t) {
      var li = document.createElement('li');
      li.className = 'tomorrow-item';
      li.innerHTML = '<span class="tomorrow-text">' + esc(t.text) + '</span>' +
        (t.est > 0 ? '<span class="tomorrow-est">约' + fmtDurMin(t.est) + '</span>' : '') +
        '<button class="tomorrow-del" title="撕掉这枚花签">×</button>';
      li.querySelector('.tomorrow-del').addEventListener('click', function () {
        var arr = Store.day(tomorrow);
        var i = arr.indexOf(t);
        if (i >= 0) arr.splice(i, 1);
        Store.save();
        renderDrawer();
      });
      tomorrowList.appendChild(li);
    });
    tomorrowEmpty.hidden = items.length > 0;
  }

  /** 竹简上添一枚：日期铁律——强制锁定「明天」 */
  function addTomorrowCard(text) {
    if (!text) return;
    var tomorrow = fmtDate(addDays(new Date(), 1));
    Store.day(tomorrow).push({ id: uid(), text: text, done: false, flower: randomFlower().key, est: 0 });
    Store.save();
    renderDrawer();
  }
  function openDrawer() {
    renderDrawer();
    drawer.classList.add('is-open');
    drawerMask.classList.add('is-open');
    tomorrowInput.focus();
  }
  function closeDrawer() {
    drawer.classList.remove('is-open');
    drawerMask.classList.remove('is-open');
  }

  /* ═══ 十·五、周期计：定周期计划 ═══ */
  /** 创建周期计划 */
  function createCyclePlan(text, startDate, endDate) {
    if (!text || !startDate || !endDate) return;
    Store.data.cyclePlans.push({
      id: uid(),
      text: text,
      startDate: startDate,
      endDate: endDate,
      createdAt: todayStr(),
      flower: randomFlower().key,
      completions: {}
    });
    Store.save();
    renderCyclePlans();
  }
  /** 删除周期计划 */
  function deleteCyclePlan(id) {
    var P = Store.data.cyclePlans;
    for (var i = 0; i < P.length; i++) {
      if (P[i].id === id) { P.splice(i, 1); break; }
    }
    Store.save();
    renderCyclePlans();
  }
  /** 修改周期计划文字 */
  function editCyclePlanText(id, text) {
    var P = Store.data.cyclePlans;
    for (var i = 0; i < P.length; i++) {
      if (P[i].id === id) { P[i].text = text; break; }
    }
    Store.save();
  }
  /** 设置周期计划完成状态 */
  function setCyclePlanCompletion(id, dateStr, done) {
    var P = Store.data.cyclePlans;
    for (var i = 0; i < P.length; i++) {
      if (P[i].id === id) {
        if (!P[i].completions) P[i].completions = {};
        P[i].completions[dateStr] = done;
        break;
      }
    }
    Store.save();
  }
  /** 获取周期计划在某日的完成状态：true=完成, false=未完成, null=未勾选 */
  function getCyclePlanCompletion(plan, dateStr) {
    if (!plan.completions || !(dateStr in plan.completions)) return null;
    return plan.completions[dateStr];
  }

  /** 渲染周期计视图 */
  function renderCyclePlans() {
    renderCycleCalendar();
    var list = $('cycle-list');
    var empty = $('cycle-empty');
    if (!list) return;
    var P = Store.data.cyclePlans;
    list.innerHTML = '';
    if (P.length === 0) {
      empty.hidden = false;
      return;
    }
    empty.hidden = true;
    var today = todayStr();
    P.forEach(function (p) {
      var isActive = p.startDate <= today && p.endDate >= today;
      var isPast = p.endDate < today;
      var comp = getCyclePlanCompletion(p, p.endDate);
      var statusCls = isPast ? (comp === true ? 'cp-done' : 'cp-undone') : (isActive ? 'cp-active' : 'cp-future');
      var statusText = isPast ? (comp === true ? '已成' : '未成') : (isActive ? '进行中' : '待启');
      var compText = '';
      if (comp === true) compText = ' · ' + p.endDate.slice(5) + ' 勾成';
      else if (comp === false) compText = ' · ' + p.endDate.slice(5) + ' 未成';
      var li = document.createElement('li');
      li.className = 'cycle-plan-item ' + statusCls;
      li.dataset.id = p.id;
      var startLabel = p.startDate.slice(5);
      var endLabel = p.endDate.slice(5);
      li.innerHTML = '<div class="cp-body">' +
        '<span class="cp-flower">' + flowerByKey(p.flower).char + '</span>' +
        '<div class="cp-info">' +
        '<span class="cp-status ' + statusCls + '">' + statusText + '</span>' +
        '<span class="cp-text">' + esc(p.text) + compText + '</span>' +
        '<span class="cp-range">' + startLabel + ' — ' + endLabel + '</span>' +
        '</div>' +
        '</div>' +
        '<div class="cp-actions">' +
        (isPast
          ? '<button class="mini-btn cp-toggle" data-act="toggle">' + (comp === true ? '改未成' : '改成') + '</button>'
          : '') +
        '<button class="mini-btn cp-edit" data-act="edit">改</button>' +
        '<button class="mini-btn cp-del" data-act="del">删</button>' +
        '</div>';
      li.querySelector('[data-act="del"]').addEventListener('click', function () { deleteCyclePlan(p.id); });
      li.querySelector('[data-act="edit"]').addEventListener('click', function () { editCyclePlanInline(li, p); });
      var toggleBtn = li.querySelector('[data-act="toggle"]');
      if (toggleBtn) {
        toggleBtn.addEventListener('click', function () {
          setCyclePlanCompletion(p.id, p.endDate, comp !== true);
          renderCyclePlans();
          if (state.view === 'day') renderDay(activeDay());
          if (state.view === 'report') renderReport();
        });
      }
      list.appendChild(li);
    });
  }

  /** 行内修改周期计划文字 */
  function editCyclePlanInline(li, plan) {
    var body = li.querySelector('.cp-info');
    var old = body.innerHTML;
    var input = document.createElement('input');
    input.className = 'cp-edit-input';
    input.maxLength = 80;
    input.value = plan.text;
    body.innerHTML = '';
    body.appendChild(input);
    var done = false;
    function commit() {
      if (done) return;
      done = true;
      var v = input.value.trim();
      if (v && v !== plan.text) {
        editCyclePlanText(plan.id, v);
        renderCyclePlans();
      } else {
        body.innerHTML = old;
      }
    }
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') commit();
      else if (e.key === 'Escape') { done = true; body.innerHTML = old; }
    });
    input.addEventListener('blur', commit);
    input.focus();
    input.select();
  }

  /** 周期计添加行 */
  function openCycleAddRow() {
    var addBtn2 = $('add-cycle');
    if (!addBtn2 || addBtn2.hidden) return;
    addBtn2.hidden = true;
    var list = $('cycle-list');
    var empty = $('cycle-empty');
    empty.hidden = true;
    var li = document.createElement('li');
    li.className = 'cycle-plan-item cp-add-row';
    li.innerHTML = '<input class="cp-name-input" maxlength="80" placeholder="写下一个周期目标…" />' +
      '<input type="date" class="cp-date-input cp-start" title="起始日期" />' +
      '<span class="cp-date-sep">—</span>' +
      '<input type="date" class="cp-date-input cp-end" title="截止日期" />' +
      '<button class="mini-ok">存</button><button class="mini-no">弃</button>';
    var nameInput = li.querySelector('.cp-name-input');
    var startInput = li.querySelector('.cp-start');
    var endInput = li.querySelector('.cp-end');
    var done = false;
    function finish(commit) {
      if (done) return;
      done = true;
      li.remove();
      addBtn2.hidden = false;
      var v = nameInput.value.trim();
      if (commit && v && startInput.value && endInput.value) {
        if (startInput.value > endInput.value) {
          var tmp = startInput.value; startInput.value = endInput.value; endInput.value = tmp;
        }
        createCyclePlan(v, startInput.value, endInput.value);
      } else {
        var P = Store.data.cyclePlans;
        empty.hidden = P.length > 0;
      }
    }
    li.querySelector('.mini-ok').addEventListener('click', function () { finish(true); });
    li.querySelector('.mini-no').addEventListener('click', function () { finish(false); });
    nameInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') finish(true);
      else if (e.key === 'Escape') finish(false);
    });
    startInput.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') finish(false);
    });
    endInput.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') finish(false);
    });
    list.appendChild(li);
    nameInput.focus();
    nameInput.select();
  }

  /** 周期计专属月历：展示所有周期计划在日历上的分布（精致国风版） */
  var cycleCalAnchor = new Date();
  var cycleCalTooltip = null;
  function renderCycleCalendar() {
    var grid = $('cycle-calendar-grid');
    var legend = $('cycle-cal-legend');
    var caption = $('cycle-caption');
    if (!grid) return;
    var y = cycleCalAnchor.getFullYear(), m = cycleCalAnchor.getMonth();
    var monthStart = fmtDate(new Date(y, m, 1));
    var monthEnd = fmtDate(new Date(y, m + 1, 0));
    var monthCycles = Store.cyclePlansInRange(monthStart, monthEnd);
    var allCp = monthCycles;
    var cycleColors = ['#c95c74','#5b7a96','#5f8763','#b98a3e','#8e6db0','#c13f2f','#e07b3a','#3a8a8a'];
    var todayS = todayStr();
    /* 节气 */
    var termMap = solarTermsOf(y);
    var monthKey = y + '-' + pad2(m + 1);
    var monthTerms = [];
    for (var tk in termMap) { if (tk.slice(0, 7) === monthKey) monthTerms.push(termMap[tk]); }
    /* 页头 */
    caption.textContent = ganzhiYear(y) + '年 · ' + (m + 1) + '月' +
      (monthTerms.length ? ' · ' + monthTerms.join(' · ') : '') + ' · 周期总览';
    /* 移除旧 tooltip */
    if (cycleCalTooltip) { cycleCalTooltip.remove(); cycleCalTooltip = null; }
    grid.innerHTML = '';
    var headHtml = '';
    ['日','一','二','三','四','五','六'].forEach(function (n) {
      headHtml += '<div class="cc-head' + (n === '日' || n === '六' ? ' is-weekend' : '') + '">' + n + '</div>';
    });
    grid.innerHTML = headHtml;
    var lead = new Date(y, m, 1).getDay();
    var daysInMonth = new Date(y, m + 1, 0).getDate();
    /* 创建 tooltip 元素 */
    var tip = document.createElement('div');
    tip.className = 'cc-tooltip';
    tip.id = 'cc-tooltip';
    tip.hidden = true;
    grid.appendChild(tip);
    cycleCalTooltip = tip;
    for (var i = 0; i < 42; i++) {
      var day = i - lead + 1;
      var cd = new Date(y, m, day);
      var ds = fmtDate(cd);
      var ghost = day < 1 || day > daysInMonth;
      var term = termMap[ds] || '';
      var cell = document.createElement('div');
      cell.className = 'cc-cell' + (ghost ? ' is-ghost' : '') + (ds === todayS ? ' is-today' : '') + (term ? ' is-term' : '');
      var inner = '<span class="cc-num">' + cd.getDate() + '</span>';
      /* 节气封印 */
      if (term) inner += '<span class="cc-term-seal" title="' + term + '">' + term + '</span>';
      /* 今日标志 */
      if (ds === todayS) inner += '<span class="cc-today-seal">今</span>';
      /* 周期计划横条 */
      if (!ghost && allCp.length > 0) {
        var dayPlans = [];
        for (var ci = 0; ci < allCp.length; ci++) {
          var cp = allCp[ci];
          if (ds >= cp.startDate && ds <= cp.endDate) {
            var isStart = ds === cp.startDate;
            var isEnd = ds === cp.endDate;
            var comp = getCyclePlanCompletion(cp, cp.endDate);
            var s = isStart && isEnd ? 'single' : (isStart ? 'start' : (isEnd ? 'end' : 'mid'));
            dayPlans.push({ cp: cp, ci: ci, s: s, comp: comp });
          }
        }
        if (dayPlans.length > 0) {
          inner += '<div class="cc-bars">';
          for (var di = 0; di < dayPlans.length; di++) {
            var dp = dayPlans[di];
            var cls = 'cc-bar cc-bar-' + dp.s;
            if (dp.comp === true) cls += ' cc-bar-done';
            else if (dp.comp === false) cls += ' cc-bar-undone';
            inner += '<span class="' + cls + '" style="--cc-color:' + cycleColors[dp.ci % cycleColors.length] + '" data-cp-id="' + dp.cp.id + '" data-cp-date="' + ds + '"></span>';
          }
          inner += '</div>';
        }
      }
      cell.innerHTML = inner;
      /* hover 事件 */
      if (!ghost && allCp.length > 0) {
        cell.addEventListener('mouseenter', function (e) { showCycleCalTooltip(e, this, allCp, cycleColors); });
        cell.addEventListener('mouseleave', hideCycleCalTooltip);
        cell.addEventListener('mousemove', function (e) { moveCycleCalTooltip(e); });
      }
      grid.appendChild(cell);
    }
    /* 图例 */
    if (legend) {
      var lh = '';
      for (var li = 0; li < allCp.length; li++) {
        var lp = allCp[li];
        var lcomp = getCyclePlanCompletion(lp, lp.endDate);
        var licon = lcomp === true ? '✓' : (lcomp === false ? '✗' : '●');
        lh += '<span class="cal-legend-item" style="--lc:' + cycleColors[li % cycleColors.length] + '">' +
          '<span class="cc-legend-dot" style="background:' + cycleColors[li % cycleColors.length] + '">' + licon + '</span>' +
          esc(lp.text) + '（' + lp.startDate.slice(5) + '—' + lp.endDate.slice(5) + '）</span>';
      }
      legend.innerHTML = lh;
      legend.hidden = allCp.length === 0;
    }
    Store.autoMarkPastCyclePlans();
  }

  function showCycleCalTooltip(e, cell, allCp, colors) {
    if (!cycleCalTooltip) return;
    var ds = '';
    var bars = cell.querySelectorAll('.cc-bar');
    var plans = [];
    var seen = {};
    for (var i = 0; i < bars.length; i++) {
      var id = bars[i].getAttribute('data-cp-id');
      if (!id || seen[id]) continue;
      seen[id] = true;
      for (var j = 0; j < allCp.length; j++) {
        if (allCp[j].id === id) {
          var comp = getCyclePlanCompletion(allCp[j], allCp[j].endDate);
          var st = '';
          if (comp === true) st = ' <span class="cc-tip-done">已成</span>';
          else if (comp === false) st = ' <span class="cc-tip-undone">未成</span>';
          else {
            var today = todayStr();
            if (allCp[j].endDate < today) st = ' <span class="cc-tip-undone">未成</span>';
            else if (allCp[j].startDate <= today && allCp[j].endDate >= today) st = ' <span class="cc-tip-active">进行中</span>';
            else st = ' <span class="cc-tip-future">待启</span>';
          }
          plans.push({ cp: allCp[j], ci: j, st: st });
          break;
        }
      }
    }
    if (plans.length === 0) return;
    var html = '<div class="cc-tip-header">' + (cell.querySelector('.cc-num') ? cell.querySelector('.cc-num').textContent + '日' : '') + '</div>';
    for (var k = 0; k < plans.length; k++) {
      var p = plans[k];
      html += '<div class="cc-tip-row">' +
        '<span class="cc-tip-dot" style="background:' + colors[p.ci % colors.length] + '"></span>' +
        '<span class="cc-tip-text">' + esc(p.cp.text) + '</span>' + p.st +
        '<span class="cc-tip-range">' + p.cp.startDate.slice(5) + '—' + p.cp.endDate.slice(5) + '</span>' +
        '</div>';
    }
    cycleCalTooltip.innerHTML = html;
    cycleCalTooltip.hidden = false;
    moveCycleCalTooltip(e);
  }

  function moveCycleCalTooltip(e) {
    if (!cycleCalTooltip || cycleCalTooltip.hidden) return;
    var wrap = $('cycle-calendar-wrap');
    if (!wrap) return;
    var wr = wrap.getBoundingClientRect();
    var x = e.clientX - wr.left + 14;
    var y = e.clientY - wr.top - 10;
    var tw = cycleCalTooltip.offsetWidth;
    var th = cycleCalTooltip.offsetHeight;
    if (x + tw > wr.width - 8) x = e.clientX - wr.left - tw - 8;
    if (y + th > wr.height - 8) y = e.clientY - wr.top - th - 8;
    if (x < 4) x = 4;
    if (y < 4) y = 4;
    cycleCalTooltip.style.left = x + 'px';
    cycleCalTooltip.style.top = y + 'px';
  }

  function hideCycleCalTooltip() {
    if (cycleCalTooltip) cycleCalTooltip.hidden = true;
  }

  /** 渲染日视图中的周期计划区块（今日花签页面底部） */
  function renderDayCyclePlans(dateStr) {
    var container = $('day-cycle-section');
    if (!container) return;
    /* 自动将已过截止日但未勾选的周期计划标记为未完成 */
    var today = todayStr();
    if (dateStr === today) Store.autoMarkPastCyclePlans();
    var active = Store.activeCyclePlans(dateStr);
    var ending = Store.endingCyclePlans(dateStr);
    var isToday = dateStr === today;
    var html = '';
    if (active.length === 0 && ending.length === 0) {
      container.innerHTML = '';
      container.hidden = true;
      return;
    }
    container.hidden = false;
    var all = [];
    var seen = {};
    for (var i = 0; i < ending.length; i++) { if (!seen[ending[i].id]) { seen[ending[i].id] = true; all.push(ending[i]); } }
    for (var j = 0; j < active.length; j++) { if (!seen[active[j].id]) { seen[active[j].id] = true; all.push(active[j]); } }
    html += '<h3 class="cycle-day-title">当前周期计</h3>';
    for (var k = 0; k < all.length; k++) {
      var p = all[k];
      var isEnd = p.endDate === dateStr;
      var comp = getCyclePlanCompletion(p, p.endDate);
      var cls = '';
      var status = '';
      if (isEnd && isToday) {
        cls = 'cd-end-today';
        status = comp === true ? '已勾成' : (comp === false ? '已勾未成' : '待勾选');
      } else if (isEnd) {
        cls = 'cd-end-past';
        status = comp === true ? '已成' : (comp === false ? '未成' : '未勾');
      } else {
        cls = 'cd-active';
        status = '进行中';
      }
      var startLabel = p.startDate.slice(5);
      var endLabel = p.endDate.slice(5);
      html += '<div class="cycle-day-item ' + cls + '">' +
        '<span class="cd-flower">' + flowerByKey(p.flower).char + '</span>' +
        '<div class="cd-info">' +
        '<span class="cd-text">' + esc(p.text) + '</span>' +
        '<span class="cd-range">' + startLabel + ' — ' + endLabel + ' · ' + status + '</span>' +
        '</div>';
      if (isEnd && isToday) {
        html += '<div class="cd-check">' +
          '<button class="btn-bamboo cd-done-btn' + (comp === true ? ' is-on' : '') + '" data-cpid="' + p.id + '" data-act="done">完成</button>' +
          '<button class="btn-bamboo cd-undone-btn' + (comp === false ? ' is-on' : '') + '" data-cpid="' + p.id + '" data-act="undone">未完成</button>' +
          '</div>';
      } else if (isEnd && !isToday && comp === null) {
        html += '<div class="cd-check">' +
          '<button class="btn-bamboo cd-done-btn" data-cpid="' + p.id + '" data-act="done">完成</button>' +
          '<button class="btn-bamboo cd-undone-btn" data-cpid="' + p.id + '" data-act="undone">未完成</button>' +
          '</div>';
      } else if (isEnd && comp !== null) {
        html += '<span class="cd-past-mark ' + (comp ? 'cd-done' : 'cd-undone') + '">' + (comp ? '✓ 已成' : '✗ 未成') + '</span>';
      }
      html += '</div>';
    }
    container.innerHTML = html;
    container.querySelectorAll('[data-act="done"]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        setCyclePlanCompletion(btn.dataset.cpid, dateStr, true);
        renderDayCyclePlans(dateStr);
        if (state.view === 'report') renderReport();
      });
    });
    container.querySelectorAll('[data-act="undone"]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        setCyclePlanCompletion(btn.dataset.cpid, dateStr, false);
        renderDayCyclePlans(dateStr);
        if (state.view === 'report') renderReport();
      });
    });
  }

  /* ═══ 十一、视图切换（古籍翻页 + 水墨涟漪） ═══ */
  var leaving = false;
  var menuTargets = Array.prototype.slice.call(document.querySelectorAll('#side-menu [data-target]'));
  function syncMenu(name) {
    menuTargets.forEach(function (b) {
      b.classList.toggle('is-active', b.getAttribute('data-target') === name);
    });
    /* 周视图（七日屏风）上：诗签加重透明，屏风诗画不被遮挡 */
    document.body.classList.toggle('in-week', name === 'week');
    document.body.classList.toggle('in-cycle', name === 'cycle');
  }
  /** 翻页生风：满场落叶——十来片花瓣自页顶续入、部分负延迟出生即在半空，
      外层匀速下落、内层钟摆横摇，全场从上到下都有落瓣 */
  function spawnTurnPetals() {
    /** [a,b) 随机 */
    function rnd(a, b) { return a + Math.random() * (b - a); }
    var SVG_NS = 'http://www.w3.org/2000/svg';
    var COUNT = 12 + Math.floor(Math.random() * 3);   /* 12~14 片 */
    var stageH = stage.clientHeight || 600;
    for (var i = 0; i < COUNT; i++) {
      /* 外层落瓣 + 内层花瓣图形：两层动画错开——下落管位移，摇摆管横移 */
      var p = document.createElement('div');
      p.className = 'turn-petal';
      p.setAttribute('aria-hidden', 'true');
      var s = document.createElementNS(SVG_NS, 'svg');
      s.setAttribute('viewBox', '0 0 40 64');
      s.innerHTML = '<use href="#ico-petal" />';
      p.appendChild(s);
      /* 每片一套随机风姿：横向落点、落距（近整场高）、摆幅、摆周期、大小 */
      p.style.left = rnd(4, 92).toFixed(1) + '%';
      p.style.width = rnd(14, 26).toFixed(1) + 'px';
      p.style.setProperty('--py', rnd(stageH * 0.7, stageH).toFixed(0) + 'px');
      p.style.setProperty('--sway', rnd(16, 40).toFixed(0) + 'px');
      p.style.setProperty('--ps', rnd(0.7, 1.4).toFixed(2) + 's');
      /* 速度相近的一阵风：落距大者飘得久（140~200px/s） */
      var pd = rnd(stageH * 0.7, stageH) / rnd(140, 200);
      p.style.setProperty('--pd', pd.toFixed(2) + 's');
      /* 负延迟=出生即在半空（全场从上到下同时有瓣）；正延迟=稍后自页顶续入 */
      var delay = rnd(-pd * 0.6, 0.6);
      p.style.setProperty('--pdel', delay.toFixed(2) + 's');
      stage.appendChild(p);
      /* 动画结束后移除，不留残片 */
      window.setTimeout(function () { if (p.parentNode) p.parentNode.removeChild(p); }, (delay + pd + 0.4) * 1000);
    }
  }

  function switchView(name) {
    if (leaving || name === state.view) return;
    var cur = stage.querySelector('.view.is-active');
    var next = stage.querySelector('.view[data-view-panel="' + name + '"]');
    if (!cur || !next) return;
    leaving = true;
    state.view = name;
    syncMenu(name);
    /* 数据先行渲染，翻页到位时已是新内容 */
    if (name === 'day') { state.offset = 0; updateShuttle(); renderDay(todayStr()); }
    else if (name === 'week') renderWeek();
    else if (name === 'month') renderMonth();
    else if (name === 'report') renderReport();
    else if (name === 'cycle') renderCyclePlans();
    else if (name === 'settings') renderSettings();
    /* 翻页生风：三片花瓣自页顶飘落（旧的水墨大圆圈已弃用） */
    spawnTurnPetals();
    /* 旧页翻出 */
    cur.classList.remove('is-active');
    cur.classList.add('is-leaving');
    /* 新页翻入 */
    window.setTimeout(function () {
      cur.classList.remove('is-leaving');
      next.classList.add('is-active', 'is-entering');
      window.setTimeout(function () {
        next.classList.remove('is-entering');
        leaving = false;
      }, 800);
    }, 180);
  }

  /* ═══ 十二、事件绑定 ═══ */
  function bind() {
    /* 侧边栏菜单 */
    menuTargets.forEach(function (b) {
      b.addEventListener('click', function () { switchView(b.getAttribute('data-target')); });
    });
    /* 「查看历史」已改为常开展示，无需折叠交互 */

    /* 设置页按钮 */
    $('set-data-pick').addEventListener('click', function () { settingsPick('data_dir'); });
    $('set-data-default').addEventListener('click', function () { settingsClear('data_dir'); });
    $('set-photos-pick').addEventListener('click', function () { settingsPick('photos_dir'); });
    $('set-photos-clear').addEventListener('click', function () { settingsClear('photos_dir'); });
    $('set-sounds-pick').addEventListener('click', function () { settingsPick('sounds_dir'); });
    $('set-sounds-clear').addEventListener('click', function () { settingsClear('sounds_dir'); });

    /* 走势图控制条：范围/横轴/纵轴切换 */
    var reportView = document.querySelector('.view-report');
    reportView.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('.rt-controls button') : null;
      if (!btn) return;
      var ctl = btn.closest('.rt-controls');
      var chart = ctl.getAttribute('data-chart');
      var k = btn.getAttribute('data-k');
      var v = btn.getAttribute('data-v');
      var t = state.trend[chart];
      if (k === 'range') t.range = parseInt(v, 10);
      else t[k] = v;
      renderTrendCharts();
    });
    /* 走势图「定位」：选日期即跳转钉住 */
    var jumpComp = $('rt-jump-comp');
    if (jumpComp) jumpComp.addEventListener('change', function () { if (jumpComp.value) jumpTrend('comp', jumpComp.value); });
    var jumpWork = $('rt-jump-work');
    if (jumpWork) jumpWork.addEventListener('change', function () { if (jumpWork.value) jumpTrend('work', jumpWork.value); });

    /* 昨日/明日穿梭 */
    $('shuttle-prev').addEventListener('click', function () { setOffset(state.offset - 1); });
    $('shuttle-next').addEventListener('click', function () { setOffset(state.offset + 1); });
    shuttleLabel.addEventListener('click', function () { setOffset(0); });

    /* 添花签 */
    addBtn.addEventListener('click', openAddRow);

    /* 周期计添项 */
    if (addCycleBtn) addCycleBtn.addEventListener('click', openCycleAddRow);

    /* 今日总结保存 */
    daySummarySave.addEventListener('click', function () {
      Store.setSummary(todayStr(), daySummary.value.trim());
      daySummarySave.textContent = '已存';
      window.setTimeout(function () { daySummarySave.textContent = '存'; }, 1500);
    });
    daySummary.addEventListener('input', function () {
      daySummarySave.textContent = '存';
    });

    /* 谋明日抽屉 */
    $('plan-tomorrow').addEventListener('click', openDrawer);
    $('drawer-close').addEventListener('click', closeDrawer);
    $('drawer-save').addEventListener('click', closeDrawer);   /* 数据实时已存，封缄即收卷 */
    drawerMask.addEventListener('click', closeDrawer);
    $('tomorrow-add-btn').addEventListener('click', function () {
      addTomorrowCard(tomorrowInput.value.trim());
      tomorrowInput.value = '';
    });
    tomorrowInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        addTomorrowCard(tomorrowInput.value.trim());
        tomorrowInput.value = '';
      }
    });

    /* 月导航与侧卷轴 */
    $('month-prev').addEventListener('click', function () {
      state.monthAnchor = new Date(state.monthAnchor.getFullYear(), state.monthAnchor.getMonth() - 1, 1);
      renderMonth();
    });
    $('month-next').addEventListener('click', function () {
      state.monthAnchor = new Date(state.monthAnchor.getFullYear(), state.monthAnchor.getMonth() + 1, 1);
      renderMonth();
    });
    $('month-today').addEventListener('click', function () {
      state.monthAnchor = new Date();
      renderMonth();
    });
    /* 周期计月历导航 */
    $('cycle-cal-prev').addEventListener('click', function () {
      cycleCalAnchor = new Date(cycleCalAnchor.getFullYear(), cycleCalAnchor.getMonth() - 1, 1);
      renderCycleCalendar();
    });
    $('cycle-cal-next').addEventListener('click', function () {
      cycleCalAnchor = new Date(cycleCalAnchor.getFullYear(), cycleCalAnchor.getMonth() + 1, 1);
      renderCycleCalendar();
    });
    $('cycle-cal-today').addEventListener('click', function () {
      cycleCalAnchor = new Date();
      renderCycleCalendar();
    });
    $('ms-close').addEventListener('click', closeMonthScroll);
    /* 点击漏窗框（非日期格）也可收起侧卷轴 */
    $('lattice-window').addEventListener('click', function (e) {
      var onFrame = e.target.closest && e.target.closest('.lattice-svg');
      if (onFrame && state.monthSelected) closeMonthScroll();
    });

    /* Esc 收抽屉、收月侧卷轴 */
    window.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      closeDrawer();
      if (state.monthSelected) closeMonthScroll();
    });

    /* 竹片滑出动画结束后移除 animation，让收起时能平滑滑回捆中 */
    weekDetail.addEventListener('animationend', function (e) {
      if (e.target.classList && e.target.classList.contains('bamboo-slip')) {
        e.target.style.animation = 'none';
      }
    });
  }

  /* ═══ 十三、启动 ═══ */
  document.body.classList.toggle('is-tauri', IS_TAURI);
  Store.init(function () {
    state.monthAnchor = new Date();
    Store.autoMarkPastCyclePlans();
    bind();
    syncMenu('day');
    updateShuttle();
    renderDay(todayStr());
  });

  /* Tauri：回到前台时重取 data.json（浮窗窗口在共享写数据），并重绘当前视图 */
  if (IS_TAURI) {
    window.addEventListener('focus', function () {
      Store.init(function () {
        Store.autoMarkPastCyclePlans();
        if (state.view === 'day') renderDay(todayStr());
        else if (state.view === 'week') renderWeek();
        else if (state.view === 'month') renderMonth();
        else if (state.view === 'report') renderReport();
        else if (state.view === 'cycle') renderCyclePlans();
      });
    });
    /* 浮窗「结束」交棒主窗（Rust 侧 emit）：重读数据 → 回到今日花签 → 全部完成则西湖骤雨庆祝 */
    window.__TAURI__.event.listen('fusheng-finished', function () {
      Store.init(function () {
        state.offset = 0;
        updateShuttle();
        if (state.view === 'day') renderDay(todayStr());
        else switchView('day');
        var items = Store.day(todayStr());
        if (items.length > 0 && items.every(function (x) { return x.done; }) &&
            window.FushengFX && typeof FushengFX.celebrate === 'function') {
          FushengFX.celebrate();
        }
      });
    });
  }
})();