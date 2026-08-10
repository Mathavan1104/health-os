/* ==========================================================================
   BIO-STAGE ENGINE
   A reusable, sequenced 2D scene player. Takes a declarative list of scenes
   — each with a duration, a set of drawable entities, and optional particle
   emitters — and plays them with eased transitions, a scrub bar, and
   play/pause.

   Built as one engine rather than three separate animations because the
   compound-journey cinematic, the interaction simulation, and the 24-hour
   timeline are all the same thing structurally: a timed sequence of labelled
   biological states with things moving between them. Adding a fourth
   sequence later means writing a scene descriptor, not new engine code.

   Entities are plain objects the engine knows how to draw:
     {kind:'node', x, y, r, label, color, glow}
     {kind:'vessel', from:[x,y], to:[x,y], bend, color, flow}   flow 0..1
     {kind:'blob', x, y, r, color, label}                        organ mass
     {kind:'gate', x, y, state:'open'|'blocked', label}          receptor/enzyme
     {kind:'text', x, y, text, size, color, align}
   Coordinates are 0..1 normalised to the canvas, so scenes are resolution
   independent.
   ========================================================================== */

export function createBioStage(canvas, opts) {
  opts = opts || {};
  const reduced = !!opts.reducedMotion;
  const ctx = canvas.getContext('2d');
  let W = 0, H = 0, dpr = 1;
  let scenes = [], idx = 0, sceneT = 0, playing = false, raf = 0, last = 0;
  let particles = [];
  let onSceneChange = opts.onSceneChange || (() => {});

  function setScenes(list) {
    scenes = list || [];
    idx = 0; sceneT = 0; particles = [];
    seedParticles();
    onSceneChange(idx, scenes[idx]);
  }

  function seedParticles() {
    particles = [];
    const sc = scenes[idx]; if (!sc) return;
    for (const e of sc.entities || []) {
      if (e.kind === 'vessel' && e.flow > 0) {
        const n = Math.round(4 + e.flow * 14);
        for (let i = 0; i < n; i++) particles.push({ v: e, t: i / n, speed: 0.16 + e.flow * 0.5, color: e.particleColor || e.color });
      }
    }
  }

  const X = x => x * W, Y = y => y * H;

  /* Colour helper. Scene colours may be hex ('#34d399') or rgba() strings,
     and gradients need a variable-alpha version of whichever it is.
     Appending a hex alpha suffix to an rgba() string produces an invalid
     colour, and canvas addColorStop THROWS on invalid input — which aborts
     the whole frame mid-draw and silently blanks every entity after it.
     This normalises both forms instead. */
  function withAlpha(color, a) {
    const c = color || '#5b6b7d';
    if (c.startsWith('#')) {
      const h = c.slice(1);
      const full = h.length === 3 ? h.split('').map(x => x + x).join('') : h.slice(0, 6);
      const n = parseInt(full, 16);
      return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
    }
    const m = c.match(/rgba?\(([^)]+)\)/);
    if (m) {
      const [r, g, b] = m[1].split(',').map(s => parseFloat(s));
      return `rgba(${r},${g},${b},${a})`;
    }
    return c;
  }

  /* quadratic bend so vessels arc rather than run as straight lines */
  function vesselPoint(e, t) {
    const [x1, y1] = e.from, [x2, y2] = e.to;
    const mx = (x1 + x2) / 2 + (e.bend || 0) * (y2 - y1);
    const my = (y1 + y2) / 2 - (e.bend || 0) * (x2 - x1);
    const u = 1 - t;
    return [u * u * x1 + 2 * u * t * mx + t * t * x2, u * u * y1 + 2 * u * t * my + t * t * y2];
  }

  function drawVessel(e, alpha) {
    const [x1, y1] = e.from, [x2, y2] = e.to;
    const mx = (x1 + x2) / 2 + (e.bend || 0) * (y2 - y1);
    const my = (y1 + y2) / 2 - (e.bend || 0) * (x2 - x1);
    ctx.strokeStyle = e.color || 'rgba(120,160,190,0.35)';
    ctx.globalAlpha = alpha * 0.85;
    ctx.lineWidth = (e.w || 3) * Math.min(W, H) / 460;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(X(x1), Y(y1));
    ctx.quadraticCurveTo(X(mx), Y(my), X(x2), Y(y2)); ctx.stroke();
    ctx.globalAlpha = 1;
  }

  function drawBlob(e, alpha, t) {
    const r = e.r * Math.min(W, H);
    const px = X(e.x), py = Y(e.y);
    const pulse = reduced ? 1 : 1 + Math.sin(t * 2.2 + e.x * 6) * 0.03;
    ctx.globalAlpha = alpha;
    const g = ctx.createRadialGradient(px, py, 0, px, py, r * 1.6 * pulse);
    g.addColorStop(0, withAlpha(e.color, 0.8));
    g.addColorStop(0.6, withAlpha(e.color, 0.33));
    g.addColorStop(1, withAlpha(e.color, 0));
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(px, py, r * 1.6 * pulse, 0, 7); ctx.fill();
    ctx.fillStyle = withAlpha(e.color, 0.93);
    ctx.beginPath(); ctx.arc(px, py, r * pulse, 0, 7); ctx.fill();
    if (e.label) {
      ctx.font = '600 ' + Math.max(10, Math.min(W, H) * 0.030) + 'px system-ui,sans-serif';
      ctx.fillStyle = 'rgba(235,242,248,0.95)'; ctx.textAlign = 'center';
      ctx.fillText(e.label, px, py + r + Math.min(W, H) * 0.048);
    }
    ctx.globalAlpha = 1;
  }

  function drawNode(e, alpha, t) {
    const r = (e.r || 0.018) * Math.min(W, H);
    const px = X(e.x), py = Y(e.y);
    const pulse = reduced ? 1 : 1 + Math.sin(t * 3 + e.y * 9) * (e.glow ? 0.16 : 0.05);
    ctx.globalAlpha = alpha;
    if (e.glow && !reduced) {
      const g = ctx.createRadialGradient(px, py, 0, px, py, r * 4);
      g.addColorStop(0, withAlpha(e.color || '#00e5b0', 0.4));
      g.addColorStop(1, withAlpha(e.color || '#00e5b0', 0));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(px, py, r * 4, 0, 7); ctx.fill();
    }
    ctx.fillStyle = e.color || '#00e5b0';
    ctx.beginPath(); ctx.arc(px, py, r * pulse, 0, 7); ctx.fill();
    if (e.label) {
      ctx.font = '500 ' + Math.max(9, Math.min(W, H) * 0.026) + 'px system-ui,sans-serif';
      ctx.fillStyle = 'rgba(225,235,245,0.9)'; ctx.textAlign = 'center';
      ctx.fillText(e.label, px, py - r - Math.min(W, H) * 0.018);
    }
    ctx.globalAlpha = 1;
  }

  /* A gate is a receptor or enzyme: open (ligand passes / substrate is
     metabolised) or blocked (antagonist or inhibitor occupies it). This is
     the visual primitive the interaction simulation is built from. */
  function drawGate(e, alpha, t) {
    const px = X(e.x), py = Y(e.y);
    const s = (e.r || 0.05) * Math.min(W, H);
    const blocked = e.state === 'blocked';
    ctx.globalAlpha = alpha;
    ctx.lineWidth = Math.max(2, s * 0.16);
    ctx.strokeStyle = blocked ? '#f43f5e' : '#00e5b0';
    if (!reduced) {
      const g = ctx.createRadialGradient(px, py, 0, px, py, s * 2.2);
      g.addColorStop(0, withAlpha(blocked ? '#f43f5e' : '#00e5b0', 0.27));
      g.addColorStop(1, withAlpha(blocked ? '#f43f5e' : '#00e5b0', 0));
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(px, py, s * 2.2, 0, 7); ctx.fill();
    }
    // receptor drawn as a cup/pocket
    ctx.beginPath(); ctx.arc(px, py, s, Math.PI * 0.15, Math.PI * 0.85, true); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(px - s, py); ctx.lineTo(px - s, py + s * 0.6); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(px + s, py); ctx.lineTo(px + s, py + s * 0.6); ctx.stroke();
    if (blocked) {
      // the blocking ligand sitting in the pocket
      ctx.fillStyle = '#f43f5e';
      ctx.beginPath(); ctx.arc(px, py - s * 0.15, s * 0.52, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(255,180,190,0.9)'; ctx.lineWidth = Math.max(1.5, s * 0.1);
      ctx.beginPath();
      ctx.moveTo(px - s * 0.9, py - s * 1.1); ctx.lineTo(px + s * 0.9, py + s * 0.5); ctx.stroke();
    } else if (!reduced) {
      const bob = Math.sin(t * 3) * s * 0.12;
      ctx.fillStyle = '#00e5b0';
      ctx.beginPath(); ctx.arc(px, py - s * 0.15 + bob, s * 0.48, 0, 7); ctx.fill();
    }
    if (e.label) {
      ctx.font = '600 ' + Math.max(9, Math.min(W, H) * 0.026) + 'px system-ui,sans-serif';
      ctx.fillStyle = blocked ? 'rgba(253,164,175,0.95)' : 'rgba(153,246,228,0.95)';
      ctx.textAlign = 'center';
      ctx.fillText(e.label, px, py + s * 2.1);
    }
    ctx.globalAlpha = 1;
  }

  function drawText(e, alpha) {
    ctx.globalAlpha = alpha;
    ctx.font = (e.weight || 500) + ' ' + Math.max(10, Math.min(W, H) * (e.size || 0.030)) + 'px system-ui,sans-serif';
    ctx.fillStyle = e.color || 'rgba(200,215,230,0.85)';
    ctx.textAlign = e.align || 'center';
    for (const [i, line] of String(e.text).split('\n').entries())
      ctx.fillText(line, X(e.x), Y(e.y) + i * Math.min(W, H) * 0.042);
    ctx.globalAlpha = 1;
  }

  function resize() {
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = w * dpr; canvas.height = h * dpr;
    }
    W = w; H = h;
  }

  function draw(t, dt) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const sc = scenes[idx]; if (!sc) return;

    // ease scene in/out so transitions read as deliberate, not a cut
    const dur = sc.dur || 3;
    const inA = Math.min(1, sceneT / 0.45);
    const outA = Math.min(1, Math.max(0, (dur - sceneT) / 0.45));
    const alpha = Math.min(inA, outA);

    for (const e of sc.entities || []) if (e.kind === 'vessel') drawVessel(e, alpha);

    if (!reduced) {
      for (const p of particles) {
        p.t += dt * p.speed; if (p.t > 1) p.t -= 1;
        const [px, py] = vesselPoint(p.v, p.t);
        ctx.globalAlpha = alpha * 0.9;
        ctx.fillStyle = p.color || '#00e5b0';
        ctx.beginPath(); ctx.arc(X(px), Y(py), Math.max(1.6, Math.min(W, H) * 0.006), 0, 7); ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
    /* Per-entity guard: canvas throws on malformed colour/gradient input,
       and an unguarded throw here aborts the rest of the frame — which
       previously blanked every entity drawn after the offending one. One
       bad entity should cost that entity, not the scene. */
    for (const e of sc.entities || []) {
      try {
        if (e.kind === 'blob') drawBlob(e, alpha, t);
        else if (e.kind === 'gate') drawGate(e, alpha, t);
        else if (e.kind === 'node') drawNode(e, alpha, t);
        else if (e.kind === 'text') drawText(e, alpha);
      } catch (err) { /* skip this entity, keep the scene alive */ }
      ctx.globalAlpha = 1;
    }
  }

  function frame(ts) {
    if (!raf && !playing) return;
    raf = requestAnimationFrame(frame);
    resize();
    const dt = last ? Math.min(0.05, (ts - last) / 1000) : 0.016; last = ts;
    if (playing) {
      sceneT += dt;
      const sc = scenes[idx];
      if (sc && sceneT >= (sc.dur || 3)) {
        sceneT = 0;
        idx = (idx + 1) % scenes.length;
        seedParticles();
        onSceneChange(idx, scenes[idx]);
      }
    }
    draw(ts / 1000, dt);
  }

  function play() { if (playing) return; playing = true; last = 0; if (!raf) raf = requestAnimationFrame(frame); }
  function pause() { playing = false; }
  function toggle() { playing ? pause() : play(); }
  function goTo(i) {
    idx = Math.max(0, Math.min(scenes.length - 1, i)); sceneT = 0;
    seedParticles(); onSceneChange(idx, scenes[idx]);
    if (!raf) { raf = requestAnimationFrame(frame); if (!playing) setTimeout(() => { if (!playing) { cancelAnimationFrame(raf); raf = 0; draw(performance.now() / 1000, 0); } }, 60); }
  }
  function next() { goTo((idx + 1) % scenes.length); }
  function prev() { goTo((idx - 1 + scenes.length) % scenes.length); }
  function stop() { playing = false; if (raf) cancelAnimationFrame(raf); raf = 0; }
  function dispose() { stop(); }

  return { setScenes, play, pause, toggle, goTo, next, prev, stop, dispose,
    get index() { return idx; }, get count() { return scenes.length; },
    get isPlaying() { return playing; } };
}
