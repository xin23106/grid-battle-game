/* =========================================================================
 * battlefx.js —— 战斗表现层（Canvas 粒子 / 技能演出 / 战场留痕 / 镜头反馈）
 * -------------------------------------------------------------------------
 * 纯视觉层：不读取也不修改任何游戏状态，只接收“已经结算完成”的事件元数据。
 * 所有坐标来自真实棋盘格，画布覆盖在 #board 之上且 pointer-events:none。
 *
 * 对外接口（全部容错，缺参数直接忽略）：
 *   BFX.init({wrap, board})
 *   BFX.sync()                       // 每次 render 后调用，校正尺寸/坐标
 *   BFX.setOptions(partial)          // enabled/traces/speed/shake/reduce
 *   BFX.options                      // 只读副本
 *   BFX.banner(heroName, skillName, stageText)
 *   BFX.attack({from,to,flank,color,heroId})
 *   BFX.hit({r,c,amount,kind,color,heroId})
 *   BFX.shieldAbsorb({r,c,amount,color})
 *   BFX.dodge({r,c,heroId})
 *   BFX.immune({r,c,text})
 *   BFX.death({r,c,color})
 *   BFX.move({from,to,color,dash,blink})
 *   BFX.knockback({from,to,color})
 *   BFX.grab({from,to,color})
 *   BFX.heal({r,c,amount})
 *   BFX.shield({r,c,amount})
 *   BFX.revive({r,c})
 *   BFX.swordSpawn(r,c)
 *   BFX.cast({type,heroId,caster,target,cells,from,to,dir,stage})
 *   BFX.mark(kind,r,c,color,ttl)
 *   BFX.shake(mag)
 *   BFX.flash(color,alpha)
 *   BFX.hitstop(ms)
 *   BFX.clear()
 * ========================================================================= */
