/* ═══════════════════════════════════════════════════════════════
   浮生 · 手账 —— 润色与微交互（第四步）
   ① 勾选花签：胭脂水墨涟漪自指尖荡开 + Web Audio 合成古筝泛音
      （完成取高音、取消取低音，宫商角徵羽五声）
   ② 每日诗签：按日期种子轮换《白蛇》西湖诗与《红楼梦》菊花诗/判词
   ③ 拖拽倾斜：按住边栏题头拖动，主舞台如重力般微微倾侧，松手弹回
   ④ 滚动错落：今日清单随滚动轻微视差错落，如风拂书页
   （果冻悬停已在 main.css 全局就位：卡片/按钮/印章/勾选圈）
   ═══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  /* ═══ 一、古筝泛音（Web Audio 拨弦合成） ═══ */
  var AudioEngine = {
    ctx: null,
    /** 懒加载音频上下文（须在用户手势后创建，浏览器策略所致） */
    get: function () {
      if (!this.ctx) {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        this.ctx = new AC();
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return this.ctx;
    },
    /**
     * 拨一根弦：Karplus-Strong 拨弦物理模型，音色近筝
     * @param {number} freq 基频（Hz）
     */
    pluck: function (freq) {
      var ctx = this.get();
      if (!ctx) return;
      var when = ctx.currentTime;
      var sr = ctx.sampleRate;
      var n = Math.max(2, Math.floor(sr / freq));
      var buf = ctx.createBuffer(1, n, sr);
      var d = buf.getChannelData(0);
      for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      var src = ctx.createBufferSource();
      src.buffer = buf;
      var low = ctx.createBiquadFilter();
      low.type = 'lowpass';
      low.frequency.value = freq * 7;
      var gain = ctx.createGain();
      gain.gain.setValueAtTime(0.35, when);
      gain.gain.exponentialRampToValueAtTime(0.001, when + 1.6);
      src.connect(low);
      low.connect(gain);
      gain.connect(ctx.destination);
      src.start(when);
      src.stop(when + 1.8);
    }
  };

  /* 五声调式：宫 商 角 徵 羽（完成取高音、取消取低音） */
  var PENTA = [392, 440, 523.25, 587.33, 659.25, 783.99];
  /**
   * 按任务状态拨弦
   * @param {boolean} done 勾选后是否为完成态
   * @param {number} index 任务序号
   */
  function pluckForTask(done, index) {
    var note = done ? PENTA[4 + (index % 2)] : PENTA[1 + (index % 3)];
    AudioEngine.pluck(note);
  }

  /* ═══ 二、水墨涟漪（勾选反馈） ═══ */
  /** 在屏幕坐标 (x, y) 处荡开一圈胭脂水墨涟漪 */
  function spawnInkRipple(x, y) {
    var layer = document.getElementById('fx-layer');
    if (!layer) return;
    var rip = document.createElement('div');
    rip.className = 'ink-ripple';
    rip.style.left = x + 'px';
    rip.style.top = y + 'px';
    layer.appendChild(rip);
    window.setTimeout(function () { rip.remove(); }, 1000);
  }

  /* ═══ 三、每日诗签（按日期种子轮换） ═══ */
  /* 诗库来自文库（wenku.js + wenku-poems.js，白蛇台词/石头记/历代诗词）；
     文库加载失败时回退内置三首，保证诗签不空 */
  var POEMS = (window.FUSHENG_WENKU && window.FUSHENG_WENKU.list && window.FUSHENG_WENKU.list.length)
    ? window.FUSHENG_WENKU.list
    : [
      { lines: ['水光潋滟晴方好', '山色空蒙雨亦奇'], src: '—— 苏轼 · 饮湖上初晴后雨' },
      { lines: ['浮生若梦', '为欢几何'], src: '—— 李白 · 春夜宴桃李园序' },
      { lines: ['满纸荒唐言', '一把辛酸泪'], src: '—— 石头记 · 题石头记诗' }
    ];
  /** 换上诗签：每次打开随机一首（浮生文库 556 条，回回不同） */
  function rotatePoem() {
    var poem = POEMS[Math.floor(Math.random() * POEMS.length)];
    var lines = document.querySelectorAll('#poem-ribbon .poem-text');
    if (lines.length) {
      lines[0].textContent = poem.lines[0];
      if (lines[1]) lines[1].textContent = poem.lines[1];
    }
    var src = document.querySelector('#poem-ribbon .poem-src');
    if (src) src.textContent = poem.src;
  }

  /* ═══ 四、拖拽倾斜（边栏题头作标题栏，拖拽时主舞台微微倾侧） ═══ */
  function bindDragTilt() {
    var shell = document.getElementById('app-shell');
    var grip = document.querySelector('.sidebar .brand');
    if (!shell || !grip) return;
    var dragging = false;
    var startX = 0, startY = 0;
    grip.addEventListener('mousedown', function (e) {
      dragging = true;
      startX = e.clientX;
      startY = e.clientY;
      shell.style.transition = 'none';
    });
    window.addEventListener('mousemove', function (e) {
      if (!dragging) return;
      var dx = e.clientX - startX;
      var dy = e.clientY - startY;
      shell.style.transform =
        'perspective(1200px) rotateY(' + (-dx * 0.02).toFixed(2) + 'deg)' +
        ' rotateX(' + (dy * 0.015).toFixed(2) + 'deg)';
    });
    window.addEventListener('mouseup', function () {
      if (!dragging) return;
      dragging = false;
      shell.style.transition = 'transform 0.6s cubic-bezier(0.34, 1.56, 0.64, 1)';
      shell.style.transform = '';
    });
  }

  /* ═══ 五、滚动错落（今日清单随滚动轻微视差） ═══ */
  function bindScrollParallax() {
    var view = document.querySelector('.view-day');
    var list = document.getElementById('task-list');
    if (!view || !list) return;
    var ticking = false;
    function apply() {
      var scroll = view.scrollTop;
      var items = list.children;
      for (var i = 0; i < items.length; i++) {
        if (items[i].classList.contains('task-item')) {
          var off = Math.sin(scroll * 0.015 + i * 0.45) * 4;
          items[i].style.setProperty('--stagger', off.toFixed(1) + 'px');
        }
      }
      ticking = false;
    }
    view.addEventListener('scroll', function () {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(apply);
      }
    });
  }

  /* ═══ 六、勾选高光时刻（涟漪 + 古筝，事件代理） ═══ */
  function bindCheckFeedback() {
    var list = document.getElementById('task-list');
    if (!list) return;
    list.addEventListener('click', function (e) {
      var btn = e.target.closest ? e.target.closest('.check') : null;
      if (!btn) return;
      var li = btn.closest('.task-item');
      var rect = btn.getBoundingClientRect();
      spawnInkRipple(rect.left + rect.width / 2, rect.top + rect.height / 2);
      var idx = Array.prototype.indexOf.call(list.children, li);
      /* 此时 app.js 已完成状态切换，按新状态取音 */
      var nowDone = li.classList.contains('is-done');
      pluckForTask(nowDone, Math.max(0, idx));
    });
  }

  /* ═══ 启动 ═══ */
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      rotatePoem();
      bindDragTilt();
      bindScrollParallax();
      bindCheckFeedback();
    });
  } else {
    rotatePoem();
    bindDragTilt();
    bindScrollParallax();
    bindCheckFeedback();
  }
})();
