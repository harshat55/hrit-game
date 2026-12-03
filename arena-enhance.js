/* =========================================================================
   ARENA ENHANCE PATCH  –  drop-in upgrade for HRIT BCA 3D Fighting Arena
   Paste this whole file as a NEW <script> block right before </body>.
   (Placed AFTER your main script. It does not edit your code, it hooks it.)
   Adds: camera FOV punch + roll, impact lights, ground shock rings, debris,
   floating damage numbers, big combo counter, ultimate letterbox + speed
   lines, low-HP danger pulse, KO/ULT cinematic zoom, hit flash, falling
   petals, sun glow, stronger audio, film vignette + color grade.
   ========================================================================= */
(() => {
  const BASE_FOV = 40;
  let fovKick = 0, roll = 0, flash = 0, fovCur = BASE_FOV, lastT = performance.now() / 1000;
  let impactLight = null, glow = null, ready = false;
  const rings = [], chunks = [], petals = [], dmgNums = [];
  const combo = [{ dmg: 0, shown: 0 }, { dmg: 0, shown: 0 }];
  let prevHp = [null, null], tracked = [null, null], lines = [];
  const rnd = (a, b) => a + Math.random() * (b - a);

  /* ---------- CSS: vignette + color grade ---------- */
  const css = document.createElement('style');
  css.textContent = `
    #three-canvas{filter:contrast(1.07) saturate(1.16) brightness(1.02)}
    #fx-vignette{position:absolute;inset:0;z-index:3;pointer-events:none;
      background:radial-gradient(ellipse at 50% 45%,transparent 52%,rgba(8,4,14,.55) 100%),
      repeating-linear-gradient(0deg,rgba(255,255,255,.018) 0 1px,transparent 1px 3px)}`;
  document.head.appendChild(css);
  const vig = document.createElement('div'); vig.id = 'fx-vignette';
  document.getElementById('canvas-container').appendChild(vig);

  /* ---------- Audio upgrades ---------- */
  const A = audio, oUlt = A.sfxUltimate.bind(A), oKO = A.sfxKO.bind(A), oHeavy = A.sfxHitHeavy.bind(A);
  A.sfxUltimate = () => { oUlt(); A.tone(55, 28, 1.1, 'sine', 0.5); A.noise(1.0, 0.2, 280, 'lowpass'); };
  A.sfxKO = () => { oKO(); A.noise(1.6, 0.16, 700, 'bandpass'); A.tone(70, 30, 1.0, 'sine', 0.45); };
  A.sfxHitHeavy = () => { oHeavy(); A.tone(48, 26, 0.3, 'sine', 0.5); };

  /* ---------- Scene setup (waits for 3D init) ---------- */
  function setup() {
    if (!G3D.ok) return setTimeout(setup, 200);
    const R = G3D.renderer, sc = G3D.scene;
    R.toneMappingExposure = 1.2;

    impactLight = new THREE.PointLight(0xffd27a, 0, 9, 2);
    sc.add(impactLight);

    glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: G3D.textures.sparkTex, color: 0xffb35a, transparent: true, opacity: 0.55,
      blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    glow.scale.set(26, 26, 1); glow.position.set(-14, 11.5, -37);
    sc.add(glow);

    for (let i = 0; i < 70; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({
        map: G3D.textures.sparkTex, color: i % 3 ? 0xffb8c6 : 0xffe0a0, transparent: true,
        opacity: 0.8, depthWrite: false }));
      const s = rnd(0.07, 0.13); sp.scale.set(s, s * 0.7, 1);
      sp.position.set(rnd(-10, 10), rnd(0.2, 6), rnd(-4, 4));
      sc.add(sp);
      petals.push({ sp, ph: rnd(0, 6.28), fall: rnd(0.25, 0.55) });
    }

    const orig = R.render.bind(R);
    R.render = (s, c) => { frame(c); orig(s, c); };
    ready = true;
  }

  /* ---------- Effects spawners ---------- */
  function groundRing(x, big, hex) {
    const m = new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity: 0.85,
      side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false });
    const r = new THREE.Mesh(new THREE.RingGeometry(0.2, 0.32, 40), m);
    r.rotation.x = -Math.PI / 2; r.position.set(x, 0.04, 0);
    G3D.matchGroup.add(r);
    rings.push({ r, m, life: 0.55, max: 0.55, size: big ? 7 : 3.8 });
  }
  function debris(x, y, n, hex) {
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.06),
        new THREE.MeshStandardMaterial({ color: i % 2 ? 0x6b625a : hex, roughness: 0.8 }));
      m.position.set(x + rnd(-0.2, 0.2), Math.max(0.1, y), rnd(-0.2, 0.2));
      m.castShadow = true;
      G3D.matchGroup.add(m);
      chunks.push({ m, vx: rnd(-3, 3), vy: rnd(2, 6), vz: rnd(-2, 2),
        rx: rnd(-9, 9), ry: rnd(-9, 9), life: rnd(0.6, 1.1) });
    }
  }

  function onHit(victimSlot, dmg, f) {
    const atk = state.fighters[1 - victimSlot], v = f;
    const k = Math.min(1, dmg / 160);
    const cx = (atk.x + v.x) * 0.5 * WORLD_SCALE, cy = 1.0 + (-v.y * WORLD_SCALE);
    const col = k > 0.6 ? 0xff7a2a : 0xffd27a;
    fovKick = Math.max(fovKick, 1.5 + k * 5);
    roll = (Math.random() < 0.5 ? -1 : 1) * (0.012 + k * 0.05);
    flash = Math.max(flash, 0.12 + k * 0.4);
    impactLight.position.set(cx, cy + 0.4, 1.4);
    impactLight.color.setHex(col);
    impactLight.intensity = 6 + k * 14;
    groundRing(cx, k > 0.5, col);
    debris(cx, 0.1, 4 + Math.round(k * 12), col);
    dmgNums.push({ wx: cx + rnd(-0.2, 0.2), wy: cy + 0.55, v: Math.round(dmg), k, life: 1.0 });
    const c = combo[1 - victimSlot]; c.dmg += dmg; c.shown = 1.8;
  }

  /* ---------- Per-frame (runs inside every render) ---------- */
  function frame(cam) {
    const now = performance.now() / 1000, dt = Math.min(0.05, now - lastT); lastT = now;
    const inMatch = state.screen === 'match';

    if (inMatch) {
      state.fighters.forEach((f, i) => {
        if (tracked[i] !== f) { tracked[i] = f; prevHp[i] = f.hp; combo[i].dmg = 0; combo[i].shown = 0; }
        const d = prevHp[i] - f.hp;
        if (d > 0.5) onHit(i, d, f);
        prevHp[i] = f.hp;
        if (f.comboCount === 0 && combo[i].shown <= 0) combo[i].dmg = 0;
      });
      let tf = BASE_FOV;
      if (state.phase === 'ko') tf = 33;
      if (state.ultFlash > 0) tf = 30;
      fovCur += (tf - fovCur) * Math.min(1, dt * 4);
    } else fovCur += (BASE_FOV - fovCur) * Math.min(1, dt * 4);

    fovKick -= fovKick * Math.min(1, dt * 9);
    roll -= roll * Math.min(1, dt * 7);
    flash -= flash * Math.min(1, dt * 8);
    cam.fov = fovCur - fovKick;
    cam.updateProjectionMatrix();
    cam.rotateZ(roll + (inMatch && state.phase === 'ko' ? Math.sin(now * 1.3) * 0.03 : 0));

    impactLight.intensity -= impactLight.intensity * Math.min(1, dt * 9);
    glow.material.opacity = 0.5 + Math.sin(now * 0.8) * 0.08;

    for (const p of petals) {
      p.sp.position.y -= p.fall * dt;
      p.sp.position.x += (Math.sin(now * 0.9 + p.ph) * 0.35 + 0.22) * dt;
      if (p.sp.position.y < 0.05 || p.sp.position.x > 11) { p.sp.position.set(rnd(-11, 8), rnd(4, 7), rnd(-4, 4)); }
    }
    for (let i = rings.length - 1; i >= 0; i--) {
      const o = rings[i]; o.life -= dt; const p = 1 - Math.max(0, o.life / o.max);
      o.r.scale.setScalar(1 + p * o.size); o.m.opacity = (1 - p) * 0.8;
      if (o.life <= 0) { G3D.matchGroup.remove(o.r); rings.splice(i, 1); }
    }
    for (let i = chunks.length - 1; i >= 0; i--) {
      const c = chunks[i]; c.life -= dt; c.vy -= 14 * dt;
      c.m.position.x += c.vx * dt; c.m.position.y += c.vy * dt; c.m.position.z += c.vz * dt;
      c.m.rotation.x += c.rx * dt; c.m.rotation.y += c.ry * dt;
      if (c.m.position.y < 0.04) { c.m.position.y = 0.04; c.vy *= -0.3; c.vx *= 0.6; c.vz *= 0.6; }
      if (c.life <= 0) { G3D.matchGroup.remove(c.m); chunks.splice(i, 1); }
    }
    for (let i = dmgNums.length - 1; i >= 0; i--) {
      dmgNums[i].life -= dt; dmgNums[i].wy += 0.7 * dt;
      if (dmgNums[i].life <= 0) dmgNums.splice(i, 1);
    }
    for (const c of combo) if (c.shown > 0) c.shown -= dt;
  }

  /* ---------- 2D overlay (wraps your HUD) ---------- */
  const origHUD = drawMatchHUD;
  drawMatchHUD = function (ctx) {
    origHUD(ctx);
    if (!ready) return;
    const W = VIRTUAL_W, H = VIRTUAL_H, t = performance.now() / 1000;

    // hit flash
    if (flash > 0.01) { ctx.fillStyle = `rgba(255,244,214,${Math.min(0.5, flash)})`; ctx.fillRect(0, 0, W, H); }

    // low HP danger pulse
    const low = state.fighters.some(f => f.hp / f.maxHp < 0.25 && f.hp > 0);
    if (low && state.phase === 'fight') {
      const a = 0.22 + Math.sin(t * 7) * 0.12;
      const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 0.85);
      g.addColorStop(0, 'rgba(220,38,38,0)'); g.addColorStop(1, `rgba(220,38,38,${a})`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }

    // ultimate: letterbox + speed lines
    if (state.ultFlash > 0) {
      const e = Math.min(1, state.ultFlash * 3), bar = 62 * e;
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, bar); ctx.fillRect(0, H - bar, W, bar);
      ctx.save(); ctx.translate(W / 2, H / 2); ctx.lineWidth = 2;
      for (let i = 0; i < 46; i++) {
        const a = (i / 46) * Math.PI * 2 + Math.sin(t * 40 + i) * 0.03;
        const r0 = 260 + Math.random() * 120, r1 = r0 + 160 + Math.random() * 280;
        ctx.strokeStyle = `rgba(255,236,170,${0.12 + Math.random() * 0.3})`;
        ctx.beginPath(); ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0 * 0.6);
        ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1 * 0.6); ctx.stroke();
      }
      ctx.restore();
    }

    // floating damage numbers
    ctx.textAlign = 'center';
    for (const d of dmgNums) {
      const p = project3DToHUD(d.wx, d.wy, 0), age = 1 - d.life;
      const sc = (1 + d.k * 0.9) * (age < 0.12 ? 0.5 + age * 5 : 1);
      ctx.save(); ctx.globalAlpha = Math.min(1, d.life * 2.2);
      ctx.font = `900 ${Math.round(30 * sc)}px Orbitron, sans-serif`;
      ctx.lineWidth = 6; ctx.strokeStyle = '#000'; ctx.strokeText(d.v, p.x, p.y);
      ctx.fillStyle = d.k > 0.6 ? '#fb923c' : '#fde68a'; ctx.fillText(d.v, p.x, p.y);
      ctx.restore();
    }

    // big combo counters
    combo.forEach((c, i) => {
      const f = state.fighters[i];
      if (!f || f.comboCount < 2 || c.shown <= 0) return;
      const x = i === 0 ? 150 : W - 150, y = 250, pop = 1 + Math.max(0, c.shown - 1.55) * 1.6;
      ctx.save(); ctx.translate(x, y); ctx.scale(pop, pop); ctx.globalAlpha = Math.min(1, c.shown * 2);
      ctx.font = '900 84px Orbitron, sans-serif'; ctx.lineWidth = 8; ctx.strokeStyle = '#000';
      ctx.strokeText(f.comboCount, 0, 0);
      const g = ctx.createLinearGradient(0, -70, 0, 0); g.addColorStop(0, '#fff'); g.addColorStop(1, '#f59e0b');
      ctx.fillStyle = g; ctx.fillText(f.comboCount, 0, 0);
      ctx.font = '900 26px Orbitron, sans-serif'; ctx.fillStyle = '#fde047'; ctx.fillText('HIT COMBO', 0, 34);
      ctx.font = '700 17px Rajdhani, sans-serif'; ctx.fillStyle = '#e2e8f0';
      ctx.fillText(`${Math.round(c.dmg)} DAMAGE`, 0, 58);
      ctx.restore();
    });
  };

  setup();
})();
