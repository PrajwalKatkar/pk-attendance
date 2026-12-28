/* PK Attendance — Season Theme Engine (Winter ❄️ · Summer ☀️ · Rainy 🌧️) */
(function () {
  'use strict';

  const STORAGE_KEY = 'pk_season_mode';
  const VALID = ['winter', 'summer', 'rainy', 'off'];
  const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let season = localStorage.getItem(STORAGE_KEY) || (reducedMotion ? 'off' : 'winter');
  if (!VALID.includes(season)) season = 'winter';

  let canvas, ctx;
  let width = 0, height = 0, dpr = 1;
  let rafId = null;

  // Shared pointer state (antigravity vortex / umbrella deflection)
  const mouse = { x: -9999, y: -9999, vx: 0, vy: 0, active: false };
  let lastMouseX = -9999, lastMouseY = -9999;

  // --- WINTER state ---
  let flakes = [], puffs = [], sparkles = [];
  const COL_W = 4, MAX_BANK_H = 68, BASE_SNOW_H = 10;
  let bankCols = 0, bank = new Float32Array(0);

  // --- SUMMER state ---
  let motes = [], sunPhase = 0;

  // --- RAINY state ---
  let drops = [], ripples = [], splashes = [];
  let puddleBaseH = 18;
  let wavePhase = 0;

  function isDark() {
    return document.documentElement.classList.contains('dark');
  }

  function applySeasonAttr(mode) {
    if (mode === 'off') {
      document.documentElement.removeAttribute('data-season');
    } else {
      document.documentElement.setAttribute('data-season', mode);
    }
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const nextCols = Math.max(20, Math.ceil(width / COL_W) + 1);
    if (!bank.length) {
      bank = new Float32Array(nextCols);
      seedSnowDrift(nextCols);
    } else {
      const next = new Float32Array(nextCols);
      for (let i = 0; i < nextCols; i++) {
        const src = Math.min(bank.length - 1, Math.floor((i / nextCols) * bank.length));
        next[i] = bank[src];
      }
      bank = next;
    }
    bankCols = nextCols;
  }

  // ==================== WINTER (Antigravity Snow + Snowdrift) ====================
  function seedSnowDrift(cols) {
    for (let i = 0; i < cols; i++) {
      const t = i / cols;
      bank[i] = BASE_SNOW_H + Math.sin(t * Math.PI * 5) * 4 + Math.cos(t * Math.PI * 11) * 2;
    }
  }

  function createFlake(spread = false) {
    const layer = Math.random();
    let r, vy, driftAmp, alpha;
    if (layer < 0.55) { r = 1.0 + Math.random() * 1.4; vy = 0.42 + Math.random() * 0.52; driftAmp = 0.35 + Math.random() * 0.4; alpha = 0.48 + Math.random() * 0.32; }
    else if (layer < 0.88) { r = 2.0 + Math.random() * 1.8; vy = 0.78 + Math.random() * 0.72; driftAmp = 0.55 + Math.random() * 0.55; alpha = 0.65 + Math.random() * 0.3; }
    else { r = 3.6 + Math.random() * 2.2; vy = 1.05 + Math.random() * 0.65; driftAmp = 0.8 + Math.random() * 0.65; alpha = 0.55 + Math.random() * 0.35; }
    return {
      x: Math.random() * width,
      y: spread ? Math.random() * Math.max(100, height - 80) : -12 - Math.random() * 40,
      r, vy, vx: (Math.random() - 0.5) * 0.3,
      phase: Math.random() * Math.PI * 2,
      phaseSpeed: 0.012 + Math.random() * 0.018,
      driftAmp, alpha, twinkle: Math.random() * Math.PI * 2,
      soft: layer >= 0.88
    };
  }

  function initWinter() {
    const count = Math.max(85, Math.min(200, Math.floor(width / 8.5)));
    flakes = Array.from({ length: count }, () => createFlake(true));
    puffs = [];
    sparkles = Array.from({ length: 24 }, () => ({
      t: Math.random(), phase: Math.random() * Math.PI * 2,
      speed: 0.03 + Math.random() * 0.04, size: 1.5 + Math.random() * 1.8
    }));
    seedSnowDrift(bankCols);
  }

  function depositSnow(x, radius) {
    const col = Math.floor(x / COL_W);
    if (col < 0 || col >= bankCols) return;
    const amount = Math.max(0.28, radius * 0.34);
    const spread = Math.max(2, Math.round(radius + 2));
    for (let d = -spread; d <= spread; d++) {
      const idx = col + d;
      if (idx < 0 || idx >= bankCols) continue;
      const falloff = Math.cos((d / (spread + 1)) * (Math.PI / 2));
      if (bank[idx] < MAX_BANK_H) bank[idx] = Math.min(MAX_BANK_H, bank[idx] + amount * falloff * falloff);
    }
    if (Math.random() < 0.22 && puffs.length < 70) {
      puffs.push({ x, y: height - bank[col], vx: (Math.random() - 0.5) * 1.2, vy: -0.6 - Math.random() * 1.1, r: 1.1 + Math.random() * 1.5, life: 1 });
    }
  }

  function renderWinter() {
    const dark = isDark();
    // Relax snowdrift
    const maxDiff = 1.65;
    for (let i = 1; i < bankCols - 1; i++) {
      const avg = (bank[i - 1] + bank[i + 1]) * 0.5;
      bank[i] += (avg - bank[i]) * 0.08;
      const dl = bank[i] - bank[i - 1];
      if (dl > maxDiff) { const s = (dl - maxDiff) * 0.25; bank[i] -= s; bank[i - 1] += s; }
      else if (dl < -maxDiff) { const s = (-dl - maxDiff) * 0.25; bank[i] += s; bank[i - 1] -= s; }
    }
    // Kick snow puffs on sweep
    if (mouse.active && Math.hypot(mouse.vx, mouse.vy) >= 3) {
      const col = Math.floor(mouse.x / COL_W);
      if (col > 0 && col < bankCols - 1) {
        const sy = height - bank[col];
        if (mouse.y > sy - 24) {
          for (let k = 0; k < 3 && puffs.length < 120; k++) {
            puffs.push({ x: mouse.x + (Math.random() - 0.5) * 18, y: sy - 2, vx: mouse.vx * 0.18 + (Math.random() - 0.5) * 2.2, vy: -1.4 - Math.random() * 2.2, r: 1.5 + Math.random() * 2.1, life: 1 });
          }
          if (bank[col] > 6) bank[col] -= 0.45;
        }
      }
    }

    for (let i = 0; i < flakes.length; i++) {
      const f = flakes[i];
      f.phase += f.phaseSpeed;
      f.twinkle += 0.035;
      f.x += f.vx + Math.sin(f.phase) * f.driftAmp * 0.65;
      f.y += f.vy;

      if (mouse.active) {
        const dx = f.x - mouse.x, dy = f.y - mouse.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 125 && dist > 1) {
          const force = (1 - dist / 125) * 0.85;
          f.vx += (dx / dist) * force * 0.24 + mouse.vx * 0.004 * force;
          f.y -= force * 1.45;
        }
      }
      f.vx *= 0.965;
      if (f.x < -12) f.x = width + 12;
      if (f.x > width + 12) f.x = -12;

      const col = Math.max(0, Math.min(bankCols - 1, Math.floor(f.x / COL_W)));
      if (f.y + f.r >= height - bank[col]) {
        depositSnow(f.x, f.r);
        flakes[i] = createFlake(false);
        continue;
      }

      ctx.save();
      ctx.globalAlpha = f.alpha * (0.78 + 0.22 * Math.sin(f.twinkle));
      if (f.soft) {
        const rg = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, f.r * 2.1);
        rg.addColorStop(0, 'rgba(255,255,255,0.96)');
        rg.addColorStop(0.55, dark ? 'rgba(186,230,253,0.48)' : 'rgba(148,163,184,0.34)');
        rg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = rg;
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r * 2.1, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.fillStyle = '#ffffff';
        ctx.shadowColor = dark ? 'rgba(125,211,252,0.7)' : 'rgba(79,70,229,0.28)';
        ctx.shadowBlur = f.r * 1.8;
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }

    for (let i = puffs.length - 1; i >= 0; i--) {
      const p = puffs[i];
      p.x += p.vx; p.y += p.vy; p.vy += 0.045; p.life -= 0.022;
      if (p.life <= 0) { puffs.splice(i, 1); continue; }
      ctx.save(); ctx.globalAlpha = p.life * 0.85; ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }

    // Back drift layer
    ctx.save();
    ctx.beginPath(); ctx.moveTo(0, height);
    for (let i = 0; i < bankCols; i += 2) {
      ctx.lineTo(i * COL_W, height - (bank[i] + 6 + Math.sin(i * 0.09) * 3.5));
    }
    ctx.lineTo(width, height - bank[bankCols - 1] - 5); ctx.lineTo(width, height); ctx.closePath();
    ctx.fillStyle = dark ? 'rgba(186,230,253,0.24)' : 'rgba(203,213,225,0.55)';
    ctx.fill();
    ctx.restore();

    // Main collected snowbank
    ctx.save();
    ctx.beginPath(); ctx.moveTo(0, height); ctx.lineTo(0, height - bank[0]);
    for (let i = 1; i < bankCols - 1; i++) {
      const xc = (i * COL_W + (i + 1) * COL_W) * 0.5;
      const yc = height - (bank[i] + bank[i + 1]) * 0.5;
      ctx.quadraticCurveTo(i * COL_W, height - bank[i], xc, yc);
    }
    ctx.lineTo(width, height - bank[bankCols - 1]); ctx.lineTo(width, height); ctx.closePath();
    const grad = ctx.createLinearGradient(0, height - MAX_BANK_H, 0, height);
    grad.addColorStop(0, dark ? 'rgba(248,250,252,0.96)' : 'rgba(255,255,255,0.98)');
    grad.addColorStop(0.55, dark ? 'rgba(224,242,254,0.92)' : 'rgba(241,245,249,0.96)');
    grad.addColorStop(1, dark ? 'rgba(186,230,253,0.88)' : 'rgba(219,234,254,0.94)');
    ctx.fillStyle = grad;
    ctx.shadowColor = dark ? 'rgba(125,211,252,0.45)' : 'rgba(99,102,241,0.22)';
    ctx.shadowBlur = 16; ctx.shadowOffsetY = -4; ctx.fill();
    ctx.restore();

    // Glints
    for (const sp of sparkles) {
      sp.phase += sp.speed;
      const g = Math.max(0, Math.sin(sp.phase));
      if (g < 0.35) continue;
      const sx = sp.t * width;
      const col = Math.min(bankCols - 1, Math.floor(sx / COL_W));
      const sy = height - bank[col] + 3 + (sp.t * 17 % Math.max(4, bank[col] * 0.55));
      ctx.save(); ctx.globalAlpha = (g - 0.35) * 1.1; ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(sx, sy, sp.size * g, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    }
  }

  // ==================== SUMMER (Sunbeams + Golden Antigravity Motes + Warm Horizon) ====================
  function createMote(spread = false) {
    return {
      x: Math.random() * width,
      y: spread ? Math.random() * height : height + 10 + Math.random() * 40,
      r: 1.5 + Math.random() * 3.8,
      vy: -(0.35 + Math.random() * 0.85), // rising sunlit antigravity pollen
      vx: (Math.random() - 0.5) * 0.45,
      phase: Math.random() * Math.PI * 2,
      phaseSpeed: 0.014 + Math.random() * 0.02,
      alpha: 0.35 + Math.random() * 0.5,
      hue: Math.random() < 0.6 ? '251, 191, 36' : '251, 146, 60'
    };
  }

  function initSummer() {
    const count = Math.max(60, Math.min(130, Math.floor(width / 12)));
    motes = Array.from({ length: count }, () => createMote(true));
  }

  function renderSummer() {
    sunPhase += 0.012;
    const sunX = width - 90;
    const sunY = 78;

    // Warm radiant sun halo top-right
    ctx.save();
    const pulseR = 230 + Math.sin(sunPhase * 1.4) * 20;
    const sg = ctx.createRadialGradient(sunX, sunY, 12, sunX, sunY, pulseR);
    sg.addColorStop(0, 'rgba(254, 240, 138, 0.52)');
    sg.addColorStop(0.35, 'rgba(251, 191, 36, 0.22)');
    sg.addColorStop(0.7, 'rgba(249, 115, 22, 0.08)');
    sg.addColorStop(1, 'rgba(251, 191, 36, 0)');
    ctx.fillStyle = sg;
    ctx.beginPath(); ctx.arc(sunX, sunY, pulseR, 0, Math.PI * 2); ctx.fill();

    // Soft rotating diagonal sunbeams
    ctx.translate(sunX, sunY);
    for (let b = 0; b < 5; b++) {
      ctx.save();
      const angle = 2.0 + b * 0.26 + Math.sin(sunPhase + b) * 0.05;
      ctx.rotate(angle);
      const rg = ctx.createLinearGradient(0, 0, 560, 0);
      rg.addColorStop(0, 'rgba(254, 243, 199, 0.16)');
      rg.addColorStop(1, 'rgba(254, 243, 199, 0)');
      ctx.fillStyle = rg;
      ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(560, -48); ctx.lineTo(560, 48); ctx.lineTo(0, 10); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    ctx.restore();

    // Rising golden antigravity motes
    for (let i = 0; i < motes.length; i++) {
      const m = motes[i];
      m.phase += m.phaseSpeed;
      m.x += m.vx + Math.sin(m.phase) * 0.6;
      m.y += m.vy;

      if (mouse.active) {
        const dx = m.x - mouse.x, dy = m.y - mouse.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 130 && dist > 1) {
          const force = (1 - dist / 130) * 0.7;
          m.vx += (dx / dist) * force * 0.2;
          m.y += (dy / dist) * force * 0.2;
        }
      }
      m.vx *= 0.97;
      if (m.y < -20 || m.x < -30 || m.x > width + 30) {
        motes[i] = createMote(false);
        continue;
      }

      ctx.save();
      const twinkle = 0.65 + 0.35 * Math.sin(m.phase * 2.1);
      const mg = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.r * 2.4);
      mg.addColorStop(0, `rgba(255, 251, 235, ${m.alpha * twinkle})`);
      mg.addColorStop(0.45, `rgba(${m.hue}, ${m.alpha * 0.75 * twinkle})`);
      mg.addColorStop(1, `rgba(${m.hue}, 0)`);
      ctx.fillStyle = mg;
      ctx.beginPath(); ctx.arc(m.x, m.y, m.r * 2.4, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    // Warm golden sunlit bottom glow / undulating dune
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, height);
    for (let x = 0; x <= width; x += 24) {
      const h = 20 + Math.sin(x * 0.006 + sunPhase * 0.8) * 7 + Math.cos(x * 0.015 - sunPhase * 0.5) * 4;
      ctx.lineTo(x, height - h);
    }
    ctx.lineTo(width, height); ctx.closePath();
    const dg = ctx.createLinearGradient(0, height - 36, 0, height);
    dg.addColorStop(0, 'rgba(253, 224, 71, 0.50)');
    dg.addColorStop(0.55, 'rgba(251, 146, 60, 0.38)');
    dg.addColorStop(1, 'rgba(245, 158, 11, 0.52)');
    ctx.fillStyle = dg;
    ctx.fill();
    ctx.restore();
  }

  // ==================== RAINY (Diagonal Rain + Cursor Umbrella + Bottom Ripples & Puddle) ====================
  function createDrop(spread = false) {
    const layer = Math.random();
    const len = layer < 0.5 ? 10 + Math.random() * 8 : layer < 0.85 ? 18 + Math.random() * 12 : 28 + Math.random() * 14;
    const speed = layer < 0.5 ? 9 + Math.random() * 3 : layer < 0.85 ? 13 + Math.random() * 4 : 18 + Math.random() * 5;
    return {
      x: Math.random() * (width + 180) - 90,
      y: spread ? Math.random() * height : -len - Math.random() * 120,
      len, speed, vx: -speed * 0.16,
      alpha: layer < 0.5 ? 0.24 : layer < 0.85 ? 0.42 : 0.65,
      w: layer < 0.85 ? 1.1 : 1.7
    };
  }

  function initRainy() {
    const count = Math.max(110, Math.min(240, Math.floor(width / 6.2)));
    drops = Array.from({ length: count }, () => createDrop(true));
    ripples = [];
    splashes = [];
  }

  function spawnRipple(x, y) {
    if (ripples.length < 48) {
      ripples.push({ x, y, rx: 2, maxRx: 14 + Math.random() * 16, life: 1 });
    }
    if (Math.random() < 0.55 && splashes.length < 80) {
      for (let k = 0; k < 2; k++) {
        splashes.push({
          x, y,
          vx: (Math.random() - 0.5) * 2.8,
          vy: -(1.8 + Math.random() * 2.4),
          r: 1.0 + Math.random() * 1.1,
          life: 1
        });
      }
    }
  }

  function renderRainy() {
    const dark = isDark();
    wavePhase += 0.04;

    // Raindrops
    for (let i = 0; i < drops.length; i++) {
      const d = drops[i];
      d.x += d.vx;
      d.y += d.speed;

      // Subtle cursor umbrella deflection
      if (mouse.active) {
        const dx = d.x - mouse.x, dy = d.y - mouse.y;
        const dist = Math.hypot(dx, dy);
        if (dist < 72 && dist > 1) {
          spawnRipple(d.x, d.y);
          d.x += (dx / dist) * 14;
          d.y -= 8;
        }
      }

      const puddleSurface = height - (puddleBaseH + Math.sin(d.x * 0.02 + wavePhase) * 2.5);
      if (d.y + d.len >= puddleSurface) {
        spawnRipple(d.x, puddleSurface + Math.random() * 8);
        drops[i] = createDrop(false);
        continue;
      }

      ctx.save();
      ctx.strokeStyle = dark
        ? `rgba(125, 211, 252, ${d.alpha})`
        : `rgba(14, 116, 144, ${d.alpha * 0.85})`;
      ctx.lineWidth = d.w;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(d.x, d.y);
      ctx.lineTo(d.x + d.vx * 1.2, d.y + d.len);
      ctx.stroke();
      ctx.restore();
    }

    // Bottom collected rainwater puddle
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, height);
    for (let x = 0; x <= width; x += 20) {
      const y = height - (puddleBaseH + Math.sin(x * 0.018 + wavePhase) * 2.8 + Math.cos(x * 0.04 - wavePhase * 0.7) * 1.5);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(width, height); ctx.closePath();
    const pg = ctx.createLinearGradient(0, height - 28, 0, height);
    if (dark) {
      pg.addColorStop(0, 'rgba(45, 212, 191, 0.34)');
      pg.addColorStop(0.5, 'rgba(14, 165, 233, 0.38)');
      pg.addColorStop(1, 'rgba(7, 89, 133, 0.62)');
    } else {
      pg.addColorStop(0, 'rgba(56, 189, 248, 0.36)');
      pg.addColorStop(0.5, 'rgba(20, 184, 166, 0.32)');
      pg.addColorStop(1, 'rgba(14, 116, 144, 0.44)');
    }
    ctx.fillStyle = pg;
    ctx.fill();
    ctx.restore();

    // Expanding concentric ripples
    for (let i = ripples.length - 1; i >= 0; i--) {
      const r = ripples[i];
      r.rx += 0.7;
      r.life = 1 - r.rx / r.maxRx;
      if (r.life <= 0) { ripples.splice(i, 1); continue; }
      ctx.save();
      ctx.globalAlpha = r.life * 0.75;
      ctx.strokeStyle = dark ? '#7dd3fc' : '#e0f2fe';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.ellipse(r.x, r.y, r.rx, r.rx * 0.28, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Tiny splash droplets
    for (let i = splashes.length - 1; i >= 0; i--) {
      const s = splashes[i];
      s.x += s.vx; s.y += s.vy; s.vy += 0.22; s.life -= 0.045;
      if (s.life <= 0) { splashes.splice(i, 1); continue; }
      ctx.save();
      ctx.globalAlpha = s.life;
      ctx.fillStyle = dark ? '#bae6fd' : '#38bdf8';
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
  }

  // ==================== LOOP & CONTROLS ====================
  function loop() {
    if (season === 'off') return;
    ctx.clearRect(0, 0, width, height);
    if (season === 'winter') renderWinter();
    else if (season === 'summer') renderSummer();
    else if (season === 'rainy') renderRainy();
    mouse.vx *= 0.82;
    mouse.vy *= 0.82;
    rafId = requestAnimationFrame(loop);
  }

  function setSeason(next, silent = false) {
    if (!VALID.includes(next)) next = 'winter';
    season = next;
    localStorage.setItem(STORAGE_KEY, season);
    applySeasonAttr(season);

    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    if (ctx) ctx.clearRect(0, 0, width, height);

    if (season === 'off') {
      canvas.classList.add('hidden');
    } else {
      canvas.classList.remove('hidden');
      if (season === 'winter') initWinter();
      else if (season === 'summer') initSummer();
      else if (season === 'rainy') initRainy();
      rafId = requestAnimationFrame(loop);
    }

    updatePillUI();
    if (!silent && window.PK && window.PK.toast) {
      const labels = { winter: 'Winter theme active ❄️', summer: 'Summer theme active ☀️', rainy: 'Rainy theme active 🌧️', off: 'Season effects paused' };
      window.PK.toast(labels[season], 'info');
    }
  }

  function updatePillUI() {
    document.querySelectorAll('[data-season-btn]').forEach((btn) => {
      const active = btn.dataset.seasonBtn === season;
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      if (active) {
        btn.classList.add('is-active', 'bg-white', 'text-slate-900');
        btn.classList.remove('text-slate-200', 'hover:bg-white/10');
      } else {
        btn.classList.remove('is-active', 'bg-white', 'text-slate-900');
        btn.classList.add('text-slate-200', 'hover:bg-white/10');
      }
    });
  }

  function createSeasonBar() {
    if (document.getElementById('pk-season-bar')) return;
    const bar = document.createElement('div');
    bar.id = 'pk-season-bar';
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', 'Season theme selector');
    bar.className = 'fixed top-20 right-4 z-[55] inline-flex items-center gap-1 p-1 rounded-full bg-slate-900/80 backdrop-blur-xl border border-white/15 shadow-2xl';
    bar.innerHTML = `
      <button type="button" data-season-btn="winter" class="pk-season-btn" title="Winter Snow Theme"><span>❄️</span><span class="hidden sm:inline">Winter</span></button>
      <button type="button" data-season-btn="summer" class="pk-season-btn" title="Summer Sun Theme"><span>☀️</span><span class="hidden sm:inline">Summer</span></button>
      <button type="button" data-season-btn="rainy" class="pk-season-btn" title="Rainy Monsoon Theme"><span>🌧️</span><span class="hidden sm:inline">Rainy</span></button>
      <button type="button" data-season-btn="off" class="pk-season-btn px-2" title="Turn off season effects" aria-label="Turn off season effects">✕</button>
    `;
    document.body.appendChild(bar);
    bar.querySelectorAll('[data-season-btn]').forEach((btn) => {
      btn.addEventListener('click', () => setSeason(btn.dataset.seasonBtn));
    });
    updatePillUI();
  }

  function init() {
    if (document.getElementById('pk-season-canvas')) return;
    canvas = document.createElement('canvas');
    canvas.id = 'pk-season-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.className = 'fixed inset-0 pointer-events-none z-[45]';
    document.body.appendChild(canvas);
    ctx = canvas.getContext('2d');

    resize();
    createSeasonBar();

    window.addEventListener('resize', resize, { passive: true });
    window.addEventListener('pointermove', (e) => {
      if (lastMouseX > -9000) {
        mouse.vx = e.clientX - lastMouseX;
        mouse.vy = e.clientY - lastMouseY;
      }
      lastMouseX = e.clientX;
      lastMouseY = e.clientY;
      mouse.x = e.clientX;
      mouse.y = e.clientY;
      mouse.active = true;
    }, { passive: true });
    window.addEventListener('pointerleave', () => {
      mouse.active = false;
      lastMouseX = -9999;
      lastMouseY = -9999;
    });

    setSeason(season, true);
  }

  // Apply attribute immediately to prevent theme flash
  applySeasonAttr(season);
  window.PKSeasons = { setSeason, getSeason: () => season };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