(function () {
  "use strict";

  const STORE_KEY = "herochess.fx";
  const DEFAULTS = { enabled: true, traces: true, speed: 1, shake: true, flash: true, reduce: false };
  let opts = Object.assign({}, DEFAULTS);
  try { Object.assign(opts, JSON.parse(localStorage.getItem(STORE_KEY) || "{}")); } catch (e) {}
  function saveOpts() { try { localStorage.setItem(STORE_KEY, JSON.stringify(opts)); } catch (e) {} }

  /* ---------------- 英雄 / 技能配色 ---------------- */
  const HERO_COLOR = {
    berserker: "#f97316", mage: "#fb7185", knight: "#fde68a", ranger: "#fbbf24",
    assassin: "#22d3ee", warlock: "#a5f3fc", cleric: "#86efac", guardian: "#93c5fd",
    asura: "#e2e8f0", lone: "#facc15", cang: "#38bdf8", longren: "#fbbf24",
    thunder: "#c084fc", vampire: "#e11d48", jade: "#a78bfa", xiangyu: "#f87171",
    tiandao: "#c084fc", huamulan: "#f43f5e", hillking: "#a8a29e", raven: "#8b5cf6", metal: "#fbbf24", cicada: "#fcd34d", eagle: "#a78bfa", susanoo: "#7c3aed", yangjian: "#fbbf24", thiefgod: "#fbbf24", mirror: "#c4b5fd", undead: "#a3e635", timewalker: "#67e8f9", minion: "#a3e635",
  };
  function heroColor(id) { return HERO_COLOR[id] || "#93c5fd"; }

  /* ---------------- 基础状态 ---------------- */
  let wrap = null, boardEl = null, canvas = null, ctx = null;
  let W = 0, H = 0, DPR = 1;
  let geo = { cell: 66, gap: 6 };
  let raf = 0, lastT = 0, lastMarkDraw = 0;
  let hitStopUntil = 0;
  let shakeUntil = 0, shakeAmp = 0;
  let shakeCssTimer = 0;
  let bannerEl = null, bannerTimer = 0;
  let hasShaken = false;

  const effects = [];
  const particles = [];
  const marks = [];
  const MAX_PARTICLES = 700, MAX_MARKS = 64, MAX_EFFECTS = 120;

  const now = () => (window.performance && performance.now ? performance.now() : Date.now());
  const spd = () => (opts.speed || 1);
  const dur = (ms) => Math.max(40, ms / spd());
  const easeOut = (p) => 1 - Math.pow(1 - p, 3);
  const easeIn = (p) => p * p;
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

  function px(c) { return geo.x0 + c * (geo.cell + geo.gx); }
  function py(r) { return geo.y0 + r * (geo.cell + geo.gy); }

  /* ---------------- 几何同步 ---------------- */
  function sync() {
    if (!boardEl || !canvas) return;
    const w = boardEl.offsetWidth, h = boardEl.offsetHeight;
    const left = boardEl.offsetLeft, top = boardEl.offsetTop;
    if (!w || !h) return;
    // 用真实格子的矩形推导几何：CSS 网格容器可能比 6 条轨道更宽，不能用容器宽度反推
    const cells = boardEl.children;
    let cell = 56, gx = 6, gy = 6, x0 = 28, y0 = 28;
    if (cells.length >= 8) {
      const bw = boardEl.getBoundingClientRect();
      const a = cells[0].getBoundingClientRect();
      const b = cells[1].getBoundingClientRect();   // 同行右邻
      const d = cells[6].getBoundingClientRect();   // 下一行同列
      cell = a.width || cell;
      gx = b.left - a.left - cell;
      gy = d.top - a.top - cell;
      x0 = a.left - bw.left + cell / 2;
      y0 = a.top - bw.top + cell / 2;
    }
    geo = { cell, gx, gy, x0, y0 };
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const changed = w !== W || h !== H || dpr !== DPR ||
      canvas.style.left !== left + "px" || canvas.style.top !== top + "px";
    if (!changed) return;
    W = w; H = h; DPR = dpr;
    canvas.style.left = left + "px";
    canvas.style.top = top + "px";
    canvas.style.width = w + "px";
    canvas.style.height = h + "px";
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /* ---------------- 循环 ---------------- */
  function kick() {
    if (!raf && canvas) { lastT = 0; raf = requestAnimationFrame(frame); }
  }

  function frame(t) {
    raf = 0;
    if (!ctx) return;
    const dt = lastT ? Math.min(50, t - lastT) : 16;
    lastT = t;
    const effDt = t < hitStopUntil ? dt * 0.15 : dt;

    // 只有痕迹时降低刷新频率（省电，但仍在淡出）
    if (!effects.length && !particles.length) {
      if (t - lastMarkDraw < 90) { raf = requestAnimationFrame(frame); return; }
      lastMarkDraw = t;
    }
    step(effDt, t);
    draw(t);
    if (effects.length || particles.length || marks.length) raf = requestAnimationFrame(frame);
    else lastT = 0;
  }

  function step(dt, t) {
    for (let i = effects.length - 1; i >= 0; i--) {
      const e = effects[i];
      if (t < e.t0 + (e.delay || 0)) continue;
      if (t > e.t0 + (e.delay || 0) + e.dur) effects.splice(i, 1);
    }
    // 粒子
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      if (t < p.t0) continue;
      p.life = t - p.t0;
      if (p.life > p.maxLife) { particles.splice(i, 1); continue; }
      const k = dt / 16.67;
      p.x += p.vx * k;
      p.y += p.vy * k;
      p.vx *= p.drag == null ? 0.94 : p.drag;
      p.vy = p.vy * (p.drag == null ? 0.94 : p.drag) + (p.grav || 0) * k;
    }
    // 痕迹
    for (let i = marks.length - 1; i >= 0; i--) {
      if (t > marks[i].t0 + marks[i].ttl) marks.splice(i, 1);
    }
  }

  function draw(t) {
    ctx.clearRect(0, 0, W, H);
    // 痕迹层：低透明度 + 选目标时进一步变淡；有单位的格子避开中心（不盖棋子/血条）
    if (opts.traces) {
      const ta = targeting ? 0.35 : 1;
      for (const m of marks) {
        const p = clamp01((t - m.t0) / m.ttl);
        const fade = p < 0.55 ? 1 : 1 - (p - 0.55) / 0.45;  // 后 45% 逐渐淡出
        const st = MARK_STYLE[m.kind] || {};
        const occ = occupancyFn ? !!occupancyFn(m.r, m.c) : false;
        const a = (st.alpha || 0.18) * fade * ta * (occ ? 0.75 : 1);
        if (a <= 0.01) continue;
        drawMark(m, a, occ);
      }
    }
    // 瞬时特效
    for (const e of effects) {
      const t0 = e.t0 + (e.delay || 0);
      if (t < t0) continue;
      const p = clamp01((t - t0) / e.dur);
      ctx.save();
      drawEffect(e, p, t);
      ctx.restore();
    }
    // 粒子
    for (const p of particles) {
      if (t < p.t0) continue;
      const life = (t - p.t0) / p.maxLife;
      if (life > 1) continue;
      const a = (1 - life) * (p.alpha == null ? 1 : p.alpha);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      if (p.type === "line") {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.size || 1.6;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 2.2, p.y - p.vy * 2.2);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, (p.size || 2) * (1 - life * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  /* ---------------- 特效绘制 ---------------- */
  function drawEffect(e, p, t) {
    if(e.kind==="trail")return trail(e,p);
    if(e.kind==="painted")return paintSkill(e,p);
    const c = e.color || "#93c5fd";
    if (e.kind.startsWith("cinema") && !motionOK()) return;
    switch (e.kind) {
      case "cinemaFocus": {
        if(!motionOK())break;
        const cx=e.x+(e.x2-e.x)*easeOut(p), cy=e.y+(e.y2-e.y)*easeOut(p);
        const g=ctx.createRadialGradient(cx,cy,e.r*.42,cx,cy,Math.max(W,H)*.72);
        g.addColorStop(0,"rgba(5,9,18,0)");g.addColorStop(.4,"rgba(5,9,18,0.13)");
        g.addColorStop(1,"rgba(5,9,18,0.57)");
        ctx.globalAlpha=Math.sin(Math.PI*p)*.55;ctx.fillStyle=g;ctx.fillRect(0,0,W,H);break;
      }
      case "ring": {
        const r = e.r0 + (e.r1 - e.r0) * easeOut(p);
        ctx.globalAlpha = (e.alpha == null ? 0.95 : e.alpha) * (1 - p);
        ctx.strokeStyle = c;
        ctx.lineWidth = Math.max(0.4, (e.width || 3) * (1 - p));
        ctx.beginPath(); ctx.arc(e.x, e.y, r, 0, Math.PI * 2); ctx.stroke();
        if (e.double) {
          ctx.globalAlpha *= 0.55;
          ctx.beginPath(); ctx.arc(e.x, e.y, r * 0.62, 0, Math.PI * 2); ctx.stroke();
        }
        break;
      }
      case "wave": {
        const r = (e.r1 || geo.cell) * easeOut(p);
        const g = ctx.createRadialGradient(e.x, e.y, 0, e.x, e.y, Math.max(1, r));
        g.addColorStop(0, hexA(c, 0.55 * (1 - p)));
        g.addColorStop(0.55, hexA(c, 0.22 * (1 - p)));
        g.addColorStop(1, hexA(c, 0));
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(e.x, e.y, Math.max(1, r), 0, Math.PI * 2); ctx.fill();
        break;
      }
      case "slash": {
        const prog = clamp01(p / 0.45);
        const len = (e.len || geo.cell) * (0.3 + 0.7 * prog);
        const a = (1 - clamp01((p - 0.45) / 0.55));
        ctx.globalAlpha = a * (e.alpha == null ? 1 : e.alpha);
        ctx.translate(e.x, e.y);
        ctx.rotate(e.angle || 0);
        ctx.strokeStyle = c;
        ctx.lineCap = "round";
        for (let k = 0; k < (e.lines || 1); k++) {
          const off = (k - ((e.lines || 1) - 1) / 2) * 7;
          ctx.lineWidth = Math.max(0.6, (e.width || 5) * (1 - p * 0.7) / (k + 1));
          ctx.globalAlpha = a * (k === 0 ? 1 : 0.55);
          ctx.beginPath();
          ctx.moveTo(-len / 2, off);
          ctx.quadraticCurveTo(0, off + (e.curve || 0), len / 2, off);
          ctx.stroke();
        }
        // 亮芯
        ctx.globalAlpha = a;
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = Math.max(0.5, (e.width || 5) * 0.22 * (1 - p));
        ctx.beginPath(); ctx.moveTo(-len / 2, 0); ctx.lineTo(len / 2, 0); ctx.stroke();
        break;
      }
      case "line": {
        ctx.globalAlpha = (1 - p) * (e.alpha == null ? 0.95 : e.alpha);
        ctx.strokeStyle = c;
        ctx.lineWidth = Math.max(0.5, (e.width || 3) * (1 - p * 0.6));
        ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(e.x2, e.y2); ctx.stroke();
        break;
      }
      case "beam": {
        const a = 1 - clamp01((p - 0.35) / 0.65);
        ctx.globalAlpha = a;
        ctx.strokeStyle = c;
        ctx.lineCap = "round";
        ctx.lineWidth = (e.width || 6) * (0.6 + 0.4 * Math.sin(p * Math.PI));
        ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(e.x2, e.y2); ctx.stroke();
        ctx.globalAlpha = a * 0.9;
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = Math.max(0.6, (e.width || 6) * 0.25);
        ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(e.x2, e.y2); ctx.stroke();
        // 流动的亮点
        if (e.flow !== false) {
          const n = 6;
          for (let i = 0; i < n; i++) {
            const q = ((p * 1.6 + i / n) % 1);
            const x = e.x + (e.x2 - e.x) * q;
            const y = e.y + (e.y2 - e.y) * q;
            ctx.globalAlpha = a * (1 - Math.abs(q - 0.5) * 1.4);
            ctx.fillStyle = "#ffffff";
            ctx.beginPath(); ctx.arc(x, y, (e.width || 6) * 0.16, 0, Math.PI * 2); ctx.fill();
          }
        }
        break;
      }
      case "bolt": {
        // 程序化锯齿闪电：每帧用固定种子重建，避免抖动过强
        const a = 1 - clamp01((p - 0.4) / 0.6);
        ctx.globalAlpha = a;
        const segs = e.segs || 7;
        const pts = [];
        const dx = (e.x2 - e.x), dy = (e.y2 - e.y);
        const len = Math.hypot(dx, dy) || 1;
        const nx = -dy / len, ny = dx / len;
        const seed = (e.seed || 1) + Math.floor(p * 8);
        for (let i = 0; i <= segs; i++) {
          const q = i / segs;
          let off = 0;
          if (i > 0 && i < segs) off = (pseudo(seed + i * 37) - 0.5) * (e.jitter || 16);
          pts.push([e.x + dx * q + nx * off, e.y + dy * q + ny * off]);
        }
        ctx.strokeStyle = c;
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        ctx.lineWidth = (e.width || 4) * (1 - p * 0.5);
        ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
        ctx.stroke();
        ctx.globalAlpha = a * 0.95;
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = Math.max(0.6, (e.width || 4) * 0.26);
        ctx.stroke();
        break;
      }
      case "tendril": {
        const a = 1 - clamp01((p - 0.3) / 0.7);
        ctx.globalAlpha = a * 0.95;
        ctx.strokeStyle = c;
        ctx.lineWidth = e.width || 3;
        ctx.lineCap = "round";
        const mx = (e.x + e.x2) / 2 + (e.bend || 0);
        const my = (e.y + e.y2) / 2 - (e.bend || 0);
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.quadraticCurveTo(mx, my, e.x2, e.y2);
        ctx.stroke();
        break;
      }
      case "ribbon": {
        const a = 1 - clamp01((p - 0.45) / 0.55);
        const dx = e.x2 - e.x, dy = e.y2 - e.y, L = Math.hypot(dx, dy) || 1;
        const nx = -dy / L, ny = dx / L;
        ctx.strokeStyle = c;
        ctx.lineCap = "round";
        for (let k = 0; k < 2; k++) {
          ctx.globalAlpha = a * (k ? 0.45 : 0.9);
          ctx.lineWidth = (e.width || 3) * (k ? 0.55 : 1);
          ctx.beginPath();
          const N = 16;
          for (let i = 0; i <= N; i++) {
            const q = i / N;
            const off = Math.sin(q * Math.PI * 2 + p * 7 + k * 1.9) * (e.bend || 7) * Math.sin(q * Math.PI);
            const X = e.x + dx * q + nx * off;
            const Y = e.y + dy * q + ny * off;
            if (i) ctx.lineTo(X, Y); else ctx.moveTo(X, Y);
          }
          ctx.stroke();
        }
        break;
      }
      case "text": {
        const rise = (e.rise || 26) * easeOut(p);
        ctx.globalAlpha = 1 - clamp01((p - 0.55) / 0.45);
        ctx.font = "700 " + (e.size || 14) + "px system-ui, 'Segoe UI', sans-serif";
        ctx.textAlign = "center";
        ctx.lineWidth = 3;
        ctx.strokeStyle = "rgba(0,0,0,.65)";
        ctx.strokeText(e.text, e.x, e.y - rise);
        ctx.fillStyle = c;
        ctx.fillText(e.text, e.x, e.y - rise);
        break;
      }
      case "ghost": {
        ctx.globalAlpha = (1 - p) * 0.42;
        ctx.fillStyle = c;
        ctx.beginPath(); ctx.arc(e.x, e.y, (e.r || geo.cell * 0.32) * (1 - p * 0.25), 0, Math.PI * 2); ctx.fill();
        break;
      }
      case "cellbox": {
        const s = geo.cell;
        const a = Math.sin(clamp01(p) * Math.PI) * (e.alpha == null ? 0.55 : e.alpha);
        ctx.globalAlpha = a;
        ctx.fillStyle = hexA(c, 0.30);
        roundRect(e.x - s / 2 + 2, e.y - s / 2 + 2, s - 4, s - 4, 10);
        ctx.fill();
        ctx.strokeStyle = c;
        ctx.lineWidth = 2;
        roundRect(e.x - s / 2 + 2, e.y - s / 2 + 2, s - 4, s - 4, 10);
        ctx.stroke();
        break;
      }
      case "rune": {
        const a = 1 - p;
        ctx.globalAlpha = a;
        ctx.strokeStyle = c;
        ctx.lineWidth = 2;
        ctx.translate(e.x, e.y);
        ctx.rotate((e.rot || 0) + p * Math.PI * 1.6);
        const n = e.sides || 6, r = (e.r || geo.cell * 0.42) * (1 - p * 0.2);
        ctx.beginPath();
        for (let i = 0; i < n; i++) {
          const ang = (i / n) * Math.PI * 2;
          const X = Math.cos(ang) * r, Y = Math.sin(ang) * r;
          i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y);
        }
        ctx.closePath(); ctx.stroke();
        break;
      }
      case "swords": {
        const a = (1 - p) * (e.alpha == null ? 1 : e.alpha);
        ctx.globalAlpha = a;
        const n = e.count || 3;
        for (let i = 0; i < n; i++) {
          const ang = (i / n) * Math.PI * 2 + p * Math.PI * 2 * (e.dir || 1);
          const rad = (e.r || geo.cell * 0.5) * (0.75 + 0.25 * Math.sin(p * Math.PI));
          const X = e.x + Math.cos(ang) * rad;
          const Y = e.y + Math.sin(ang) * rad * 0.72;
          ctx.save();
          ctx.translate(X, Y);
          ctx.rotate(ang + Math.PI / 2);
          ctx.fillStyle = c;
          ctx.fillRect(-1.4, -9, 2.8, 18);
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(-0.6, -9, 1.2, 18);
          ctx.restore();
        }
        break;
      }
      case "sweep": {
        // 阵营交接：横向能量带扫过棋盘
        const q = easeOut(p);
        const x = e.x + (e.x2 - e.x) * q;
        const a = Math.sin(Math.PI * clamp01(p)) * (e.alpha == null ? 0.55 : e.alpha);
        const band = e.width || 150;
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        const g = ctx.createLinearGradient(x - band / 2, 0, x + band / 2, 0);
        g.addColorStop(0, hexA(c, 0));
        g.addColorStop(0.42, hexA(c, a * 0.5));
        g.addColorStop(0.5, hexA(c, a));
        g.addColorStop(0.58, hexA(c, a * 0.5));
        g.addColorStop(1, hexA(c, 0));
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
        ctx.globalAlpha = a * 0.9;
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
        ctx.restore();
        break;
      }
      case "sideGlow": {
        // 当前行动方半场亮起（克制，不遮挡棋子）
        const a = Math.sin(Math.PI * clamp01(p)) * (e.alpha == null ? 0.22 : e.alpha);
        const half = W / 2;
        const cx = e.side === 1 ? half * 0.5 : W - half * 0.5;
        const g = ctx.createRadialGradient(cx, H / 2, 10, cx, H / 2, half * 0.95);
        g.addColorStop(0, hexA(c, a));
        g.addColorStop(1, hexA(c, 0));
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
        break;
      }
      case "flash": {
        ctx.globalAlpha = (e.alpha == null ? 0.35 : e.alpha) * (1 - p);
        ctx.fillStyle = c;
        ctx.fillRect(0, 0, W, H);
        break;
      }
      case "portal": {
        const a = 1 - p;
        ctx.globalAlpha = a;
        ctx.translate(e.x, e.y);
        for (let i = 0; i < 3; i++) {
          ctx.strokeStyle = c;
          ctx.globalAlpha = a * (0.9 - i * 0.25);
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.ellipse(0, 0, (e.r || 12) * (0.6 + i * 0.35), (e.r || 12) * (1.3 - i * 0.3), p * Math.PI, 0, Math.PI * 2);
          ctx.stroke();
        }
        break;
      }
      case "crack": {
        const a = 1 - p;
        ctx.globalAlpha = a * 0.9;
        ctx.strokeStyle = c;
        ctx.lineWidth = 1.6;
        const n = e.n || 7;
        for (let i = 0; i < n; i++) {
          const ang = (i / n) * Math.PI * 2 + (e.seed || 0);
          const r1 = (e.r || geo.cell * 0.3) * (0.4 + p * 0.6);
          const r2 = r1 * (0.6 + pseudo(i + (e.seed || 0)) * 0.8);
          ctx.beginPath();
          ctx.moveTo(e.x + Math.cos(ang) * r1, e.y + Math.sin(ang) * r1);
          ctx.lineTo(e.x + Math.cos(ang) * r2, e.y + Math.sin(ang) * r2);
          ctx.stroke();
        }
        break;
      }
      case "pillar": {
        const h = (e.h || geo.cell * 0.9) * Math.min(1, p * 2.2);
        const a = Math.min(1, p * 4);
        ctx.globalAlpha = a * 0.95;
        const w = geo.cell * 0.46;
        ctx.fillStyle = "#57534e";
        ctx.strokeStyle = c;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(e.x - w, e.y + h * 0.15);
        ctx.lineTo(e.x - w * 0.82, e.y - h * 0.65);
        ctx.lineTo(e.x + w * 0.55, e.y - h * 0.78);
        ctx.lineTo(e.x + w, e.y - h * 0.1);
        ctx.lineTo(e.x + w * 0.8, e.y + h * 0.15);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#a8a29e";
        ctx.beginPath();
        ctx.ellipse(e.x, e.y - h * 0.7, w * 0.8, w * 0.22, 0, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      default: break;
    }
  }

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function hexA(hex, a) {
    const h = (hex || "#93c5fd").replace("#", "");
    const n = h.length === 3 ? h.split("").map((x) => x + x).join("") : h;
    const r = parseInt(n.slice(0, 2), 16), g = parseInt(n.slice(2, 4), 16), b = parseInt(n.slice(4, 6), 16);
    return "rgba(" + r + "," + g + "," + b + "," + a + ")";
  }
  function pseudo(n) {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  }

  /* ---------------- 痕迹（第三层：战场印记） ---------------- */
  /* 痕迹层级：不同技能留下不同“重量”的印记；alpha 较低，永不压过棋子与操作范围 */
  const MARK_STYLE = {
    sword:   { alpha: 0.20, ttl: 12000, rim: true },  // 剑痕：淡、细、偏边缘
    water:   { alpha: 0.15, ttl: 7000,  rim: true },  // 水纹：最短命，流动后消失
    thunder: { alpha: 0.26, ttl: 15000, rim: false }, // 焦痕：最重但面积小
    impact:  { alpha: 0.12, ttl: 10000, rim: true },  // 冲击纹：很淡
    blood:   { alpha: 0.20, ttl: 16000, rim: true },  // 血痕：低饱和、偏角落
    space:   { alpha: 0.18, ttl: 9000,  rim: true },  // 空间裂隙：中等寿命
    ember:   { alpha: 0.12, ttl: 8000,  rim: true },  // 灼痕：最轻
    frost:   { alpha: 0.14, ttl: 10000, rim: true },  // 霜痕
    shadow:  { alpha: 0.18, ttl: 9000,  rim: true },  // 暗影残痕
    burn:    { alpha: 0.18, ttl: 9000,  rim: true },  // 火焰灼痕
    blackflame:{ alpha: 0.24, ttl: 12000, rim: true }, // 黑炎残留
    cut:     { alpha: 0.20, ttl: 9000,  rim: true },  // 剑气切痕
    shock:   { alpha: 0.14, ttl: 7000,  rim: true },  // 冲击波地面纹路
  };
  let occupancyFn = null;   // (r,c) => 该格是否有单位（有则痕迹避开中心）
  let targeting = false;    // 正在选目标 / 显示范围时，痕迹进一步变淡

  function addMark(kind, r, c, color, ttl) {
    if (!opts.enabled || !opts.traces) return;
    if (r == null || c == null) return;
    const st = MARK_STYLE[kind] || {};
    const t = now();
    marks.push({
      kind, r, c, color: color || "#94a3b8", t0: t,
      ttl: dur(ttl || st.ttl || 12000),
      seed: Math.random() * 10,
    });
    // 超出上限时优先清掉“最不重要”（impact/ember 先走），同类再按最旧
    while (marks.length > MAX_MARKS) {
      let idx = 0, best = 99;
      for (let i = 0; i < marks.length; i++) {
        const m = marks[i];
        const w = (m.kind === "impact" || m.kind === "ember") ? 0 : (m.kind === "water" ? 1 : 2);
        if (w < best) { best = w; idx = i; }
      }
      marks.splice(idx, 1);
    }
    kick();
  }

  function drawMark(m, alpha, occupied) {
    const x = px(m.c), y = py(m.r), s = geo.cell;
    ctx.save();
    if (occupied) {
      // 有单位：中心挖空 + 整体向外扩张，印记只落在格子边缘（不压棋子/血条，但仍可见）
      ctx.beginPath();
      ctx.rect(x - s / 2 + 1, y - s / 2 + 1, s - 2, s - 2);
      ctx.arc(x, y, s * 0.28, 0, Math.PI * 2, true);
      ctx.clip();
      ctx.translate(x, y);
      ctx.scale(1.55, 1.55);
      ctx.translate(-x, -y);
    }
    ctx.globalAlpha = alpha;
    switch (m.kind) {
      case "sword": {
        ctx.strokeStyle = m.color;
        ctx.lineCap = "round";
        for (let i = 0; i < 2; i++) {
          ctx.globalAlpha = alpha * (0.75 - i * 0.25);
          ctx.lineWidth = 2.2 - i * 0.6;
          const ang = (i ? -0.62 : 0.55) + m.seed * 0.06;
          const L = s * (0.30 + m.seed * 0.03);
          ctx.beginPath();
          ctx.moveTo(x - Math.cos(ang) * L, y - Math.sin(ang) * L);
          ctx.lineTo(x + Math.cos(ang) * L, y + Math.sin(ang) * L);
          ctx.stroke();
        }
        break;
      }
      case "water": {
        ctx.strokeStyle = m.color;
        ctx.lineWidth = 1.6;
        for (let i = 0; i < 3; i++) {
          ctx.globalAlpha = alpha * (0.5 - i * 0.12);
          ctx.beginPath();
          ctx.ellipse(x, y + i * 3 - 3, s * (0.22 + i * 0.09), s * (0.10 + i * 0.045), 0, 0, Math.PI * 2);
          ctx.stroke();
        }
        break;
      }
      case "thunder": {
        ctx.fillStyle = hexA("#1c1917", 0.5);
        ctx.beginPath(); ctx.arc(x, y, s * 0.26, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = m.color;
        ctx.lineWidth = 1.4;
        for (let i = 0; i < 3; i++) {
          ctx.globalAlpha = alpha * (0.55 - i * 0.14);
          ctx.beginPath();
          let cx = x - s * 0.2 + i * 4, cy = y - s * 0.18;
          ctx.moveTo(cx, cy);
          for (let k = 0; k < 4; k++) { cx += (pseudo(m.seed + i * 9 + k) - 0.5) * 12; cy += s * 0.12; ctx.lineTo(cx, cy); }
          ctx.stroke();
        }
        break;
      }
      case "impact": {
        ctx.strokeStyle = m.color;
        ctx.lineWidth = 1.5;
        for (let i = 0; i < 6; i++) {
          ctx.globalAlpha = alpha * 0.5;
          const ang = (i / 6) * Math.PI * 2 + m.seed;
          const L = s * (0.16 + pseudo(m.seed + i) * 0.16);
          ctx.beginPath();
          ctx.moveTo(x + Math.cos(ang) * s * 0.08, y + Math.sin(ang) * s * 0.08);
          ctx.lineTo(x + Math.cos(ang) * L, y + Math.sin(ang) * L);
          ctx.stroke();
        }
        ctx.globalAlpha = alpha * 0.4;
        ctx.beginPath(); ctx.arc(x, y, s * 0.15, 0, Math.PI * 2); ctx.stroke();
        break;
      }
      case "blood": {
        ctx.fillStyle = hexA("#7f1d1d", 0.42);
        for (let i = 0; i < 4; i++) {
          const ang = m.seed + i * 1.7;
          const d = s * (0.08 + pseudo(m.seed + i * 3) * 0.2);
          ctx.beginPath();
          ctx.ellipse(x + Math.cos(ang) * d, y + Math.sin(ang) * d, s * (0.07 + pseudo(i) * 0.06), s * 0.05, ang, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case "space": {
        ctx.strokeStyle = m.color;
        ctx.lineWidth = 1.6;
        ctx.globalAlpha = alpha * 0.75;
        ctx.beginPath();
        let cx = x + (pseudo(m.seed) - 0.5) * 10, cy = y - s * 0.24;
        ctx.moveTo(cx, cy);
        for (let k = 0; k < 5; k++) { cx += (pseudo(m.seed + k * 5) - 0.5) * 14; cy += s * 0.1; ctx.lineTo(cx, cy); }
        ctx.stroke();
        break;
      }
      case "ember": {
        ctx.fillStyle = hexA(m.color, 0.5);
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.arc(x + (pseudo(m.seed + i) - 0.5) * s * 0.4, y + (pseudo(m.seed + i * 7) - 0.5) * s * 0.4, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case "frost": {
        ctx.strokeStyle = m.color;
        ctx.lineWidth = 1.4;
        ctx.globalAlpha = alpha * 0.6;
        for (let i = 0; i < 6; i++) {
          const ang = (i / 6) * Math.PI * 2;
          const L = s * 0.2;
          ctx.beginPath();
          ctx.moveTo(x + Math.cos(ang) * 3, y + Math.sin(ang) * 3);
          ctx.lineTo(x + Math.cos(ang) * L, y + Math.sin(ang) * L);
          ctx.stroke();
        }
        break;
      }
      case "burn": {
        ctx.fillStyle = hexA(m.color || "#f97316", 0.55);
        for (let i = 0; i < 5; i++) {
          const ang = m.seed + i * 1.37;
          const d = s * (0.08 + pseudo(m.seed + i * 5) * 0.24);
          ctx.beginPath();
          ctx.ellipse(x + Math.cos(ang) * d, y + Math.sin(ang) * d, s * (0.05 + pseudo(i) * 0.07), s * 0.035, ang, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.strokeStyle = hexA("#fbbf24", 0.28);
        ctx.lineWidth = 1;
        ctx.globalAlpha = alpha * 0.6;
        ctx.beginPath(); ctx.arc(x, y, s * 0.23, 0.3, Math.PI * 1.7); ctx.stroke();
        break;
      }
      case "blackflame": {
        ctx.fillStyle = hexA("#1e1b4b", 0.62);
        ctx.beginPath(); ctx.arc(x, y, s * 0.23, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = hexA(m.color || "#7c3aed", 0.7);
        ctx.lineWidth = 1.6;
        for (let i = 0; i < 3; i++) {
          ctx.globalAlpha = alpha * (0.7 - i * 0.16);
          const cx = x + (pseudo(m.seed + i) - 0.5) * s * 0.25;
          ctx.beginPath();
          ctx.moveTo(cx, y + s * 0.2);
          ctx.quadraticCurveTo(cx - s * 0.1, y, cx + (pseudo(i + m.seed) - 0.5) * s * 0.12, y - s * (0.16 + i * 0.04));
          ctx.stroke();
        }
        break;
      }
      case "cut": {
        ctx.strokeStyle = m.color || "#f8fafc";
        ctx.lineWidth = 1.4;
        ctx.globalAlpha = alpha * 0.7;
        ctx.beginPath();
        ctx.moveTo(x - s * 0.32, y + s * 0.12);
        ctx.quadraticCurveTo(x, y - s * 0.12, x + s * 0.3, y + s * 0.04);
        ctx.stroke();
        break;
      }
      case "shock": {
        ctx.strokeStyle = m.color || "#cbd5e1";
        ctx.lineWidth = 1.2;
        for (let i = 0; i < 3; i++) {
          ctx.globalAlpha = alpha * (0.5 - i * 0.12);
          ctx.beginPath(); ctx.arc(x, y, s * (0.12 + i * 0.08), 0, Math.PI * 2); ctx.stroke();
        }
        break;
      }
      default: break;
    }
    ctx.restore();
  }

  /* ---------------- 粒子 ---------------- */
  function spawn(x, y, n, cfg) {
    if (!opts.enabled) return;
    cfg = cfg || {};
    const cnt = opts.reduce ? Math.max(1, Math.round(n * 0.35)) : n;
    for (let i = 0; i < cnt && particles.length < MAX_PARTICLES; i++) {
      const ang = cfg.angle != null ? cfg.angle + (Math.random() - 0.5) * (cfg.spread == null ? Math.PI * 2 : cfg.spread)
        : Math.random() * Math.PI * 2;
      const sp = (cfg.speed == null ? 1 : cfg.speed) * (0.4 + Math.random());
      particles.push({
        x: x + (Math.random() - 0.5) * (cfg.jitter || 0),
        y: y + (Math.random() - 0.5) * (cfg.jitter || 0),
        vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp,
        t0: now() + (cfg.delay || 0),
        maxLife: dur((cfg.life == null ? 420 : cfg.life) * (0.6 + Math.random() * 0.7)),
        color: cfg.color || "#fff",
        size: cfg.size || 2,
        alpha: cfg.alpha == null ? 1 : cfg.alpha,
        type: cfg.type || "dot",
        grav: cfg.grav || 0,
        drag: cfg.drag,
      });
    }
    kick();
  }

  /* ---------------- 效果入队 ---------------- */
  function push(e) {
    if (!opts.enabled) return;
    if (effects.length >= MAX_EFFECTS) effects.shift();
    e.t0 = now();
    e.dur = dur(e.dur || 300);
    effects.push(e);
    kick();
  }

  /* ---------------- 对外：基础反馈 ---------------- */
  function unitReact(uid, cls) {
    if (!uid) return;
    setTimeout(function () {
      const el = document.querySelector('.board-wrap [data-uid="' + uid + '"]');
      if (!el) return;
      el.classList.remove("fx-hit", "fx-dodge", "fx-guard");
      void el.offsetWidth;
      el.classList.add(cls);
      setTimeout(function () { el.classList.remove(cls); }, 320);
    }, 0);
  }


  // Directional character choreography, rendered after the synchronous board rebuild.
  const motionJobs = new Set();
  const motionAnims = new Set();
  function motionOK(){ return opts.enabled && !opts.reduce &&
    !(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); }
  function later(fn, delay=0){
    const id=setTimeout(()=>{motionJobs.delete(id);if(opts.enabled)fn();},delay);
    motionJobs.add(id);
  }
  function actor(pos, uid){
    const el=uid ? boardEl?.querySelector('.unit[data-uid="'+uid+'"]') :
      boardEl?.children[pos.r*6+pos.c]?.querySelector(".unit");
    return el;
  }
  function animateActor(pos, uid, frames, duration, delay=0) {
    if(!motionOK()||!pos)return;
    later(()=>{
      const unit=actor(pos,uid);
      if(!unit||unit.classList.contains("unit-ghost-hidden"))return;
      const fig=unit.querySelector(".hero-figure-wrap");
      if(!fig||!fig.animate)return;
      const cell=unit.parentElement;
      unit.classList.add("cinematic-unit");cell.classList.add("cinematic-cell");
      const a=fig.animate(frames,{duration:dur(duration),easing:"linear"});
      motionAnims.add(a);
      const done=()=>{motionAnims.delete(a);unit.classList.remove("cinematic-unit");cell.classList.remove("cinematic-cell");};
      a.onfinish=done;a.oncancel=done;
    },delay);
  }
  let lastStrike=null;
  function choreograph(m){
    if(!motionOK())return;
    const from=m.from,to=m.to,id=m.heroId||"";
    const a=actor(from);
    const uid=a?.dataset.uid;
    if(!uid)return;
    const dx=(to.c-from.c)*(geo.cell+geo.gx),dy=(to.r-from.r)*(geo.cell+geo.gy);
    const n=Math.max(1,Math.hypot(dx,dy)), x=dx/n*geo.cell,y=dy/n*geo.cell;
    const ranged=/mage|ranger|warlock|cleric|thunder|tiandao|jade|metal/.test(id);
    const heavy=m.flank || /hillking|berserker|xiangyu|guardian|lone/.test(id);
    const reach=ranged?.16:heavy?.65:.72, tilt=Math.sign(dx||1)*(heavy?12:8);
    const tr=(f,scale,rot)=>"translate("+x*f+"px,"+y*f+"px) rotate("+rot+"deg) scale("+scale+")";
    animateActor(from,uid,[
      {offset:0,transform:tr(0,1,0)},
      {offset:.19,transform:tr(-.16,.94,-tilt),easing:"cubic-bezier(.4,0,.8,.6)"},
      {offset:.38,transform:tr(reach,heavy?1.24:1.15,tilt),filter:"brightness(1.6) drop-shadow(0 0 8px "+(m.color||"#fff")+")"},
      {offset:.51,transform:tr(reach*.88,1.05,tilt*.6)},
      {offset:.76,transform:tr(.10,1,-tilt*.25)},
      {offset:1,transform:tr(0,1,0)}
    ],heavy?420:360);
    lastStrike={x:to.c,y:to.r,dx:x,dy:y,t:now()};
  }
  function impactMotion(m) {
    if(!motionOK())return;
    const recent=lastStrike&&now()-lastStrike.t<160&&lastStrike.x===m.c&&lastStrike.y===m.r;
    const x=recent?lastStrike.dx:geo.cell*.2,y=recent?lastStrike.dy:0;
    const heavy=(m.amount||1)>=3||m.kind==="flank";
    const amt=heavy?.28:.18;
    animateActor(m,m.uid,[
      {offset:0,transform:"translate(0,0) scale(1)"},
      {offset:.14,transform:"translate("+x*amt+"px,"+y*amt+"px) scale(.96,1.08)",filter:"brightness(1.85) drop-shadow(0 0 10px #ff9c73)"},
      {offset:.43,transform:"translate("+(-x*.05)+"px,"+(-y*.05)+"px) scale(1.05,.94)"},
      {offset:1,transform:"translate(0,0) scale(1)"}
    ],heavy?420:320,recent?100:20);
  }

  function attack(m) {
    if (!m || !m.from || !m.to) return;
    const x0 = px(m.from.c), y0 = py(m.from.r);
    const x1 = px(m.to.c), y1 = py(m.to.r);
    const ang = Math.atan2(y1 - y0, x1 - x0);
    const col = m.color || "#e2e8f0";
    const strong = !!m.flank;
    choreograph(m);
    const id = m.heroId || "";
    /* 每个英雄有自己的“出手语言”：重击宽而慢、快攻细而急 */
    const heavy = /^(berserker|xiangyu|guardian|knight|jade|huamulan)$/.test(id);
    const arm=attackArms[id];
    const motif=attackEffects[id];
    if((arm!=null||motif)&&motionOK()){
      push({kind:"painted",type:"weaponHit",hero:id,motif,style:"strike",id:arm,x:x0,y:y0,x2:x1,y2:y1,
        color:col,seed:m.to.r*6+m.to.c,gold:id==="ranger",dur:heavy?490:385});
    }
    const fast = /^(assassin|ranger|cang|longren|tiandao)$/.test(id);
    const d = m.reduce == null ? (fast ? 90 : heavy ? 150 : 120) : m.reduce;
    const width = strong ? 7 : heavy ? 6 : fast ? 3.2 : 4.5;
    const len = geo.cell * (strong ? 1.15 : heavy ? 0.95 : fast ? 0.7 : 0.82);

    push({ kind: "ghost", x: x0, y: y0, r: geo.cell * 0.34, color: col, dur: fast ? 190 : 240 });
    push({ kind: "line", x: x0, y: y0, x2: x1, y2: y1, color: col, width: fast ? 1.6 : strong ? 4 : 2.5, dur: fast ? 130 : 170, alpha: 0.5 });
    if(arm==null&&!motif)push({
      kind: "slash", x: (x0 + x1) / 2 + Math.cos(ang) * 4, y: (y0 + y1) / 2 + Math.sin(ang) * 4,
      angle: ang + Math.PI / 2, len, width,
      color: strong ? "#fbbf24" : col, lines: strong ? 3 : 1,
      curve: strong ? 9 : heavy ? 8 : 4,
      dur: heavy ? 300 : fast ? 200 : 260, delay: d,
    });
    if (strong) {
      push({ kind: "slash", x: (x0 + x1) / 2, y: (y0 + y1) / 2, angle: ang - Math.PI / 2, len: geo.cell * 0.8, width: 4, color: "#f97316", dur: 240, delay: d + 40 });
      push({ kind: "ring", x: x1, y: y1, r0: 4, r1: geo.cell * 0.6, color: "#fbbf24", width: 3, dur: 300, delay: d, alpha: 0.8 });
      push({ kind: "text", x: x1, y: y1 - geo.cell * 0.32, text: "夹击!", color: "#fbbf24", size: 15, dur: 520, delay: d, rise: 22 });
    }
    if (heavy) {
      // 重击：落点尘土 + 更沉的星火
      spawn(x1, y1, 10, { color: col, speed: 2.0, life: 380, size: 2.6, angle: ang, spread: 1.1, delay: d, grav: 0.02 });
      shake(3);
    } else if (fast) {
      // 快攻：一道细长的破风线
      spawn(x1, y1, 8, { color: "#ffffff", speed: 3.6, life: 220, size: 1.5, angle: ang, spread: 0.9, delay: d, type: "line" });
    } else {
      spawn(x1, y1, strong ? 20 : 12, { color: strong ? "#fbbf24" : "#ffffff", speed: strong ? 3.4 : 2.4, life: 300, size: strong ? 2.4 : 1.9, angle: ang, spread: 1.5, delay: d });
    }
    if (strong) shake(4);
  }

  /* 每个英雄的“命中语言”：同样是 1 点伤害，刀是刀、水是水、雷是雷 */
  function hitStyle(heroId) {
    if (/^(asura|assassin|knight|lone|berserker|xiangyu|huamulan|dragonknight|yangjian|eagle)$/.test(heroId || "")) return "blade";
    if (/^(thunder|susanoo)$/.test(heroId||""))return "electric";
    if (heroId === "cang") return "water";
    if (heroId === "longren") return "flame";
    if (/^(thunder|tiandao|jade|warlock)$/.test(heroId || "")) return "arcane";
    if (heroId === "vampire") return "blood";
    if (/^(cleric|guardian)$/.test(heroId || "")) return "holy";
    return "impact";
  }

  function hit(m) {
    if (!m) return;
    const x = px(m.c), y = py(m.r);
    const col = m.color || (m.kind === "skill" ? "#c4b5fd" : "#fca5a5");
    const style = m.kind==="skill"&&/^(eagle|thunder|susanoo)$/.test(m.heroId)?"electric":hitStyle(m.heroId);
    const big = (m.amount || 1) >= 3;
    const k = big ? 1.25 : (m.amount || 1) >= 2 ? 1.1 : 0.95;
    impactMotion(m);
    unitReact(m.uid, "fx-hit");
    const force=(m.amount||1)>=3||m.kind==="flank";
    const delay=lastStrike&&now()-lastStrike.t<120&&lastStrike.x===m.c&&lastStrike.y===m.r?105:0;
    push({kind:"ring",x,y,r0:geo.cell*.13,r1:geo.cell*(force?.94:.58),color:force?"#ffca73":col,width:force?5:2.7,dur:force?540:360,delay,alpha:.92});
    spawn(x,y,force?28:13,{color:force?"#ffdc98":"#fff5de",type:"line",speed:force?5.7:3.4,life:force?490:310,size:force?2.3:1.5,delay,grav:.045});
    if(force){push({kind:"crack",x,y,r:geo.cell*.64,color:col,dur:570,delay,n:7});
      later(()=>shake(5),delay);}


    // 极短的落点底光（保证“打中了”可读，但不做成通用大光环）
    push({ kind: "wave", x, y, r1: geo.cell * 0.34 * k, color: col, dur: 200, alpha: 0.5 });

    if(style==="electric"){
      spawn(x,y,14,{type:"line",color:"#dbc7ff",speed:3.6,life:260,size:1.7});
    }else if (style === "blade") {
      push({ kind: "slash", x, y, angle: -0.72, len: geo.cell * 0.46 * k, width: big ? 4 : 2.8, color: "#f8fafc", dur: 190 });
      push({ kind: "slash", x, y, angle: 0.86, len: geo.cell * 0.38 * k, width: 2, color: col, dur: 210, delay: 25 });
      spawn(x, y, big ? 14 : 9, { type: "line", color: "#fff7ed", speed: 4.4, life: 220, size: 1.5, angle: -0.72, spread: 1.0, jitter: 3 });
    } else if (style === "water") {
      for (let i = 0; i < 3; i++) {
        push({ kind: "ring", x, y, r0: 3, r1: geo.cell * (0.16 + i * 0.11) * k, color: "#7dd3fc", width: 1.6, dur: 380, delay: i * 55, alpha: 0.55 });
      }
      spawn(x, y, big ? 14 : 9, { color: "#38bdf8", speed: 1.5, life: 520, size: 2, grav: 0.035 });
    } else if (style === "flame") {
      push({ kind: "ring", x, y, r0: 3, r1: geo.cell * 0.42 * k, color: "#f59e0b", width: 2.4, dur: 300 });
      spawn(x, y, big ? 16 : 10, { color: "#fbbf24", speed: 1.6, life: 560, size: 2.1, angle: -Math.PI / 2, spread: 1.4, grav: -0.01 });
      spawn(x, y, 5, { color: "#fef3c7", speed: 2.6, life: 300, size: 1.4 });
    } else if (style === "arcane") {
      for (let i = 0; i < 3; i++) {
        push({ kind: "slash", x, y, angle: (i / 3) * Math.PI * 2 + 0.4, len: geo.cell * 0.3 * k, width: 1.6, color: "#e9d5ff", dur: 200, delay: i * 22 });
      }
      push({ kind: "rune", x, y, r: geo.cell * 0.3 * k, color: col, sides: 6, dur: 260, alpha: 0.7 });
      spawn(x, y, big ? 12 : 8, { color: "#e9d5ff", speed: 2.8, life: 300, size: 1.6 });
    } else if (style === "blood") {
      push({ kind: "ring", x, y, r0: 3, r1: geo.cell * 0.4 * k, color: "#be123c", width: 2.2, dur: 260 });
      spawn(x, y, big ? 16 : 10, { color: "#e11d48", speed: 2.2, life: 440, size: 2.2, grav: 0.06 });
    } else if (style === "holy") {
      push({ kind: "rune", x, y, r: geo.cell * 0.34 * k, color: "#fde68a", sides: 4, dur: 300 });
      spawn(x, y + geo.cell * 0.14, big ? 12 : 8, { color: "#fef3c7", speed: 1.2, life: 520, size: 1.8, angle: -Math.PI / 2, spread: 0.7, grav: -0.02 });
    }

    if (m.kind === "skill") {
      // 技能命中留下与该英雄属性一致的印记
      const mk = style === "electric" ? "thunder" : style === "water" ? "water" : style === "flame" ? "ember" : style === "blood" ? "blood" : style === "arcane" ? (m.heroId === "tiandao" || m.heroId === "jade" ? "space" : "impact") : style==="blade"?"sword":"impact";
      addMark(mk, m.r, m.c, col);
    }
  }

  function shieldAbsorb(m) {
    if (!m) return;
    const x = px(m.c), y = py(m.r);
    unitReact(m.uid, "fx-guard");
    push({ kind: "rune", x, y, r: geo.cell * 0.4, color: "#93c5fd", sides: 6, dur: 360 });
    push({ kind: "ring", x, y, r0: geo.cell * 0.18, r1: geo.cell * 0.5, color: "#bfdbfe", width: 3, dur: 320, double: true });
    spawn(x, y, 10, { color: "#bfdbfe", speed: 2.2, life: 300, size: 1.8 });
    push({ kind: "text", x, y: y - geo.cell * 0.3, text: "护盾 -" + (m.amount || 0), color: "#93c5fd", size: 13, dur: 560, rise: 20 });
  }

  function dodge(m) {
    if (!m) return;
    const x = px(m.c), y = py(m.r);
    const col = m.heroId === "longren" ? "#fbbf24" : "#e2e8f0";
    unitReact(m.uid, "fx-dodge");
    // 侧闪残影
    push({ kind: "ghost", x: x - 10, y, r: geo.cell * 0.3, color: col, dur: 320 });
    push({ kind: "ghost", x: x + 10, y, r: geo.cell * 0.26, color: col, dur: 360, alpha: 0.3 });
    push({ kind: "text", x, y: y - geo.cell * 0.3, text: m.heroId === "longren" ? "龙魂·闪避" : "闪避", color: col, size: 14, dur: 620, rise: 24 });
    spawn(x, y, 8, { color: col, speed: 1.6, life: 360, size: 1.6 });
    if (m.heroId === "longren") {
      push({ kind: "ring", x, y, r0: 6, r1: geo.cell * 0.62, color: "#fbbf24", width: 3, dur: 380 });
      push({ kind: "swords", x, y, count: 2, r: geo.cell * 0.46, color: "#fde68a", dur: 420, alpha: 0.5, dir: -1 });
    }
  }

  function immune(m) {
    if (!m) return;
    const x = px(m.c), y = py(m.r);
    push({ kind: "rune", x, y, r: geo.cell * 0.42, color: "#facc15", sides: 8, dur: 420 });
    push({ kind: "text", x, y: y - geo.cell * 0.3, text: m.text || "抵抗", color: "#facc15", size: 14, dur: 640, rise: 22 });
  }

  function death(m) {
    if (!m) return;
    const x = px(m.c), y = py(m.r);
    const col = m.color || "#f87171";
    push({ kind: "ring", x, y, r0: 4, r1: geo.cell * 0.85, color: col, width: 3, dur: 420 });
    push({ kind: "wave", x, y, r1: geo.cell * 1.0, color: col, dur: 420 });
    push({ kind: "ghost", x, y, r: geo.cell * 0.36, color: "#ffffff", dur: 380 });
    spawn(x, y, 30, { color: col, speed: 3.2, life: 620, size: 2.6, jitter: 6, grav: 0.04 });
    spawn(x, y, 12, { color: "#ffffff", speed: 2.0, life: 480, size: 1.6 });
    shake(3);
  }

  function move(m) {
    if (!m || !m.from || !m.to) return;
    const x0 = px(m.from.c), y0 = py(m.from.r);
    const x1 = px(m.to.c), y1 = py(m.to.r);
    const col = m.color || "#93c5fd";
    if (m.blink) {
      push({ kind: "portal", x: x0, y: y0, r: geo.cell * 0.3, color: col, dur: 320 });
      push({ kind: "portal", x: x1, y: y1, r: geo.cell * 0.3, color: col, dur: 320, delay: 60 });
      spawn(x0, y0, 8, { color: col, speed: 1.4, life: 300, size: 1.6 });
      spawn(x1, y1, 8, { color: col, speed: 1.4, life: 300, size: 1.6 });
      addMark("space", m.to.r, m.to.c, col, 10000);
    } else if (m.dash) {
      const n = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / (geo.cell * 0.6)));
      for (let i = 0; i < n; i++) {
        const q = i / n;
        push({ kind: "ghost", x: x0 + (x1 - x0) * q, y: y0 + (y1 - y0) * q, r: geo.cell * 0.28, color: col, dur: 260, delay: i * 35 });
      }
      push({ kind: "line", x: x0, y: y0, x2: x1, y2: y1, color: col, width: 3, dur: 220, alpha: 0.6 });
    } else {
      push({ kind: "ghost", x: x0, y: y0, r: geo.cell * 0.3, color: col, dur: 220 });
      push({ kind: "line", x: x0, y: y0, x2: x1, y2: y1, color: col, width: 2, dur: 190, alpha: 0.35 });
    }
  }

  /* 重点英雄移动专属轨迹：雷电 / 雷遁 / 查克拉 */
  function heroMove(m) {
    if (!m || !m.from || !m.to) return;
    const id = m.heroId || "";
    if (id !== "thunder" && id !== "eagle" && id !== "susanoo") { move(m); return; }
    const x0 = px(m.from.c), y0 = py(m.from.r), x1 = px(m.to.c), y1 = py(m.to.r);
    const col = m.color || heroColor(id);
    const ang = Math.atan2(y1 - y0, x1 - x0);
    if (id === "thunder") {
      push({ kind: "bolt", x: x0, y: y0, x2: x1, y2: y1, color: "#e0f2fe", width: 5, dur: dur(220), seed: Math.random() * 99 });
      for (let i = 0; i < 3; i++) {
        const q = (i + 1) / 4;
        const bx = x0 + (x1 - x0) * q, by = y0 + (y1 - y0) * q;
        push({ kind: "bolt", x: bx, y: by, x2: bx + Math.cos(ang + (i - 1) * 0.7) * geo.cell * 0.55, y2: by + Math.sin(ang + (i - 1) * 0.7) * geo.cell * 0.55, color: "#a78bfa", width: 2.2, dur: dur(240), delay: dur(20 + i * 30), seed: Math.random() * 99 });
      }
      push({ kind: "ring", x: x0, y: y0, r0: geo.cell * 0.2, r1: geo.cell * 0.9, color: "#c084fc", width: 2.4, dur: dur(340) });
      push({ kind: "ring", x: x1, y: y1, r0: geo.cell * 0.4, r1: geo.cell * 0.12, color: "#e0f2fe", width: 2.2, dur: dur(300), delay: dur(40) });
      push({ kind: "crack", x: x1, y: y1, r: geo.cell * 0.34, color: "#a78bfa", dur: dur(380), n: 5 });
      spawn(x1, y1, 16, { color: "#c4b5fd", speed: 2.8, life: 360, size: 1.9 });
      addMark("thunder", m.to.r, m.to.c, "#a78bfa", 11000);
    } else if (id === "eagle") {
      for (let i = 0; i < 3; i++) {
        const q = (i + 1) / 4;
        push({ kind: "ghost", x: x0 + (x1 - x0) * q, y: y0 + (y1 - y0) * q, r: geo.cell * 0.24, color: i % 2 ? "#e0f2fe" : "#8b5cf6", dur: dur(280), delay: dur(i * 28) });
      }
      push({ kind: "line", x: x0, y: y0, x2: x1, y2: y1, color: "#c4b5fd", width: 4, dur: dur(220) });
      push({ kind: "bolt", x: x0, y: y0, x2: x1, y2: y1, color: "#8b5cf6", width: 2.4, dur: dur(240), seed: Math.random() * 99 });
      push({ kind: "slash", x: x1, y: y1, angle: ang + Math.PI / 2, len: geo.cell * 0.9, width: 4, color: "#e0f2fe", curve: 7, dur: dur(260) });
      push({ kind: "ring", x: x1, y: y1, r0: 4, r1: geo.cell * 0.65, color: "#a78bfa", width: 2.2, dur: dur(340), delay: dur(30) });
      spawn(x1, y1, 14, { color: "#c4b5fd", speed: 3, life: 320, size: 1.7 });
      addMark("cut", m.to.r, m.to.c, "#c4b5fd", 10000);
    } else {
      push({ kind: "ring", x: x0, y: y0, r0: geo.cell * 0.2, r1: geo.cell * 0.9, color: "#7c3aed", width: 3, dur: dur(380) });
      push({ kind: "wave", x: x1, y: y1, r1: geo.cell * 1.15, color: "#6d28d9", dur: dur(420), delay: dur(40) });
      push({ kind: "ring", x: x1, y: y1, r0: geo.cell * 0.35, r1: geo.cell * 0.1, color: "#c4b5fd", width: 2.6, dur: dur(340), delay: dur(60) });
      push({ kind: "ghost", x: x0, y: y0, r: geo.cell * 0.3, color: "#7c3aed", dur: dur(300) });
      spawn(x1, y1, 18, { color: "#8b5cf6", speed: 2.2, life: 420, size: 2 });
      addMark("shock", m.to.r, m.to.c, "#7c3aed", 10000);
    }
  }

  function knockback(m) {
    if (!m || !m.from || !m.to) return;
    const x0 = px(m.from.c), y0 = py(m.from.r);
    const x1 = px(m.to.c), y1 = py(m.to.r);
    const col = m.color || "#fbbf24";
    const ang = Math.atan2(y1 - y0, x1 - x0);
    push({ kind: "line", x: x0, y: y0, x2: x1, y2: y1, color: col, width: 3, dur: 260, alpha: 0.7 });
    for (let i = 0; i < 3; i++) {
      push({ kind: "ghost", x: x0 + (x1 - x0) * (i / 3), y: y0 + (y1 - y0) * (i / 3), r: geo.cell * 0.26, color: col, dur: 300, delay: i * 50 });
    }
    spawn(x1, y1, 12, { color: col, speed: 2.4, life: 340, size: 2, angle: ang, spread: 1.2 });
    addMark("impact", m.to.r, m.to.c, col, 9000);
  }

  function grab(m) {
    if (!m || !m.from || !m.to) return;
    const x0 = px(m.from.c), y0 = py(m.from.r);
    const x1 = px(m.to.c), y1 = py(m.to.r);
    const col = m.color || "#38bdf8";
    push({ kind: "tendril", x: x0, y: y0, x2: x1, y2: y1, color: col, width: 3, bend: 18, dur: 420 });
    push({ kind: "tendril", x: x0, y: y0, x2: x1, y2: y1, color: col, width: 2, bend: -14, dur: 460, delay: 40 });
    push({ kind: "ring", x: x1, y: y1, r0: geo.cell * 0.3, r1: geo.cell * 0.16, color: col, width: 2.5, dur: 380 });
    push({ kind: "text", x: x1, y: y1 - geo.cell * 0.32, text: "抓取", color: col, size: 13, dur: 620, rise: 20 });
    spawn(x1, y1, 10, { color: col, speed: 1.8, life: 400, size: 1.8 });
    addMark("water", m.to.r, m.to.c, col, 9000);
  }

  function drain(m) {
    if (!m || !m.from || !m.to) return;
    const col = m.color || "#e11d48";
    const x0 = px(m.from.c), y0 = py(m.from.r);
    const x1 = px(m.to.c), y1 = py(m.to.r);
    push({ kind: "tendril", x: x0, y: y0, x2: x1, y2: y1, color: col, width: 3, bend: -18, dur: 520 });
    push({ kind: "tendril", x: x0, y: y0, x2: x1, y2: y1, color: "#fb7185", width: 1.6, bend: 12, dur: 560, delay: 40 });
    spawn(x1, y1, 8, { color: col, speed: 1.3, life: 460, size: 1.8 });
    kick();
  }

  function heal(m) {
    if (!m) return;
    const x = px(m.c), y = py(m.r);
    if(!m.staged&&motionOK())push({kind:"painted",type:"heal",style:"grace",x,y,x2:x,y2:y,color:"#76ffc1",seed:3,dur:620});
    spawn(x, y + geo.cell * 0.2, 14, { color: "#4ade80", speed: 1.1, life: 620, size: 2, angle: -Math.PI / 2, spread: 0.9, grav: -0.02 });
    for (let i = 0; i < 3; i++) push({ kind: "text", x: x + (i - 1) * 12, y: y - geo.cell * 0.1 - i * 6, text: i === 1 ? "+" + (m.amount || 0) : "✚", color: "#86efac", size: i === 1 ? 15 : 10, dur: 640, delay: i * 70, rise: 26 });
  }

  function shieldFx(m) {
    if (!m) return;
    const x = px(m.c), y = py(m.r);
    if(!m.staged&&motionOK())push({kind:"painted",type:"shield",style:"ward",id:6,x,y,x2:x,y2:y,color:"#b8dcff",seed:0,dur:520});
    push({ kind: "text", x, y: y - geo.cell * 0.3, text: "护盾 +" + (m.amount || 0), color: "#93c5fd", size: 13, dur: 640, rise: 22 });
    spawn(x, y, 12, { color: "#bfdbfe", speed: 1.6, life: 420, size: 1.8 });
  }

  function revive(m) {
    if (!m) return;
    const x = px(m.c), y = py(m.r);
    push({ kind: "beam", x, y: y - geo.cell, x2: x, y2: y, color: "#fde68a", width: 10, dur: 700 });
    push({ kind: "ring", x, y, r0: 4, r1: geo.cell * 0.7, color: "#fde68a", width: 3, dur: 620 });
    push({ kind: "rune", x, y, r: geo.cell * 0.4, color: "#fef3c7", sides: 8, dur: 720 });
    push({ kind: "text", x, y: y - geo.cell * 0.34, text: "复活", color: "#fde68a", size: 15, dur: 760, rise: 26 });
    spawn(x, y + geo.cell * 0.25, 20, { color: "#fde68a", speed: 1.2, life: 760, size: 2, angle: -Math.PI / 2, spread: 0.8, grav: -0.03 });
  }

  function swordSpawn(r, c) {
    if(motionOK())cast({type:"forge",heroId:"asura",caster:{r,c}});
    const x = px(c), y = py(r);
    push({ kind: "beam", x, y: y - geo.cell * 0.55, x2: x, y2: y + 4, color: "#e2e8f0", width: 6, dur: 320 });

    spawn(x, y, 8, { color: "#f1f5f9", speed: 1.4, life: 360, size: 1.6, grav: 0.03 });
    addMark("impact", r, c, "#cbd5e1", 9000);
  }

  // High-impact skills: phased, board-local cinematics. No rule/timer or input changes.
  const CINEMATIC = {
    thunder:"storm", elementThunder:"storm", raikiri:"storm", thunderblade:"storm",
    dragonbreath:"fire", elementFire:"fire", dragonBreach:"dragon",
    skyarrow:"arrow", susanoo_arrow:"arrow", susano_arrow:"arrow",
    dash:"blade", charge:"blade", dragonCharge:"blade", wolfDash:"claw", shadowfang:"claw",
    duanlang:"water", shuidiao:"water",
    bloodburst:"blood", soulClear:"blood", soulstealWave:"blood",
    tianwei:"gravity", shenluo:"gravity", wxt:"gravity", qiankun:"gravity", ziwei:"gravity",
    riftslash:"time", voidstep:"time", timeBlast:"time",
    warhammer:"hammer", titanStart:"hammer", metalpierce:"hammer", metaltide:"hammer",
    dragonAwaken:"awaken", wolfShift:"awaken", susanoo_crow:"awaken", susano_crow:"awaken",
    fullMoon:"awaken", undeadArmy:"awaken", divinepalm:"holy", holyDomain:"holy",
    mirrorSummon:"time", mirrorShift:"time", mistdash:"shadow", chase:"shadow",
    susanoo_dash:"shadow", susano_dash:"shadow", blackflame:"shadow",
  };
  function validPos(p) {
    return p && Number.isInteger(p.r) && Number.isInteger(p.c) && p.r>=0 && p.r<6 && p.c>=0 && p.c<6;
  }
  function asPos(p) { return Array.isArray(p) ? {r:p[0],c:p[1]} : p; }
  function cinematicPose(m, family, c, target, col) {
    const unit = actor(c);
    if (!unit || !unit.dataset.uid || unit.dataset.hero !== m.heroId) return;
    const uid=unit.dataset.uid;
    const dx=target.c-c.c,dy=target.r-c.r, norm=Math.max(1,Math.hypot(dx,dy));
    const vx=dx/norm*geo.cell,vy=dy/norm*geo.cell;
    const tilt=Math.sign(dx||1)*12;
    const glow="brightness(1.35) drop-shadow(0 0 9px "+col+")";
    let f, ms=650;
    const T=(x,y,s,rot=0)=>"translate("+x+"px,"+y+"px) rotate("+rot+"deg) scale("+s+")";
    if (family==="storm" || family==="hammer") {
      // The caster launches upward, then slams down. UID tracks their real landing cell.
      f=[{offset:0,transform:T(0,0,1)},{offset:.2,transform:T(0,5,.92)},
        {offset:.46,transform:T(0,-geo.cell*.36,1.14,-tilt*.4),filter:glow},
        {offset:.66,transform:T(0,3,1.24,tilt*.35),filter:glow},
        {offset:.82,transform:T(0,-4,1.06)},{offset:1,transform:T(0,0,1)}];
      ms=790;
    } else if (/blade|claw|shadow/.test(family)) {
      f=[{offset:0,transform:T(0,0,1)},{offset:.23,transform:T(-vx*.18,-vy*.18,.9,-tilt)},
        {offset:.48,transform:T(vx*.34,vy*.34,1.18,tilt),filter:glow},
        {offset:.67,transform:T(vx*.12,vy*.12,1.04,-tilt*.35)},
        {offset:1,transform:T(0,0,1)}]; ms=540;
    } else if (/arrow|fire|dragon|water/.test(family)) {
      f=[{offset:0,transform:T(0,0,1)},{offset:.31,transform:T(-vx*.14,-vy*.14,.94,-tilt*.3)},
        {offset:.48,transform:T(vx*.14,vy*.14,1.18,tilt*.3),filter:glow},
        {offset:.75,transform:T(-vx*.05,-vy*.05,1.03)},
        {offset:1,transform:T(0,0,1)}]; ms=650;
    } else {
      f=[{offset:0,transform:T(0,0,1)},{offset:.32,transform:T(0,-8,.98)},
        {offset:.56,transform:T(0,-geo.cell*.16,1.23),filter:glow},
        {offset:.82,transform:T(0,-4,1.08)},{offset:1,transform:T(0,0,1)}]; ms=760;
    }
    animateActor(c,uid,f,ms);
  }
  // Pixel bounds and pivot of each painted cutout. Pivot is the contact point.
  const atlas = typeof Image === "function" ? new Image() : null;
  if (atlas) atlas.src = "skill-art.webp?v=1";
  const cuts = [
    [0,100,434,240,.94,.40], [438,100,440,185,.96,.51], [930,0,300,384,.5,.24],
    [0,400,429,356,.82,.50], [448,398,408,366,.7,.52], [880,399,374,366,.86,.5],
    [0,777,426,463,.5,.5], [432,776,482,452,.62,.5], [950,773,269,470,.5,.5]
  ];
  // Separate sheet, indexed by the weapon actually used in the animation.
  const arms=typeof Image==="function"?new Image():null;
  if(arms)arms.src="weapon-art.webp?v=1";
  const mystic=typeof Image==="function"?new Image():null;
  if(mystic)mystic.src="mystic-art.webp?v=1";
  const weapons={
    broadsword:[8,10,613,264,.98,.51], scimitar:[637,60,608,177,.97,.18],
    katana:[10,316,613,150,.98,.28], phoenix:[635,289,610,226,.97,.40],
    axe:[6,488,612,258,.82,.51], dagger:[635,538,608,174,.97,.46],
    lance:[5,754,618,205,.99,.44], trident:[632,752,616,207,.98,.45],
    chrono:[6,973,618,214,.83,.5], solar:[631,960,623,240,.81,.5]
  };
  // Bind active skills by skill ID so copied skills keep their original weapon.
  const skillArms={forge:"scimitar",rage:"axe",rageStrike:"axe",ironWill:0,lastStand:"lance",retaliate:"lance",desperate:"lance",execute:"dagger",reclaim:"scimitar",hammerPickup:2,evadeDragon:3,dash:"scimitar",damage_adjacent_all:"broadsword",crosstep:"axe",
    thunderblade:"katana",susano_dash:"katana",susanoo_dash:"katana",
    charge:"lance",dragonCharge:"lance",chase:"dagger",riftslash:"chrono",
    tianwei:"solar",qiankun:"trident"};
  const attackArms={knight:"broadsword",asura:"scimitar",eagle:"katana",huamulan:"lance",
    berserker:"axe",assassin:"dagger",dragonknight:"lance",yangjian:"trident",
    timewalker:"chrono",jade:"solar",xiangyu:"lance",ranger:1,susanoo:1,hillking:2,
    guardian:2,lone:0,cang:0,raven:7,cicada:8,metal:2,cleric:"solar",thiefgod:"solar"};
  const attackEffects={mage:"orb",warlock:"orb",tiandao:"gravity",mirror:"glass",wolfking:"claw",
    thunder:"spark",longren:"fire",vampire:"blood",undead:"soul"};
  const portraits=new Map();
  function portrait(hero){
    const url=window.HeroArtData?.[hero]?.[0];
    if(!url||typeof Image!=="function")return null;
    if(!portraits.has(hero)){
      const img=new Image();img.src=url;portraits.set(hero,img);
    }
    return portraits.get(hero);
  }
  function trail(e,p){
    if(!motionOK()||!opts.traces)return;
    const s=geo.cell,dx=e.x2-e.x,dy=e.y2-e.y;
    const angle=Math.atan2(dy,dx);
    ctx.beginPath();
    for(let i=0;i<6;i++)ctx.rect(0,py(i)-s*.5,W,s*.81);
    ctx.clip();
    for(let i=0;i<e.count;i++){
      const f=(i+.5)/e.count,t=(p-f*.36)/.64;
      if(t<0||t>=1)continue;
      ctx.save();ctx.translate(e.x+dx*f,e.y+dy*f);
      ctx.globalAlpha=(targeting?.15:.55)*(1-t)**2;
      if(e.image?.naturalWidth&&e.image.complete){
        ctx.transform(1,0,-Math.sign(dx)*.17,1,0,0);
        ctx.drawImage(e.image,-s*.5,-s*.54,s,s);
      }
      ctx.rotate(angle);
      ctx.fillStyle=e.color;
      if(e.water){
        for(let j=0;j<10;j++){
          const h=(j%2?1:-1)*s*(.1+t*.55+.078*Math.sin(i+j));
          ctx.beginPath();ctx.ellipse(s*(j-5)*.049,h,s*.075,s*.021,j*.1,0,Math.PI*2);ctx.fill();
        }
      }else{
        ctx.beginPath();ctx.moveTo(-s*.64,0);ctx.lineTo(s*.24,-s*.024);ctx.lineTo(s*.45,0);ctx.fill();
      }
      ctx.restore();
    }
  }
  function paintSkill(e,p) {
    if (!motionOK()) return;
    const {x,y,x2,y2,color,style,id}=e;
    const s=geo.cell, dx=x2-x,dy=y2-y, angle=Math.atan2(dy,dx);
    const impact=e.type==="raikiri"?.39:e.type==="weaponHit"?.41:.55;
    const q=clamp01((p-.16)/(impact-.16)),hit=clamp01((p-impact)/(1-impact));
    const travel=q*q*(3-2*q), alpha=clamp01(p*7)*(1-hit*hit);
    const rand=i=>{const v=Math.sin(i*127.1+e.seed*311.7)*43758.55;return v-Math.floor(v)};
    function shard(X,Y,a,length,width,ink,opacity) {
      ctx.save();ctx.translate(X,Y);ctx.rotate(a);ctx.globalAlpha=clamp01(opacity);
      ctx.fillStyle=ink;ctx.beginPath();ctx.moveTo(length,0);ctx.lineTo(0,width);
      ctx.lineTo(-length*.35,0);ctx.lineTo(length*.17,-width*.65);ctx.closePath();ctx.fill();
      ctx.restore();
    }
    function sprite(X,Y,rot,size,opacity,mirror=false,asset=id) {
      const id=asset;
      const sheet=typeof id==="string"?arms:atlas;
      if(id==null||!sheet?.naturalWidth||!sheet.complete)return;
      const [u,v,w,h,ax,ay]=typeof id==="string"?weapons[id]:cuts[id];
      const scale=size*s/Math.max(w,h);
      ctx.save();ctx.translate(X,Y);ctx.rotate(rot);ctx.scale(mirror?-scale:scale,scale);
      ctx.globalAlpha=clamp01(opacity);
      if(e.ice)ctx.filter="hue-rotate(184deg)";
      if(e.gold&&id===1)ctx.filter="sepia(1) saturate(3)";
      ctx.drawImage(sheet,u,v,w,h,-ax*w,-ay*h,w,h);ctx.restore();
    }
    let X=x+dx*travel,Y=y+dy*travel;
    const type=e.type;
    function shape(points,ink,a=alpha){
      ctx.fillStyle=ink;ctx.globalAlpha=clamp01(a);ctx.beginPath();
      for(const [u,v] of points)ctx.lineTo(u*s,v*s);
      ctx.closePath();ctx.fill();
    }
    function local(u,v,rot,fn){
      ctx.save();ctx.translate(u,v);ctx.rotate(rot);fn();ctx.restore();
    }
    // Each motif is positioned in board units. Only the active skill paints its layers.
    function art(i,u,v,size,a,rotation=0,flip=false,anchor=.5){
      if(!mystic?.complete||!mystic.naturalWidth||a<=0||size<=0)return;
      const bounds=[0,314,626,941,1254],col=i%4,row=i>>2;
      const left=bounds[col]+1,top=bounds[row]+1,w=bounds[col+1]-left-1,h=bounds[row+1]-top-1;
      local(u,v,rotation,()=>{
        const d=size*s;ctx.globalAlpha=clamp01(a);if(flip)ctx.scale(-1,1);
        ctx.drawImage(mystic,left,top,w,h,-d*anchor,-d*.5,d,d);
      });
    }
    function wings(u,v,scale){
      for(const k of [-1,1])art(0,u+k*s*.08,v,scale*(.44+.63*easeOut(q)),alpha*.91,k*(.82-1.23*travel+.49*hit),k===1,.92);
    }
    function debris(u,v,ink,reverse){
      for(let j=0;j<22;j++){
        const f=(j*.041+p)%1,a=j*2.4+f*1.3,d=s*(reverse?1-f:f)*1.33;
        shard(u+d*Math.cos(a),v+d*Math.sin(a)*.78,a+f*.7,s*.12,s*.034,ink,alpha*Math.sin(f*Math.PI));
      }
    }
    // Directional brush strips, also used as trailing ribbons for the spear and arrow.
    const fade=alpha*(1-hit),reach=Math.hypot(dx,dy);
    function ribbon(u,v,rot,len,bend,width,ink,opacity,phase=0){
      local(u,v,rot,()=>{
        const edge=[];
        for(const side of [1,-1])for(let j=0;j<=18;j++){
          const t=side>0?j/18:1-j/18;
          edge.push([-len*t,bend*t*Math.sin(t*5+phase)+side*width*Math.sin(Math.PI*t)]);
        }
        shape(edge,ink,opacity);
      });
    }
    function fracture(u,v,ink,radius=1){
      for(let i=0;i<18;i++){
        const a=i*2.4,f=easeOut(hit),d=s*radius*f*(.34+.65*rand(i));
        local(u+d*Math.cos(a),v+d*Math.sin(a)*.72+s*.39*hit*hit,a+p*4,()=>{
          const w=(.035+rand(i+14)*.095)*(1-hit);
          shape([[-w,0],[0,-w],[w,-w*.4],[w*.7,w]],ink,alpha*f);
          shape([[-w,0],[0,-w],[w,-w*.4]],"#fff6df",alpha*f);
        });
      }
    }
    if(type==="rage"||type==="lastStand"||type==="rageStrike"){
      const ghost=type==="lastStand",strike=type==="rageStrike",n=ghost?6:2+(e.stage||1);
      for(let j=0;j<n;j++){
        const k=j%2?1:-1,t=(j>>1);
        const a=k*(.34+t*.43)*(1-.34*travel)-1.57;
        const d=s*(.39+.54*travel+.19*hit);
        sprite(x+d*Math.cos(a),y+d*Math.sin(a)+s*.19,a,ghost?1.25:.91,fade);
      }
      for(let j=0;j<19;j++){
        const f=(p*1.45+rand(j))%1;
        ribbon(x+s*(rand(j+20)-.5)*1.22,y+s*(.59-1.32*f),-1.57,.22+.45*f,.09,.056,ghost?"#b353ff":"#ff3b13",alpha*(1-f),p*8+j);
      }
      if(ghost)art(5,x,y-s*.25*travel,1.15,fade);
      if(strike)fracture(x2,y2,"#f44c16");
      return;
    }
    if(type==="retaliate"||type==="desperate"){
      const targets=type==="retaliate"?e.area.map(v=>[px(v.c),py(v.r)]):[[x2,y2]];
      for(const [u,h] of targets){
        const a=Math.atan2(h-y,u-x);
        const U=x+(u-x)*travel,V=y+(h-y)*travel;
        ribbon(U,V,a,1.15,.13,.13,"#c53dff",fade,p*6);
        sprite(U,V,a,.42+.89*travel,alpha);
        fracture(u,h,"#9220dc",.54);
      }
      return;
    }
    if(type==="ironWill"||type==="loneStrike"){
      if(type==="ironWill"){
        for(const k of [-1,1]){
          const a=k*(1.32-.67*travel)-1.57;
          sprite(x+Math.cos(a)*s*.65,y+Math.sin(a)*s*.65,a,1.46,alpha);
        }
        sprite(x,y,0,.88*easeOut(q),alpha,false,6);
        fracture(x,y,"#f9bf43");
      }else{
        for(let j=0;j<3;j++)ribbon(X,Y,angle,1.5,.38-j*.38,.064,j===1?"white":"#efae28",fade,1);
      }
      return;
    }
    if(type==="execute"||type==="chase"&&e.stage===1){
      const mark=type==="execute";
      for(const k of [-1,1]){
        const a=mark?1.57+k*.86:angle+k*.45;
        const d=s*(.85-1.16*travel);
        const u=(mark?x2:X)-Math.cos(a)*d,v=(mark?y2:Y)-Math.sin(a)*d;
        ribbon(u,v,a,1.21,.12*k,.086,mark?"#fe2154":"#42f9ff",fade,1);
        sprite(u,v,a,1.08,alpha);
      }
      if(hit)fracture(x2,y2,mark?"#a9114a":"#30adcf",.67);
      return;
    }
    if(type==="reclaim"||type==="hammerPickup"){
      const hammer=type==="hammerPickup";
      const u=hammer?x2-dx*travel:X,v=(hammer?y2-dy*travel:Y)-s*.61*Math.sin(q*Math.PI);
      for(let j=0;j<4;j++)sprite(u,v,-1.5+travel*6.28-j*.27,1.13-.61*travel,fade*(1-j*.26));
      fracture(hammer?x:x2,hammer?y:y2,hammer?"#efb349":"#fd4f45",.6);
      return;
    }
    if(type==="evadeDragon"){
      for(const k of [-1,1])sprite(x+s*k*.7*travel,y-s*.47*travel,-k*.55,1.21,fade*.85,k<0);
      return;
    }
    if(type==="forge"){
      const v=y+s*(.27-1.91*(1-travel));
      sprite(x,v,1.45+(1-travel)*3.5,1.15-.46*hit,alpha);
      fracture(x,y+s*.24,"#ff6936",.78);
      return;
    }
    if(type==="deathCross"){
      const h=easeOut(q);
      art(4,x,y-s*.87*p,1.13,fade);
      local(x,y+s*.4,0,()=>{
        ctx.scale(1,h);
        for(const k of [1,.74,.31]){
          ctx.save();ctx.scale(k,.93+.07*k);
          shape([[-.12,0],[-.12,-.58],[-.42,-.58],[-.42,-.78],[-.12,-.78],[-.12,-1],[0,-1.1],[.12,-1],[.12,-.78],[.42,-.78],[.42,-.58],[.12,-.58],[.12,0]],k===1?"#c0fd76":k>.5?"#372455":"#a97ef7");
          ctx.restore();
        }
      });
      return;
    }
    if(type==="root"&&e.hero==="metal"){
      for(const k of [-1,1])art(6,x+k*s*.48*(1-travel),y+s*.25,.98,alpha,k*.52,k<0);
      return;
    }
    if(type==="shadowfang"){
      art(9,X,Y,1.12,fade,angle+.78);
      for(const k of [-1,1]){
        local(x2,y2+k*s*(.8-.87*travel),k<0?0:Math.PI,()=>{
          for(let j=-2;j<=2;j++){
            ctx.save();ctx.translate(j*s*.18,0);
            const l=Math.abs(j)===2?.54:.23;
            shape([[-.12,-.23],[.11,-.18],[.06,l*.57],[-.05,l]],"#7336c4");
            shape([[-.1,-.2],[.026,-.17],[-.05,l]],"#e4c6ff");
            ctx.restore();
          }
        });
      }
      return;
    }
    if(type==="metalGuard"){
      for(let j=0;j<6;j++)local(x,y,j*1.047+travel*.68,()=>{
        ctx.translate(0,-s*(.5+.55*(1-travel)));
        shape([[-.24,0],[0,-.23],[.24,0],[0,.19]],"#85552a");
        shape([[-.24,0],[0,-.23],[.24,0],[0,-.06]],"#fff7ad");
      });
      return;
    }
    if(type==="charge"||type==="dragonCharge"){
      const rose=type==="charge",ink=rose?"#ff2449":"#45bcff";
      const u=X+Math.cos(angle)*s*.28*hit,v=Y+Math.sin(angle)*s*.28*hit;
      for(const k of [-1,1]){
        ribbon(u,v,angle,1.85,k*.46,.105,ink,fade,p*9);
        ribbon(u,v,angle,1.69,k*.46,.025,"#ffe59b",fade,p*9);
      }
      if(!rose)art(15,u,v,1.23,fade*.8,dx<0?angle-Math.PI:angle,dx<0);
      sprite(u,v,angle,1.85,alpha);
      if(rose)for(let j=0;j<27;j++){
        const f=(rand(j)+p*.94)%1;
        local(X-dx*f*.66+s*(rand(j+71)-.5)*1.4*f,Y-dy*f*.66+s*(rand(j+31)-.5)*1.89*f+s*f*f*.41,j+p*7,()=>{
          shape([[-.12,0],[0,-.063],[.084,-.05],[.05,0],[.09,.04],[0,.062]],j%3?"#fc4160":"#ffd5cc",alpha*(1-f));
        });
      }
      fracture(x2,y2,ink);
      return;
    }
    if(type==="skyarrow"||type==="susano_arrow"||type==="susanoo_arrow"){
      const sun=type==="skyarrow";
      for(const k of [-1,1]){
        ribbon(X,Y,angle,Math.min(2.6,reach/s+.4),k*.27,.077,sun?"#ffab17":"#932fff",fade,p*8);
        if(sun)art(0,X-Math.cos(angle)*s*.44,Y-Math.sin(angle)*s*.44,.79,fade,angle+1.57+k*(.47+travel*.59),k===1,.91);
        else for(let j=0;j<8;j++){
          const f=(p*2+rand(j))%1;
          shard(X-dx*f,Y-dy*f,angle+k*f,.39*s,.026*s,j%2?"#bb63ff":"white",fade*(1-f));
        }
      }
      sprite(X,Y,angle,1.42,alpha);
      fracture(x2,y2,sun?"#efa117":"#923ddb");
      return;
    }
    if(type==="dragonbreath"&&e.area?.length){
      for(const cell of e.area){
        const u=px(cell.c)-x,v=py(cell.r)-y,a=Math.atan2(v,u);
        for(let j=0;j<6;j++){
          const t=clamp01(p*2.24-j*.102),d=(rand(j)-.5)*s*t*.51;
          const U=x+u*t-d*Math.sin(a),V=y+v*t+d*Math.cos(a);
          ribbon(U,V,a,.45+.61*t,.16,.14,j%2?"#ffb514":"#f43d09",alpha*.82,j+p*12);
          shard(U,V,a,s*.26,s*.065,"#fff2a4",fade);
        }
      }
      sprite(x+Math.cos(angle)*s*.42,y+Math.sin(angle)*s*.42,dx<0?angle-Math.PI:angle,1.43,alpha,dx<0);
      return;
    }
    if(type==="titanSmash"||type==="titanGuard"){
      const guard=type==="titanGuard";
      for(let j=-2;j<=2;j++)local(x2+j*s*.19,y2+s*(guard?.4:1.7*travel-1.48),j*.06,()=>{
        const h=(guard?travel:1)*(.66-Math.abs(j)*.08);
        shape([[-.1,0],[-.103,-h],[.03,-h-.06],[.1,-h*.92],[.1,0]],"#78533e");
        shape([[-.1,0],[.05,-.06],[.1,-h*.92],[.1,0]],"#32253b");
        shape([[-.1,-h],[.03,-h-.06],[.1,-h*.92],[-.07,-h*.72]],"#ffe28b");
        shard(0,-s*h*.52,-1.47,s*h*.37,s*.014,"#ff9534",alpha);
      });
      fracture(x2,y2,"#ac7446");
      return;
    }
    if(type==="thunder"||type==="elementThunder"){
      const storm=type==="thunder";
      const U=storm?x2+(y2<s?s*1.6:0):x,V=storm?y2-s*2.42:y;
      for(let k=0;k<(storm?5:2);k++){
        const f=clamp01((p-.063*k)*4);
        const nodes=[];
        for(let j=0;j<=16;j++){
          const t=f*j/16,off=s*(rand(j+32*k+Math.floor(p*16)*213)-.5)*.55*Math.sin(t*Math.PI);
          nodes.push([U+(x2-U)*t+(storm?s*(k-2)*.48*(1-t)+off:off*Math.sin(angle)),V+(y2-V)*t-(storm?0:off*Math.cos(angle))]);
        }
        local(0,0,0,()=>{
          ctx.globalAlpha=alpha;ctx.beginPath();for(const v of nodes)ctx.lineTo(...v);
          ctx.strokeStyle=storm?"#6071ff":"#3cfff3";ctx.shadowBlur=10;ctx.shadowColor=ctx.strokeStyle;
          ctx.lineWidth=s*(k===0?.088:.044);ctx.stroke();ctx.shadowBlur=0;ctx.strokeStyle="white";ctx.lineWidth=s*.016;ctx.stroke();
        });
      }
      fracture(x2,y2,storm?"#706fff":"#76ffff");
      return;
    }
    if(mystic?.naturalWidth&&mystic.complete){
      const rise=easeOut(q),lift=s*Math.min(.59,y2/s*.62),taper=alpha*(1-hit);
      if(type==="timeBlast"){
        const implode=1-travel;
        art(7,x,y,1.72*(1-hit),alpha,-p*4);
        for(const v of e.area||[]){
          const u=px(v.c)-x,h=py(v.r)-y,a=Math.atan2(h,u);
          if(u||h)for(let j=-1;j<=1;j++){
            const d=implode+hit*.86;
            shard(x+u*d-Math.sin(a)*j*s*.13,y+h*d+Math.cos(a)*j*s*.13,a,s*.29,s*.041,j?"#98faff":"#ffdc84",alpha);
          }
        }
        return;
      }
      if(type==="timeStop"||type==="timeResume"){
        const resume=type==="timeResume";
        const tick=resume?q*q:Math.min(1,q*2);
        local(x2,y2,0,()=>{
          for(let j=0;j<12;j++){
            const a=Math.PI*j/6,d=s*(.62+(resume?travel:.43*(1-rise)));
            shard(Math.cos(a)*d,Math.sin(a)*d,a,s*(j%3?.062:.143),s*.029,j%3?"#b5faff":"#ffd390",alpha);
          }
          for(let j=0;j<2;j++)local(0,0,(j?2.2:4.57)+tick*(j?.51:4.73),()=>{
            shape([[-.13,0],[.05,-.042],[j?.34:.53,0],[.05,.042]],j?"#ffd979":"#d4ffff");
          });
        });
        if(!resume)art(6,x2,y2+s*.23,.89,alpha*travel);
        return;
      }
      if(type==="timeReturn"){
        for(let j=0;j<6;j++){
          const f=clamp01(travel-j*.084);
          art(8,x+dx*f,y+dy*f,.88,.45*alpha*(1-j/6),-.14);
          if(j<3)local(x+dx*f,y+dy*f,angle,()=>{
            shape([[.22,0],[-.06,-.2],[-.06,.2]],"#a7faff",alpha*.81);
          });
        }
        return;
      }
      if(type==="passive"&&e.hero==="thunder"){
        for(let j=0;j<7;j++){
          const d=(j-3)*s*.13;
          shard(x+d,y+s*(.45-p*1.04),-1.57,s*.31*(1-p),s*.021,"#b8e2ff",alpha);
        }
        return;
      }
      if(type==="guardianMark"||type==="guardianIntercept"){
        if(type==="guardianMark"){
          for(let j=0;j<5;j++){
            const f=clamp01(travel-j*.11);
            shard(x+dx*f,y+dy*f,angle,s*.19,s*.04,"#ffdb82",taper);
          }
          sprite(X,Y,0,.86+.38*q,alpha);
        }else{
          for(let j=-1;j<=1;j++)sprite(X+j*.41*s*rise,Y, j*.38,j?.81:1.28,j?alpha*.7:alpha);
        }
        return;
      }
      if(type==="bloodburst"){
        const f=Math.sin(p*Math.PI);
        for(let j=0;j<6;j++){
          const a=j*1.047+.38*p,d=s*f*(1.04+.26*rand(j));
          const u=x+d*Math.cos(a),v=y+d*Math.sin(a)*.8;
          art(2,u,v,.38+.13*Math.sin(j+p*25),alpha,a*.24);
          for(let k=1;k<=4;k++)shard(u-Math.cos(a)*k*s*.11,v-Math.sin(a)*k*s*.09,a,s*.11,s*.037,"#ed1646",alpha*(1-k/6));
        }
        art(2,x,y-s*.15,1.26-.55*hit,alpha*.91);
        return;
      }
      if(type==="moonRefresh"){
        art(3,x2,y2-lift*rise,.67,alpha);
        for(let k=0;k<3;k++)shard(x2+s*(k-1)*.15,y2+s*(.51-travel),-1.57,s*.28,s*.027,"#e8fbff",alpha);
        return;
      }
      if(type==="fullMoon"||type==="wolfShift"){
        art(3,x2,y2-lift*rise,1.52*rise,alpha*.94,-.22*p);
        art(13,x2-s*.16,y2+s*(.65-.63*rise),1.37*rise,alpha,.32-.51*travel,e.form==="human");
        if(type==="fullMoon")for(let j=0;j<12;j++){
          const a=j*Math.PI/6,d=s*(.38+1.01*travel);
          shard(x2+Math.cos(a)*d,y2+Math.sin(a)*d,a+.32,s*.32,s*.022,"#dcf2ff",alpha*q);
        }
        return;
      }
      if(type==="heal"||type==="holyDomain"||type==="divineGrant"){
        wings(x2,y2-lift*.36,type==="holyDomain"?1.47:.92);
        if(type==="divineGrant")art(11,x2,y2-lift,.86,alpha);
        else art(1,x2,y2+s*(.45-.22*rise),type==="heal"?.9:1.35,alpha);
        for(let j=0;j<16;j++){
          const f=(rand(j)+p)%1;
          shard(x2+s*(rand(j+24)-.5)*1.6,y2+s*(.6-1.7*f),-1.57,s*.16,s*.013,"#fff6c2",alpha*Math.sin(Math.PI*f));
        }
        return;
      }
      if(type==="meditate"||type==="meditatePulse"||type==="meditateGuard"){
        art(1,x2,y2+.28*s,.64+rise*.89,alpha);
        if(type==="meditatePulse")for(let j=0;j<8;j++){
          const a=j*Math.PI/4;
          sprite(x2+Math.cos(a)*s*travel,y2+Math.sin(a)*s*travel,a+1.57,.62,taper);
        }
        return;
      }
      if(type==="soulBrand"||type==="soulClear"){
        const broken=type==="soulClear";
        art(5,broken?x2:X,broken?y2:Y-s*.46*Math.sin(q*Math.PI),broken?1.28+hit*.74:.48+.6*rise,broken?taper:alpha,-.19*(1-q));
        if(broken){
          for(let j=0;j<5;j++){
            const a=j*1.257,d=s*easeOut(hit);
            art(4,x2+d*Math.cos(a),y2+d*Math.sin(a),.7,alpha*hit*2,a+1.57);
          }
        }else art(6,x2,y2+s*.24,.85,alpha*q);
        return;
      }
      if(type==="soulstealWave"||type==="soulsteal"||type==="steal"){
        if(type==="soulsteal")art(6,x2,y2+s*(.64-.49*rise),1.1,alpha,-.32*(1-q));
        else{
          const crown=type==="steal";
          art(crown?11:4,x2-dx*travel,y2-dy*travel-s*.53*Math.sin(q*Math.PI),crown?.88:.69,taper,.22*Math.sin(q*6));
          if(crown)art(6,x2,y2+s*.19,.83,alpha*q);
        }
        return;
      }
      if(type==="undeadArmy"||type==="soulRevive"){
        const revive=type==="soulRevive";
        art(10,x2,y2+s*.29,1.38*rise,alpha*.53);
        art(4,x2+s*.13*Math.sin(p*7),y2+s*(.52-rise*.91-.39*hit),revive?1.5:1.04,alpha);
        if(!revive)art(5,x2,y2+s*(.32-rise*.38),.69*rise,taper);
        return;
      }
      if(type==="mirrorSummon"||type==="mirrorShift"||type==="mirrorBreak"){
        const broken=type==="mirrorBreak";
        art(8,x2,y2,broken?1.31:1.31*rise,broken?alpha*(1-travel):alpha,.28*(1-q));
        if(type==="mirrorShift"){
          art(8,x,y,1.28*rise,alpha,-.28*(1-q));
          for(const k of [-1,1]){
            const f=k===1?travel:1-travel,h=s*.38*k*Math.sin(q*Math.PI);
            shard(x+dx*f-Math.sin(angle)*h,y+dy*f+Math.cos(angle)*h,angle,s*.51,s*.065,"#d9faff",taper);
          }
        }
        if(!broken)return;
      }
      if(type==="wxt"||type==="shenluo"||type==="exile"){
        const pull=type==="wxt"&&e.stage!==2;
        if(type==="exile"){
          art(7,x,y,1.4*(1-travel),alpha,-p*4);
          art(7,x2,y2,1.48*travel,alpha,p*4,true);
          art(11,X,Y,.78,taper,p*.44);
          return;
        }
        if(pull){
          const u=e.pullX??x2,v=e.pullY??y2;
          art(7,x2,y2,1.61*rise,alpha,p*5);
          for(let j=0;j<12;j++){
            const f=(p*1.5+j/12)%1;
            shard(u+(x2-u)*f+s*(rand(j)-.5)*(1-f),v+(y2-v)*f+s*(rand(j+10)-.5)*(1-f),Math.atan2(y2-v,x2-u),s*.26,s*.025,"#ddd4ff",alpha);
          }
          if(e.stage===1)art(6,x2,y2,.94,alpha*q);
          return;
        }
        art(7,x,y,1.38*(1-travel),alpha,-4*p);
        if(type==="wxt")for(let j=-2;j<=2;j++)shard(X-j*s*.14*Math.sin(angle),Y+j*s*.14*Math.cos(angle),angle,s*.73,s*.063,"#dad7ff",taper);
        else debris(x,y,"#d8c3ff",false);
      }
      if(type==="duanlang"||type==="shuidiao"||type==="elementWater"||type==="waterGuard"||type==="waterBurst"){
        if(type==="shuidiao"){
          art(12,X,Y,1.74,taper,dx<0?angle-Math.PI:angle,dx<0);
          if(e.stage===1)art(6,X,Y,.79,alpha*q);
          else for(let j=1;j<=3;j++)art(12,X-dx*j*.13,Y-dy*j*.13,1.17-j*.13,taper*(.65-j*.12),dx<0?angle-Math.PI:angle,dx<0);
        }else{
          const burst=type==="duanlang"||type==="waterBurst";
          for(const k of [-1,1]){
            const d=s*(burst?.12+travel*.88:.74-.46*travel);
            art(12,x2+k*d,y2+s*.08,1.52*rise,alpha,k*(burst?.23:-.28),burst?k<0:k>0);
          }
          if(type==="duanlang")shard(x2,y2,-.28,s*1.37,s*.042,"white",taper*q);
        }
        return;
      }
      if(type==="elementWood"||type==="root"){
        for(const k of [-1,1])art(14,x2+k*s*.1,y2+s*(.45-.48*rise),1.21*rise,alpha,k*(1-travel)*.55,k<0);
        return;
      }
      if(type==="elementWind"){
        for(let j=0;j<6;j++){
          const a=p*11+j*1.27;
          art(10,x2+s*.14*Math.cos(a),y2+s*(.44-j*.19),.55+j*.18,alpha*.6,Math.sin(a)*.23,j%2===1);
        }
      }
      if(type==="elementLegacy"){
        const tone={fire:"#ff7733",water:"#62d8ff",thunder:"#c4a3ff",wind:"#abffdf",wood:"#79df62"}[e.element]||color;
        for(let j=0;j<10;j++){
          const a=j*2.4+p*6,d=s*.43*(1-travel);
          shard(X+Math.cos(a)*d,Y+Math.sin(a)*d-s*.59*Math.sin(q*Math.PI),a,s*.19,s*.056,tone,alpha);
        }
        return;
      }
      if(type==="mistdash"||type==="stealth"||type==="stealthBreak"||type==="susano_crow"||type==="crowPulse"||type==="crowGuard"){
        const fog=type==="mistdash"||type==="stealth";
        const focus=type==="stealth"?x2:X;
        if(fog)for(let j=0;j<7;j++){
          const f=type==="mistdash"?travel*j/6:travel;
          art(10,x+dx*f+s*(rand(j)-.5)*.61,y+dy*f+s*(rand(j+14)-.5)*.83,1.21,alpha*.52,p+j);
        }
        for(let j=0;j<9;j++){
          const a=j*2.4+p*.7,d=s*(.24+rand(j)*.98)*rise;
          art(9,focus+Math.cos(a)*d,Y+Math.sin(a)*d+s*hit*.41,.24+rand(j+3)*.26,alpha,a+p*2);
        }
        if(fog||type==="stealthBreak")return;
      }
      if(e.ice&&(type==="dragonBreach"||type==="dragonAwaken")){
        const awaken=type==="dragonAwaken";
        art(15,X,Y,1.81*rise,alpha,awaken?-.25:dx<0?angle-Math.PI:angle,dx<0);
        for(let j=0;j<12;j++)shard(X+s*(rand(j)-.5)*1.52,Y+s*(rand(j+16)-.5)*1.3,angle,s*.32,s*.045,"#c3faff",alpha*q);
        return;
      }
      if(type==="bondLink"||type==="bondTrigger"){
        const f=type==="bondTrigger"?1-travel:travel;
        art(0,x+dx*f,y+dy*f-s*.23,.97,taper,-.45,dx<0);
      }
    }
    if(type==="heal"||type==="holyDomain"||type==="soulRevive"){
      for(let j=0;j<9;j++){
        const a=(j-4)*.35*easeOut(q);
        local(x2,y2+s*.35,a,()=>{
          const h=(type==="holyDomain"?1.21:.83)*easeOut(q);
          ctx.beginPath();ctx.moveTo(0,0);
          ctx.quadraticCurveTo(s*.24,-h*s*.5,0,-h*s);
          ctx.quadraticCurveTo(-s*.24,-h*s*.5,0,0);
          const tint=ctx.createLinearGradient(0,0,0,-h*s);
          tint.addColorStop(0,"#fff6c6");tint.addColorStop(1,type==="heal"?"#42ed9e":type==="soulRevive"?"#71caff":"#ffbf4d");
          ctx.fillStyle=tint;ctx.globalAlpha=alpha*.59;ctx.fill();
          ctx.strokeStyle="#fffbc7";ctx.lineWidth=s*.012;ctx.stroke();
        });
      }
    }else if(type==="chase"&&e.stage===0){
      local(X,Y,p*18,()=>{
        for(let i=0;i<4;i++){
          ctx.rotate(Math.PI/2);
          shape([[0,0],[-.14,-.18],[-.07,-.5],[.09,-.22],[.13,.05]],"#344258");
          shape([[-.07,-.5],[.09,-.22],[.13,.05],[0,-.17]],"#efffff");
          shape([[-.07,-.5],[-.14,-.18],[-.1,-.21]],color);
        }
      });
    }else if(type==="damage_adjacent_all"){
      // A single continuous sweep with an advancing edge.
      for(let k=6;k>=0;k--){
        const a=6.7*travel-.7-k*.155;
        const d=s*(.51+.72*q-.29*hit);
        sprite(x+Math.cos(a)*d,y+Math.sin(a)*d,a+.38,1.49,k?alpha*.27*(1-k/7)*q:alpha);
      }
    }else if(style==="metal"){
      const tide=type==="metaltide";
      for(let i=-3;i<=3;i++){
        const f=easeOut(clamp01(q*1.55-Math.abs(i)*.17));
        const a=tide?i*.89+travel*1.6:i*.14;
        const gap=tide?.55+hit*.3:0;
        local(x2+s*(tide?Math.sin(a)*gap:i*.12),y2+s*(tide?-Math.cos(a)*gap:.43),a,()=>{
          const h=f*(1.42-.19*Math.abs(i))*(1-hit*.58);
          shape([[-.126,0],[0,-h],[.134,0],[0,.08]],"#342c38");
          shape([[-.112,0],[0,-h],[.012,-h*.19]],"#fff9d1");
          shape([[0,-h],[.124,0],[.013,-h*.19]],"#a47629");
          shape([[-.112,0],[.013,-h*.19],[.124,0],[0,.06]],"#f5bf43");
        });
      }
    }else if(type==="riftslash"){
      sprite(X,Y,angle-1.1+travel*1.5,1.25,alpha*(1-hit));
      local(x2,y2,-.67,()=>{
        const w=.29*Math.sin(q*1.57)*(1-hit);
        shape([[-1.19,0],[-.23,-w],[1.19,0],[.12,w]],"#73fff7",alpha*q);
        shape([[-1.1,0],[-.22,-w*.85],[1.04,0],[.1,w*.85]],"#0d1029",alpha*q);
        for(let i=0;i<13;i++)shard((rand(i)-.5)*s*1.8,s*w*(i%2?1:-1),p*6+i,s*.11,s*.05,i%2?color:"#ffefa3",alpha*q);
      });
    }else if(type==="qiankun"){
      const a=angle+(1-travel)*2.65;
      sprite(X,Y,a,1.51,alpha);
      for(let j=-1;j<=1;j++)shard(X,Y+j*s*.16,angle,s*.72,s*.045,color,alpha*q*(1-hit));
    }else if(type==="weaponHit"){
      if(e.motif==="claw"){
        for(let j=-1;j<=1;j++)shard(X+s*j*.17,Y,-1.04,s*(.4+.42*q),s*.046,"#f4efdc",alpha);
      }else if(e.motif==="spark"){
        const path=new Array(13).fill(0).map((_,j)=>{
          const f=j/12,off=(rand(j+Math.floor(p*10))-.5)*s*.42*Math.sin(Math.PI*f);
          return [x+(X-x)*f-off*Math.sin(angle),y+(Y-y)*f+off*Math.cos(angle)];
        });
        ctx.beginPath();for(const point of path)ctx.lineTo(...point);
        ctx.globalAlpha=alpha;ctx.lineWidth=s*.088;ctx.strokeStyle="#439bff";ctx.stroke();
        ctx.lineWidth=s*.032;ctx.strokeStyle="#fff";ctx.stroke();
      }else if(e.motif){
        const ink={orb:e.hero==="mage"?"#53ceff":"#bc6aff",fire:"#ff722c",gravity:"#7137cc",glass:"#cbb8ff",blood:"#ed284d",soul:"#aeff59"}[e.motif];
        local(X,Y,angle,()=>{
          for(let i=0;i<10;i++){
            const f=rand(i),d=(rand(i+13)-.5)*s*.38;
            shard(-s*.52*f,d,Math.PI+(e.motif==="glass"?p*6+i:d/s),s*(.16+f*.25),s*.044,i%3?ink:"#fff",alpha*.83);
          }
          if(e.motif!=="glass"){
            const g=ctx.createRadialGradient(0,0,0,0,0,s*.28);
            g.addColorStop(0,e.motif==="gravity"?"#10091f":"white");g.addColorStop(.55,ink);g.addColorStop(1,ink+"00");
            ctx.fillStyle=g;ctx.globalAlpha=alpha;ctx.fillRect(-s*.3,-s*.3,s*.6,s*.6);
          }
        });
      }else{
      const swing=["axe","broadsword","scimitar","katana","phoenix",0].includes(id);
      const a=angle+(swing?1.48*(travel-1)+hit*.65:0);
      const back=s*(1-travel)*.42;
      const rot=id===2?a+1.57+(travel-1)*1.57:id===7||id===8?0:a;
      sprite(X-back*Math.cos(a),Y-back*Math.sin(a),rot,id==="dagger"?.91:1.23,alpha*(1-hit),id===7&&dx<0);
      if(e.hero==="cang")for(let i=0;i<10;i++)shard(X-s*.32*Math.cos(angle),Y+s*.18*Math.sin(5*p+i),angle,s*.25,s*.018,"#79ecff",alpha*.7);
      }
    }else if(type==="dash"){
      for(let j=-1;j<=1;j++){
        const a=angle+j*(1.21-.68*travel);
        sprite(X+Math.cos(a)*s*.37,Y+Math.sin(a)*s*.37,a,1.43-Math.abs(j)*.21,alpha*(j?.84:1));
      }
    }else if(type==="ziwei"||type==="exile"||type==="voidstep"||type==="blink"){
      for(let i=0;i<2;i++)local(i?x2:x,i?y2:y,type==="voidstep"?.38:0,()=>{
        const h=Math.sin(Math.PI*clamp01(p*1.33-i*.28));
        const w=h*(type==="blink"?.13:.36);
        shape([[0,-.92],[-w,-.12],[0,.88],[w,.06]],type==="ziwei"?"#ffdd97":"#aebfff",h);
        shape([[0,-.79],[-w*.84,-.12],[0,.78],[w*.84,.06]],type==="ziwei"?"#642076":"#100c26",h);
        for(let j=0;j<9;j++)shard((rand(j)-.5)*s*w,(rand(j+20)-.5)*s*1.12,-1.57,s*.106,s*.016,"#fff",h);
      });
    }else if(type==="undeadArmy"||type==="titanStart"){
      const n=type==="undeadArmy"?Math.min(5,e.count||3):1;
      for(let i=0;i<n;i++){
        const z=easeOut(clamp01(q*1.5-i*.11)),size=s*(type==="titanStart"?1.95:1.12)*z;
        local(x2+s*(i-(n-1)/2)*.71,y2+s*(.45-.7*z),0,()=>{
          if(e.image?.complete&&e.image.naturalWidth){
            ctx.globalAlpha=alpha*.84;
            ctx.drawImage(e.image,-size/2,-size/2,size,size);
          }
          for(let j=0;j<10;j++)shard((rand(j)-.5)*s,s*(.5-rand(j+11)*z),-1.57,s*.28,s*.019,n>1?"#83ffcb":"#ffde86",alpha);
        });
      }
    }else if(type==="soulBrand"||type==="soulClear"){
      for(const k of [-1,1])local(x2+k*s*.16*(type==="soulClear"?hit*4:1-q),y2,k*(.23+hit*.58),()=>{
        shape([[0,-.68],[k*.33,-.34],[k*.26,.24],[0,.59]],"#361032");
        shape([[k*.03,-.53],[k*.27,-.29],[k*.21,.19],[k*.04,.42]],"#c12366");
        shape([[0,0],[k*.22,-.19],[k*.13,.05]],"#fff3bd");
      });
    }else if(type==="meteorFall"||type==="meteor"){
      if(type==="meteor"){X=x2;Y=y2+s*(-.8+.18*travel);}
      local(X,Y,-1.15,()=>{
        for(let i=0;i<17;i++)shard(0,(rand(i)-.5)*s*.69,0,s*(.57+rand(i+3)*1.8)*(1-hit),s*.14,i%2?"#ff5916":"#ffcf32",alpha*.86);
        shape([[-.48,0],[-.26,-.42],[.18,-.36],[.39,.1],[.12,.42],[-.36,.31]],"#401827");
        shape([[-.42,0],[-.24,-.35],[.13,-.3],[-.12,-.1],[.17,.12],[-.19,.05]],"#ef5922");
        shape([[-.38,.06],[-.15,.21],[.28,.07],[-.13,.27]],"#ffcf46");
      });
    }else if(type==="thunderblade"&&e.stage>1){
      if(e.stage===2){
        for(let i=4;i>=0;i--)sprite(X,Y,q*9-i*.28,1.26,alpha/(1+i*2));
      }else{
        for(let i=-2;i<=2;i++){
          const a=-1.57+i*(.12+.56*travel);
          sprite(X+s*Math.cos(a)*travel,Y+s*Math.sin(a)*travel,a,1.15,alpha);
        }
      }
    }else if(type==="tianwei"){
      const height=s*2.8*(1-q*q);
      for(let i=-3;i<=3;i++){
        const d=i*.18;
        shard(x2+d*s,y2-height, -1.57,s*(2.2-Math.abs(d)*2),s*.095,i%2?"#fff5cb":"#ffad25",alpha*q*.7);
      }
      sprite(x2,y2-height,1.57,1.94,alpha);
      if(hit)for(let i=0;i<12;i++){
        const a=i*Math.PI/6;
        shard(x2,y2,a,s*easeOut(hit)*1.53,s*.045,color,alpha);
      }
    }else if(type==="tianyan"){
      local(x,y,angle,()=>{
        const h=.28*Math.sin(p*Math.PI);
        shape([[-.58,0],[0,-h],[.58,0],[0,h]],"#ffca4c");
        shape([[-.09,0],[0,-h],[.09,0],[0,h]],"#36132c");
        for(const w of [.112,.036])shard(0,0,0,Math.hypot(dx,dy)*travel,s*w,w>.1?color:"#ffffff",alpha);
      });
    }else if(type.startsWith("time")){
      local(x2,y2,(type==="timeReturn"?-1:1)*Math.PI*travel,()=>{
        for(const k of [-1,1]){
          shape([[-.41,.54*k],[.41,.54*k],[.42,.62*k],[-.42,.62*k]],"#ffdf91");
          shape([[-.35,.52*k],[.35,.52*k],[0,0]],"#8adfff",alpha*.52);
          const h=.47*(k<0?1-travel:travel);
          shape([[-h*.65,h*k],[h*.65,h*k],[0,0]],"#fff2ab");
          shard(0,0,1.57,s*.46,s*.011,"white",alpha);
        }
        for(let i=0;i<12;i++){
          const a=i*Math.PI/6,d=s*(.78+(type==="timeBlast"?hit:0));
          shard(Math.cos(a)*d,Math.sin(a)*d,a,s*(i%3?.06:.15),s*.023,color,alpha);
        }
      });
    }else if(style==="flame"||style==="roots"){
      for(let i=0;i<10;i++)local(x2+s*(rand(i)-.5),y2+s*.35,(rand(i+15)-.5)*.91,()=>{
        const h=(.41+rand(i+6)*.72+.17*Math.sin(i+p*16))*easeOut(q),w=.29*Math.sin(i+p*11);
        if(style==="roots"){
          shape([[-.12,0],[.06,-h*.55],[-.14,-h],[.14,-h*.54],[.07,0]],"#6e462b");
          for(let j=1;j<5;j++){
            const k=j%2?1:-1,v=-j*h*.188;
            shape([[0,v],[.26*k,v-.05],[.35*k,v-.26],[.12*k,v-.19]],j%2?color:"#d4ff8b");
          }
        }else for(const [b,ink] of [[1,type==="blackflame"?"#0c0319":"#d53218"],[.65,color],[.32,"#fff3ad"]]){
          ctx.beginPath();ctx.moveTo(-s*b*.16,0);ctx.bezierCurveTo(-s*b*.39,-s*h*.42,s*w,-s*h*.48,s*w*b,-s*h*b);
          ctx.bezierCurveTo(s*(w+.28)*b,-s*h*.6,-s*w*.42,-s*h*.31,s*b*.12,0);ctx.fillStyle=ink;ctx.globalAlpha=alpha;ctx.fill();
        }
      });
    }else if(type==="fullMoon"||type==="wolfDash"&&e.stage===2){
      for(let i=-1;i<=1;i++)local(x2+i*s*.22,y2,-.73,()=>{
        const z=easeOut(clamp01(q*1.5-i*.22));
        shape([[-.84,.09],[-.22,-.14],[1.8*z-.84,0],[-.21,.03]],"#811434");
        shape([[-.83,.07],[-.22,-.08],[1.8*z-.84,0],[-.21,0]],"#fff3db");
      });
    }else if(type.startsWith("mirror")){
      for(let i=0;i<17;i++){
        const a=i*2.4,d=s*(.21+rand(i)*.65)*(type==="mirrorBreak"?easeOut(q):1.5-travel);
        local(x2+d*Math.cos(a),y2+d*Math.sin(a),a+p*2,()=>{
          shape([[-.14,-.25],[.15,-.17],[.01,.26]],"#bdedff");
          shape([[-.12,-.21],[.12,-.15],[.02,.2]],i%2?"#6c75cf":"#154477");
        });
      }
    }else if(type==="elementWind"||style==="grace"){
      for(let i=0;i<23;i++){
        const f=(p+rand(i))%1,k=i%2?1:-1;
        const u=type==="elementWind"?(f-.5)*2.9:Math.cos(i+f*4)*(.75-f*.54);
        local(x2+s*u,y2+s*(type==="elementWind"?k*.47*Math.sin(f*5+i):.72-1.6*f),f*5+i,()=>{
          const b=type==="holyDomain"?.24:.14;
          shape([[-b,0],[0,-.064],[b,0],[0,.05]],type==="elementWind"?"#89ef98":color,alpha*Math.sin(f*Math.PI));
          shape([[-b,0],[0,-.04],[b,0]],"#fff",alpha*.7);
        });
      }
    }else if(style==="drain"||type==="steal"){
      for(let i=0;i<12;i++){
        const f=clamp01((p-i*.022)*1.55),a=i*2.4,d=s*(1-f);
        const u=x2-dx*f+Math.cos(a+f*4)*d,v=y2-dy*f+Math.sin(a+f*4)*d;
        local(u,v,a+f*4,()=>{
          shape([[-.11,0],[0,-.08],[.37,.06],[.08,.04],[0,.085]],type==="steal"?"#ffdd6e":color,alpha);
          shard(0,0,0,s*.1,s*.036,"#fff",alpha);
        });
      }
    }else if(style==="hammer"){
      Y-=s*(.5+1.05*Math.sin(q*Math.PI))*(1-q*q);
      sprite(X,Y,angle+Math.PI/2+Math.PI*2*q-.6*(1-q)+hit*.4,1.45,alpha);
    } else if(style==="ward"){
      if(type==="metalarmor"||type==="titanGuard"){
        for(let k of [-1,1])for(let j=0;j<4;j++)local(x2+k*s*(.32+(1-travel)*1.25),y2+s*(j-2)*.18,0,()=>{
          shape([[-.1,-.18],[.21*k,-.13],[.14*k,.17],[0,.21]],"#6c8096");
          shape([[0,-.17],[.21*k,-.13],[.14*k,-.03],[0,.02]],"#f9e6bd");
        });
      }
      if(type==="waterGuard")for(let i=0;i<22;i++){
        const a=p*6+i*2.41;
        shard(x2+s*.61*Math.cos(a),y2+s*.52*Math.sin(a),a+1.57,s*.19,s*.04,"#80e6ff",alpha);
      }
      sprite(type==="guardianIntercept"?X:x2,y2+s*(.45*(1-easeOut(q))-.28*hit),0,.4+easeOut(q)*.95-.14*hit,alpha,dx<0);
    } else if(style==="cut"){
      const sweep=angle-1.45+travel*2.15;
      if(type==="thunderblade"||type.startsWith("susano")){
        ctx.save();ctx.translate(X,Y);ctx.rotate(sweep);ctx.globalAlpha=alpha;
        ctx.beginPath();ctx.moveTo(-s*.54,0);
        for(let i=1;i<=14;i++)ctx.lineTo(s*(i*.094-.54),s*(rand(i+Math.floor(p*14))-.5)*.25);
        ctx.strokeStyle=type==="thunderblade"?"#b778ff":"#638aff";ctx.lineWidth=s*.062;ctx.stroke();
        ctx.strokeStyle="white";ctx.lineWidth=s*.012;ctx.stroke();ctx.restore();
      }
      if(type==="riftslash"||type==="crosstep"||type==="susano_dash"){
        local(x2,y2,angle-.83,()=>{
          const w=.14*(1-hit)*q;
          shape([[-1.03,0],[.19,-w],[1.08,0],[-.1,w]],type==="crosstep"?"#ff4128":"#b477ff");
          shape([[-.85,0],[.18,-w*.66],[.93,0],[-.11,w*.68]],type==="riftslash"?"#100e2a":"#fff");
          if(type==="crosstep")shard(0,0,1.57,s*.93,s*w,"#ffdf96",alpha);
        });
      }
      const L=s*1.48;
      ctx.save();ctx.translate(X,Y);
      for(let i=0;i<22;i++){
        const a=sweep-i*.042;
        shard(Math.cos(a)*L*.44,Math.sin(a)*L*.44,a+1.45,L*.27,L*.031,
          i<3?"#fff":color,(1-i/22)*alpha*q*(1-hit));
      }
      sprite(Math.cos(sweep)*L*.53,Math.sin(sweep)*L*.53,sweep,L/s,alpha);
      ctx.restore();
    } else if(style==="chain"){
      const n=Math.max(4,Math.ceil(Math.hypot(dx,dy)/(s*.14)));
      for(let i=0;i<n;i++){
        const f=(i+.5)/n;
        if(f>Math.min(1,q*1.7)||f< hit*hit)continue;
        ctx.save();ctx.translate(x+dx*f,y+dy*f+s*.25*Math.sin(f*Math.PI)*(1-q));
        ctx.rotate(angle);ctx.globalAlpha=alpha;
        ctx.beginPath();ctx.roundRect(-s*.101,-s*(i%2?.022:.053),s*.202,s*(i%2?.044:.106),s*.028);
        ctx.strokeStyle="#17142a";ctx.lineWidth=s*.059;ctx.stroke();
        ctx.strokeStyle=color;ctx.lineWidth=s*.031;ctx.stroke();
        ctx.strokeStyle="#fff";ctx.lineWidth=s*.009;ctx.stroke();ctx.restore();
      }
    } else if(type==="raikiri"){
      // Keep the leading edge above the victim even on the top row.
      const h=Math.min(y2+2,s*3.9), lean=(x2>W/2?-1:1)*(h<s?.94:.34);
      const phase=Math.floor(p*14),power=e.strong?1.35:.86;
      const rootX=x2+s*lean;
      const front=clamp01((p-.105)/.285);
      const fade=clamp01(p*12)*(1-hit)**1.4*(.8+.2*Math.cos(hit*24));
      function arc(nodes,w,k){
        ctx.save();ctx.lineJoin="round";ctx.lineCap="round";ctx.beginPath();
        for(const [a,b] of nodes)ctx.lineTo(a,b);
        for(const [width,ink,opacity] of [[3.7,"#7227ff",.24],[1.78,color,.72],[.76,"#f2f6ff",1]]){
          ctx.strokeStyle=ink;ctx.lineWidth=s*w*width;ctx.globalAlpha=fade*k*opacity;ctx.stroke();
        }
        ctx.restore();
      }
      const spine=[];
      for(let j=0;j<=22;j++){
        const f=Math.min(front,j/22);
        const u=rootX+(x2-rootX)*f+s*(rand(j+phase*31)-.5)*.41*Math.sin(f*Math.PI);
        const v=y2-h*(1-f);
        spine.push([u,v]);
        if(j%4===2&&f<front){
          const side=j%8===2?1:-1;
          arc([[u,v],[u+s*side*.29,v+s*.1],[u+s*side*.22,v+s*.19],
            [u+s*side*(.44+rand(j)*.4),v+s*.49]],.019,.84);
        }
        if(f===front)break;
      }
      arc(spine,.064*power,1);
      if(hit)for(let j=0;j<9;j++){
        const a=j*2.4,d=s*(.38+rand(j)*.64)*easeOut(hit*2-hit*hit);
        arc([[x2,y2],[x2+Math.cos(a+.29)*d*.53,y2+Math.sin(a+.29)*d*.46],
          [x2+Math.cos(a)*d,y2+Math.sin(a)*d*.7]],.017,1);
      }
    } else if(style==="storm"){
      for(let k=0;k<5;k++){
        const z=clamp01((p-.08-k*.042)*3.8);
        if(!z)continue;
        ctx.save();ctx.globalAlpha=alpha*(k?.62:1);
        ctx.beginPath();
        for(let j=0;j<=18*z;j++){
          const f=j/18,off=(rand(j+k*41+Math.floor(p*11)*71)-.5)*s*(k?.53:.29);
          ctx.lineTo(x2+(1-f)*s*(k-2)*.49+off*Math.sin(Math.PI*f),y2-(1-f)*s*3.4);
        }
        ctx.shadowBlur=12;ctx.shadowColor=color;ctx.lineWidth=s*(k?.045:.13);ctx.strokeStyle=color;ctx.stroke();
        ctx.shadowBlur=0;ctx.lineWidth=s*(k?.013:.043);ctx.strokeStyle="white";ctx.stroke();ctx.restore();
      }
    } else if(style==="rift"){
      for(let i=0;i<13;i++){
        const f=rand(i),rise=easeOut(clamp01(q*1.6-f*.6));
        const a=-1.57+(rand(i+50)-.5)*1.15;
        const len=s*(.3+rand(i+31)*.85)*rise;
        const xx=x2+(f-.5)*s*1.14,yy=y2+s*(.45-.48*hit);
        shard(xx,yy,a,len,s*.105,"#100e27",alpha);
        shard(xx,yy,a,len*.95,s*.044,color,alpha);
        shard(xx,yy,a,len*.68,s*.013,"#fff9dc",alpha);
      }
    } else if(style==="force"){
      for(let i=0;i<26;i++){
        const a=i*2.4,d=s*easeOut(q)*(.65+rand(i));
        local(x2+d*Math.cos(a),y2+d*Math.sin(a)+s*hit*hit,a+p*4,()=>{
          shape([[-.13,0],[0,-.13],[.16,0],[.04,.16]],"#312838");
          shape([[-.13,0],[0,-.13],[.16,0],[.03,0]],color);
        });
      }
    } else {
      const weapon=id===1||typeof id==="string";
      const rot=id===8?0:weapon?angle:(dx<0?Math.atan2(-dy,-dx):angle)*.42;
      const size=(id==="dagger"?1.05:weapon?1.48:1.8)*(.54+.46*easeOut(q)+hit*.12);
      if(q>0)for(let i=0;i<14;i++){
        const f=Math.max(0,travel-rand(i)*.86),off=(rand(i+30)-.5)*s*.55;
        shard(x+dx*f-Math.sin(angle)*off,y+dy*f+Math.cos(angle)*off,angle,
          s*(.25+rand(i+6)*.57),s*.025,i%4?color:"white",alpha*q*.72);
      }
      if(type==="susano_crow"||type==="mistdash"||type==="stealth"){
        for(let k of [-1,1])sprite(X-s*.36,Y+k*s*.39*Math.sin(q*4),rot+k*.26,.73,alpha*.78,!weapon&&dx<0);
      }
      if(type==="shuidiao"||type==="elementWater"){
        for(let k of [-1,1])sprite(X+k*s*.29,Y-s*.18*Math.sin(p*7),rot+k*.25,.94,alpha*.73,k>0);
      }
      if(type==="dragonBreach"||type==="dragonbreath"){
        for(let j=0;j<31;j++){
          const f=(p*2+rand(j))%1;
          shard(X+Math.cos(angle)*s*f,Y+Math.sin(angle)*s*f+s*(rand(j+11)-.5)*f,angle,s*.23,s*.068,j%3?color:"#fff3ac",alpha*(1-f));
        }
      }
      if(id==="dagger")sprite(X+Math.sin(angle)*s*.24,Y-Math.cos(angle)*s*.24,angle+.3,size*.88,alpha*(1-hit));
      sprite(X,Y,rot,size,alpha*(1-hit),!weapon&&dx<0);
    }
    if(hit && type!=="weaponHit" && type!=="meteor" && !["grace","ward","drain","force"].includes(style)){
      const d=easeOut(hit);
      for(let i=0;i<32;i++){
        const a=i*2.4, len=s*(.24+rand(i)*.94);
        shard(x2+Math.cos(a)*len*d,y2+Math.sin(a)*len*d+s*.42*hit*hit,
          a+hit*.85,len*.29*(1-hit),s*(.012+.034*rand(63+i)),i%3?color:"#fff9de",1-hit);
      }
      for(let i=0;i<4;i++)shard(x2,y2,angle+i*1.57,s*.92,s*.073,"white",Math.max(0,1-hit*5));
    }
  }
  const styles = {
    reaction:["forge","rage","rageStrike","ironWill","loneStrike","lastStand","retaliate","desperate","execute","reclaim","hammerPickup","evadeDragon"],
    cut:["dash","damage_adjacent_all","thunderblade","susano_dash","susanoo_dash","riftslash","shadowfang","crosstep"],
    spear:["charge","dragonCharge","chase","damage_line"],
    arrow:["skyarrow","susano_arrow","susanoo_arrow"],
    hammer:["warhammer","push","titanSmash","titanStart"],
    dragon:["dragonbreath","dragonBreach","dragonAwaken"],
    surf:["shuidiao","duanlang","waterBurst","elementWater"],
    wolf:["moonRefresh","wolfDash","wolfShift","fullMoon"],
    raven:["crowGuard","stealthBreak","stealth","mistdash","susano_crow","susanoo_crow","crowPulse"],
    palm:["meditateGuard","divinepalm","meditate","meditatePulse"],
    armor:["guardianMark","guardianIntercept","shield_ally","shield_self","metalarmor","waterGuard","titanGuard","metalGuard"],
    chain:["susano_pull","susanoo_pull","wxt","bondLink","bondTrigger","steal","qiankun"],
    metal:["metalpierce","metaltide"],storm:["raikiri","thunder","elementThunder","tianwei","tianyan"],
    grace:["heal","holyDomain","divineGrant","elementLegacy","soulRevive","undeadArmy","refresh"],
    rift:["timeResume","timeStop","voidstep","timeReturn","timeBlast","timeAnchor","exile","ziwei","mirrorShift","mirrorSummon","mirrorBreak","freeze","blink"],
    roots:["elementWood","root"], flame:["elementFire","blackflame","damage_single"],
    drain:["bloodburst","soulClear","soulsteal","soulstealWave","soulBrand"],
    omen:["meteor","deathCross"],force:["elementWind","shenluo","passive"]
  };
  const byType=new Map(Object.entries(styles).flatMap(([style,list])=>list.map(t=>[t,style])));
  function cinematicCast(m,c,col){
    const style=m.type==="wxt"&&m.stage===2?"force":byType.get(m.type);
    if(!style||!motionOK()||!ctx||!W||!H||m.mode==="fade")return false;
    const points=a=>Array.isArray(a)?a.map(asPos).filter(validPos):[];
    const cells=points(m.cells), path=points(m.path), hits=points(m.hits);
    if(!validPos(c))c=cells[0];
    if(!validPos(c))return false;
    const recall=m.type==="thunderblade"&&m.stage===3;
    const origin=m.type==="exile"&&validPos(m.target)?m.target:recall&&validPos(m.blade)?m.blade:validPos(m.from)&&m.type!=="exile"?m.from:c;
    let target=[m.second,m.target,m.first,m.center,m.blade,m.to,path.at(-1),hits.at(-1)].map(asPos).find(validPos);
    if(!target&&Array.isArray(m.dir)){
      const [dr,dc]=m.dir;
      target=cells.filter(v=>(v.r-c.r)*dc===(v.c-c.c)*dr)
        .sort((a,b)=>(b.r-a.r)*dr+(b.c-a.c)*dc)[0]||{r:c.r+dr,c:c.c+dc};
    }
    if(m.type==="exile"&&validPos(m.to))target=m.to;
    if(!validPos(target)||recall)target=c;
    const sprite=skillArms[m.type]??{arrow:1,hammer:2,dragon:3,surf:4,wolf:5,armor:6,raven:7,palm:8}[style];
    const ice=m.form==="ice",gold=["skyarrow","tianwei","ziwei"].includes(m.type);
    const color=({raikiri:"#aa79ff",thunderblade:"#b779ff",susano_dash:"#796bff",dash:"#fa3846",charge:"#ff5959",metalpierce:"#ffd375",metaltide:"#ffbd40",qiankun:"#ffd360",riftslash:"#58fff3"})[m.type]|| (gold?"#ffd76e":ice?"#82eaff":({
      arrow:"#ac68ff",hammer:"#ffb356",dragon:"#ff7526",surf:"#83e6ff",wolf:"#e9f6ff",
      palm:"#ffca48",raven:"#a76fff",storm:m.heroId==="jade"?"#ffd362":"#839bff",
      roots:"#83cb56",flame:m.type==="blackflame"?"#9950ff":"#ff862a",drain:"#ec315c",
      grace:"#fff3ae",rift:"#70dcff",chain:m.type.includes("susano")?"#bb93ff":col
    })[style]||col);
    const x=px(origin.c),y=py(origin.r),s=geo.cell;
    if(style!=="reaction")cinematicPose(m,CINEMATIC[m.type]||style,c,target,color);
    const ward=style==="armor"||(!validPos(m.target)&&["dragonAwaken","wolfShift","fullMoon","meditate","meditatePulse","crowPulse"].includes(m.type));
    const dests=["undeadArmy","elementWood"].includes(m.type)?cells:["qiankun","soulstealWave"].includes(m.type)?points(m.targets):m.type==="titanSmash"?cells:m.type==="blackflame"||m.type==="metalpierce"?cells:m.type==="raikiri"?hits:[];
    if(m.type==="undeadArmy"&&m.count===0)return true;
    if(!dests.length)dests.push(target);
    const ms=style==="reaction"?(["rageStrike","desperate","loneStrike","execute"].includes(m.type)?490:810):/^(fullMoon|mirrorShift|soulRevive|undeadArmy|bloodburst|holyDomain|mistdash|meditate|wxt)$/.test(m.type)?980:m.type==="raikiri"?880:style==="hammer"?870:style==="cut"?560:style==="arrow"?680:760;
    const moving=m.type==="chase"&&m.stage===1||/^(ziwei|dash|charge|blink|timeReturn|mistdash|wolfDash|dragonCharge|dragonBreach|susanoo?_dash|crosstep|riftslash|voidstep|stealth|shuidiao|duanlang)$/.test(m.type)||m.type==="thunderblade"&&m.stage!==2;
    const end=m.type==="thunderblade"?c:validPos(m.to)?m.to:path.at(-1)||target;
    const start=validPos(m.from)?m.from:c;
    if(opts.traces&&!m.stay&&(moving||style==="surf"||style==="arrow")&&(start.c!==end.c||start.r!==end.r)){
      push({kind:"trail",x:px(start.c),y:py(start.r),x2:px(end.c),y2:py(end.r),
        image:moving?portrait(m.type==="wolfDash"?"wolfking_wolf":m.heroId):null,
        count:Math.min(10,Math.ceil(2*Math.hypot(end.c-start.c,end.r-start.r))),
        water:style==="surf",color,dur:style==="surf"?1450:840,delay:dur(ms*.15)});
    }
    if(style!=="reaction"&&dests.length===1&&m.type!=="soulsteal")push({kind:"cinemaFocus",x,y,x2:px(target.c),y2:py(target.r),r:s*1.35,color,dur:ms});
    dests.slice(0,m.type==="undeadArmy"?36:12).forEach((v,i)=>{
      const x2=px(v.c),y2=py(v.r);
      push({kind:"painted",type:m.type,stage:m.stage,count:m.type==="undeadArmy"&&cells.length?1:m.count,strong:v.hitDmg>=2,
        hero:m.heroId,area:["timeBlast","retaliate","dragonbreath"].includes(m.type)?cells:null,element:m.element,form:m.form,pullX:validPos(m.pullFrom)?px(m.pullFrom.c):null,pullY:validPos(m.pullFrom)?py(m.pullFrom.r):null,
        image:m.type==="undeadArmy"?portrait("minion"):m.type==="titanStart"?portrait("hillking"):null,
        style:ward?"ward":style,id:sprite,x,y,x2,y2,color,ice,gold,seed:i+v.r*6+v.c,dur:ms,delay:i?dur(45*Math.min(6,i)):0});
      if(["storm","hammer","force","metal"].includes(style))push({kind:"crack",x:x2,y:y2,r:s*.94,color,n:8,dur:430,delay:dur(ms*(m.type==="raikiri"?.39:.55))});
    });
    if(["storm","hammer"].includes(style))later(()=>{if(motionOK())shake(3)},dur(ms*(m.type==="raikiri"?.39:.55)));
    return true;
  }

  /* ---------------- 对外：技能演出 ---------------- */
  const enqueueSkill = push;
  function cast(m) {
    if (!m) return;
    const col = m.color || heroColor(m.heroId);
    const c = m.caster || {};
    const staged = cinematicCast(m,c,col);
    if(byType.get(m.type)==="reaction")return;
    if(!staged && m.caster && motionOK() && !/Fade|End|passive|Guard|Tick|Trigger/i.test(m.type||"")){
      const uid=actor(c)?.dataset.uid;
      if(uid)animateActor(c,uid,[
        {offset:0,transform:"scale(1)"},
        {offset:.25,transform:"translateY(-7px) scale(.91)",filter:"brightness(.9)"},
        {offset:.55,transform:"translateY(-12px) scale(1.21)",filter:"brightness(1.6) drop-shadow(0 0 12px "+col+")"},
        {offset:.8,transform:"translateY(2px) scale(1.06)"},
        {offset:1,transform:"scale(1)"}
      ],520);
    }
    const x = px(c.c || 0), y = py(c.r || 0);
    // Preserve the original status labels, terrain marks and skill-specific feedback.
    const push = effect => {
      if(staged && !["text","cellbox","bolt","crack"].includes(effect.kind))return;
      if(!staged && /^(ring|wave|rune)$/.test(effect.kind) && motionOK())return;
      enqueueSkill(effect);
    };
    if(!staged) spawn(x,y,6,{color:col,type:"line",speed:1.5,life:280});

    const t = m.type;
    const tg = m.target || {};
    const tx = tg.c !== undefined ? px(tg.c) : null;
    const ty = tg.r !== undefined ? py(tg.r) : null;

    switch (t) {
      case "damage_single":
        if (tx != null) {
          push({ kind: "beam", x, y, x2: tx, y2: ty, color: col, width: 7, dur: 380 });
          push({ kind: "ring", x: tx, y: ty, r0: 4, r1: geo.cell * 0.62, color: col, width: 3, dur: 380, delay: 120 });
          spawn(tx, ty, 18, { color: col, speed: 3, life: 420, size: 2.2 });
          addMark(m.heroId === "mage" ? "ember" : "impact", tg.r, tg.c, col, 11000);
        }
        break;
      case "freeze":
        if (tx != null) {
          push({ kind: "beam", x, y, x2: tx, y2: ty, color: "#a5f3fc", width: 6, dur: 340 });
          for (let i = 0; i < 6; i++) {
            push({ kind: "slash", x: tx, y: ty, angle: (i / 6) * Math.PI * 2, len: geo.cell * 0.5, width: 2.2, color: "#a5f3fc", dur: 380, delay: i * 18 });
          }
          push({ kind: "ring", x: tx, y: ty, r0: 4, r1: geo.cell * 0.7, color: "#67e8f9", width: 3, dur: 460 });
          spawn(tx, ty, 16, { color: "#a5f3fc", speed: 2, life: 520, size: 2 });
          addMark("frost", tg.r, tg.c, "#a5f3fc", 14000);
        }
        break;
      case "heal":
        if (tx != null) {
          push({ kind: "beam", x, y, x2: tx, y2: ty, color: "#86efac", width: 5, dur: 460, flow: true });
          heal({ r: tg.r, c: tg.c, amount: m.amount, staged });
        }
        break;
      case "damage_adjacent_all":
        push({ kind: "ring", x, y, r0: geo.cell * 0.2, r1: geo.cell * 1.25, color: col, width: 6, dur: 420 });
        push({ kind: "slash", x, y, angle: 0, len: geo.cell * 1.7, width: 5, color: col, dur: 380, lines: 1, curve: 0 });
        push({ kind: "slash", x, y, angle: Math.PI, len: geo.cell * 1.7, width: 4, color: col, dur: 380, delay: 30 });
        addMark("impact", c.r, c.c, col, 12000);
        break;
      case "damage_line":
        if (tx != null) {
          push({ kind: "line", x, y, x2: tx, y2: ty, color: col, width: 4, dur: 300 });
          push({ kind: "slash", x: tx, y: ty, angle: Math.atan2(ty - y, tx - x), len: geo.cell * 0.9, width: 3, color: col, dur: 300, delay: 60 });
          addMark("impact", tg.r, tg.c, col, 9000);
        }
        break;
      case "skyarrow": {
        // 天穹射手·穿云箭：蓝金弓弦蓄力 + 高速星辰拖尾 + 命中穿透冲击
        const path = Array.isArray(m.path) ? m.path : [];
        const last = path.length ? path[path.length - 1] : null;
        const ex = last ? px(last[1]) : (tx == null ? x : tx);
        const ey = last ? py(last[0]) : (ty == null ? y : ty);
        push({ kind: "ring", x, y, r0: geo.cell * 0.15, r1: geo.cell * 0.65, color: "#93c5fd", width: 2.5, dur: dur(360) });
        push({ kind: "beam", x, y, x2: ex, y2: ey, color: "#fde68a", width: 5, dur: dur(320) });
        push({ kind: "beam", x, y, x2: ex, y2: ey, color: "#bfdbfe", width: 1.5, dur: dur(280), delay: dur(30) });
        for (let i = 0; i < 26; i++) {
          const t = i / 25;
          spawn(x + (ex - x) * t, y + (ey - y) * t, 1, { color: i % 3 ? "#bfdbfe" : "#fde68a", speed: 0.35, life: 360 + i * 8, size: 1.4 + (i % 2) * 0.6 });
        }
        if (tx != null) {
          const ang = Math.atan2(ty - y, tx - x);
          push({ kind: "line", x: x - Math.cos(ang) * geo.cell * 0.3, y: y - Math.sin(ang) * geo.cell * 0.3, x2: tx + Math.cos(ang) * geo.cell * 0.7, y2: ty + Math.sin(ang) * geo.cell * 0.7, color: "#fde68a", width: 3, dur: dur(280) });
          push({ kind: "slash", x: tx, y: ty, angle: ang, len: geo.cell * 1.05, width: 4, color: "#bfdbfe", dur: dur(320), delay: dur(50) });
          push({ kind: "ring", x: tx, y: ty, r0: 3, r1: geo.cell * 0.8, color: "#fbbf24", width: 3, dur: dur(380), delay: dur(50) });
          push({ kind: "wave", x: tx, y: ty, r1: geo.cell * 0.85, color: "#fde68a", dur: dur(360), delay: dur(60) });
          spawn(tx, ty, 12, { color: "#fde68a", speed: 2.8, life: 520, size: 2.2 });
          spawn(tx, ty, 12, { color: "#93c5fd", speed: 2.2, life: 480, size: 1.8 });
          addMark("impact", tg.r, tg.c, "#fbbf24", 10000);
          addMark("cut", tg.r, tg.c, "#bfdbfe", 9000);
        }
        break;
      }
      case "deathCross": {
        push({ kind: "rune", x, y, r: geo.cell * 0.55, color: "#a3e635", sides: 4, dur: dur(760) });
        push({ kind: "ring", x, y, r0: geo.cell * 0.15, r1: geo.cell * 0.75, color: "#c084fc", width: 3, dur: dur(620) });
        spawn(x, y, 18, { color: "#a3e635", speed: 1.2, life: 760, size: 2, angle: -Math.PI / 2, spread: 0.8, grav: -0.015 });
        push({ kind: "text", x, y: y - geo.cell * 0.42, text: "死亡十字架", color: "#d9f99d", size: 12, dur: dur(760), rise: 14 });
        break;
      }
      case "soulRevive": {
        push({ kind: "beam", x, y, x2: x, y2: y - geo.cell * 3, color: "#c084fc", width: 12, dur: dur(620) });
        push({ kind: "beam", x, y, x2: x, y2: y - geo.cell * 3, color: "#d9f99d", width: 4, dur: dur(580), delay: dur(60) });
        push({ kind: "ring", x, y, r0: 5, r1: geo.cell * 1.1, color: "#a3e635", width: 3, dur: dur(620) });
        push({ kind: "text", x, y: y - geo.cell * 0.7, text: "亡语复苏", color: "#d9f99d", size: 14, dur: dur(900), rise: 20 });
        spawn(x, y, 26, { color: "#c084fc", speed: 1.6, life: 760, size: 2, angle: -Math.PI / 2, spread: 0.7, grav: -0.02 });
        break;
      }
      case "undeadArmy": {
        push({ kind: "rune", x, y, r: geo.cell * 2.6, color: "#a3e635", sides: 8, dur: dur(900) });
        push({ kind: "ring", x, y, r0: geo.cell * 0.3, r1: geo.cell * 4.0, color: "#c084fc", width: 5, dur: dur(780) });
        push({ kind: "wave", x, y, r1: geo.cell * 4.3, color: "#a3e635", dur: dur(820), delay: dur(80) });
        for (let i = 0; i < Math.min(8, m.count || 1); i++) {
          const a = (i / Math.max(1, m.count || 1)) * Math.PI * 2;
          push({ kind: "ghost", x: x + Math.cos(a) * geo.cell * 0.8, y: y + Math.sin(a) * geo.cell * 0.8, r: geo.cell * 0.24, color: "#a3e635", dur: dur(620), delay: dur(i * 45) });
        }
        push({ kind: "text", x, y: y - geo.cell * 0.8, text: "亡灵军团", color: "#d9f99d", size: 16, dur: dur(1000), rise: 24 });
        break;
      }
      case "mirrorSummon": {
        push({ kind: "rune", x, y, r: geo.cell * 0.55, color: "#c4b5fd", sides: 4, dur: dur(520) });
        push({ kind: "ring", x, y, r0: geo.cell * 0.15, r1: geo.cell * 0.9, color: "#f5f3ff", width: 2.5, dur: dur(480) });
        for (let i = 0; i < 6; i++) {
          push({ kind: "slash", x, y, angle: i * Math.PI / 3, len: geo.cell * (0.25 + (i % 2) * 0.16), width: 1.8, color: i % 2 ? "#8b5cf6" : "#f5f3ff", dur: dur(420), delay: dur(i * 25) });
        }
        spawn(x, y, 22, { color: "#c4b5fd", speed: 2.3, life: 520, size: 1.8 });
        break;
      }
      case "mirrorShift": {
        push({ kind: "portal", x, y, r: geo.cell * 0.35, color: "#c4b5fd", dur: dur(420) });
        push({ kind: "ring", x, y, r0: geo.cell * 0.65, r1: geo.cell * 0.16, color: "#f5f3ff", width: 3, dur: dur(450) });
        spawn(x, y, 18, { color: "#e0e7ff", speed: 2.6, life: 460, size: 2 });
        break;
      }
      case "mirrorBreak": {
        push({ kind: "ring", x, y, r0: geo.cell * 0.55, r1: geo.cell * 0.1, color: "#c4b5fd", width: 2.4, dur: dur(420) });
        for (let i = 0; i < 8; i++) {
          const ang = i * Math.PI / 4;
          push({ kind: "slash", x, y, angle: ang, len: geo.cell * 0.55, width: 1.6, color: i % 2 ? "#f5f3ff" : "#8b5cf6", dur: dur(380), delay: dur(i * 18) });
        }
        spawn(x, y, 18, { color: "#c4b5fd", speed: 2.5, life: 440, size: 1.7 });
        break;
      }
      case "steal": {
        // 窃取权柄：黑金能量汲取链 + 权柄法阵
        if (tx != null) {
          push({ kind: "beam", x, y, x2: tx, y2: ty, color: "#fbbf24", width: 4, dur: dur(360), flow: true });
          push({ kind: "beam", x, y, x2: tx, y2: ty, color: "#111827", width: 7, dur: dur(340), flow: true });
          push({ kind: "rune", x: tx, y: ty, r: geo.cell * 0.65, color: "#fbbf24", sides: 5, dur: dur(620) });
          push({ kind: "ring", x: tx, y: ty, r0: 4, r1: geo.cell * 0.75, color: "#fde68a", width: 3, dur: dur(500), delay: dur(60) });
          push({ kind: "text", x: tx, y: ty - geo.cell * 0.5, text: "权柄窃取", color: "#fde68a", size: 13, dur: dur(760), rise: 18 });
          spawn(tx, ty, 20, { color: "#fbbf24", speed: 2.2, life: 520, size: 1.8 });
          addMark("shadow", tg.r, tg.c, "#111827", 9000);
        }
        break;
      }
      case "soulsteal": {
        // 窃魂：单体黑金封印法阵
        if (tx != null) {
          push({ kind: "rune", x: tx, y: ty, r: geo.cell * 0.72, color: "#fbbf24", sides: 8, dur: dur(720) });
          push({ kind: "ring", x: tx, y: ty, r0: geo.cell * 0.75, r1: geo.cell * 0.15, color: "#fde68a", width: 3, dur: dur(680) });
          for (let i = 0; i < 3; i++) push({ kind: "slash", x: tx, y: ty, angle: i * Math.PI / 3, len: geo.cell * 0.62, width: 2.4, color: i % 2 ? "#fbbf24" : "#6d28d9", dur: dur(520), delay: dur(i * 60) });
          spawn(tx, ty, 22, { color: "#fbbf24", speed: 2.4, life: 620, size: 2 });
          addMark("shadow", tg.r, tg.c, "#111827", 11000);
          addMark("impact", tg.r, tg.c, "#fbbf24", 9000);
        }
        break;
      }
      case "soulsealBreak": {
        push({ kind: "ring", x, y, r0: geo.cell * 0.7, r1: geo.cell * 0.12, color: "#fbbf24", width: 3, dur: dur(420) });
        push({ kind: "ring", x, y, r0: geo.cell * 0.4, r1: geo.cell * 1.15, color: "#7c3aed", width: 2, dur: dur(500), delay: dur(60) });
        for (let i = 0; i < 3; i++) push({ kind: "slash", x, y, angle: i * Math.PI / 3, len: geo.cell * 0.55, width: 2, color: "#c4b5fd", dur: dur(420), delay: dur(i * 50) });
        spawn(x, y, 14, { color: "#fde68a", speed: 2.2, life: 520, size: 1.8 });
        break;
      }
      case "soulstealWave": {
        // 窃魂：黑金封印波向全棋盘扩散
        push({ kind: "ring", x, y, r0: geo.cell * 0.35, r1: geo.cell * 4.2, color: "#fbbf24", width: 6, dur: dur(780) });
        push({ kind: "ring", x, y, r0: geo.cell * 0.2, r1: geo.cell * 3.4, color: "#111827", width: 8, dur: dur(720), delay: dur(60) });
        push({ kind: "wave", x, y, r1: geo.cell * 4.4, color: "#fbbf24", dur: dur(760), delay: dur(80) });
        for (const p of (m.targets || [])) {
          if (!p || p.r == null) continue;
          push({ kind: "text", x: px(p.c), y: py(p.r) - geo.cell * 0.5, text: "封印", color: "#fde68a", size: 13, dur: dur(900), rise: 20 });
        }
        spawn(x, y, 36, { color: "#fbbf24", speed: 3, life: 760, size: 2.4 });
        break;
      }
      case "meteor": {
        // 天罚预警：金色星辰法阵在落点持续标记（倒计时由棋盘 DOM 绘制）
        if (tx != null) {
          push({ kind: "rune", x: tx, y: ty, r: geo.cell * 1.4, color: "#fbbf24", sides: 8, dur: dur(760) });
          push({ kind: "ring", x: tx, y: ty, r0: geo.cell * 1.3, r1: geo.cell * 0.2, color: "#fde68a", width: 3, dur: dur(680) });
          for (const cell of (m.cells || [])) {
            push({ kind: "cellbox", x: px(cell[1]), y: py(cell[0]), color: "#fbbf24", dur: dur(520), alpha: 0.18 });
          }
          spawn(tx, ty - geo.cell * 1.2, 22, { color: "#fde68a", speed: 0.8, life: 780, size: 1.8, angle: Math.PI / 2, spread: 0.8 });
          push({ kind: "text", x: tx, y: ty - geo.cell * 0.55, text: "天罚", color: "#fde68a", size: 14, dur: dur(700), rise: 14 });
        }
        break;
      }
      case "shield_self":
        shieldFx({ r: c.r, c: c.c, amount: m.amount, staged });
        break;
      case "shield_ally":
        if (tx != null) {
          push({ kind: "beam", x, y, x2: tx, y2: ty, color: "#93c5fd", width: 5, dur: 420 });
          shieldFx({ r: tg.r, c: tg.c, amount: m.amount, staged });
        }
        break;
      case "blink":
        if (tx != null) {
          push({ kind: "portal", x, y, r: geo.cell * 0.32, color: col, dur: 380 });
          push({ kind: "portal", x: tx, y: ty, r: geo.cell * 0.32, color: col, dur: 380, delay: 70 });
          addMark("space", tg.r, tg.c, col, 10000);
        }
        break;
      case "timeAnchor":
      case "timeAnchorFade": {
        const cyan = m.anchorKind === "void" ? "#c4b5fd" : "#67e8f9";
        push({ kind: "rune", x, y, r: geo.cell * 0.55, color: cyan, sides: 8, dur: 520 });
        push({ kind: "ring", x, y, r0: geo.cell * (t === "timeAnchorFade" ? 0.5 : 0.12), r1: geo.cell * (t === "timeAnchorFade" ? 0.08 : 0.62), color: cyan, width: 2.2, dur: 500 });
        push({ kind: "crack", x, y, r: geo.cell * 0.28, color: cyan, dur: 360, n: 5 });
        spawn(x, y, 18, { color: cyan, speed: 1.6, life: 520, size: 1.8 });
        break;
      }
      case "riftslash":
      case "voidstep": {
        const cyan = t === "riftslash" ? "#67e8f9" : "#c4b5fd";
        if (tx != null) {
          push({ kind: "portal", x, y, r: geo.cell * 0.4, color: cyan, dur: 330 });
          push({ kind: "portal", x: tx, y: ty, r: geo.cell * 0.4, color: cyan, dur: 330, delay: 55 });
          push({ kind: "line", x, y, x2: tx, y2: ty, color: cyan, width: 8, dur: 220, alpha: 0.5 });
          for (let i = 0; i <= 4; i++) {
            const q = i / 4;
            push({ kind: "ghost", x: x + (tx - x) * q, y: y + (ty - y) * q, r: geo.cell * 0.24, color: cyan, dur: 240, delay: i * 25 });
          }
          if (t === "riftslash") {
            push({ kind: "slash", x: tx, y: ty, angle: Math.PI * 0.25, len: geo.cell * 1.05, width: 5, color: "#f0fdff", dur: 260, delay: 90 });
            push({ kind: "crack", x: tx, y: ty, r: geo.cell * 0.62, color: cyan, dur: 400, n: 7 });
            addMark("impact", tg.r, tg.c, cyan, 10000);
          }
          spawn(tx, ty, 14, { color: cyan, speed: 2.2, life: 440, size: 2 });
        }
        break;
      }
      case "timeBlast": {
        const cells = Array.isArray(m.cells) ? m.cells : [];
        for (const [rr, cc] of cells) {
          const bx = px(cc), by = py(rr);
          push({ kind: "ring", x: bx, y: by, r0: 2, r1: geo.cell * 0.54, color: "#a5f3fc", width: 2.4, dur: 440, delay: 20 });
          push({ kind: "crack", x: bx, y: by, r: geo.cell * 0.3, color: "#818cf8", dur: 380, n: 4 });
        }
        push({ kind: "wave", x, y, r1: geo.cell * 1.9, color: "#67e8f9", dur: 480 });
        spawn(x, y, 30, { color: "#cffafe", speed: 3.6, life: 500, size: 2.3 });
        flash("#cffafe", 0.28);
        break;
      }
      case "timeReturn":
        if (tx != null) {
          push({ kind: "portal", x, y, r: geo.cell * 0.45, color: "#a5f3fc", dur: 360 });
          push({ kind: "portal", x: tx, y: ty, r: geo.cell * 0.45, color: "#a5f3fc", dur: 360, delay: 90 });
          push({ kind: "ring", x: tx, y: ty, r0: geo.cell * 0.6, r1: geo.cell * 0.08, color: "#c4b5fd", width: 2, dur: 420 });
        }
        break;
      case "timeStop":
        if (tx != null) {
          push({ kind: "ring", x: tx, y: ty, r0: geo.cell * 0.8, r1: geo.cell * 0.16, color: "#a5b4fc", width: 3, dur: 460 });
          push({ kind: "rune", x: tx, y: ty, r: geo.cell * 0.5, color: "#e0e7ff", sides: 12, dur: 520 });
          spawn(tx, ty, 24, { color: "#c7d2fe", speed: 0.8, life: 620, size: 2 });
          addMark("frost", tg.r, tg.c, "#a5b4fc", 12000);
        }
        break;
      case "timeResume":
        push({ kind: "ring", x, y, r0: geo.cell * 0.2, r1: geo.cell * 0.72, color: "#c4b5fd", width: 2, dur: 320 });
        break;
      case "holyDomain":
      case "holyDomainFade": {
        const cells = Array.isArray(m.cells) ? m.cells : [];
        for (const [rr, cc] of cells) {
          const bx = px(cc), by = py(rr);
          push({ kind: "ring", x: bx, y: by, r0: geo.cell * (t === "holyDomainFade" ? 0.45 : 0.08), r1: geo.cell * (t === "holyDomainFade" ? 0.08 : 0.52), color: "#fbbf24", width: 1.8, dur: 520, delay: 20 });
          push({ kind: "rune", x: bx, y: by, r: geo.cell * 0.27, color: "#fde68a", sides: 6, dur: 540 });
        }
        push({ kind: "ring", x, y, r0: geo.cell * 0.12, r1: geo.cell * 0.9, color: "#fef3c7", width: 3, dur: 620 });
        spawn(x, y, 24, { color: "#fde68a", speed: 1.8, life: 620, size: 2 });
        break;
      }
      case "warhammer": {
        const tx = px(m.target.c), ty = py(m.target.r);
        push({ kind: "ring", x: tx, y: ty, r0: geo.cell * 0.08, r1: geo.cell * 0.72, color: "#fb923c", width: 3, dur: 520 });
        for (const [rr, cc] of (m.cells || [])) {
          push({ kind: "ring", x: px(cc), y: py(rr), r0: geo.cell * 0.1, r1: geo.cell * 0.5, color: "#fed7aa", width: 1.6, dur: 420 });
        }
        spawn(tx, ty, 26, { color: "#fb923c", speed: 2.2, life: 620, size: 3 });
        break;
      }
      case "hammerPickup":
        push({ kind: "ring", x, y, r0: geo.cell * 0.1, r1: geo.cell * 0.7, color: "#fbbf24", width: 2.4, dur: 380 });
        spawn(x, y, 16, { color: "#fde68a", speed: 1.5, life: 460, size: 2 });
        break;
      case "titanStart":
      case "titanEnd": {
        const fade = t === "titanEnd";
        for (const [rr, cc] of (m.cells || [])) {
          push({ kind: "ring", x: px(cc), y: py(rr), r0: geo.cell * (fade ? 0.55 : 0.08), r1: geo.cell * (fade ? 0.1 : 0.62), color: "#d6d3d1", width: 2, dur: 520 });
        }
        push({ kind: "ring", x, y, r0: geo.cell * 0.1, r1: geo.cell * (fade ? 0.9 : 1.15), color: "#fbbf24", width: 3, dur: 600 });
        spawn(x, y, fade ? 18 : 30, { color: fade ? "#a8a29e" : "#fde68a", speed: fade ? 1.1 : 2.4, life: 700, size: 3 });
        break;
      }
      case "titanSmash":
        for (const [rr, cc] of (m.cells || [])) {
          const cx = px(cc), cy = py(rr);
          push({ kind: "ring", x: cx, y: cy, r0: geo.cell * 0.05, r1: geo.cell * 0.7, color: "#fb923c", width: 3, dur: 380 });
          spawn(cx, cy, 14, { color: "#fed7aa", speed: 2.0, life: 460, size: 3 });
        }
        break;
      case "titanGuard":
        push({ kind: "ring", x, y, r0: geo.cell * 0.16, r1: geo.cell * 0.62, color: "#d6d3d1", width: 2, dur: 300 });
        break;
      case "guardianMark":
        if (tx != null) {
          push({ kind: "ring", x: tx, y: ty, r0: geo.cell * 0.08, r1: geo.cell * 0.62, color: "#fbbf24", width: 2.4, dur: 500 });
          push({ kind: "rune", x: tx, y: ty, r: geo.cell * 0.3, color: "#fde68a", sides: 6, dur: 520 });
          spawn(tx, ty, 16, { color: "#fde68a", speed: 1.2, life: 520, size: 2 });
        }
        break;
      case "guardianIntercept":
        if (tx != null) {
          push({ kind: "line", x, y, x2: tx, y2: ty, color: "#fbbf24", width: 4, dur: 260, alpha: .85 });
          push({ kind: "ring", x: tx, y: ty, r0: geo.cell * 0.55, r1: geo.cell * 0.1, color: "#fde68a", width: 3, dur: 420 });
          push({ kind: "ring", x, y, r0: geo.cell * 0.12, r1: geo.cell * 0.68, color: "#fbbf24", width: 2.4, dur: 360 });
          spawn(x, y, 22, { color: "#fde68a", speed: 2.2, life: 500, size: 3 });
        }
        break;
      case "bondLink":
        if (tx != null) {
          push({ kind: "line", x, y, x2: tx, y2: ty, color: "#fbbf24", width: 2.4, dur: 520, alpha: .8 });
          push({ kind: "ring", x, y, r0: geo.cell * 0.12, r1: geo.cell * 0.55, color: "#fde68a", width: 2, dur: 420 });
          push({ kind: "ring", x: tx, y: ty, r0: geo.cell * 0.55, r1: geo.cell * 0.12, color: "#fde68a", width: 2, dur: 420 });
          spawn(tx, ty, 16, { color: "#fde68a", speed: 1.4, life: 500, size: 2 });
        }
        break;
      case "bondTrigger":
        if (tx != null) {
          push({ kind: "line", x, y, x2: tx, y2: ty, color: "#fbbf24", width: 5, dur: 220, alpha: .95 });
          push({ kind: "ring", x: tx, y: ty, r0: geo.cell * 0.8, r1: geo.cell * 0.12, color: "#fde68a", width: 3, dur: 440 });
          push({ kind: "ring", x, y, r0: geo.cell * 0.1, r1: geo.cell * 0.9, color: "#fbbf24", width: 3, dur: 440 });
          spawn(tx, ty, 26, { color: "#fde68a", speed: 2.6, life: 520, size: 3 });
        }
        break;
      case "divineGrant": {
        push({ kind: "ring", x, y, r0: geo.cell * 0.12, r1: geo.cell * 1.35, color: "#fde68a", width: 4, dur: 680 });
        push({ kind: "ring", x, y, r0: geo.cell * 1.1, r1: geo.cell * 0.16, color: "#fef3c7", width: 2.5, dur: 620, delay: 90 });
        push({ kind: "rune", x, y, r: geo.cell * 0.48, color: "#fbbf24", sides: 8, dur: 760 });
        for (let i = 0; i < 3; i++) push({ kind: "text", x: x + (i - 1) * geo.cell * 0.28, y: y - geo.cell * 0.55 - i * 8, text: "✦", color: "#fde68a", size: 15 + i * 2, dur: 720, rise: 20 });
        spawn(x, y, 30, { color: "#fde68a", speed: 2.3, life: 720, size: 2.4 });
        break;
      }
      case "dragonAwaken": {
        const col2 = m.form === "ice" ? "#7dd3fc" : "#fb7185";
        push({ kind: "ring", x, y, r0: geo.cell * 0.12, r1: geo.cell * 1.55, color: col2, width: 5, dur: 760 });
        push({ kind: "ring", x, y, r0: geo.cell * 1.25, r1: geo.cell * 0.16, color: "#f8fafc", width: 3, dur: 680, delay: 120 });
        for (let i = 0; i < 5; i++) push({ kind: "ghost", x: x + Math.cos(i * Math.PI * 2 / 5) * geo.cell * 0.72, y: y + Math.sin(i * Math.PI * 2 / 5) * geo.cell * 0.72, r: geo.cell * 0.26, color: col2, dur: 420, delay: i * 45 });
        push({ kind: "rune", x, y, r: geo.cell * 0.62, color: col2, sides: 6, dur: 850 });
        spawn(x, y, 42, { color: col2, speed: 2.6, life: 900, size: 3 });
        break;
      }
      case "dragonCharge": {
        const path = Array.isArray(m.path) ? m.path : [];
        let lx = x, ly = y;
        for (const [rr, cc] of path) {
          const nx = px(cc), ny = py(rr);
          push({ kind: "ghost", x: nx, y: ny, r: geo.cell * 0.25, color: "#cbd5e1", dur: 300, delay: 22 });
          lx = nx; ly = ny;
        }
        push({ kind: "line", x, y, x2: lx, y2: ly, color: "#e2e8f0", width: 4, dur: 260, alpha: .72 });
        push({ kind: "slash", x: lx, y: ly, angle: -.65, len: geo.cell * 1.2, width: 5, color: "#f8fafc", dur: 330 });
        if (m.hit) spawn(lx, ly, 26, { color: "#fef3c7", speed: 2.8, life: 480, size: 2.4 });
        break;
      }
      case "dragonBreach": {
        const ice = m.form === "ice";
        const col2 = ice ? "#7dd3fc" : "#fb7185";
        const path = Array.isArray(m.path) ? m.path : [];
        for (const [rr, cc] of path) {
          const nx = px(cc), ny = py(rr);
          push({ kind: "ring", x: nx, y: ny, r0: geo.cell * 0.08, r1: geo.cell * 0.6, color: col2, width: 2.4, dur: 420 });
          push({ kind: "ghost", x: nx, y: ny, r: geo.cell * 0.28, color: ice ? "#bae6fd" : "#fecaca", dur: 360, delay: 25 });
        }
        if (tx != null) {
          push({ kind: "wave", x: tx, y: ty, r1: geo.cell * 1.8, color: col2, dur: 720 });
          push({ kind: "ring", x: tx, y: ty, r0: geo.cell * 0.15, r1: geo.cell * 1.65, color: col2, width: 5, dur: 740 });
        }
        spawn(x, y, 32, { color: col2, speed: 2.7, life: 760, size: 3 });
        break;
      }
      case "wolfShift":
        push({ kind: "ring", x, y, r0: geo.cell * 0.1, r1: geo.cell * 1.25, color: "#dbeafe", width: 4, dur: 620 });
        push({ kind: "ring", x, y, r0: geo.cell * 0.9, r1: geo.cell * 0.1, color: "#93c5fd", width: 3, dur: 540, delay: 80 });
        for (let i = 0; i < 4; i++) push({ kind: "ghost", x: x + Math.cos(i * Math.PI / 2) * geo.cell * 0.55, y: y + Math.sin(i * Math.PI / 2) * geo.cell * 0.55, r: geo.cell * 0.22, color: "#e0f2fe", dur: 360, delay: i * 40 });
        spawn(x, y, 30, { color: "#dbeafe", speed: 2.2, life: 700, size: 2.5 });
        if (m.caster) addMark("flash", m.caster.r, m.caster.c, "#f8fafc");
        break;
      case "wolfDash": {
        const path = Array.isArray(m.path) ? m.path : [];
        let lx = x, ly = y;
        for (const [rr, cc] of path) {
          const nx = px(cc), ny = py(rr);
          push({ kind: "ghost", x: nx, y: ny, r: geo.cell * 0.24, color: "#cbd5e1", dur: 300, delay: 20 });
          lx = nx; ly = ny;
        }
        push({ kind: "slash", x: lx, y: ly, angle: -0.7, len: geo.cell * 1.15, width: 5, color: "#f8fafc", dur: 300 });
        push({ kind: "slash", x: lx, y: ly, angle: 0.7, len: geo.cell * 1.0, width: 4, color: "#fca5a5", dur: 330, delay: 45 });
        push({ kind: "line", x, y, x2: lx, y2: ly, color: "#e2e8f0", width: 3, dur: 260, alpha: .8 });
        if (m.hit) spawn(lx, ly, 24, { color: "#f1f5f9", speed: 2.8, life: 460, size: 2.4 });
        break;
      }
      case "fullMoon":
        push({ kind: "ring", x, y, r0: geo.cell * 0.15, r1: geo.cell * 1.8, color: "#f8fafc", width: 5, dur: 760 });
        push({ kind: "ring", x, y, r0: geo.cell * 1.4, r1: geo.cell * 0.2, color: "#bfdbfe", width: 3, dur: 680, delay: 100 });
        push({ kind: "wave", x, y, r1: geo.cell * 1.75, color: "#dbeafe", dur: 760 });
        push({ kind: "rune", x, y, r: geo.cell * 0.55, color: "#f8fafc", sides: 8, dur: 760 });
        spawn(x, y, 38, { color: "#e0f2fe", speed: 2.7, life: 850, size: 3 });
        break;
      case "moonRefresh":
        push({ kind: "ring", x, y, r0: geo.cell * 0.1, r1: geo.cell * 1.15, color: "#fef3c7", width: 3, dur: 560 });
        spawn(x, y, 24, { color: "#fde68a", speed: 2.4, life: 650, size: 2.2 });
        break;
      case "soulBrand":
        if (tx != null) {
          push({ kind: "line", x, y, x2: tx, y2: ty, color: "#a855f7", width: 2.4, dur: 520, alpha: .85 });
          push({ kind: "ring", x: tx, y: ty, r0: geo.cell * 0.55, r1: geo.cell * 0.1, color: "#c084fc", width: 2.2, dur: 420 });
          spawn(tx, ty, 18, { color: "#c084fc", speed: 1.4, life: 520, size: 2 });
        }
        break;
      case "soulDebt":
        if (tx != null) {
          push({ kind: "line", x: tx, y: ty, x2: x, y2: y, color: "#c084fc", width: 1.8, dur: 280, alpha: .7 });
          spawn(tx, ty, 10, { color: "#c084fc", speed: 2.4, life: 360, size: 2 });
        }
        break;
      case "soulClear":
        if (tx != null) {
          push({ kind: "line", x: tx, y: ty, x2: x, y2: y, color: "#a855f7", width: 4.5, dur: 240, alpha: .95 });
          push({ kind: "ring", x: tx, y: ty, r0: geo.cell * 0.85, r1: geo.cell * 0.12, color: "#c084fc", width: 3, dur: 480 });
          push({ kind: "ring", x: tx, y: ty, r0: geo.cell * 0.1, r1: geo.cell * 0.9, color: "#7e22ce", width: 3, dur: 520 });
          spawn(tx, ty, 28, { color: "#d8b4fe", speed: 2.7, life: 560, size: 3 });
        }
        break;
      case "elementThunder":
        if (tx != null) {
          push({ kind: "beam", x: tx, y: ty - geo.cell, x2: tx, y2: ty, color: "#a78bfa", width: 7, dur: 260 });
          push({ kind: "ring", x: tx, y: ty, r0: geo.cell * 0.08, r1: geo.cell * 0.6, color: "#ddd6fe", width: 2.4, dur: 360 });
          spawn(tx, ty, 20, { color: "#c4b5fd", speed: 2.6, life: 420, size: 2 });
        }
        break;
      case "elementFire":
        push({ kind: "ring", x, y, r0: geo.cell * 0.08, r1: geo.cell * 0.62, color: "#fb923c", width: 2.5, dur: 500 });
        push({ kind: "rune", x, y, r: geo.cell * 0.3, color: "#fdba74", sides: 6, dur: 520 });
        spawn(x, y, 22, { color: "#fb923c", speed: 1.5, life: 620, size: 3 });
        break;
      case "elementWood": {
        const cells = Array.isArray(m.cells) ? m.cells : [];
        for (const [rr, cc] of cells) {
          push({ kind: "ring", x: px(cc), y: py(rr), r0: geo.cell * 0.55, r1: geo.cell * 0.1, color: "#4ade80", width: 2.2, dur: 420 });
          push({ kind: "rune", x: px(cc), y: py(rr), r: geo.cell * 0.26, color: "#86efac", sides: 6, dur: 480 });
        }
        spawn(px(m.target.c), py(m.target.r), 24, { color: "#86efac", speed: 1.2, life: 600, size: 3 });
        break;
      }
      case "elementWind":
        push({ kind: "portal", x, y, r: geo.cell * 0.5, color: "#a5f3fc", dur: 520 });
        push({ kind: "ring", x, y, r0: geo.cell * 0.1, r1: geo.cell * 0.9, color: "#a5f3fc", width: 2.2, dur: 520 });
        spawn(x, y, 24, { color: "#cffafe", speed: 2.2, life: 560, size: 2 });
        break;
      case "elementWater":
      case "waterGuard":
        if (tx != null) {
          push({ kind: "ring", x: tx, y: ty, r0: geo.cell * 0.1, r1: geo.cell * 0.72, color: "#60a5fa", width: 2.4, dur: 460 });
          push({ kind: "ring", x: tx, y: ty, r0: geo.cell * 0.65, r1: geo.cell * 0.15, color: "#93c5fd", width: 1.8, dur: 520 });
          spawn(tx, ty, 18, { color: "#93c5fd", speed: 1.2, life: 600, size: 2 });
        }
        break;
      case "waterBurst":
        push({ kind: "wave", x, y, r1: geo.cell * 1.3, color: "#60a5fa", dur: 480 });
        push({ kind: "ring", x, y, r0: geo.cell * 0.1, r1: geo.cell * 1.2, color: "#93c5fd", width: 3, dur: 520 });
        spawn(x, y, 30, { color: "#93c5fd", speed: 2.5, life: 600, size: 3 });
        break;
      case "elementLegacy":
        push({ kind: "ring", x, y, r0: geo.cell * 0.1, r1: geo.cell * 1.1, color: "#ddd6fe", width: 3, dur: 620 });
        if (tx != null) {
          push({ kind: "line", x, y, x2: tx, y2: ty, color: "#c4b5fd", width: 3, dur: 520, alpha: .75 });
          push({ kind: "ring", x: tx, y: ty, r0: geo.cell * 0.1, r1: geo.cell * 0.58, color: "#a78bfa", width: 2, dur: 520 });
        }
        spawn(x, y, 30, { color: "#c4b5fd", speed: 1.7, life: 700, size: 3 });
        break;
      case "crosstep":
        // 狂战士·狂徒：脚下红色十字法阵 → 残影横移 → 落点红色冲击波
        if (tx != null) {
          const x0 = m.from ? px(m.from.c) : x, y0 = m.from ? py(m.from.r) : y;
          push({ kind: "line", x: x0 - geo.cell * 0.32, y: y0, x2: x0 + geo.cell * 0.32, y2: y0, color: "#f87171", width: 2.5, dur: 220, alpha: 0.9 });
          push({ kind: "line", x: x0, y: y0 - geo.cell * 0.32, x2: x0, y2: y0 + geo.cell * 0.32, color: "#f87171", width: 2.5, dur: 220, alpha: 0.9 });
          push({ kind: "ghost", x, y, r: geo.cell * 0.28, color: "#ef4444", dur: 260 });
          push({ kind: "ghost", x: (x + tx) / 2, y: (y + ty) / 2, r: geo.cell * 0.22, color: "#fca5a5", dur: 220, delay: 45 });
          push({ kind: "ring", x: tx, y: ty, r0: geo.cell * 0.12, r1: geo.cell * 0.72, color: "#ef4444", width: 2.8, dur: 360, delay: 60 });
          spawn(tx, ty, 16, { color: "#f87171", speed: 2.8, life: 420, size: 2 });
          addMark("impact", tg.r, tg.c, "#ef4444");
        }
        break;
      case "dash":
        // 阿修罗：三剑环绕 → 直线突进 → 落点剑痕（锐利、无光环）
        push({ kind: "swords", x, y, count: 3, r: geo.cell * 0.52, color: "#e2e8f0", dur: 460 });
        if (m.from && m.to) {
          const x0 = px(m.from.c), y0 = py(m.from.r), x1 = px(m.to.c), y1 = py(m.to.r);
          push({ kind: "line", x: x0, y: y0, x2: x1, y2: y1, color: "#e2e8f0", width: 3.2, dur: 280, alpha: 0.8 });
          const n = Math.max(2, Math.round(Math.hypot(x1 - x0, y1 - y0) / (geo.cell * 0.55)));
          for (let i = 0; i <= n; i++) push({ kind: "ghost", x: x0 + (x1 - x0) * (i / n), y: y0 + (y1 - y0) * (i / n), r: geo.cell * 0.24, color: "#f8fafc", dur: 250, delay: i * 28 });
          const ang = Math.atan2(y1 - y0, x1 - x0);
          push({ kind: "slash", x: x1, y: y1, angle: ang + 1.1, len: geo.cell * 0.62, width: 3, color: "#f1f5f9", dur: 240, delay: 110 });
          push({ kind: "slash", x: x1, y: y1, angle: ang - 1.1, len: geo.cell * 0.5, width: 2, color: "#cbd5e1", dur: 240, delay: 150 });
          addMark("sword", m.to.r, m.to.c, "#e2e8f0");
        }
        break;
      case "duanlang":
        if (tx != null) {
          // 沧：水流线条 + 小涟漪（不用通用大光环）
          push({ kind: "ribbon", x, y, x2: tx, y2: ty, color: "#38bdf8", width: 5, bend: 14, dur: 420 });
          push({ kind: "ribbon", x, y, x2: tx, y2: ty, color: "#7dd3fc", width: 3, bend: -10, dur: 460, delay: 50 });
          for (let i = 0; i < 3; i++) {
            push({ kind: "ring", x: tx, y: ty, r0: geo.cell * 0.12, r1: geo.cell * (0.42 + i * 0.2), color: "#7dd3fc", width: 1.8, dur: 480, delay: i * 70, alpha: 0.6 });
          }
          spawn(tx, ty, 20, { color: "#7dd3fc", speed: 2.0, life: 520, size: 2, grav: 0.02 });
          addMark("water", tg.r, tg.c, "#38bdf8");
        }
        break;
      case "shuidiao":
        if (tx != null) {
          push({ kind: "ribbon", x, y, x2: tx, y2: ty, color: "#38bdf8", width: 4, bend: 20, dur: 460 });
          push({ kind: "tendril", x, y, x2: tx, y2: ty, color: "#7dd3fc", width: 1.6, bend: 10, dur: 500, delay: 40 });
          push({ kind: "ring", x: tx, y: ty, r0: geo.cell * 0.4, r1: geo.cell * 0.1, color: "#7dd3fc", width: 2.4, dur: 460 });
          push({ kind: "text", x: tx, y: ty - geo.cell * 0.34, text: (m.stage || 0) >= 1 ? "引渡" : "断浪", color: "#7dd3fc", size: 13, dur: 620, rise: 22 });
          spawn(tx, ty, 16, { color: "#7dd3fc", speed: 1.8, life: 480, size: 2, grav: 0.02 });
          addMark("water", tg.r, tg.c, "#38bdf8");
        }
        break;
      case "dragonbreath":
        if (m.cells && m.cells.length) {
          m.cells.forEach((cell, i) => {
            push({ kind: "cellbox", x: px(cell[1]), y: py(cell[0]), color: "#fbbf24", dur: 460, delay: i * 55, alpha: 0.5 });
            push({ kind: "wave", x: px(cell[1]), y: py(cell[0]), r1: geo.cell * 0.62, color: "#f59e0b", dur: 420, delay: i * 55 });
            spawn(px(cell[1]), py(cell[0]), 5, { color: "#fde68a", speed: 1.6, life: 420, size: 1.8, delay: i * 55 });
            addMark("ember", cell[0], cell[1], "#f59e0b", 10000);
          });
        }
        break;
      case "thunder":
        if (tx != null && !staged) {
          // 雷电：落雷 + 焦痕 + 地面电弧，不用通用大光环
          push({ kind: "bolt", x: tx, y: ty - geo.cell * 1.6, x2: tx, y2: ty, color: "#facc15", width: 5, dur: 340, seed: Math.random() * 99 });
          push({ kind: "bolt", x: tx, y: ty - geo.cell * 1.6, x2: tx, y2: ty, color: "#e0f2fe", width: 2, dur: 260, delay: 40, seed: Math.random() * 99 });
          push({ kind: "crack", x: tx, y: ty, r: geo.cell * 0.45, color: "#facc15", dur: 360, n: 6 });
          push({ kind: "ring", x: tx, y: ty, r0: geo.cell * 0.5, r1: geo.cell * 0.16, color: "#facc15", width: 2.2, dur: 380, delay: 50 });
          spawn(tx, ty, 18, { color: "#fde047", speed: 3.2, life: 420, size: 2.2 });
          addMark("thunder", tg.r, tg.c, "#facc15");
          for (let i = 0; i < 4; i++) {
            const a = (i / 4) * Math.PI * 2 + Math.random() * 0.5;
            push({ kind: "bolt", x: tx, y: ty, x2: tx + Math.cos(a) * geo.cell * 0.8, y2: ty + Math.sin(a) * geo.cell * 0.8, color: i % 2 ? "#e0f2fe" : "#a78bfa", width: 2.4, dur: dur(260), delay: dur(40 + i * 30), seed: Math.random() * 99 });
          }
        }
        if (staged && tx != null) addMark("thunder",tg.r,tg.c,"#a78bfa");
        // 施法者周围逸散的电弧
        push({ kind: "crack", x, y, r: geo.cell * 0.42, color: "#a78bfa", dur: 420, n: 5 });
        break;
      case "chase":
        if ((m.stage || 0) >= 1 && tx != null) {
          push({ kind: "portal", x: tx, y: ty, r: geo.cell * 0.3, color: "#22d3ee", dur: 320 });
          push({ kind: "slash", x: tx, y: ty, angle: Math.atan2(ty - y, tx - x), len: geo.cell * 0.9, width: 4, color: "#22d3ee", dur: 300, delay: 90 });
          addMark("sword", tg.r, tg.c, "#22d3ee", 10000);
        } else if (m.path && m.path.length) {
          const p0 = m.path[0], p1 = m.path[m.path.length - 1];
          push({ kind: "line", x: px(p0[1]), y: py(p0[0]), x2: px(p1[1]), y2: py(p1[0]), color: "#22d3ee", width: 3, dur: 320 });
          for (const cell of m.path) spawn(px(cell[1]), py(cell[0]), 3, { color: "#67e8f9", speed: 1.2, life: 340, size: 1.6 });
        }
        break;
      case "bloodburst":
        push({ kind: "wave", x, y, r1: geo.cell * 1.5, color: "#e11d48", dur: 560 });
        push({ kind: "ring", x, y, r0: geo.cell * 0.2, r1: geo.cell * 1.2, color: "#fb7185", width: 4, dur: 520, double: true });
        spawn(x, y, 24, { color: "#e11d48", speed: 2.8, life: 520, size: 2.2 });
        addMark("blood", c.r, c.c, "#e11d48", 15000);
        break;
      case "ziwei":
        if (tx != null) {
          push({ kind: "portal", x, y, r: geo.cell * 0.32, color: "#a78bfa", dur: 360 });
          push({ kind: "portal", x: tx, y: ty, r: geo.cell * 0.32, color: "#a78bfa", dur: 360, delay: 60 });
          push({ kind: "ring", x: tx, y: ty, r0: geo.cell * 0.2, r1: geo.cell * 0.85, color: "#c4b5fd", width: 3, dur: 460, delay: 60 });
          addMark("space", tg.r, tg.c, "#a78bfa", 11000);
        }
        break;
      case "exile":
        if (tx != null) {
          push({ kind: "portal", x: tx, y: ty, r: geo.cell * 0.34, color: "#a78bfa", dur: 520 });
          push({ kind: "crack", x: tx, y: ty, r: geo.cell * 0.45, color: "#c4b5fd", dur: 480 });
          spawn(tx, ty, 14, { color: "#c4b5fd", speed: 1.8, life: 480, size: 2 });
        }
        if (m.from && m.to) {
          push({ kind: "portal", x: px(m.to.c), y: py(m.to.r), r: geo.cell * 0.3, color: "#a78bfa", dur: 460, delay: 180 });
          addMark("space", m.to.r, m.to.c, "#a78bfa", 11000);
        }
        break;
      case "tianwei":
        if (tx != null) {
          push({ kind: "beam", x: tx, y: ty - geo.cell * 1.8, x2: tx, y2: ty, color: "#c4b5fd", width: 12, dur: 420 });
          push({ kind: "ring", x: tx, y: ty, r0: 6, r1: geo.cell * 1.3, color: "#a78bfa", width: 5, dur: 520, delay: 80 });
          push({ kind: "wave", x: tx, y: ty, r1: geo.cell * 1.5, color: "#8b5cf6", dur: 520, delay: 80 });
          spawn(tx, ty, 24, { color: "#c4b5fd", speed: 3, life: 520, size: 2.2 });
          addMark("space", tg.r, tg.c, "#a78bfa", 12000);
        }
        break;
      case "shenluo":
        // 天道超：向内坍缩 + 空间裂纹 + 碎片外抛，区别于“向外炸开的光圈”
        push({ kind: "ring", x, y, r0: geo.cell * 1.35, r1: geo.cell * 0.12, color: "#c084fc", width: 3, dur: 440 });
        push({ kind: "ring", x, y, r0: geo.cell * 0.95, r1: geo.cell * 0.08, color: "#e9d5ff", width: 2, dur: 480, delay: 70 });
        push({ kind: "rune", x, y, r: geo.cell * 0.52, color: "#c084fc", sides: 8, dur: 420 });
        push({ kind: "crack", x, y, r: geo.cell * 0.62, color: "#a855f7", dur: 460, n: 8 });
        spawn(x, y, 18, { color: "#e9d5ff", speed: 3.0, life: 460, size: 1.8 });
        addMark("space", c.r, c.c, "#c084fc");
        break;
      case "wxt":
        if (tx != null) {
          push({ kind: "tendril", x, y, x2: tx, y2: ty, color: "#c084fc", width: 4, bend: 26, dur: 460 });
          // 引力：粒子朝目标“吸”过去（负速度）
          spawn(tx, ty, 12, { color: "#e9d5ff", speed: -1.4, life: 420, size: 1.6 });
          push({ kind: "ring", x: tx, y: ty, r0: geo.cell * 0.42, r1: geo.cell * 0.12, color: "#c084fc", width: 2.6, dur: 420 });
          push({ kind: "crack", x: tx, y: ty, r: geo.cell * 0.32, color: "#c084fc", dur: 360, n: 5 });
          push({ kind: "text", x: tx, y: ty - geo.cell * 0.34, text: ["引力", "束缚", "弹射"][m.stage || 0] || "引力", color: "#c084fc", size: 13, dur: 640, rise: 22 });
          addMark("space", tg.r, tg.c, "#c084fc");
        }
        break;
      case "charge": {
        // 花木兰·所向披靡：蓄势 → 沿目标方向冲锋残影 → 命中冲击
        const d0 = m.dir || [0, 1];
        const tx2 = tg.c !== undefined ? px(tg.c) : x + d0[1] * geo.cell * 2;
        const ty2 = tg.r !== undefined ? py(tg.r) : y + d0[0] * geo.cell * 2;
        const ang = Math.atan2(ty2 - y, tx2 - x);
        push({ kind: "ring", x, y, r0: geo.cell * 0.5, r1: geo.cell * 0.18, color: "#fbbf24", width: 3, dur: dur(320) });
        push({ kind: "line", x, y, x2: tx2, y2: ty2, color: "#f43f5e", width: 9, dur: dur(240), alpha: 0.55 });
        for (let i = 0; i <= 3; i++) {
          const q = (i / 3) * 0.72;
          push({ kind: "ghost", x: x + (tx2 - x) * q, y: y + (ty2 - y) * q, r: geo.cell * 0.24, color: "#f43f5e", dur: dur(230), delay: dur(i * 26) });
        }
        push({ kind: "slash", x: tx2, y: ty2, angle: ang + Math.PI / 2, len: geo.cell * 0.95, width: 6, color: "#fde68a", dur: dur(280), delay: dur(40) });
        push({ kind: "ring", x: tx2, y: ty2, r0: 4, r1: geo.cell * 0.6, color: "#fbbf24", width: 3, dur: dur(300), delay: dur(40) });
        spawn(tx2, ty2, 18, { color: "#fbbf24", speed: 3.2, life: 420, size: 2.2, angle: ang, spread: 1.2 });
        if (tg.r !== undefined) addMark("impact", tg.r, tg.c, "#f43f5e");
        break;
      }
      case "push": {
        // 山丘之王·推山：踏地蓄力 → 直线推击 → 目标处冲击
        const d0 = m.dir || [0, 1];
        const ang = Math.atan2(d0[0], d0[1]);
        push({ kind: "crack", x, y, r: geo.cell * 0.42, color: "#a8a29e", n: 6, dur: dur(360) });
        push({ kind: "ring", x, y, r0: geo.cell * 0.55, r1: geo.cell * 0.2, color: "#f59e0b", width: 3, dur: dur(300) });
        const tx2 = tg.c !== undefined ? px(tg.c) : x + d0[1] * geo.cell;
        const ty2 = tg.r !== undefined ? py(tg.r) : y + d0[0] * geo.cell;
        push({ kind: "line", x, y, x2: tx2, y2: ty2, color: "#d6d3d1", width: 10, dur: dur(260), alpha: 0.55 });
        push({ kind: "slash", x: tx2, y: ty2, angle: ang, len: geo.cell * 0.9, width: 5, color: "#fbbf24", dur: dur(260), delay: dur(50) });
        push({ kind: "ring", x: tx2, y: ty2, r0: 6, r1: geo.cell * 0.75, color: "#a8a29e", width: 4, dur: dur(340), delay: dur(50) });
        for (let i = 1; i <= 3; i++) {
          push({ kind: "ghost", x: tx2 + d0[1] * geo.cell * i * 0.5, y: ty2 + d0[0] * geo.cell * i * 0.5, r: geo.cell * 0.22, color: "#a8a29e", dur: dur(220), delay: dur(i * 40) });
        }
        spawn(tx2, ty2, 18, { color: "#d6d3d1", speed: 2.8, life: 460, size: 2.2, angle: ang, spread: 1.1 });
        if (tg.r !== undefined) addMark("impact", tg.r, tg.c, "#a8a29e");
        break;
      }
      case "stealth": {
        // 渡鸦·潜行：暗影散开 → 羽毛残影 → 位移
        const sc = m.target || m.caster || {};
        const sx = px(c.c), sy = py(c.r);
        const dx = sc.c !== undefined ? px(sc.c) : sx, dy = sc.r !== undefined ? py(sc.r) : sy;
        push({ kind: "ring", x: sx, y: sy, r0: geo.cell * 0.5, r1: geo.cell * 0.12, color: "#8b5cf6", width: 3, dur: dur(380) });
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          push({ kind: "ghost", x: sx + Math.cos(a) * 6, y: sy + Math.sin(a) * 6, r: geo.cell * 0.12, color: "#c4b5fd", dur: dur(460), delay: dur(i * 25) });
        }
        if (dx !== sx || dy !== sy) {
          push({ kind: "line", x: sx, y: sy, x2: dx, y2: dy, color: "#a78bfa", width: 5, dur: dur(300), alpha: 0.6 });
          for (let i = 1; i <= 3; i++) {
            const q = i / 4;
            push({ kind: "ghost", x: sx + (dx - sx) * q, y: sy + (dy - sy) * q, r: geo.cell * 0.26, color: "#6d28d9", dur: dur(300), delay: dur(i * 40) });
          }
        }
        spawn(sx, sy, 16, { color: "#c4b5fd", speed: 1.4, life: 600, size: 2, angle: -Math.PI / 2, spread: 1.6, grav: 0.02 });
        if (sc.r !== undefined) addMark("shadow", sc.r, sc.c, "#8b5cf6", 12000);
        break;
      }
      case "stealthBreak": {
        push({ kind: "ring", x, y, r0: geo.cell * 0.2, r1: geo.cell * 0.9, color: "#8b5cf6", width: 3, dur: dur(360) });
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2 + 0.3;
          push({ kind: "slash", x, y, angle: a, len: geo.cell * 0.55, width: 2.4, color: "#4c1d95", dur: dur(300), delay: dur(i * 20) });
        }
        spawn(x, y, 14, { color: "#a78bfa", speed: 2.4, life: 420, size: 2, spread: 1.8 });
        break;
      }
      case "mistdash": {
        // 渡鸦·雾冲：暗影突进 → 路径残影 → 毒雾
        const d0 = m.dir || [0, 1];
        const ex = tg.c !== undefined ? px(tg.c) : x + d0[1] * geo.cell * 2;
        const ey = tg.r !== undefined ? py(tg.r) : y + d0[0] * geo.cell * 2;
        const ang = Math.atan2(ey - y, ex - x);
        push({ kind: "line", x, y, x2: ex, y2: ey, color: "#7c3aed", width: 9, dur: dur(260), alpha: 0.5 });
        for (let i = 1; i <= 4; i++) {
          const q = i / 5;
          push({ kind: "ghost", x: x + (ex - x) * q, y: y + (ey - y) * q, r: geo.cell * 0.25, color: "#8b5cf6", dur: dur(260), delay: dur(i * 28) });
        }
        push({ kind: "ring", x: ex, y: ey, r0: 4, r1: geo.cell * 0.6, color: "#a78bfa", width: 3, dur: dur(320), delay: dur(60) });
        spawn(ex, ey, 18, { color: "#a78bfa", speed: 2.4, life: 480, size: 2, angle: ang, spread: 1.2 });
        break;
      }
      case "shadowfang": {
        // 渡鸦·影牙：暗色刀光 + 锋利突刺
        const sx = px(c.c), sy = py(c.r);
        const tx2 = tg.c !== undefined ? px(tg.c) : x, ty2 = tg.r !== undefined ? py(tg.r) : y;
        const ang = Math.atan2(ty2 - sy, tx2 - sx);
        push({ kind: "line", x: sx, y: sy, x2: tx2, y2: ty2, color: "#4c1d95", width: 8, dur: dur(200), alpha: 0.7 });
        push({ kind: "slash", x: (sx + tx2) / 2, y: (sy + ty2) / 2, angle: ang + Math.PI / 2, len: geo.cell * 0.9, width: 5, color: "#c4b5fd", dur: dur(240), delay: dur(30), curve: 6 });
        push({ kind: "slash", x: tx2, y: ty2, angle: ang - 0.5, len: geo.cell * 0.8, width: 3, color: "#8b5cf6", dur: dur(280), delay: dur(70) });
        push({ kind: "ring", x: tx2, y: ty2, r0: 4, r1: geo.cell * 0.55, color: "#7c3aed", width: 3, dur: dur(300), delay: dur(40) });
        spawn(tx2, ty2, 16, { color: "#c4b5fd", speed: 3, life: 380, size: 1.9, angle: ang, spread: 1.1 });
        if (tg.r !== undefined) addMark("shadow", tg.r, tg.c, "#8b5cf6");
        break;
      }
      case "refresh": {
        push({ kind: "ring", x, y, r0: geo.cell * 0.2, r1: geo.cell * 0.9, color: "#fde68a", width: 3, dur: dur(420) });
        push({ kind: "rune", x, y, r: geo.cell * 0.42, color: "#c4b5fd", sides: 6, dur: dur(520) });
        spawn(x, y, 18, { color: "#fde68a", speed: 1.8, life: 560, size: 2, angle: -Math.PI / 2, spread: 1.2, grav: -0.02 });
        break;
      }
      case "metalpierce": {
        // 金元素·金属穿刺：金属尖刺沿正前方 1–2 格穿刺
        const d0 = m.dir || [0, 1];
        const cells = m.cells || [];
        for (let k = 1; k <= 2; k++) {
          const rr = c.r + d0[0] * k, cc = c.c + d0[1] * k;
          if (rr < 0 || rr >= 6 || cc < 0 || cc >= 6) continue;
          const xx = px(cc), yy = py(rr);
          push({ kind: "line", x, y, x2: xx, y2: yy, color: "#e5e7eb", width: 5, dur: dur(220), delay: dur(k * 30), alpha: 0.65 });
          push({ kind: "slash", x: xx, y: yy, angle: Math.atan2(d0[0], d0[1]) + Math.PI / 2, len: geo.cell * 0.8, width: 3, color: "#fbbf24", dur: dur(220), delay: dur(k * 30) });
          spawn(xx, yy, 8, { type: "line", color: "#fef3c7", speed: 3.2, life: 260, size: 1.6, angle: Math.atan2(d0[0], d0[1]), spread: 0.8, delay: dur(k * 30) });
        }
        push({ kind: "ring", x, y, r0: geo.cell * 0.45, r1: geo.cell * 0.18, color: "#fbbf24", width: 2.5, dur: dur(260) });
        break;
      }
      case "metalarmor": {
        // 金元素·金属装甲：金属外壳包裹 + 火花
        push({ kind: "ring", x, y, r0: geo.cell * 0.2, r1: geo.cell * 0.75, color: "#d4d4d8", width: 4, dur: dur(360) });
        push({ kind: "rune", x, y, r: geo.cell * 0.46, color: "#fbbf24", sides: 6, dur: dur(420) });
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          spawn(x + Math.cos(a) * geo.cell * 0.35, y + Math.sin(a) * geo.cell * 0.35, 1, { type: "line", color: "#fef3c7", speed: 2.2, life: 300, size: 1.4, angle: a, spread: 0.2 });
        }
        break;
      }
      case "metaltide": {
        // 金元素·金属狂潮：银金能量环 + 环绕碎片
        push({ kind: "ring", x, y, r0: geo.cell * 0.25, r1: geo.cell * 1.25, color: "#fbbf24", width: 5, dur: dur(700) });
        push({ kind: "ring", x, y, r0: geo.cell * 0.4, r1: geo.cell * 1.5, color: "#d4d4d8", width: 2.5, dur: dur(800), delay: dur(90) });
        push({ kind: "rune", x, y, r: geo.cell * 0.55, color: "#fef3c7", sides: 8, dur: dur(800) });
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          push({ kind: "ghost", x: x + Math.cos(a) * geo.cell * 0.65, y: y + Math.sin(a) * geo.cell * 0.65, r: geo.cell * 0.08, color: "#fbbf24", dur: dur(650), delay: dur(i * 40) });
        }
        spawn(x, y, 18, { color: "#fbbf24", speed: 2, life: 700, size: 2, spread: 2 });
        push({ kind: "text", x, y: y - geo.cell * 0.75, text: "金属狂潮", color: "#fde68a", size: 13, dur: dur(900), rise: 18 });
        break;
      }
      case "metalCost": {
        // 金元素：主动支付生命值（非受击）
        push({ kind: "ring", x, y, r0: geo.cell * 0.3, r1: geo.cell * 0.12, color: "#f87171", width: 2.5, dur: dur(260) });
        push({ kind: "text", x, y: y - geo.cell * 0.42, text: "-" + (m.amount || 1), color: "#fca5a5", size: 14, dur: dur(600), rise: 18 });
        spawn(x, y, 6, { color: "#fca5a5", speed: 1.6, life: 320, size: 1.8, spread: 1.2, grav: 0.02 });
        break;
      }
      case "root": {
        // 定身：金属锁链 / 尖刺固定目标
        push({ kind: "ring", x, y, r0: geo.cell * 0.55, r1: geo.cell * 0.2, color: "#a8a29e", width: 3, dur: dur(360) });
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
          push({ kind: "line", x, y, x2: x + Math.cos(a) * geo.cell * 0.45, y2: y + Math.sin(a) * geo.cell * 0.45, color: "#d6d3d1", width: 2.5, dur: dur(300), delay: dur(i * 30) });
        }
        push({ kind: "text", x, y: y - geo.cell * 0.45, text: "定身", color: "#e7e5e4", size: 13, dur: dur(700), rise: 16 });
        break;
      }
      case "metalGuard": {
        push({ kind: "ring", x, y, r0: geo.cell * 0.5, r1: geo.cell * 0.22, color: "#d4d4d8", width: 3, dur: dur(300) });
        push({ kind: "ring", x, y, r0: geo.cell * 0.25, r1: geo.cell * 0.6, color: "#fbbf24", width: 2, dur: dur(340), delay: dur(40) });
        break;
      }
      case "meditate": {
        // 金蝉·禅坐：莲花佛光 + 盘坐光环
        push({ kind: "ring", x, y, r0: geo.cell * 0.15, r1: geo.cell * 0.95, color: "#fcd34d", width: 4, dur: dur(620) });
        push({ kind: "ring", x, y, r0: geo.cell * 0.35, r1: geo.cell * 1.15, color: "#fef3c7", width: 2.5, dur: dur(760), delay: dur(90) });
        push({ kind: "rune", x, y, r: geo.cell * 0.5, color: "#fde68a", sides: 8, dur: dur(760) });
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          push({ kind: "ghost", x: x + Math.cos(a) * geo.cell * 0.55, y: y + Math.sin(a) * geo.cell * 0.55, r: geo.cell * 0.13, color: "#fde68a", dur: dur(620), delay: dur(i * 30) });
        }
        spawn(x, y, 18, { color: "#fde68a", speed: 1.2, life: 800, size: 2, angle: -Math.PI / 2, spread: 1.6, grav: -0.02 });
        push({ kind: "text", x, y: y - geo.cell * 0.8, text: "禅坐", color: "#fef3c7", size: 15, dur: dur(1000), rise: 20 });
        break;
      }
      case "meditatePulse": {
        // 九宫格佛光：敌人冲击 / 友军治疗
        push({ kind: "ring", x, y, r0: geo.cell * 0.3, r1: geo.cell * 1.45, color: "#fcd34d", width: 3.5, dur: dur(560) });
        const cs = m.cells || [];
        for (const cell of cs) {
          const rr = cell.r !== undefined ? cell.r : cell[0];
          const cc = cell.c !== undefined ? cell.c : cell[1];
          const xx = px(cc), yy = py(rr);
          if (rr === c.r && cc === c.c) continue;
          push({ kind: "ring", x: xx, y: yy, r0: 3, r1: geo.cell * 0.42, color: "#fde68a", width: 2, dur: dur(380), delay: dur(40) });
          spawn(xx, yy, 6, { color: "#fde68a", speed: 1.6, life: 420, size: 1.8 });
        }
        break;
      }
      case "meditateEnd": {
        // 莲华绽放 + 恢复 2 点
        for (let i = 0; i < 3; i++) push({ kind: "ring", x, y, r0: geo.cell * 0.2, r1: geo.cell * (1.0 + i * 0.45), color: i % 2 ? "#fde68a" : "#86efac", width: 3, dur: dur(700), delay: dur(i * 90) });
        spawn(x, y, 24, { color: "#bbf7d0", speed: 1.4, life: 800, size: 2.2, angle: -Math.PI / 2, spread: 1.4, grav: -0.02 });
        push({ kind: "text", x, y: y - geo.cell * 0.7, text: "禅定圆满 +2", color: "#bbf7d0", size: 14, dur: dur(1000), rise: 22 });
        break;
      }
      case "meditateGuard": {
        push({ kind: "ring", x, y, r0: geo.cell * 0.5, r1: geo.cell * 0.24, color: "#fde68a", width: 3, dur: dur(300) });
        push({ kind: "rune", x, y, r: geo.cell * 0.4, color: "#fef3c7", sides: 8, dur: dur(420) });
        break;
      }
      case "divinepalm": {
        // 金蝉·神掌：金色掌印 + 冲击波 + 击退轨迹
        const d0 = m.dir || [0, 1];
        const tx2 = tg.c !== undefined ? px(tg.c) : x + d0[1] * geo.cell;
        const ty2 = tg.r !== undefined ? py(tg.r) : y + d0[0] * geo.cell;
        const ang = Math.atan2(ty2 - y, tx2 - x);
        push({ kind: "ring", x, y, r0: geo.cell * 0.4, r1: geo.cell * 0.18, color: "#fbbf24", width: 3, dur: dur(280) });
        // 掌印：用圆形 + 五道短指节表示
        push({ kind: "ghost", x: tx2, y: ty2, r: geo.cell * 0.34, color: "#fcd34d", dur: dur(300) });
        for (let i = -2; i <= 2; i++) {
          push({ kind: "line", x: tx2 + Math.cos(ang + Math.PI / 2) * i * 3, y: ty2 + Math.sin(ang + Math.PI / 2) * i * 3, x2: tx2 + Math.cos(ang) * geo.cell * 0.34, y2: ty2 + Math.sin(ang) * geo.cell * 0.34, color: "#fde68a", width: 2, dur: dur(320) });
        }
        push({ kind: "ring", x: tx2, y: ty2, r0: 4, r1: geo.cell * 0.7, color: "#fbbf24", width: 4, dur: dur(360), delay: dur(50) });
        for (let i = 1; i <= 3; i++) {
          push({ kind: "ghost", x: tx2 + d0[1] * geo.cell * i * 0.6, y: ty2 + d0[0] * geo.cell * i * 0.6, r: geo.cell * 0.18, color: "#fcd34d", dur: dur(260), delay: dur(i * 60) });
        }
        spawn(tx2, ty2, 16, { color: "#fde68a", speed: 2.6, life: 480, size: 2.2, angle: ang, spread: 1.2 });
        if (tg.r !== undefined) addMark("impact", tg.r, tg.c, "#fbbf24");
        break;
      }
      case "tianyan": {
        // 杨戬·天眼：第三眼金色光束 + 九宫格金色波纹
        if (tx != null) {
          push({ kind: "beam", x, y: y - geo.cell * 0.5, x2: tx, y2: ty, color: "#fde68a", width: 6, dur: dur(360) });
          push({ kind: "beam", x, y: y - geo.cell * 0.5, x2: tx, y2: ty, color: "#fbbf24", width: 2, dur: dur(300), delay: dur(30) });
          push({ kind: "ring", x: tx, y: ty, r0: 4, r1: geo.cell * 0.9, color: "#fbbf24", width: 3, dur: dur(420), delay: dur(60) });
          push({ kind: "text", x: tx, y: ty - geo.cell * 0.45, text: "天眼", color: "#fde68a", size: 13, dur: dur(620), rise: 18 });
          addMark("impact", tg.r, tg.c, "#fbbf24", 10000);
          addMark("shock", tg.r, tg.c, "#fde68a", 9000);
        }
        for (const cell of (m.cells || [])) {
          const rr = cell[0], cc = cell[1];
          push({ kind: "wave", x: px(cc), y: py(rr), r1: geo.cell * 0.4, color: "#fbbf24", dur: dur(380), delay: dur(80) });
          spawn(px(cc), py(rr), 4, { color: "#fde68a", speed: 1.4, life: 380, size: 1.6, delay: dur(80) });
        }
        break;
      }
      case "qiankun": {
        // 杨戬·逆转乾坤：金色法阵 + 引力线 + 大范围冲击
        push({ kind: "rune", x, y, r: geo.cell * 1.45, color: "#fbbf24", sides: 8, dur: dur(760) });
        push({ kind: "ring", x, y, r0: geo.cell * 0.3, r1: geo.cell * 2.4, color: "#fde68a", width: 5, dur: dur(780) });
        push({ kind: "ring", x, y, r0: geo.cell * 2.2, r1: geo.cell * 0.35, color: "#fbbf24", width: 3, dur: dur(720), delay: dur(80) });
        for (const cell of (m.cells || [])) {
          const rr = cell[0], cc = cell[1];
          push({ kind: "cellbox", x: px(cc), y: py(rr), color: "#fbbf24", dur: dur(520), alpha: 0.22 });
        }
        for (const tgt of (m.targets || [])) {
          push({ kind: "tendril", x, y, x2: px(tgt.c), y2: py(tgt.r), color: "#fde68a", width: 2.4, bend: 16, dur: dur(520) });
          push({ kind: "ring", x: px(tgt.c), y: py(tgt.r), r0: geo.cell * 0.5, r1: geo.cell * 0.15, color: "#fbbf24", width: 2, dur: dur(420), delay: dur(80) });
        }
        push({ kind: "wave", x, y, r1: geo.cell * 2.6, color: "#fbbf24", dur: dur(700), delay: dur(120) });
        spawn(x, y, 28, { color: "#fde68a", speed: 2.6, life: 680, size: 2.4 });
        break;
      }
      case "susanoo_dash": {
        const to = m.to || {};
        const from = m.from || {};
        if (from.r != null && to.r != null) push({ kind: "line", x: px(from.c), y: py(from.r), x2: px(to.c), y2: py(to.r), color: "#8b5cf6", width: 5, dur: dur(320) });
        if (tx != null) {
          push({ kind: "slash", x: tx, y: ty, angle: Math.atan2(ty - y, tx - x), len: geo.cell * 1.05, width: 5, color: "#c4b5fd", curve: 8, dur: dur(340), delay: dur(40) });
          push({ kind: "ring", x: tx, y: ty, r0: 4, r1: geo.cell * 0.7, color: "#a78bfa", width: 2.6, dur: dur(360) });
          addMark("cut", tg.r, tg.c, "#c4b5fd", 10000);
        }
        if (to.r != null) {
          push({ kind: "bolt", x: px(to.c), y: py(to.r) - geo.cell * 1.5, x2: px(to.c), y2: py(to.r), color: "#a78bfa", width: 5, dur: dur(360), seed: Math.random() * 99 });
          push({ kind: "ring", x: px(to.c), y: py(to.r), r0: 5, r1: geo.cell * 0.78, color: "#c4b5fd", width: 3, dur: dur(400) });
          addMark("thunder", to.r, to.c, "#8b5cf6", 10000);
        }
        spawn(x, y, 16, { color: "#8b5cf6", speed: 2.8, life: 420, size: 2 });
        break;
      }
      case "susanoo_pull": {
        const land = m.landing || {};
        if (tx != null) {
          push({ kind: "bolt", x, y, x2: tx, y2: ty, color: "#c4b5fd", width: 4, dur: dur(260), seed: Math.random() * 99 });
          push({ kind: "tendril", x, y, x2: tx, y2: ty, color: "#8b5cf6", width: 3, bend: 14, dur: dur(380) });
          addMark("thunder", tg.r, tg.c, "#a78bfa", 10000);
        }
        if (land.r != null) {
          push({ kind: "line", x: tx != null ? tx : x, y: ty != null ? ty : y, x2: px(land.c), y2: py(land.r), color: "#8b5cf6", width: 3, dur: dur(300), delay: dur(60) });
          push({ kind: "ring", x: px(land.c), y: py(land.r), r0: 4, r1: geo.cell * 0.7, color: "#c4b5fd", width: 2.8, dur: dur(400), delay: dur(80) });
          spawn(px(land.c), py(land.r), 16, { color: "#a78bfa", speed: 2.4, life: 420, size: 2 });
          addMark("shock", land.r, land.c, "#7c3aed", 9000);
        }
        break;
      }
      case "susanoo_arrow": {
        const sec = m.second || {};
        push({ kind: "rune", x, y, r: geo.cell * 0.62, color: "#7c3aed", sides: 6, dur: dur(620) });
        push({ kind: "ring", x, y, r0: geo.cell * 0.3, r1: geo.cell * 1.2, color: "#7c3aed", width: 5, dur: dur(600) });
        spawn(x, y, 24, { color: "#8b5cf6", speed: 2.2, life: 520, size: 2.2, angle: -Math.PI / 2, spread: 1.5, grav: -0.015 });
        if (sec.r != null) {
          const sx = px(sec.c), sy = py(sec.r);
          const dir = m.dir || [0, 1];
          const ang = Math.atan2(dir[0], dir[1]);
          push({ kind: "line", x, y, x2: sx, y2: sy, color: "#c4b5fd", width: 6, dur: dur(300), delay: dur(80) });
          push({ kind: "line", x, y, x2: sx, y2: sy, color: "#f8fafc", width: 2, dur: dur(240), delay: dur(90) });
          push({ kind: "wave", x: sx, y: sy, r1: geo.cell * 1.6, color: "#7c3aed", dur: dur(540), delay: dur(110) });
          push({ kind: "ring", x: sx, y: sy, r0: 6, r1: geo.cell * 1.7, color: "#a78bfa", width: 5, dur: dur(560), delay: dur(120) });
          for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
            const rx = px(sec.c + dc), ry = py(sec.r + dr);
            push({ kind: "wave", x: rx, y: ry, r1: geo.cell * 0.65, color: "#4c1d95", dur: dur(460), delay: dur(160) });
            spawn(rx, ry, 12, { color: "#4c1d95", speed: 1.8, life: 620, size: 2.2, angle: -Math.PI / 2, spread: 0.9, grav: -0.02 });
            addMark("blackflame", sec.r + dr, sec.c + dc, "#7c3aed", 11000);
          }
          addMark("blackflame", sec.r, sec.c, "#7c3aed", 11000);
          spawn(sx, sy, 32, { color: "#c4b5fd", speed: 3.6, life: 540, size: 2.4, angle: ang, spread: 1.4 });
          addMark("impact", sec.r, sec.c, "#7c3aed", 10000);
        }
        break;
      }
      case "susanoo_crow": {
        const cen = m.center || {};
        push({ kind: "rune", x, y, r: geo.cell * 0.58, color: "#7c3aed", sides: 8, dur: dur(620) });
        push({ kind: "ring", x, y, r0: geo.cell * 0.22, r1: geo.cell * 1.45, color: "#4c1d95", width: 5, dur: dur(620) });
        if (cen.r != null) {
          const cx = px(cen.c), cy = py(cen.r);
          push({ kind: "wave", x: cx, y: cy, r1: geo.cell * 1.55, color: "#4c1d95", dur: dur(560) });
          push({ kind: "ring", x: cx, y: cy, r0: geo.cell * 0.35, r1: geo.cell * 1.35, color: "#a78bfa", width: 3.4, dur: dur(520) });
          for (let i = 0; i < 12; i++) {
            const a = Math.random() * Math.PI * 2;
            spawn(cx, cy, 1, { color: i % 2 ? "#4c1d95" : "#8b5cf6", speed: 2.2, life: 680, size: 2.6, angle: a, spread: 0.55, grav: 0.02 });
          }
          addMark("shadow", cen.r, cen.c, "#4c1d95", 10000);
        }
        spawn(x, y, 20, { color: "#4c1d95", speed: 2.6, life: 560, size: 2.2 });
        break;
      }
      case "raikiri": {
        // 鹰佐·雷劈：蓄电 → 第一格短雷 → 第二格强雷
        const hits = m.hits || [];
        if(staged){
          for(const h of hits)addMark("thunder",h.r,h.c,"#be9aff",3400);
          break;
        }
        push({ kind: "crack", x, y, r: geo.cell * 0.55, color: "#a78bfa", dur: dur(380), n: 7 });
        push({ kind: "ring", x, y, r0: geo.cell * 0.2, r1: geo.cell * 0.6, color: "#c4b5fd", width: 2.4, dur: dur(340) });
        hits.forEach((h, i) => {
          const hx = px(h.c), hy = py(h.r);
          const strong = i > 0 || (h.hitDmg || 0) >= 2;
          push({ kind: "line", x, y, x2: hx, y2: hy, color: "#a78bfa", width: strong ? 4 : 2, dur: dur(strong ? 360 : 260) });
          push({ kind: "bolt", x: hx, y: hy - geo.cell * 1.5, x2: hx, y2: hy, color: strong ? "#fde047" : "#facc15", width: strong ? 7 : 4, dur: dur(strong ? 380 : 260), seed: Math.random() * 99 });
          push({ kind: "ring", x: hx, y: hy, r0: 4, r1: geo.cell * (strong ? 0.72 : 0.5), color: "#fde047", width: strong ? 3.5 : 2.2, dur: dur(400) });
          spawn(hx, hy, strong ? 24 : 12, { color: "#fde047", speed: strong ? 3.4 : 2.4, life: 460, size: 2.2 });
          addMark("thunder", h.r, h.c, "#facc15", 10000);
        });
        break;
      }
      case "thunderblade": {
        const stage = m.stage || 0;
        const from = m.from || {};
        if (stage === 1) {
          // 十字突进残影 + 雷斩
          if (from.r != null) push({ kind: "line", x: px(from.c), y: py(from.r), x2: x, y2: y, color: "#8b5cf6", width: 3, dur: dur(320) });
          if (tx != null) {
            push({ kind: "slash", x: tx, y: ty, angle: Math.atan2(ty - y, tx - x), len: geo.cell * 1.05, width: 5, color: "#a78bfa", dur: dur(340), delay: dur(60) });
            push({ kind: "ring", x: tx, y: ty, r0: 4, r1: geo.cell * 0.7, color: "#fde047", width: 3, dur: dur(360), delay: dur(80) });
            addMark("thunder", tg.r, tg.c, "#a78bfa", 10000);
            addMark("cut", tg.r, tg.c, "#e0f2fe", 9000);
          }
          push({ kind: "ring", x, y, r0: geo.cell * 0.35, r1: geo.cell * 0.12, color: "#8b5cf6", width: 2.4, dur: dur(360) });
          spawn(x, y, 14, { color: "#8b5cf6", speed: 2.4, life: 380, size: 2 });
          break;
        }
        if (stage === 2) {
          // 前突 + 插刀 + 火焰
          if (from.r != null) push({ kind: "line", x: px(from.c), y: py(from.r), x2: x, y2: y, color: "#8b5cf6", width: 3, dur: dur(300) });
          const bl = m.blade || {};
          if (bl.r != null) {
            push({ kind: "bolt", x: px(bl.c), y: py(bl.r) - geo.cell * 1.4, x2: px(bl.c), y2: py(bl.r), color: "#a78bfa", width: 4, dur: dur(340), seed: Math.random() * 99 });
            push({ kind: "ring", x: px(bl.c), y: py(bl.r), r0: geo.cell * 0.5, r1: geo.cell * 0.14, color: "#c4b5fd", width: 2.4, dur: dur(400) });
            addMark("sword", bl.r, bl.c, "#8b5cf6", 10000);
            addMark("burn", bl.r, bl.c, "#f97316", 11000);
          }
          // 吐火：以鹰佐为中心向外喷射
          const dir = m.dir || [0, 1];
          const fa = Math.atan2(dir[0], dir[1]);
          for (let i = 0; i < 14; i++) {
            const a = fa + (Math.random() - 0.5) * 1.3;
            spawn(x, y, 1, { color: i % 2 ? "#f97316" : "#fde047", speed: 2.2, life: 420, size: 2.4, angle: a, spread: 0.7 });
          }
          push({ kind: "ring", x, y, r0: geo.cell * 0.2, r1: geo.cell * 0.9, color: "#f97316", width: 3, dur: dur(420) });
          push({ kind: "wave", x, y, r1: geo.cell * 1.25, color: "#f97316", dur: dur(460), delay: dur(80) });
          spawn(x, y, 16, { color: "#fb923c", speed: 1.2, life: 520, size: 2, angle: -Math.PI / 2, spread: 1.2, grav: -0.02 });
          break;
        }
        if (stage === 3) {
          const bl = m.blade || {};
          if (from.r != null) push({ kind: "portal", x: px(from.c), y: py(from.r), r: geo.cell * 0.28, color: "#a78bfa", dur: dur(320) });
          push({ kind: "portal", x, y, r: geo.cell * 0.28, color: "#c4b5fd", dur: dur(360) });
          if (bl.r != null) {
            push({ kind: "bolt", x, y, x2: px(bl.c), y2: py(bl.r), color: "#fde047", width: 8, dur: dur(520), seed: Math.random() * 99 });
            push({ kind: "bolt", x, y, x2: px(bl.c), y2: py(bl.r), color: "#c4b5fd", width: 3, dur: dur(460), seed: Math.random() * 99 });
            push({ kind: "ring", x: px(bl.c), y: py(bl.r), r0: 5, r1: geo.cell * 0.95, color: "#fde047", width: 4, dur: dur(520) });
            push({ kind: "ring", x, y, r0: geo.cell * 0.3, r1: geo.cell * 1.35, color: "#a78bfa", width: 3, dur: dur(560) });
            addMark("thunder", bl.r, bl.c, "#facc15", 9000);
            addMark("cut", bl.r, bl.c, "#e0f2fe", 9000);
          }
          push({ kind: "ring", x, y, r0: geo.cell * 0.3, r1: geo.cell * 1.5, color: "#a78bfa", width: 4, dur: dur(560) });
          push({ kind: "wave", x, y, r1: geo.cell * 1.7, color: "#8b5cf6", dur: dur(560) });
          spawn(x, y, 26, { color: "#fde047", speed: 3.2, life: 520, size: 2.4 });
          break;
        }
        break;
      }
      case "susano_dash": {
        // 须佐·雷刀：斜向闪现 + 路径雷光
        const to = m.to || {};
        const from = m.from || {};
        if (from.r != null) push({ kind: "line", x: px(from.c), y: py(from.r), x2: px(to.c != null ? to.c : from.c), y2: py(to.r != null ? to.r : from.r), color: "#8b5cf6", width: 4, dur: dur(320) });
        if (tx != null) {
          push({ kind: "slash", x: tx, y: ty, angle: Math.atan2(ty - y, tx - x), len: geo.cell * 0.95, width: 4.5, color: "#a78bfa", dur: dur(320), delay: dur(50) });
          push({ kind: "ring", x: tx, y: ty, r0: 4, r1: geo.cell * 0.55, color: "#c4b5fd", width: 2.4, dur: dur(340) });
        }
        if (to.r != null) {
          push({ kind: "bolt", x: px(to.c), y: py(to.r) - geo.cell * 1.5, x2: px(to.c), y2: py(to.r), color: "#a78bfa", width: 5, dur: dur(360), seed: Math.random() * 99 });
          push({ kind: "ring", x: px(to.c), y: py(to.r), r0: 5, r1: geo.cell * 0.72, color: "#c4b5fd", width: 3, dur: dur(400) });
          spawn(px(to.c), py(to.r), 16, { color: "#a78bfa", speed: 2.6, life: 420, size: 2 });
        }
        break;
      }
      case "susano_pull": {
        // 须佐·雷鸣：雷电牵引
        const land = m.landing || {};
        if (tx != null) {
          push({ kind: "line", x, y, x2: tx, y2: ty, color: "#a78bfa", width: 4, dur: dur(260) });
          push({ kind: "bolt", x: tx, y: ty - geo.cell * 1.2, x2: tx, y2: ty, color: "#c4b5fd", width: 5, dur: dur(320), seed: Math.random() * 99 });
          addMark("thunder", tg.r, tg.c, "#a78bfa", 10000);
        }
        if (land.r != null) {
          push({ kind: "line", x: tx != null ? tx : x, y: ty != null ? ty : y, x2: px(land.c), y2: py(land.r), color: "#8b5cf6", width: 3, dur: dur(320), delay: dur(60) });
          push({ kind: "ring", x: px(land.c), y: py(land.r), r0: 4, r1: geo.cell * 0.62, color: "#c4b5fd", width: 2.5, dur: dur(380), delay: dur(80) });
          addMark("impact", land.r, land.c, "#8b5cf6", 9000);
          spawn(px(land.c), py(land.r), 14, { color: "#a78bfa", speed: 2.4, life: 420, size: 2 });
        }
        break;
      }
      case "susano_arrow": {
        // 须佐·须佐箭：巨大须佐轮廓 + 蓄力 + 爆炸 + 黑炎
        const sec = m.second || {};
        push({ kind: "ring", x, y, r0: geo.cell * 0.3, r1: geo.cell * 1.15, color: "#7c3aed", width: 5, dur: dur(560) });
        push({ kind: "rune", x, y, r: geo.cell * 0.6, color: "#a78bfa", sides: 6, dur: dur(620) });
        spawn(x, y, 20, { color: "#8b5cf6", speed: 2.2, life: 520, size: 2.2, angle: -Math.PI / 2, spread: 1.4, grav: -0.015 });
        if (sec.r != null) {
          const sx = px(sec.c), sy = py(sec.r);
          push({ kind: "line", x, y, x2: sx, y2: sy, color: "#c4b5fd", width: 5, dur: dur(300), delay: dur(80) });
          push({ kind: "ring", x: sx, y: sy, r0: 6, r1: geo.cell * 1.6, color: "#a78bfa", width: 5, dur: dur(520), delay: dur(100) });
          for (const [dr, dc] of [[-1,0],[1,0],[0,-1],[0,1]]) {
            const rx = px(sec.c + dc), ry = py(sec.r + dr);
            push({ kind: "wave", x: rx, y: ry, r1: geo.cell * 0.55, color: "#7c3aed", dur: dur(420), delay: dur(150) });
            spawn(rx, ry, 10, { color: "#7c3aed", speed: 1.6, life: 620, size: 2.2, angle: -Math.PI / 2, spread: 0.8, grav: -0.01 });
          }
          spawn(sx, sy, 28, { color: "#c4b5fd", speed: 3.4, life: 520, size: 2.4 });
          addMark("impact", sec.r, sec.c, "#7c3aed", 11000);
        }
        break;
      }
      case "susano_crow": {
        // 须佐·鸦天狗：黑翼展开 + 前方冲击
        push({ kind: "ring", x, y, r0: geo.cell * 0.25, r1: geo.cell * 1.35, color: "#4c1d95", width: 5, dur: dur(560) });
        push({ kind: "rune", x, y, r: geo.cell * 0.55, color: "#7c3aed", sides: 8, dur: dur(600) });
        const cen = m.center || {};
        if (cen.r != null) {
          const cx = px(cen.c), cy = py(cen.r);
          push({ kind: "wave", x: cx, y: cy, r1: geo.cell * 1.5, color: "#4c1d95", dur: dur(520) });
          push({ kind: "ring", x: cx, y: cy, r0: geo.cell * 0.3, r1: geo.cell * 1.3, color: "#a78bfa", width: 3, dur: dur(480) });
          spawn(cx, cy, 22, { color: "#4c1d95", speed: 2.8, life: 520, size: 2.2 });
          for (let i = 0; i < 10; i++) {
            const a = Math.random() * Math.PI * 2;
            spawn(cx, cy, 1, { color: i % 2 ? "#4c1d95" : "#8b5cf6", speed: 2.2, life: 620, size: 2.4, angle: a, spread: 0.6, grav: 0.02 });
          }
        }
        break;
      }
      case "crowPulse": {
        const cells = m.cells || [];
        for (const cell of cells) {
          const rr = cell[0], cc = cell[1];
          const xx = px(cc), yy = py(rr);
          push({ kind: "ring", x: xx, y: yy, r0: 3, r1: geo.cell * 0.45, color: "#7c3aed", width: 2, dur: dur(360), delay: dur(30) });
          spawn(xx, yy, 5, { color: "#4c1d95", speed: 1.8, life: 420, size: 1.8, angle: -Math.PI / 2, spread: 1.2, grav: 0.01 });
        }
        break;
      }
      case "crowEnd": {
        push({ kind: "ring", x, y, r0: geo.cell * 0.9, r1: geo.cell * 0.15, color: "#4c1d95", width: 3, dur: dur(460) });
        spawn(x, y, 18, { color: "#8b5cf6", speed: 1.6, life: 620, size: 2, angle: -Math.PI / 2, spread: 1.6, grav: -0.02 });
        break;
      }
      case "crowGuard": {
        push({ kind: "ring", x, y, r0: geo.cell * 0.5, r1: geo.cell * 0.22, color: "#7c3aed", width: 3, dur: dur(300) });
        push({ kind: "rune", x, y, r: geo.cell * 0.42, color: "#c4b5fd", sides: 8, dur: dur(400) });
        break;
      }
      case "blackflame": {
        const cells = m.cells || [];
        for (const cell of cells) {
          const rr = cell[0], cc = cell[1];
          const xx = px(cc), yy = py(rr);
          if ((m.mode || "rise") === "fade") {
            push({ kind: "ring", x: xx, y: yy, r0: geo.cell * 0.4, r1: 3, color: "#7c3aed", width: 2, dur: dur(380) });
            spawn(xx, yy, 8, { color: "#4c1d95", speed: 1.2, life: 420, size: 1.8, angle: -Math.PI / 2, spread: 1.2, grav: -0.02 });
          } else {
            push({ kind: "ring", x: xx, y: yy, r0: 3, r1: geo.cell * 0.45, color: "#7c3aed", width: 2.5, dur: dur(420) });
            spawn(xx, yy, 12, { color: "#4c1d95", speed: 1.4, life: 620, size: 2.2, angle: -Math.PI / 2, spread: 1.0, grav: -0.03 });
          }
        }
        break;
      }
      case "stun": {
        const sx = tx !== null ? tx : x, sy = ty !== null ? ty : y;
        push({ kind: "rune", x: sx, y: sy, r: geo.cell * 0.4, color: "#fbbf24", sides: 5, dur: dur(700) });
        push({ kind: "ring", x: sx, y: sy, r0: geo.cell * 0.5, r1: geo.cell * 0.18, color: "#fbbf24", width: 2.5, dur: dur(600) });
        push({kind:"text",x:sx,y:sy-geo.cell*.24,text:"✦  ★  ✦",color:"#ffd95c",size:17,dur:750,rise:13});
        push({ kind: "text", x: sx, y: sy - geo.cell * 0.5, text: "眩晕 2 回合", color: "#fbbf24", size: 14, dur: dur(900), rise: 20 });
        break;
      }
      case "passive":
        push({ kind: "ring", x, y, r0: geo.cell * 0.5, r1: geo.cell * 0.3, color: col, width: 3, dur: 520 });
        break;
      default:
        break;
    }
  }

  /* 山丘之王·石柱：升起 / 碎裂（cells: [[r,c],...]） */
  function pillars(cells, mode) {
    if (!opts.enabled || !cells || !cells.length) return;
    for (const cell of cells) {
      const r = cell.r !== undefined ? cell.r : cell[0];
      const c = cell.c !== undefined ? cell.c : cell[1];
      const x = px(c), y = py(r);
      if (mode === "break") {
        spawn(x, y, 16, { color: "#a8a29e", speed: 2.2, life: 520, size: 2.2, grav: 0.12 });
        push({ kind: "ring", x, y, r0: geo.cell * 0.45, r1: geo.cell * 0.12, color: "#78716c", width: 3, dur: dur(360) });
        push({ kind: "crack", x, y, r: geo.cell * 0.42, color: "#78716c", n: 5, dur: dur(420) });
      } else {
        push({ kind: "pillar", x, y, h: geo.cell * 0.9, color: "#a8a29e", dur: dur(420) });
        push({ kind: "ring", x, y: y + geo.cell * 0.22, r0: geo.cell * 0.18, r1: geo.cell * 0.55, color: "#d6d3d1", width: 2.5, dur: dur(380) });
        spawn(x, y + geo.cell * 0.2, 12, { color: "#d6d3d1", speed: 1.4, life: 520, size: 1.8, angle: -Math.PI / 2, spread: 1.4, grav: 0.05 });
      }
    }
  }

  /* 渡鸦·毒雾：生成 / 消散 */
  function mist(cells, mode) {
    if (!opts.enabled || !cells || !cells.length) return;
    for (const cell of cells) {
      const r = cell.r !== undefined ? cell.r : cell[0];
      const c = cell.c !== undefined ? cell.c : cell[1];
      const x = px(c), y = py(r);
      if (mode === "fade") {
        spawn(x, y, 10, { color: "#a78bfa", speed: 0.9, life: 620, size: 3.2, spread: 1.6 });
        push({ kind: "ring", x, y, r0: geo.cell * 0.4, r1: geo.cell * 0.1, color: "#6d28d9", width: 2, dur: dur(500) });
      } else {
        for (let i = 0; i < 3; i++) {
          push({ kind: "ghost", x: x + (Math.random() - 0.5) * geo.cell * 0.4, y: y + (Math.random() - 0.5) * geo.cell * 0.4, r: geo.cell * 0.3, color: i % 2 ? "#7c3aed" : "#4c1d95", dur: dur(700), delay: dur(i * 60) });
        }
        spawn(x, y, 8, { color: "#a78bfa", speed: 0.7, life: 900, size: 3, spread: 1.8 });
      }
    }
  }

  /* 天穹射手·天罚：陨星从天而降 → 3×3 大冲击 → 星辰灼痕 */
  function meteorImpact(o) {
    o = o || {};
    if (!opts.enabled || o.r == null || o.c == null) return;
    const x = px(o.c), y = py(o.r);
    const col = "#fbbf24";
    const cells = Array.isArray(o.cells) && o.cells.length ? o.cells : meteorCellsFallback(o.r, o.c);
    if(motionOK())push({kind:"painted",type:"meteorFall",style:"omen",x:x+geo.cell*1.6,y:y-geo.cell*3.6,x2:x,y2:y,color:col,seed:4,dur:820});
    for (const cell of cells) {
      const rr = cell[0], cc = cell[1];
      push({ kind: "cellbox", x: px(cc), y: py(rr), color: "#fbbf24", dur: dur(560), alpha: 0.3 });
      addMark("impact", rr, cc, "#fbbf24", 9000);
      addMark("burn", rr, cc, "#f59e0b", 10000);
      spawn(px(cc), py(rr), 7, { color: "#fde68a", speed: 2.2, life: 620, size: 2, grav: 0.04 });
    }
    spawn(x, y, 44, { color: "#fde68a", speed: 4.2, life: 820, size: 2.6 });
    spawn(x, y, 24, { color: "#93c5fd", speed: 3.1, life: 760, size: 2.1 });
    push({ kind: "text", x, y: y - geo.cell * 0.8, text: "天罚降临", color: "#fef3c7", size: 18, dur: dur(1100), rise: 26 });
    screenFX({ tier: 3, color: col, r: o.r, c: o.c });
    shake(9);
    hitstop(120);
  }
  function meteorCellsFallback(r, c) {
    const out = [];
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const rr = r + dr, cc = c + dc;
      if (rr >= 0 && rr < 6 && cc >= 0 && cc < 6) out.push([rr, cc]);
    }
    return out;
  }

  /* ---------------- 镜头 / 提示 ---------------- */  function shake(mag) {
    if (!opts.enabled || !opts.shake || opts.reduce) return;
    const amp = Math.min(9, mag || 3);
    if (!wrap) return;
    wrap.style.setProperty("--bfx-shake", amp + "px");
    wrap.classList.remove("bfx-shake");
    // 触发重排以重启动画
    void wrap.offsetWidth;
    wrap.classList.add("bfx-shake");
    clearTimeout(shakeCssTimer);
    shakeCssTimer = setTimeout(() => wrap.classList.remove("bfx-shake"), 220);
    // 画布内也轻微抖动，让粒子跟随
    shakeUntil = now() + 200; shakeAmp = amp * 0.5;
  }

  function flash(color, alpha) {
    if (!opts.enabled || opts.reduce) return;
    push({ kind: "flash", x: 0, y: 0, color: color || "#ffffff", alpha: alpha == null ? 0.16 : alpha, dur: 260 });
  }

  function hitstop(ms) {
    if (!opts.enabled || opts.reduce) return;
    hitStopUntil = Math.max(hitStopUntil, now() + dur(ms || 70));
  }

  /* ---------------- 武器轨迹：剑气 / 火焰 / 雷电 ---------------- */
  function weaponTrail(m) {
    if (!opts.enabled || !m || !m.from || !m.to) return;
    // The weapon renderer already supplies the strike. Avoid a duplicate generic slash.
    if (attackArms[m.heroId]!=null || attackEffects[m.heroId]) return;
    const x0 = px(m.from.c), y0 = py(m.from.r), x1 = px(m.to.c), y1 = py(m.to.r);
    const ang = Math.atan2(y1 - y0, x1 - x0);
    const kind = m.kind || "blade";
    const col = m.color || (kind === "fire" ? "#fb923c" : kind === "lightning" ? "#a78bfa" : "#f8fafc");
    const midX = (x0 + x1) / 2, midY = (y0 + y1) / 2;
    if (kind === "fire") {
      push({ kind: "slash", x: midX, y: midY, angle: ang + Math.PI / 2, len: geo.cell * 1.02, width: 7, color: "#f97316", lines: 2, curve: 10, dur: dur(300) });
      push({ kind: "slash", x: midX, y: midY, angle: ang + Math.PI / 2, len: geo.cell * 0.86, width: 3, color: "#fde047", curve: 6, dur: dur(240), delay: 30 });
      spawn(x1, y1, 20, { color: "#fb923c", speed: 2.8, life: 460, size: 2.2, angle: ang, spread: 1.4, grav: 0.02 });
      spawn(midX, midY, 12, { color: "#f97316", speed: 1.6, life: 520, size: 2.6, angle: -Math.PI / 2, spread: 1.2, grav: -0.02 });
      addMark("burn", m.to.r, m.to.c, "#f97316", 9000);
    } else if (kind === "lightning") {
      push({ kind: "bolt", x: x0, y: y0, x2: x1, y2: y1, color: col, width: 4.5, dur: dur(240), seed: Math.random() * 99 });
      push({ kind: "slash", x: midX, y: midY, angle: ang + Math.PI / 2, len: geo.cell * 0.9, width: 4, color: "#e0f2fe", curve: 7, dur: dur(220), delay: 20 });
      for (let i = 0; i < 3; i++) push({ kind: "bolt", x: midX, y: midY, x2: midX + Math.cos(ang + (i - 1) * 0.5) * geo.cell * 0.4, y2: midY + Math.sin(ang + (i - 1) * 0.5) * geo.cell * 0.4, color: "#a78bfa", width: 1.8, dur: dur(200), delay: dur(20 + i * 30), seed: Math.random() * 99 });
      spawn(x1, y1, 18, { color: "#c4b5fd", speed: 3.2, life: 380, size: 2, angle: ang, spread: 1.1 });
      addMark("thunder", m.to.r, m.to.c, col, 12000);
    } else {
      push({ kind: "slash", x: midX, y: midY, angle: ang + Math.PI / 2, len: geo.cell * 0.98, width: 5.5, color: col, lines: 2, curve: 8, dur: dur(260) });
      push({ kind: "slash", x: midX, y: midY, angle: ang + Math.PI / 2, len: geo.cell * 0.74, width: 2.2, color: "#ffffff", curve: 4, dur: dur(200), delay: 20 });
      spawn(x1, y1, 14, { color: "#f8fafc", speed: 3.4, life: 300, size: 1.8, angle: ang, spread: 1.2 });
      addMark("cut", m.to.r, m.to.c, col, 9000);
    }
  }

  /* ---------------- 全屏电影反馈 ---------------- */
  let screenEl = null, screenFlash = null, screenVignette = null, screenShock = null, screenParts = null;
  let lastScreenFx = 0;
  function ensureScreenFx() {
    if (screenEl && document.body.contains(screenEl)) return;
    screenEl = document.createElement("div");
    screenEl.className = "bfx-screen";
    screenEl.setAttribute("aria-hidden", "true");
    screenEl.innerHTML = '<div class="bfx-screen-flash"></div><div class="bfx-screen-vignette"></div><div class="bfx-screen-shock"></div><div class="bfx-screen-parts"></div>';
    document.body.appendChild(screenEl);
    screenFlash = screenEl.querySelector(".bfx-screen-flash");
    screenVignette = screenEl.querySelector(".bfx-screen-vignette");
    screenShock = screenEl.querySelector(".bfx-screen-shock");
    screenParts = screenEl.querySelector(".bfx-screen-parts");
  }
  function screenFX(o) {
    o = o || {};
    if (!opts.enabled || opts.reduce) return;
    const tier = Math.max(1, Math.min(3, o.tier || 2));
    if (tier < 2) return;
    const t = now();
    if (t - lastScreenFx < 110) return;
    lastScreenFx = t;
    ensureScreenFx();
    const col = o.color || "#c4b5fd";
    const sx = (() => {
      if (!boardEl || o.r == null || o.c == null) return window.innerWidth / 2;
      return boardEl.getBoundingClientRect().left + px(o.c);
    })();
    const sy = (() => {
      if (!boardEl || o.r == null || o.c == null) return window.innerHeight / 2;
      return boardEl.getBoundingClientRect().top + py(o.r);
    })();
    if (opts.flash !== false && screenFlash) {
      screenFlash.style.background = col;
      screenFlash.classList.remove("show");
      void screenFlash.offsetWidth;
      screenFlash.style.setProperty("--fx-alpha", tier >= 3 ? "0.34" : "0.18");
      screenFlash.classList.add("show");
      setTimeout(() => screenFlash.classList.remove("show"), 180);
    }
    if (screenVignette) {
      screenVignette.classList.remove("show");
      void screenVignette.offsetWidth;
      screenVignette.style.setProperty("--fx-color", col);
      screenVignette.classList.add("show");
      setTimeout(() => screenVignette.classList.remove("show"), 460);
    }
    if (screenParts) {
      screenParts.innerHTML = "";
      const n = tier >= 3 ? 22 : 10;
      for (let i = 0; i < n; i++) {
        const p = document.createElement("i");
        const ang = Math.random() * Math.PI * 2;
        const dist = 60 + Math.random() * (tier >= 3 ? 260 : 150);
        p.style.left = sx + "px";
        p.style.top = sy + "px";
        p.style.setProperty("--dx", Math.cos(ang) * dist + "px");
        p.style.setProperty("--dy", Math.sin(ang) * dist + "px");
        p.style.setProperty("--d", (420 + Math.random() * 260) + "ms");
        p.style.setProperty("--sz", (2 + Math.random() * 3) + "px");
        p.style.background = col;
        p.style.boxShadow = "0 0 6px " + col;
        screenParts.appendChild(p);
      }
      setTimeout(() => { if (screenParts) screenParts.innerHTML = ""; }, 780);
    }
    if (wrap && tier >= 3) {
      wrap.classList.remove("bfx-camera-zoom");
      void wrap.offsetWidth;
      wrap.classList.add("bfx-camera-zoom");
      setTimeout(() => wrap.classList.remove("bfx-camera-zoom"), 420);
    }
    shake(tier >= 3 ? 6 : 3);
    hitstop(tier >= 3 ? 90 : 45);
  }

  function banner(hero, skill, stage) {
    if (!bannerEl) return;
    const txt = hero + (skill ? " · " + skill : "") + (stage ? "　" + stage : "");
    bannerEl.querySelector(".bfx-banner-main").textContent = txt;
    bannerEl.classList.remove("show");
    void bannerEl.offsetWidth;
    bannerEl.classList.add("show");
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => bannerEl.classList.remove("show"), 1500);
  }

  /* ---------------- 回合切换演出 ---------------- */
  let turnEl = null, turnTitleEl = null, turnSubEl = null, turnEmblemEl = null, turnTimer = 0;
  function ensureTurnEl() {
    if (turnEl) return;
    turnEl = document.createElement("div");
    turnEl.className = "bfx-turn";
    turnEl.innerHTML =
      '<div class="bfx-turn-scrim"></div>' +
      '<div class="bfx-turn-ring"></div>' +
      '<div class="bfx-turn-emblem">Ⅰ</div>' +
      '<div class="bfx-turn-title"></div>' +
      '<div class="bfx-turn-sub"></div>';
    (wrap || document.body).appendChild(turnEl);
    turnTitleEl = turnEl.querySelector(".bfx-turn-title");
    turnSubEl = turnEl.querySelector(".bfx-turn-sub");
    turnEmblemEl = turnEl.querySelector(".bfx-turn-emblem");
  }

  /* o: { player, extra, title, sub } */
  function turnTransition(o) {
    o = o || {};
    const player = o.player === 2 ? 2 : 1;
    const extra = !!o.extra;
    const c = extra ? "#fbbf24" : (player === 1 ? "#60a5fa" : "#f87171");

    if (opts.enabled && W && H) {
      // 阶段 B：能量带从离开方扫向接任方
      push({ kind: "sweep", x: player === 1 ? W + 60 : -60, y: 0, x2: player === 1 ? -60 : W + 60, y2: 0, color: c, width: 170, dur: dur(620), alpha: 0.5 });
      // 阶段 C：接任方半场亮起
      push({ kind: "sideGlow", side: player, color: c, dur: dur(900), delay: dur(120), alpha: extra ? 0.30 : 0.20 });
      push({ kind: "ring", x: W / 2, y: H / 2, r0: 14, r1: geo.cell * 2.2, color: c, width: 2.6, dur: dur(760), delay: dur(200), alpha: 0.75 });
      spawn(W / 2, H / 2, extra ? 30 : 18, { color: c, speed: extra ? 2.8 : 2.1, life: 620, size: 2.1, delay: 180 });
      if (extra) {
        push({ kind: "ring", x: W / 2, y: H / 2, r0: geo.cell * 0.4, r1: geo.cell * 2.8, color: "#fde68a", width: 3, dur: dur(900), delay: dur(260), alpha: 0.6 });
      }
    }

    // DOM 标题（挡不住棋盘：整体半透明、1.1s 自动淡出）
    ensureTurnEl();
    turnEl.className = "bfx-turn" + (player === 1 ? " p1" : " p2") + (extra ? " extra" : "");
    turnTitleEl.textContent = o.title || ("玩家 " + player + " 的回合");
    turnSubEl.textContent = o.sub || "";
    turnEmblemEl.textContent = extra ? "Ⅱ" : (player === 1 ? "Ⅰ" : "Ⅱ");
    void turnEl.offsetWidth;
    turnEl.classList.add("show");
    clearTimeout(turnTimer);
    turnTimer = setTimeout(() => turnEl.classList.remove("show"), 1150);

    // 音效：收束 → 扫过 → 新回合（分段，不叠成一声巨响）
    if (window.SFX) {
      window.SFX.play("turnSweep", { dir: player === 1 ? -1 : 1 });
      setTimeout(() => { if (window.SFX) window.SFX.play(extra ? "extraTurn" : "turnStart", {}); }, 300);
    }
  }

  /* ---------------- 锦囊卡牌演出 ---------------- */
  const TZ_CAT = {
    assault: { cls: "cat-atk", tag: "攻击强化", line: "本回合伤害 +1" },
    revive: { cls: "cat-life", tag: "复活", line: "复活 · 恢复 3 点生命" },
    march: { cls: "cat-march", tag: "额外回合", line: "获得一个完整额外回合" },
    refresh: { cls: "cat-arcane", tag: "技能重整", line: "技能次数刷新至上限" },
    guard: { cls: "cat-guard", tag: "防御", line: "受到的伤害 -1" },
    heal: { cls: "cat-life", tag: "治疗", line: "恢复 2 点生命" },
  };
  let cardEl = null, cardTimer = 0, cardEnd = 0;
  function ensureCardEl() {
    if (cardEl) return;
    cardEl = document.createElement("div");
    cardEl.className = "bfx-tcard";
    cardEl.innerHTML =
      '<div class="bfx-tcard-trail"></div>' +
      '<div class="bfx-tcard-face">' +
      '<div class="bfx-tcard-sigil"></div>' +
      '<div class="bfx-tcard-name"></div>' +
      '<div class="bfx-tcard-line"></div>' +
      '<div class="bfx-tcard-tag"></div>' +
      '</div>';
    document.body.appendChild(cardEl);
  }

  /* o: { id, name, icon, target:{r,c} } */
  function talismanCast(o) {
    if (!o || !opts.enabled) return false;
    const id = o.id || "";
    const cat = TZ_CAT[id] || { cls: "cat-atk", tag: "锦囊" };
    ensureCardEl();
    clearTimeout(cardTimer);

    const startEl = document.getElementById("talisman-card");
    const sr = startEl ? startEl.getBoundingClientRect() : null;
    const sx = sr ? sr.left + sr.width / 2 : window.innerWidth * 0.15;
    const sy = sr ? sr.top + Math.min(70, sr.height / 2) : window.innerHeight * 0.35;

    let tx = window.innerWidth / 2, ty = window.innerHeight / 2;
    if (canvas) {
      const cr = canvas.getBoundingClientRect();
      if (o.target && o.target.r != null && o.target.c != null) {
        tx = cr.left + px(o.target.c);
        ty = cr.top + py(o.target.r);
      } else {
        tx = cr.left + cr.width / 2;
        ty = cr.top + cr.height * 0.46;
      }
    }

    cardEl.className = "bfx-tcard " + cat.cls + (o.omni ? " omni" : "");
    cardEl.querySelector(".bfx-tcard-sigil").textContent = o.icon || "🎴";
    cardEl.querySelector(".bfx-tcard-name").textContent = o.name || "锦囊";
    cardEl.querySelector(".bfx-tcard-line").textContent = cat.line || "";
    cardEl.querySelector(".bfx-tcard-tag").textContent = cat.tag;
    cardEl.style.left = sx + "px";
    cardEl.style.top = sy + "px";
    cardEl.style.setProperty("--dx", (tx - sx) + "px");
    cardEl.style.setProperty("--dy", (ty - sy) + "px");
    void cardEl.offsetWidth;
    cardEl.classList.add("fly");

    // 到达瞬间：卡牌放大 + 对应锦囊的战场效果
    cardTimer = setTimeout(() => {
      cardEl.classList.add("impact");
      const at = o.target && o.target.r != null ? { r: o.target.r, c: o.target.c } : null;
      const rr = at ? at.r : 2.5, cc = at ? at.c : 2.5;
      talismanEffect(id, rr, cc);
      if (window.SFX && window.SFX.playTalisman) window.SFX.playTalisman(id, {});
      cardTimer = setTimeout(() => {
        cardEl.classList.add("out");
        cardTimer = setTimeout(() => { cardEl.className = "bfx-tcard"; }, 340);
      }, 380);
    }, 460);
    return true;
  }

  /* 锦囊效果展开（战场层） */
  function talismanEffect(id, r, c) {
    if (!opts.enabled) return;
    const x = px(c), y = py(r);
    const big = geo.cell;
    switch (id) {
      case "assault": {
        for (let i = 0; i < 3; i++) push({ kind: "ring", x, y, r0: 8, r1: big * (1.1 + i * 0.55), color: "#f97316", width: 3, dur: dur(600), delay: dur(i * 70), alpha: 0.8 });
        push({ kind: "slash", x, y, angle: -0.62, len: big * 2.2, width: 4, color: "#fbbf24", dur: dur(460) });
        push({ kind: "slash", x, y, angle: 0.72, len: big * 1.9, width: 3, color: "#ef4444", dur: dur(500), delay: dur(60) });
        spawn(x, y, 30, { color: "#fbbf24", speed: 3.2, life: 620, size: 2.2, angle: -Math.PI / 2, spread: 2.6 });
        push({ kind: "text", x, y: y - big * 0.7, text: "伤害 +1", color: "#fbbf24", size: 16, dur: dur(1000), rise: 26 });
        addMark("impact", r, c, "#f97316", 11000);
        break;
      }
      case "revive": {
        revive({ r, c });
        push({ kind: "ring", x, y, r0: big * 0.15, r1: big * 0.9, color: "#fde68a", width: 3, dur: dur(900), delay: dur(120), double: true });
        push({ kind: "beam", x, y: y - big * 1.4, x2: x, y2: y, color: "#fef3c7", width: 12, dur: dur(900) });
        spawn(x, y + big * 0.3, 26, { color: "#fde68a", speed: 1.1, life: 900, size: 2, angle: -Math.PI / 2, spread: 0.8, grav: -0.03 });
        push({ kind: "text", x, y: y - big * 0.75, text: "还魂成功", color: "#fde68a", size: 15, dur: dur(1100), rise: 24 });
        break;
      }
      case "march": {
        // 战鼓震动 + 旗帜冲击波
                  push({ kind: "ring", x, y, r0: 10, r1: big * 3.2, color: "#fbbf24", width: 5, dur: dur(900), alpha: 0.75 });
          push({ kind: "ring", x, y, r0: big * 0.4, r1: big * 2.2, color: "#fde68a", width: 3, dur: dur(800), delay: dur(140) });
          push({ kind: "wave", x, y, r1: big * 2.4, color: "#f59e0b", dur: dur(900) });
          spawn(x, y, 34, { color: "#fbbf24", speed: 3.4, life: 760, size: 2.2 });
          push({ kind: "text", x, y: y - big * 0.8, text: "获得额外回合", color: "#fde68a", size: 16, dur: dur(1200), rise: 26 });
        addMark("impact", Math.max(0, Math.min(5, Math.round(r))), Math.max(0, Math.min(5, Math.round(c))), "#fbbf24", 12000);
        break;
      }
      case "refresh": {
        for (let i = 0; i < 6; i++) {
          const ang = (i / 6) * Math.PI * 2;
          push({ kind: "rune", x: x + Math.cos(ang) * big * 0.55, y: y + Math.sin(ang) * big * 0.45, r: big * 0.16, color: "#a78bfa", sides: 5, dur: dur(700), delay: dur(i * 50) });
        }
        push({ kind: "ring", x, y, r0: big * 0.5, r1: big * 0.18, color: "#c4b5fd", width: 3, dur: dur(700), double: true });
        spawn(x, y, 22, { color: "#c4b5fd", speed: 1.4, life: 760, size: 1.9, angle: -Math.PI / 2, spread: 0.7 });
        push({ kind: "text", x, y: y - big * 0.7, text: "技能已重整", color: "#c4b5fd", size: 15, dur: dur(1100), rise: 24 });
        addMark("space", r, c, "#a78bfa", 10000);
        break;
      }
      case "guard": {
        shieldFx({ r, c, amount: 0 });
        for (let i = 0; i < 3; i++) push({ kind: "ring", x, y, r0: big * 0.2, r1: big * (0.9 + i * 0.35), color: "#93c5fd", width: 3, dur: dur(800), delay: dur(i * 90), alpha: 0.7 });
        push({ kind: "rune", x, y, r: big * 0.62, color: "#bfdbfe", sides: 8, dur: dur(800) });
        push({ kind: "text", x, y: y - big * 0.72, text: "伤害 -1", color: "#93c5fd", size: 15, dur: dur(1100), rise: 24 });
        addMark("frost", r, c, "#93c5fd", 11000);
        break;
      }
      case "heal": {
        heal({ r, c, amount: 0 });
        push({ kind: "ring", x, y, r0: big * 0.55, r1: big * 0.18, color: "#4ade80", width: 3, dur: dur(760), double: true });
        spawn(x, y + big * 0.25, 24, { color: "#86efac", speed: 1.2, life: 820, size: 2, angle: -Math.PI / 2, spread: 0.9, grav: -0.02 });
        push({ kind: "text", x, y: y - big * 0.7, text: "恢复生命", color: "#86efac", size: 15, dur: dur(1000), rise: 24 });
        break;
      }
      default:
        push({ kind: "ring", x, y, r0: 10, r1: big * 1.4, color: "#fbbf24", width: 3, dur: dur(700) });
        break;
    }
  }

  /* ---------------- 胜负结算演出 ---------------- */
  let victoryEl = null, victoryMain = null, victorySub = null, victoryTimer = 0;

  function ensureVictoryEl() {
    if (victoryEl) return;
    victoryEl = document.createElement("div");
    victoryEl.className = "bfx-victory";
    victoryEl.innerHTML =
      '<div class="bfx-victory-scrim"></div>' +
      '<div class="bfx-victory-rays"></div>' +
      '<div class="bfx-victory-main"></div>' +
      '<div class="bfx-victory-sub"></div>';
    (wrap || document.body).appendChild(victoryEl);
    victoryMain = victoryEl.querySelector(".bfx-victory-main");
    victorySub = victoryEl.querySelector(".bfx-victory-sub");
  }

  /* 第二阶段：胜负氛围爆发（胜利方半场金爆 / 失败方压暗） */
  function victoryBurst(o) {
    o = o || {};
    const kind = o.kind || "win";
    const win = kind === "win";
    const draw = kind === "draw";
    const c = draw ? "#94a3b8" : (win ? "#fbbf24" : "#9f1239");
    if (!opts.enabled) return;
    // 整体压暗（短暂、克制）
    push({ kind: "flash", x: 0, y: 0, color: draw ? "#0f172a" : (win ? "#1a1205" : "#0b1020"), alpha: win ? 0.34 : 0.42, dur: dur(760) });
    // 从胜利方半场向外扩散
    const side = o.side === 2 ? 2 : 1;
    const cx = win ? (side === 1 ? W * 0.28 : W * 0.72) : (side === 1 ? W * 0.72 : W * 0.28);
    const cy = H * 0.5;
    for (let i = 0; i < 3; i++) {
      push({ kind: "ring", x: cx, y: cy, r0: 12, r1: geo.cell * (2.4 + i * 1.15), color: c, width: 4 - i, dur: dur(900), delay: dur(i * 120), alpha: win ? 0.85 : 0.55 });
    }
    spawn(cx, cy, win ? 42 : 18, { color: c, speed: win ? 3.4 : 1.6, life: 900, size: win ? 2.3 : 1.8 });
    if (win) {
      // 斜向流光
      for (let i = 0; i < 5; i++) {
        push({ kind: "slash", x: W * (0.12 + Math.random() * 0.76), y: H * (0.18 + Math.random() * 0.64), angle: Math.random() * Math.PI, len: geo.cell * 2.6, width: 2, color: "#fde68a", dur: dur(520), delay: dur(i * 85), alpha: 0.45 });
      }
      push({ kind: "text", x: cx, y: cy - geo.cell * 1.2, text: "VICTORY", color: "#fde68a", size: 20, dur: dur(1100), rise: 18 });
    }
    // 主角专属姿态
    if (o.heroId && o.cell) victoryHeroPose(o.heroId, o.cell, kind);
  }

  /* 每名英雄的胜利/失败姿态（纯程序化，复用既有粒子与光效原语） */
  function victoryHeroPose(heroId, cell, kind) {
    if (!opts.enabled) return;
    const x = px(cell.c), y = py(cell.r);
    const s = geo.cell;
    const win = kind !== "lose";
    if (!win) {
      // 失败方：压暗 + 下沉的灰烬，不伪造角色动作
      push({ kind: "ghost", x, y, r: s * 0.34, color: "#64748b", dur: dur(900) });
      push({ kind: "ring", x, y, r0: s * 0.5, r1: s * 0.12, color: "#64748b", width: 2, dur: dur(800) });
      spawn(x, y - s * 0.2, 14, { color: "#94a3b8", speed: 0.8, life: 900, size: 1.6, angle: Math.PI / 2, spread: 0.9, grav: 0.02 });
      return;
    }
    switch (heroId) {
      case "cang":
        for (let i = 0; i < 3; i++) push({ kind: "ring", x, y, r0: s * 0.2, r1: s * (0.8 + i * 0.35), color: "#38bdf8", width: 2, dur: dur(800), delay: dur(i * 90), alpha: 0.7 });
        push({ kind: "ribbon", x: x - s, y: y + s * 0.2, x2: x + s, y2: y - s * 0.2, color: "#7dd3fc", width: 4, bend: 16, dur: dur(900) });
        push({ kind: "ribbon", x: x - s, y: y - s * 0.2, x2: x + s, y2: y + s * 0.2, color: "#38bdf8", width: 3, bend: -14, dur: dur(950), delay: dur(80) });
        spawn(x, y + s * 0.3, 22, { color: "#7dd3fc", speed: 1.4, life: 900, size: 2, grav: 0.02 });
        break;
      case "asura":
        push({ kind: "swords", x, y, count: 3, r: s * 0.55, color: "#e2e8f0", dur: dur(900) });
        push({ kind: "slash", x, y, angle: -0.7, len: s * 1.5, width: 4, color: "#f8fafc", dur: dur(420) });
        push({ kind: "slash", x, y, angle: 0.8, len: s * 1.4, width: 3, color: "#cbd5e1", dur: dur(460), delay: dur(70) });
        spawn(x, y, 24, { type: "line", color: "#fff7ed", speed: 3.8, life: 500, size: 1.6, angle: -0.7, spread: 1.1 });
        break;
      case "longren":
        push({ kind: "rune", x, y, r: s * 0.55, color: "#fbbf24", sides: 6, dur: dur(900) });
        for (let i = 0; i < 2; i++) push({ kind: "ring", x, y, r0: s * 0.3, r1: s * (1.0 + i * 0.4), color: "#f59e0b", width: 3, dur: dur(850), delay: dur(i * 120), alpha: 0.7 });
        spawn(x, y, 26, { color: "#fbbf24", speed: 1.8, life: 900, size: 2.1, angle: -Math.PI / 2, spread: 1.8, grav: -0.01 });
        break;
      case "thunder":
        push({ kind: "bolt", x, y: y - s * 1.4, x2: x, y2: y, color: "#facc15", width: 5, dur: dur(360) });
        push({ kind: "bolt", x: x - s * 0.8, y: y - s, x2: x, y2: y, color: "#a78bfa", width: 3, dur: dur(420), delay: dur(90) });
        push({ kind: "crack", x, y, r: s * 0.6, color: "#a78bfa", dur: dur(700), n: 7 });
        push({ kind: "ring", x, y, r0: s * 0.4, r1: s * 1.3, color: "#facc15", width: 3, dur: dur(650), delay: dur(120) });
        spawn(x, y, 24, { color: "#fde047", speed: 3, life: 650, size: 2 });
        break;
      case "lone":
        push({ kind: "ring", x, y, r0: s * 0.3, r1: s * 1.6, color: "#facc15", width: 5, dur: dur(780), alpha: 0.8 });
        push({ kind: "wave", x, y, r1: s * 1.5, color: "#eab308", dur: dur(780) });
        push({ kind: "rune", x, y, r: s * 0.5, color: "#fde68a", sides: 4, dur: dur(800) });
        spawn(x, y, 24, { color: "#facc15", speed: 2.4, life: 750, size: 2 });
        break;
      case "guardian":
        push({ kind: "rune", x, y, r: s * 0.62, color: "#fbbf24", sides: 6, dur: dur(900) });
        push({ kind: "ring", x, y, r0: s * 0.2, r1: s * 1.1, color: "#fde68a", width: 3, dur: dur(820), double: true });
        spawn(x, y, 20, { color: "#fde68a", speed: 1.6, life: 800, size: 1.9 });
        break;
      case "knight":
        push({ kind: "rune", x, y, r: s * 0.5, color: "#fde68a", sides: 6, dur: dur(800) });
        push({ kind: "ring", x, y, r0: s * 0.5, r1: s * 0.16, color: "#fde68a", width: 3, dur: dur(700) });
        for (let i = 0; i < 8; i++) {
          const ang = (i / 8) * Math.PI * 2;
          spawn(x + Math.cos(ang) * s * 0.4, y + Math.sin(ang) * s * 0.4, 1, { type: "line", color: "#fff7ed", speed: 2.4, life: 480, size: 1.4, angle: ang, spread: 0.2 });
        }
        break;
      case "cleric":
        push({ kind: "ring", x, y, r0: s * 0.55, r1: s * 0.16, color: "#86efac", width: 2.5, dur: dur(900) });
        push({ kind: "rune", x, y, r: s * 0.45, color: "#fde68a", sides: 4, dur: dur(900) });
        spawn(x, y + s * 0.25, 26, { color: "#bbf7d0", speed: 1.1, life: 950, size: 2, angle: -Math.PI / 2, spread: 0.8, grav: -0.02 });
        break;
      case "assassin":
        push({ kind: "portal", x, y, r: s * 0.3, color: "#22d3ee", dur: dur(500) });
        push({ kind: "slash", x, y, angle: 0.4, len: s * 1.3, width: 3, color: "#67e8f9", dur: dur(360), delay: dur(220) });
        push({ kind: "ghost", x: x - s * 0.4, y, r: s * 0.26, color: "#22d3ee", dur: dur(500), delay: dur(180) });
        spawn(x, y, 18, { color: "#67e8f9", speed: 2.6, life: 600, size: 1.8 });
        break;
      case "vampire":
        push({ kind: "wave", x, y, r1: s * 1.5, color: "#e11d48", dur: dur(800) });
        push({ kind: "ring", x, y, r0: s * 0.2, r1: s * 1.2, color: "#be123c", width: 3, dur: dur(800), double: true });
        spawn(x, y, 26, { color: "#e11d48", speed: 2.2, life: 850, size: 2.1, grav: 0.03 });
        break;
      case "jade":
        for (let i = 0; i < 3; i++) push({ kind: "ring", x, y, r0: s * 0.2, r1: s * (0.8 + i * 0.3), color: i % 2 ? "#a78bfa" : "#fbbf24", width: 2.5, dur: dur(850), delay: dur(i * 100), alpha: 0.8 });
        push({ kind: "rune", x, y, r: s * 0.55, color: "#e9d5ff", sides: 8, dur: dur(900) });
        spawn(x, y, 22, { color: "#fde68a", speed: 1.8, life: 850, size: 2 });
        break;
      case "xiangyu":
        push({ kind: "ring", x, y, r0: s * 0.3, r1: s * 1.8, color: "#f87171", width: 6, dur: dur(800), alpha: 0.85 });
        push({ kind: "wave", x, y, r1: s * 1.7, color: "#dc2626", dur: dur(800) });
        push({ kind: "text", x, y: y - s * 0.8, text: "力拔山兮", color: "#fde68a", size: 14, dur: dur(1000), rise: 20 });
        spawn(x, y, 28, { color: "#fbbf24", speed: 2.8, life: 800, size: 2.3, grav: 0.02 });
        break;
      case "tiandao":
        for (let i = 0; i < 3; i++) push({ kind: "ring", x, y, r0: s * (0.4 + i * 0.3), r1: s * (1.4 + i * 0.4), color: "#c084fc", width: 2.5, dur: dur(900), delay: dur(i * 90), alpha: 0.7 });
        push({ kind: "crack", x, y, r: s * 0.7, color: "#c084fc", dur: dur(700), n: 8 });
        spawn(x, y, 24, { color: "#e9d5ff", speed: 2.2, life: 800, size: 2 });
        break;
      case "huamulan":
        push({ kind: "slash", x, y, angle: -0.55, len: s * 1.6, width: 6, color: "#fde68a", dur: dur(420) });
        push({ kind: "slash", x, y, angle: 0.65, len: s * 1.4, width: 4, color: "#f43f5e", dur: dur(460), delay: dur(60) });
        push({ kind: "ring", x, y, r0: s * 0.3, r1: s * 1.5, color: "#fbbf24", width: 5, dur: dur(760), delay: dur(80) });
        push({ kind: "wave", x, y, r1: s * 1.5, color: "#f43f5e", dur: dur(760), delay: dur(80) });
        spawn(x, y, 26, { color: "#fbbf24", speed: 3, life: 750, size: 2.2 });
        break;
      case "berserker":
        push({ kind: "wave", x, y, r1: s * 1.5, color: "#f97316", dur: dur(760) });
        push({ kind: "ring", x, y, r0: s * 0.3, r1: s * 1.4, color: "#fb923c", width: 4, dur: dur(760) });
        spawn(x, y, 26, { color: "#fdba74", speed: 2.8, life: 750, size: 2.2 });
        break;
      case "mage":
      case "warlock":
        push({ kind: "rune", x, y, r: s * 0.5, color: "#a5f3fc", sides: 6, dur: dur(900) });
        push({ kind: "ring", x, y, r0: s * 0.2, r1: s * 1.2, color: "#67e8f9", width: 2.5, dur: dur(820), double: true });
        spawn(x, y, 22, { color: "#a5f3fc", speed: 1.6, life: 850, size: 1.9 });
        break;
      case "ranger":
        push({ kind: "line", x: x - s, y: y - s, x2: x + s, y2: y + s, color: "#34d399", width: 3, dur: dur(520) });
        push({ kind: "ring", x, y, r0: s * 0.2, r1: s * 0.9, color: "#6ee7b7", width: 2.5, dur: dur(760) });
        spawn(x, y, 18, { color: "#6ee7b7", speed: 2.2, life: 700, size: 1.8 });
        break;
      default:
        push({ kind: "ring", x, y, r0: s * 0.3, r1: s * 1.3, color: "#fbbf24", width: 3, dur: dur(800) });
        push({ kind: "rune", x, y, r: s * 0.45, color: "#fde68a", sides: 6, dur: dur(850) });
        spawn(x, y, 20, { color: "#fde68a", speed: 2, life: 800, size: 2 });
        break;
    }
  }

  /* 第三阶段：胜负标题 */
  function victoryTitle(o) {
    o = o || {};
    const kind = o.kind || "win";
    ensureVictoryEl();
    victoryEl.className = "bfx-victory " + kind;
    victoryMain.textContent = o.title || (kind === "win" ? "胜利！" : kind === "draw" ? "平局" : "失败");
    victorySub.textContent = o.sub || "";
    void victoryEl.offsetWidth;
    victoryEl.classList.add("show");
    clearTimeout(victoryTimer);
    victoryTimer = setTimeout(() => victoryEl.classList.remove("show"), kind === "win" ? 2000 : 1600);
  }
  function victoryHide() {
    clearTimeout(victoryTimer);
    if (victoryEl) victoryEl.classList.remove("show");
  }

  /* ---------------- 初始化 ---------------- */
  function init(o) {
    wrap = (o && o.wrap) || document.querySelector(".board-wrap");
    boardEl = (o && o.board) || document.getElementById("board");
    if (!wrap || !boardEl) return;
    if (!canvas) {
      canvas = document.createElement("canvas");
      canvas.className = "bfx-canvas";
      canvas.setAttribute("aria-hidden", "true");
    }
    if (canvas.parentNode !== wrap) wrap.appendChild(canvas);
    ctx = canvas.getContext("2d");
    if (!bannerEl) {
      bannerEl = document.createElement("div");
      bannerEl.className = "bfx-banner";
      bannerEl.innerHTML = '<span class="bfx-banner-main"></span>';
      wrap.appendChild(bannerEl);
    }
    sync();
    if (!init._bound) {
      init._bound = true;
      window.addEventListener("resize", () => { sync(); });
      window.addEventListener("orientationchange", () => setTimeout(sync, 120));
    }
    kick();
  }

  function setOptions(o) {
    Object.assign(opts, o || {});
    saveOpts();
    if (!opts.enabled) clear();
    kick();
  }

  function clear() {
    for(const id of motionJobs)clearTimeout(id);motionJobs.clear();
    for(const a of motionAnims)a.cancel();motionAnims.clear();lastStrike=null;
    effects.length = 0; particles.length = 0; marks.length = 0;
    if (ctx) ctx.clearRect(0, 0, W, H);
    if (bannerEl) bannerEl.classList.remove("show");
    if (screenEl) {
      if (screenFlash) screenFlash.classList.remove("show");
      if (screenVignette) screenVignette.classList.remove("show");
      if (screenShock) screenShock.classList.remove("show");
      if (screenParts) screenParts.innerHTML = "";
    }
    if (wrap) wrap.classList.remove("bfx-camera-zoom");
    clearTimeout(turnTimer);
    if (turnEl) turnEl.classList.remove("show");
    clearTimeout(cardTimer);
    if (cardEl) cardEl.className = "bfx-tcard";
    victoryHide();
  }

  window.BFX = {
    init, sync, setOptions, clear, banner, attack, hit, shieldAbsorb: shieldAbsorb,
    dodge, immune, death, move, knockback, grab, heal, shield: shieldFx, revive,
    heroMove,
    swordSpawn, cast, drain, mark: addMark, shake, flash, hitstop, heroColor, meteorImpact,
    screenFX, weaponTrail,
    turnTransition, talismanCast, talismanEffect, pillars, mist,
    victoryBurst, victoryTitle, victoryHeroPose, victoryHide,
    setOccupancy(fn) { occupancyFn = fn || null; },
    setTargeting(v) { targeting = !!v; },
    get options() { return Object.assign({}, opts); },
    DEFAULTS,
    /* 测试/调试钩子：手动推进一帧（隐藏标签页里 rAF 会被浏览器暂停） */
    __tick(t) {
      const nowT = t == null ? now() : t;
      step(16.67, nowT);
      draw(nowT);
    },
    __state() { return { effects: effects.length, particles: particles.length, marks: marks.length, geo: Object.assign({}, geo) }; },
  };
})();
