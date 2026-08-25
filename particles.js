/* ═══════════════════════════════════════════════════════════════
   浮生 · 手账 —— 粒子与揭幕系统（第二步）
   ① 冷启动揭幕（两幕）：
      第一幕 · 粒子成伞：近六百枚黛蓝粒子自屏幕边缘以弧线飞入（墨迹拖尾），
        汇聚成一柄俯视油纸伞（十二段裙边 + 密排伞骨 + 伞面晕点 + 金伞顶），
        维持 0.7 秒（缓缓旋转 + 呼吸起伏）后温和散开；
      第二幕 · 照片铺满：随机照片（或荷叶占位）自极小放大直至占满全屏
        （object-fit: cover / SVG slice 保证铺满）。
      照片来源 photos/manifest.json（文件名清单），每次启动随机取一张；
      无照片目录时以荷叶占位。第五步由 Tauri 改为读取用户指定照片夹。
      同时支持 sounds/manifest.json 随机音效（启动时播放；浏览器自动播放
      被拦截时，会在用户第一次点击后补播；第五步由 Tauri 解除限制）。
   ② 西湖骤雨：今日任务全部完成时，满屏飘落荷花花瓣与旋转小油纸伞，
      背景浮现烟雨滤镜；3 秒后或点击任意位置优雅淡出。
      app.js 调用 window.FushengFX.celebrate() 触发。
   ═══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var TAU = Math.PI * 2;

  /** 随机数 [a, b) */
  function rand(a, b) { return a + Math.random() * (b - a); }
  /** 随机整数 [a, b] */
  function randInt(a, b) { return Math.floor(rand(a, b + 1)); }
  /** 钳制到 [lo, hi] */
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  /** 先急后缓 */
  function easeOutCubic(t) { t = clamp(t, 0, 1); return 1 - Math.pow(1 - t, 3); }

  /* 全局命名空间（第三步 app.js 通过它触发庆祝） */
  window.FushengFX = window.FushengFX || {};

  /* ════════════════ 一、启动揭幕：粒子成伞 → 照片铺满 ════════════════ */
  /** 照片目录（相对 index.html / exe 同目录；第五步由 Tauri 读取用户指定目录） */
  FushengFX.photoDir = 'photos';
  /** 音效目录（同上机制；无清单则静默） */
  FushengFX.soundDir = 'sounds';

  function startSplashAnimation() {
    var splash = document.getElementById('splash');
    if (!splash) return;
    var canvas = document.getElementById('splash-canvas');
    var box = document.getElementById('splash-photo-box');
    var img = document.getElementById('splash-photo-img');
    var title = splash.querySelector('.splash-title');
    var ctx = canvas ? canvas.getContext('2d') : null;
    if (!ctx) return;

    splash.classList.remove('is-off');

    /* ── 画布适配（高分屏） ── */
    var w = 0, h = 0;
    function resize() {
      var dpr = window.devicePixelRatio || 1;
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = w + 'px';
      canvas.style.height = h + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    /* ── 油纸伞几何（俯视） ── */
    var cx = 0, cy = 0, R = 0;
    /** 裙边弧顶点 */
    function edge(a) { return { x: cx + Math.cos(a) * R, y: cy + Math.sin(a) * R }; }
    /** 十二段内凹裙边采样（每段 16 点 → 192 枚），凹口明显 */
    function canopyPoints() {
      var pts = [];
      var n = 12;
      for (var k = 0; k < n; k++) {
        var p0 = edge(k * TAU / n);
        var p1 = edge((k + 1) * TAU / n);
        var midx = (p0.x + p1.x) / 2;
        var midy = (p0.y + p1.y) / 2;
        var len = Math.hypot(midx - cx, midy - cy) || 1;
        /* 控制点朝伞心回缩 12% → 内凹裙摆更明显 */
        var ctrlx = midx - (midx - cx) / len * R * 0.12;
        var ctrly = midy - (midy - cy) / len * R * 0.12;
        for (var i = 0; i <= 15; i++) {
          var t = i / 15, mt = 1 - t;
          pts.push({
            x: mt * mt * p0.x + 2 * mt * t * ctrlx + t * t * p1.x,
            y: mt * mt * p0.y + 2 * mt * t * ctrlx + t * t * p1.y,
            arcMid: Math.abs(t - 0.5) < 0.18   /* 凹口处标记，用于提亮 */
          });
        }
      }
      return pts;
    }
    /** 十二伞骨（每骨 24 点 → 288 枚），亮白密排，与裙边疏密相称 */
    function ribPoints() {
      var pts = [];
      for (var k = 0; k < 12; k++) {
        var p = edge(k * TAU / 12);
        for (var i = 1; i <= 24; i++) {
          pts.push({ x: cx + (p.x - cx) * i / 24, y: cy + (p.y - cy) * i / 24 });
        }
      }
      return pts;
    }
    /** 伞面晕点（半径开方分布 → 150 枚），让伞有“面”的质感 */
    function fillPoints() {
      var pts = [];
      for (var i = 0; i < 150; i++) {
        var a = rand(0, TAU);
        var rr = Math.sqrt(Math.random()) * R * 0.96;
        pts.push({ x: cx + Math.cos(a) * rr, y: cy + Math.sin(a) * rr });
      }
      return pts;
    }
    /** 伞顶（14 枚） */
    function capPoints() {
      var pts = [];
      for (var i = 0; i < 14; i++) {
        var a = i * TAU / 14;
        pts.push({ x: cx + Math.cos(a) * R * 0.09, y: cy + Math.sin(a) * R * 0.09 });
      }
      return pts;
    }

    /** 目标点池：156 + 60 + 170 + 14 = 400 枚 */
    var targets = [];
    function buildTargets() {
      cx = w / 2;
      cy = h * 0.54;
      R = Math.min(w, h) * 0.32;
      /* 标注每点身份：canopy=裙边 / rib=伞骨 / fill=伞面 / cap=伞顶 */
      function tag(pts, type) {
        pts.forEach(function (p) { p.type = type; });
        return pts;
      }
      targets = tag(canopyPoints(), 'canopy')
        .concat(tag(ribPoints(), 'rib'), tag(fillPoints(), 'fill'), tag(capPoints(), 'cap'));
      /* 伞顶隆起：按半径给每点一个穹顶高度（中心最高、伞缘归零），
         深穹顶 + 大倾斜，伞骨随穹顶弯曲，投影后伞面弧度清晰可见 */
      var dome = R * 0.75;
      targets.forEach(function (p) {
        var rr = Math.hypot(p.x - cx, p.y - cy) / R;
        p.z0 = dome * Math.cos(Math.min(rr, 1) * Math.PI / 2);
      });
    }

    /* ── 3D 投影：伞面绕自身法线旋转、绕 x 轴倾斜、透视投影 ── */
    var TILT = 1.10;      /* 伞面与屏幕的夹角（弧度）：约 63°，侧俯视角度，伞面弧度尽显 */
    var FOCAL = 700;      /* 透视焦距（越小纵深越夸张） */
    /**
     * 把伞面相对坐标 (tx, ty) 与穹顶高度 z0 投影到屏幕
     * @param {number} ang  伞面自转角
     * @param {number} tilt 当前倾斜角（含俯仰呼吸）
     * @returns {{x:number, y:number, k:number}} 屏幕坐标与透视缩放比
     */
    function project3D(tx, ty, z0, ang, tilt) {
      var cosA = Math.cos(ang), sinA = Math.sin(ang);
      var X = tx * cosA - ty * sinA;
      var Y = tx * sinA + ty * cosA;
      var cosT = Math.cos(tilt), sinT = Math.sin(tilt);
      /* 绕 x 轴倾斜：z' = y·sinT + z0·cosT（z0 即伞顶隆起，近屏幕为正） */
      var Z = Y * sinT + z0 * cosT;
      var k = FOCAL / (FOCAL + Z);
      return { x: cx + X * k, y: cy + (Y * cosT - z0 * sinT) * k, k: k };
    }

    /* ── 雾点精灵：如墨滴渗纸——椭圆雾核 + 卫星墨渍 + 白芯 ── */
    var sprites = [];
    function buildSprites() {
      var specs = [
        { rgb: '122,184,212', s: 20 },   /* 0 内圈天青蓝 */
        { rgb: '74,127,165', s: 20 },    /* 1 中黛蓝 */
        { rgb: '47,95,120', s: 20 },     /* 2 伞缘黛青 */
        { rgb: '223,240,247', s: 14 },   /* 3 高光（伞骨） */
        { rgb: '125,111,168', s: 18 },   /* 4 黛紫点缀 */
        { rgb: '95,185,165', s: 18 },    /* 5 碧青点缀 */
        { rgb: '233,196,106', s: 10 },   /* 6 洒金尘 / 金伞顶 */
        { rgb: '227,154,166', s: 20 }    /* 7 藕粉微晕 */
      ];
      sprites = specs.map(function (sp) {
        var c = document.createElement('canvas');
        c.width = sp.s * 4;
        c.height = sp.s * 4;
        var g = c.getContext('2d');
        var m = sp.s * 2;
        /* 主雾核：随机方向略拉伸的椭圆，如墨滴渗开 */
        g.save();
        g.translate(m, m);
        g.rotate(rand(0, TAU));
        g.scale(1, rand(0.8, 0.96));
        var grad = g.createRadialGradient(0, 0, 0, 0, 0, sp.s);
        grad.addColorStop(0, 'rgba(255,255,255,0.95)');
        grad.addColorStop(0.2, 'rgba(' + sp.rgb + ',0.9)');
        grad.addColorStop(0.5, 'rgba(' + sp.rgb + ',0.32)');
        grad.addColorStop(1, 'rgba(' + sp.rgb + ',0)');
        g.fillStyle = grad;
        g.beginPath();
        g.arc(0, 0, sp.s, 0, TAU);
        g.fill();
        g.restore();
        /* 卫星墨渍：核心四周 4 颗不规则小渍，如笔尖溅墨 */
        for (var i = 0; i < 4; i++) {
          var a = rand(0, TAU);
          var d = rand(sp.s * 0.8, sp.s * 1.25);
          var rs = rand(sp.s * 0.18, sp.s * 0.4);
          var sx2 = m + Math.cos(a) * d;
          var sy2 = m + Math.sin(a) * d;
          var g2 = g.createRadialGradient(sx2, sy2, 0, sx2, sy2, rs);
          g2.addColorStop(0, 'rgba(' + sp.rgb + ',0.5)');
          g2.addColorStop(1, 'rgba(' + sp.rgb + ',0)');
          g.fillStyle = g2;
          g.beginPath();
          g.arc(sx2, sy2, rs, 0, TAU);
          g.fill();
        }
        return { c: c, s: sp.s };
      });
    }

    var particles = [];
    function buildParticles() {
      particles = targets.map(function (t) {
        /* 自屏幕边缘随机入场 */
        var side = randInt(0, 3);
        var sx, sy;
        if (side === 0) { sx = rand(0, w); sy = -12; }
        else if (side === 1) { sx = rand(0, w); sy = h + 12; }
        else if (side === 2) { sx = -12; sy = rand(0, h); }
        else { sx = w + 12; sy = rand(0, h); }
        /* 空间层次：0 近景（大、亮、快）/ 1 中景 / 2 远景（小、淡、慢）；伞骨与裙边凹口始终近景 */
        var rd = Math.random();
        var d = rd < 0.3 ? 0 : (rd < 0.75 ? 1 : 2);
        if (t.type === 'rib' || t.arcMid) d = 0;
        /* 配色：金伞顶、亮白伞骨与裙边凹口、近景天青、远景紫黛 */
        var rr = Math.hypot(t.x - cx, t.y - cy) / R;
        var spr;
        if (t.type === 'cap') spr = 6;
        else if (t.type === 'rib' || t.arcMid) spr = 3;
        else if (d === 2) spr = Math.random() < 0.35 ? 4 : 2;
        else if (t.type === 'fill') spr = rr < 0.45 ? (d === 0 ? 0 : 1) : 1;
        else spr = rr > 0.78 ? 2 : 1;
        /* 色感点缀：少量紫调与青碧，如墨色折射 */
        if (t.type !== 'cap' && t.type !== 'rib' && !t.arcMid && d !== 2) {
          var tint = Math.random();
          if (tint < 0.08) spr = 4;
          else if (tint < 0.15) spr = 5;
        }
        /* 藕粉微晕：约 12% 粒子带第二层暖色（伞骨裙边保持纯白） */
        var sec = d !== 2 && t.type !== 'rib' && !t.arcMid && Math.random() < 0.12;
        /* 弧线轨迹：中点沿垂直方向鼓出（风裹着墨点飞入），近景鼓幅更大 */
        return {
          sx: sx, sy: sy, tx: t.x, ty: t.y,
          z0: t.z0,                             /* 穹顶高度（勿漏，否则投影为 NaN） */
          depth: d,
          delay: d === 0 ? rand(0, 0.19) : (d === 1 ? rand(0.08, 0.3) : rand(0.19, 0.45)),  /* 随 600ms 飞入同步缩短，迟到粒子也能走完弧线，无跳变 */
          bulge: rand(-150, 150) * (d === 0 ? 1.3 : (d === 2 ? 0.7 : 1)),
          spr: spr,
          sec: sec,
          scale: t.type === 'cap' ? rand(1.6, 2.2)
            : (t.type === 'rib' ? rand(1.3, 1.8)
            : (t.arcMid ? rand(1.2, 1.7)
            : (d === 0 ? rand(1.2, 1.9) : (d === 1 ? rand(0.85, 1.3) : rand(0.5, 0.8))))),
          tw: rand(0, TAU),                      /* 微光相位 */
          alpha: (t.type === 'rib' || t.arcMid) ? 1 : (d === 0 ? rand(0.85, 1) : (d === 1 ? rand(0.65, 0.9) : rand(0.4, 0.65)))
        };
      });
      /* 洒金：6 枚金尘随机落在伞内，呼应洒金宣纸 */
      for (var i = 0; i < 6; i++) {
        var idx = randInt(0, particles.length - 1);
        if (targets[idx].type !== 'cap') particles[idx].spr = 6;
      }
    }

    /** 弧线轨迹上的一点：起点 → 终点，中点鼓出 bulge（垂直方向） */
    function arcPoint(p, k) {
      var mx = (p.sx + p.tx) / 2;
      var my = (p.sy + p.ty) / 2;
      var dx = p.tx - p.sx;
      var dy = p.ty - p.sy;
      var len = Math.hypot(dx, dy) || 1;
      var px = -dy / len, py = dx / len;         /* 垂直单位向量 */
      var mt = 1 - k;
      return {
        x: mt * mt * p.sx + 2 * mt * k * (mx + px * p.bulge) + k * k * p.tx,
        y: mt * mt * p.sy + 2 * mt * k * (my + py * p.bulge) + k * k * p.ty
      };
    }

    /** 按精灵序号画一枚雾点 */
    function dotSpr(sprIdx, scale, x, y, alpha) {
      if (alpha <= 0.02) return;
      var spr = sprites[sprIdx];
      var s = spr.s * scale;
      ctx.globalAlpha = alpha;
      ctx.drawImage(spr.c, x - s, y - s, s * 2, s * 2);
    }
    /** 画一枚粒子（默认用自身精灵与尺寸） */
    function dot(p, x, y, alpha) {
      dotSpr(p.spr, p.scale, x, y, alpha);
    }

    /* ── 状态机：fly(600ms) → hold(700ms) → scatter(400ms) → photo(1.25s+0.45s) → 揭幕
       2026-08-14 开场提速：总时长约 6 秒 → 4 秒。四段同步缩短、
       成伞停留仍是主角，收尾不拖沓；配套细节见 holdRot / scatter / delay ── */
    var phase = 'fly';
    var tPhaseStart = 0;
    var lastNow = 0;
    var holdRot = 0;
    var FLY_MS = 600, HOLD_MS = 700, SCATTER_MS = 400;
    var scatterDir = [];
    var titleFaded = false;
    var finished = false;
    var loadedPhoto = null;
    var startupAudio = null;
    var pendingAudio = null;
    var rafId = 0;

    function beginScatter() {
      /* 从当前 3D 投影位置出发，直向外飘散（不螺旋，避免晕眩） */
      var tilt = TILT * (1 + 0.12 * Math.sin(performance.now() / 380));
      scatterDir = particles.map(function (p) {
        var pr = project3D(p.tx - cx, p.ty - cy, p.z0, holdRot, tilt);
        return {
          ox: pr.x, oy: pr.y,
          a: rand(0, TAU),
          /* 近景散得更快，散场也有纵深（散场变短，飘速略提） */
          v: rand(220, 500) * (1 + (2 - p.depth) * 0.15)
        };
      });
      phase = 'scatter';
      tPhaseStart = performance.now();
    }

    /** 第二幕：照片自小放大铺满 */
    function enterPhoto() {
      phase = 'photo';
      cancelAnimationFrame(rafId);
      ctx.clearRect(0, 0, w, h);
      box.classList.add('is-zoom');
      if (loadedPhoto) {
        img.src = loadedPhoto.src;
        img.hidden = false;
        window.requestAnimationFrame(function () {
          img.classList.add('is-on');
        });
      }
      window.setTimeout(finish, 1250 + 450);   /* 照片放大 1.25s（main.css 已同步）+ 停留 0.45s 后散场 */
    }

    /** 揭幕收尾：淡出遮罩并复位 */
    function finish() {
      if (finished) return;
      finished = true;
      /* 启动音效淡出 */
      if (startupAudio) {
        var a = startupAudio;
        startupAudio = null;
        var iv = window.setInterval(function () {
          a.volume = Math.max(0, a.volume - 0.15);
          if (a.volume <= 0) {
            a.pause();
            window.clearInterval(iv);
          }
        }, 100);
      }
      splash.classList.add('is-hiding');
      window.removeEventListener('resize', onResize);
      window.setTimeout(function () {
        splash.classList.add('is-off');
        splash.classList.remove('is-hiding');
        box.classList.remove('is-zoom');
        if (img) {
          img.classList.remove('is-on');
          img.hidden = true;
          img.removeAttribute('src');
        }
        if (title) title.classList.remove('is-fading');
        ctx.clearRect(0, 0, w, h);
      }, 650);
    }

    function frame(now) {
      var dt = Math.min(0.05, (now - lastNow) / 1000) || 0.016;
      lastNow = now;

      if (phase === 'fly') {
        /* 墨迹拖尾：盖半透明纸色留下轨迹，再切 additive 画发光雾点 */
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = 'rgba(248, 242, 227, 0.30)';
        ctx.fillRect(0, 0, w, h);
        ctx.globalCompositeOperation = 'lighter';
        var t = (now - tPhaseStart) / FLY_MS;
        if (t >= 1) {
          t = 1;
          phase = 'hold';
          tPhaseStart = now;
        }
        for (var i = 0; i < particles.length; i++) {
          var p = particles[i];
          var k = easeOutCubic(t - p.delay * 0.5);
          var pt = arcPoint(p, k);
          dot(p, pt.x, pt.y, p.alpha * (0.2 + 0.8 * k));
        }
      } else if (phase === 'hold') {
        var ht = (now - tPhaseStart) / HOLD_MS;
        if (ht >= 1) { beginScatter(); }
        /* 成伞后归于平静：擦净墨痕，只留缓缓旋转的干净粒子伞 */
        ctx.clearRect(0, 0, w, h);
        ctx.globalCompositeOperation = 'lighter';
        /* 伞后大雾光晕，随呼吸脉动 */
        var haloR = R * 1.35 * (1 + Math.sin(now / 260) * 0.03);
        var hg = ctx.createRadialGradient(cx, cy, 0, cx, cy, haloR);
        hg.addColorStop(0, 'rgba(122,184,212,0.10)');
        hg.addColorStop(1, 'rgba(122,184,212,0)');
        ctx.fillStyle = hg;
        ctx.beginPath();
        ctx.arc(cx, cy, haloR, 0, TAU);
        ctx.fill();
        /* 真 3D：成伞后缓缓翻起倾斜角与伞顶隆起，随后随呼吸俯仰；透视投影近大远小 */
        var rise = Math.min(1, ht / 0.45);
        var tiltBase = TILT * rise;
        var tilt = tiltBase * (1 + 0.12 * Math.sin(now / 380));
        holdRot += dt * 0.3;   /* 停留变短，转速略提，伞不显呆滞 */
        var breath = 1 + Math.sin(now / 260) * 0.012;
        for (var j = 0; j < particles.length; j++) {
          var q = particles[j];
          var pr = project3D((q.tx - cx) * breath, (q.ty - cy) * breath, q.z0 * rise, holdRot, tilt);
          var twinkle = 0.82 + 0.18 * Math.sin(now / 320 + q.tw);
          /* 金尘闪得更灵 */
          if (q.spr === 6) twinkle = 0.55 + 0.45 * Math.abs(Math.sin(now / 240 + q.tw));
          dotSpr(q.spr, q.scale * pr.k, pr.x, pr.y, q.alpha * twinkle);
          /* 藕粉微晕：第二层暖色随呼吸时隐时现 */
          if (q.sec) {
            dotSpr(7, q.scale * pr.k * 1.15, pr.x, pr.y,
              q.alpha * twinkle * (0.35 + 0.3 * Math.sin(now / 640 + q.tw)));
          }
        }
      } else if (phase === 'scatter') {
        var st = (now - tPhaseStart) / SCATTER_MS;
        if (st >= 1) { enterPhoto(); return; }
        /* 温和收尾：擦净拖尾，粒子直向外飘散并快速隐去 */
        ctx.clearRect(0, 0, w, h);
        ctx.globalCompositeOperation = 'lighter';
        for (var m = 0; m < particles.length; m++) {
          var r = particles[m];
          var d = scatterDir[m];
          var dist = d.v * st;
          dot(r,
            d.ox + Math.cos(d.a) * dist,
            d.oy + Math.sin(d.a) * dist + 130 * st * st,
            r.alpha * (1 - st));
        }
      }

      if (phase === 'done') { finish(); return; }
      rafId = requestAnimationFrame(frame);
    }

    /* 窗口变化：重新铺伞 */
    function onResize() {
      resize();
      buildTargets();
      for (var i = 0; i < particles.length && i < targets.length; i++) {
        particles[i].tx = targets[i].x;
        particles[i].ty = targets[i].y;
      }
    }
    window.addEventListener('resize', onResize);

    resize();
    buildSprites();
    buildTargets();
    buildParticles();
    lastNow = performance.now();
    tPhaseStart = lastNow;
    rafId = requestAnimationFrame(frame);

    /* 照片预载：与第一幕粒子并行；进入第二幕时若已就绪则换上去 */
    FushengFX.pickPhoto().then(function (photo) {
      if (photo) loadedPhoto = photo;
    });

    /* 启动音效：随机取一首（Tauri 优先用户音效文件夹；浏览器用 manifest/编号探测）；
       浏览器自动播放被拦时，等第一次点击补播 */
    (window.__TAURI__
      ? window.__TAURI__.core.invoke('get_config').then(function (cfg) {
          var dir = cfg && cfg.sounds_dir;
          if (!dir) return null;
          return window.__TAURI__.core.invoke('scan_media', { dir: dir, exts: ['mp3', 'wav', 'ogg'] })
            .then(function (names) {
              if (!names || !names.length) return null;
              var n = names[Math.floor(Math.random() * names.length)];
              return window.__TAURI__.core.convertFileSrc(dir.replace(/\\/g, '/') + '/' + n);
            });
        }).catch(function () { return null; })
      : Promise.resolve(null)
    )
      .then(function (tauriSrc) {
        if (tauriSrc) return tauriSrc;
        return pickFromManifest(FushengFX.soundDir)
          .then(function (name) { return name || probeAudio(FushengFX.soundDir); });
      })
      .then(function (name) {
        if (!name) return;
        var audio = new Audio(name);
        audio.volume = 0.6;
        audio.play().then(function () {
          startupAudio = audio;
        }).catch(function () {
          /* 自动播放被拦截：挂到第一次用户交互 */
          pendingAudio = audio;
          document.addEventListener('pointerdown', playPendingAudio, { once: true });
        });
      });
    /** 首次交互补播被拦截的启动音效 */
    function playPendingAudio() {
      if (!pendingAudio || finished) return;
      pendingAudio.play().then(function () {
        startupAudio = pendingAudio;
      }).catch(function () { /* 仍被拦截则放弃，不打扰 */ });
      pendingAudio = null;
    }

    /* 题字在成伞停留期间都在，散开前开始隐去（0.8s 过渡跨过散场） */
    window.setTimeout(function () {
      if (title) {
        titleFaded = true;
        title.classList.add('is-fading');
      }
    }, 1100);
  }

  /** 加载图片，返回 Promise<HTMLImageElement> */
  function loadImage(src) {
    return new Promise(function (resolve, reject) {
      var im = new Image();
      im.onload = function () { resolve(im); };
      im.onerror = function () { reject(new Error('image load fail')); };
      im.src = src;
    });
  }

  /**
   * 供 app.js 等复用：从照片夹随机取一张照片。
   * 优先读 manifest.json；fetch 被禁（如 file:// 直开预览）时，
   * 按三位数字编号（001~999）探测照片文件。
   * @returns {Promise<HTMLImageElement|null>} 无照片时返回 null
   */
  FushengFX.pickPhoto = function () {
    /* Tauri：优先用户指定的照片文件夹（设置面板选择），无则退回内置 photos/ */
    if (window.__TAURI__) {
      return window.__TAURI__.core.invoke('get_config')
        .then(function (cfg) {
          var dir = cfg && cfg.photos_dir;
          if (!dir) return null;
          return window.__TAURI__.core.invoke('scan_media', { dir: dir, exts: ['jpg', 'jpeg', 'png', 'webp'] })
            .then(function (names) {
              if (!names || !names.length) return null;
              var n = names[Math.floor(Math.random() * names.length)];
              return loadImage(window.__TAURI__.core.convertFileSrc(dir.replace(/\\/g, '/') + '/' + n));
            });
        })
        .catch(function () { return null; });
    }
    return pickFromManifest(FushengFX.photoDir)
      .then(function (name) {
        return name ? loadImage(FushengFX.photoDir + '/' + name) : null;
      })
      .then(function (img) {
        return img || probeImages(FushengFX.photoDir);
      });
  };

  /** 按三位编号探测图片（001.png / 002.jpg / 003.webp …），随机取一张 */
  function probeImages(dir) {
    var found = [];
    var empty = 0;
    var exts = ['jpg', 'png', 'webp', 'jpeg'];
    function probe(i) {
      if (i > 999 || found.length >= 24 || empty >= 30) return Promise.resolve(null);
      var num = (i < 10 ? '00' : (i < 100 ? '0' : '')) + i;
      var hit = false;
      return Promise.all(exts.map(function (ext) {
        return loadImage(dir + '/' + num + '.' + ext).then(function (img) {
          hit = true;
          found.push(img);
        }, function () { /* 该编号无此格式，继续 */ });
      })).then(function () {
        empty = hit ? 0 : empty + 1;
        return probe(i + 1);
      });
    }
    return probe(1).then(function () {
      return found.length ? found[Math.floor(Math.random() * found.length)] : null;
    });
  }

  /**
   * 按三位编号探测音效（001.mp3 / 002.wav / 003.ogg …），随机取一个文件名
   * @returns {Promise<string|null>}
   */
  function probeAudio(dir) {
    return new Promise(function (resolve) {
      var found = [];
      var empty = 0;
      var i = 1;
      var exts = ['mp3', 'wav', 'ogg'];
      function next() {
        if (i > 200 || found.length >= 12 || empty >= 20) {
          resolve(found.length ? found[Math.floor(Math.random() * found.length)] : null);
          return;
        }
        var num = (i < 10 ? '00' : (i < 100 ? '0' : '')) + i;
        var hit = false;
        var pending = exts.length;
        exts.forEach(function (ext) {
          var a = new Audio();
          var done = false;
          function ok() {
            if (done) return;
            done = true;
            hit = true;
            found.push(num + '.' + ext);
            a.src = '';
          }
          function fail() {
            if (done) return;
            done = true;
            a.src = '';
          }
          a.oncanplay = ok;
          a.onloadedmetadata = ok;
          a.onerror = fail;
          a.src = dir + '/' + num + '.' + ext;
          window.setTimeout(function () {
            fail();
            pending--;
            if (pending === 0) {
              empty = hit ? 0 : empty + 1;
              i++;
              next();
            }
          }, 250);
        });
      }
      next();
    });
  }

  /**
   * 从指定目录的 manifest.json 中随机取一个文件名
   * @param {string} dir 目录（相对 index.html / exe）
   * @returns {Promise<string|null>} 取到的文件名；无清单/清单为空/名字非法时返回 null
   */
  function pickFromManifest(dir) {
    return fetch(dir + '/manifest.json', { cache: 'no-store' })
      .then(function (res) {
        if (!res.ok) throw new Error('no manifest');
        return res.json();
      })
      .then(function (list) {
        if (!Array.isArray(list) || !list.length) throw new Error('empty manifest');
        var name = list[Math.floor(Math.random() * list.length)];
        /* 只允许清单内的普通文件名，防御路径穿越 */
        if (typeof name !== 'string' || !name || name.indexOf('/') >= 0 || name.indexOf('\\') >= 0 || name.indexOf('..') >= 0) {
          throw new Error('bad file name');
        }
        return name;
      })
      .catch(function () { return null; });
  }

  /* ════════════════ 二、西湖骤雨（全完成庆祝） ════════════════ */
  var rainActive = false;
  var rainRAF = 0;
  var rainDismiss = null;
  var rainObjs = [];
  var rainCanvas = null, rainCtx = null;
  var fogEl = null, tintEl = null;
  var rainW = 0, rainH = 0;
  var rainT0 = 0;
  var rainSpawnUntil = 0;
  var rainFadeStart = 0;
  var rainLast = 0;
  var nextPetal = 0, nextUmbrella = 0;
  var rainResize = null;
  var petalSprites = [];

  /** 预渲染花瓣精灵（绘制时旋转贴图，比逐帧画贝塞尔省得多） */
  function buildPetalSprites() {
    petalSprites = [];
    [12, 16, 21].forEach(function (s) {
      var pad = 5;
      var c = document.createElement('canvas');
      c.width = (s + pad) * 2;
      c.height = (s + pad) * 2;
      var g = c.getContext('2d');
      g.translate(s + pad, s + pad);
      var grad = g.createLinearGradient(0, -s, 0, s);
      grad.addColorStop(0, '#f2aec0');
      grad.addColorStop(1, '#d9708c');
      g.fillStyle = grad;
      g.beginPath();
      g.moveTo(0, -s);
      g.bezierCurveTo(s * 0.72, -s * 0.55, s * 0.78, s * 0.45, 0, s);
      g.bezierCurveTo(-s * 0.78, s * 0.45, -s * 0.72, -s * 0.55, 0, -s);
      g.fill();
      petalSprites.push({ c: c, half: s + pad });
    });
  }

  /**
   * 触发「西湖骤雨」：满屏荷花花瓣 + 旋转小油纸伞 + 烟雨滤镜。
   * 3 秒后自动淡出；期间点击任意位置立即优雅淡出。重复调用被忽略。
   */
  FushengFX.celebrate = function () {
    var splash = document.getElementById('splash');
    if (rainActive || (splash && !splash.classList.contains('is-off'))) return;
    var layer = document.getElementById('fx-layer');
    if (!layer) return;
    rainActive = true;

    /* 画布 + 烟雨滤镜层 */
    rainCanvas = document.createElement('canvas');
    layer.appendChild(rainCanvas);
    rainCtx = rainCanvas.getContext('2d');
    if (!rainCtx) {
      layer.removeChild(rainCanvas);
      rainActive = false;
      return;
    }
    fogEl = document.createElement('div');
    fogEl.className = 'rain-fog';
    layer.appendChild(fogEl);
    tintEl = document.createElement('div');
    tintEl.className = 'rain-tint';
    layer.appendChild(tintEl);
    buildPetalSprites();

    rainResize = function () {
      var dpr = window.devicePixelRatio || 1;
      rainW = layer.clientWidth;
      rainH = layer.clientHeight;
      rainCanvas.width = Math.round(rainW * dpr);
      rainCanvas.height = Math.round(rainH * dpr);
      rainCanvas.style.width = rainW + 'px';
      rainCanvas.style.height = rainH + 'px';
      rainCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    rainResize();
    window.addEventListener('resize', rainResize);

    /* 烟雨淡入 */
    window.requestAnimationFrame(function () {
      fogEl.classList.add('is-on');
      tintEl.classList.add('is-on');
    });

    rainObjs = [];
    rainT0 = performance.now();
    rainLast = rainT0;
    rainSpawnUntil = rainT0 + 2200;   /* 前 2.2 秒持续飘落 */
    rainFadeStart = 0;
    nextPetal = rainT0;
    nextUmbrella = rainT0 + 300;

    /** 生成一枚花瓣 */
    function spawnPetal() {
      var s = rand(9, 21);
      var spr = s < 13 ? petalSprites[0] : (s < 17 ? petalSprites[1] : petalSprites[2]);
      rainObjs.push({
        kind: 'petal', spr: spr,
        x: rand(-30, rainW + 30), y: -34,
        rot: rand(0, TAU), vr: rand(-2.4, 2.4),
        vy: rand(48, 96),
        swayA: rand(12, 42), swayW: rand(1.4, 3.0), swayP: rand(0, TAU),
        alpha: rand(0.6, 0.95),
        born: performance.now()
      });
    }
    /** 生成一柄旋转小油纸伞 */
    function spawnUmbrella() {
      rainObjs.push({
        kind: 'umbrella',
        x: rand(-30, rainW + 30), y: -44,
        r: rand(11, 17),
        rot: rand(0, TAU), vr: rand(1.2, 3.2),
        vy: rand(34, 62),
        swayA: rand(8, 26), swayW: rand(1.0, 2.2), swayP: rand(0, TAU),
        alpha: rand(0.7, 0.95),
        born: performance.now()
      });
    }

    /** 画旋转小油纸伞（俯视十段裙边 + 伞骨 + 伞顶；白蛇白纸伞配色） */
    function drawUmbrellaShape(o) {
      var c = rainCtx, r = o.r, n = 10;
      c.beginPath();
      for (var k = 0; k < n; k++) {
        var a0 = k * TAU / n, a1 = (k + 1) * TAU / n;
        var p0x = Math.cos(a0) * r, p0y = Math.sin(a0) * r;
        var p1x = Math.cos(a1) * r, p1y = Math.sin(a1) * r;
        var midx = (p0x + p1x) / 2, midy = (p0y + p1y) / 2;
        var len = Math.hypot(midx, midy) || 1;
        if (k === 0) c.moveTo(p0x, p0y);
        c.quadraticCurveTo(midx - midx / len * r * 0.12, midy - midy / len * r * 0.12, p1x, p1y);
      }
      c.closePath();
      c.fillStyle = 'rgba(250,245,234,0.85)';   /* 象牙白纸面 */
      c.fill();
      c.strokeStyle = 'rgba(140,108,66,0.40)';  /* 伞檐缠边 */
      c.lineWidth = 1.4;
      c.stroke();
      c.strokeStyle = 'rgba(122,96,62,0.45)';   /* 竹骨 */
      c.lineWidth = 1;
      c.beginPath();
      for (var k2 = 0; k2 < n; k2++) {
        c.moveTo(0, 0);
        c.lineTo(Math.cos(k2 * TAU / n) * r, Math.sin(k2 * TAU / n) * r);
      }
      c.stroke();
      c.fillStyle = 'rgba(122,88,52,0.9)';      /* 木伞顶 */
      c.beginPath();
      c.arc(0, 0, r * 0.09, 0, TAU);
      c.fill();
    }

    /** 开始优雅淡出（点击或到时） */
    function dismissRain() {
      if (rainFadeStart) return;
      rainFadeStart = performance.now();
      fogEl.classList.remove('is-on');
      tintEl.classList.remove('is-on');
      if (rainDismiss) {
        document.removeEventListener('click', rainDismiss);
        rainDismiss = null;
      }
    }

    /** 收尾清理 */
    function finishRain() {
      cancelAnimationFrame(rainRAF);
      rainRAF = 0;
      if (rainCanvas && rainCanvas.parentNode) rainCanvas.parentNode.removeChild(rainCanvas);
      if (fogEl && fogEl.parentNode) fogEl.parentNode.removeChild(fogEl);
      if (tintEl && tintEl.parentNode) tintEl.parentNode.removeChild(tintEl);
      if (rainDismiss) {
        document.removeEventListener('click', rainDismiss);
        rainDismiss = null;
      }
      window.removeEventListener('resize', rainResize);
      rainObjs = [];
      rainActive = false;
    }

    function rainFrame(now) {
      var dt = Math.min(0.05, (now - rainLast) / 1000);
      rainLast = now;
      var fade = rainFadeStart ? (now - rainFadeStart) / 700 : 0;
      if (fade >= 1) { finishRain(); return; }

      /* 持续飘落与到时淡出 */
      if (!rainFadeStart) {
        if (now < rainSpawnUntil) {
          if (now >= nextPetal) {
            spawnPetal();
            if (Math.random() < 0.5) spawnPetal();
            nextPetal = now + rand(28, 64);
          }
          if (now >= nextUmbrella) {
            spawnUmbrella();
            nextUmbrella = now + rand(430, 720);
          }
        } else if (now >= rainT0 + 3000) {
          dismissRain();   /* 3 秒后自动优雅淡出 */
        }
      }

      rainCtx.clearRect(0, 0, rainW, rainH);
      for (var i = rainObjs.length - 1; i >= 0; i--) {
        var o = rainObjs[i];
        var t = (now - o.born) / 1000;
        o.vy += 16 * dt;                       /* 轻微重力 */
        o.x += Math.cos(o.swayW * t + o.swayP) * o.swayA * 0.34 * dt;
        o.y += o.vy * dt;
        o.rot += o.vr * dt;
        if (o.y > rainH + 60) { rainObjs.splice(i, 1); continue; }
        rainCtx.save();
        rainCtx.translate(o.x, o.y);
        rainCtx.rotate(o.rot);
        rainCtx.globalAlpha = o.alpha * (1 - fade);
        if (o.kind === 'petal') {
          rainCtx.drawImage(o.spr.c, -o.spr.half, -o.spr.half);
        } else {
          drawUmbrellaShape(o);
        }
        rainCtx.restore();
      }

      rainRAF = requestAnimationFrame(rainFrame);
    }

    /* 点击任意位置 → 优雅淡出（稍晚注册，避免触发本次庆祝的点击误关） */
    window.setTimeout(function () {
      if (!rainActive || rainFadeStart) return;
      rainDismiss = function () { dismissRain(); };
      document.addEventListener('click', rainDismiss);
    }, 350);

    rainRAF = requestAnimationFrame(rainFrame);
  };

  /* ════════════════ 启动 ════════════════ */
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startSplashAnimation);
  } else {
    startSplashAnimation();
  }
})();
