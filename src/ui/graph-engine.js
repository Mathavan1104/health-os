/* ==========================================================================
   LIVING GRAPH ENGINE
   A generic force-directed graph — nodes float, repel, attract, pulse;
   particles travel the edges. Takes a plain {nodes, edges} shape (matching
   what scripts/build-knowledge-db.mjs already derives), so it isn't
   hardcoded to the compound knowledge base — anything shaped like a graph
   can be dropped in.

   Pure canvas 2D, no dependency added: at the corpus's current scale
   (hundreds of nodes) an O(n²) repulsion pass is trivial per frame: for
   Barnes-Hut/quadtree partitioning at 10,000+ nodes, replace
   `applyForces()` — everything else (rendering, interaction, lifecycle)
   is unaffected by that swap.
   ========================================================================== */

const TYPE_COLOR = {
  compound: '#00e5b0', target: '#60a5fa', receptor: '#f472b6', pathway: '#fbbf24',
  neurotransmitter: '#a78bfa', hormone: '#fb923c', organ: '#f43f5e',
  biomarker: '#2dd4bf', disease: '#94a3b8'
};
const EVIDENCE_GLOW = { rct: 1, meta_analysis: .92, systematic_review: .84, clinical_guideline: .76,
  observational: .55, animal_only: .38, cell_only: .3, case_reports: .26, theoretical: .2 };

export function createGraphEngine(canvas, opts) {
  opts = opts || {};
  const reduced = !!opts.reducedMotion;
  const ctx = canvas.getContext('2d');
  let W = 0, H = 0, dpr = Math.min(window.devicePixelRatio || 1, 2);

  let nodes = [], edges = [], byId = new Map();
  let running = false, raf = 0, settled = false, settleFrames = 0;
  let cam = { x: 0, y: 0, scale: 1 };
  let hoverId = null, selectedId = null, dragNode = null, dragged = false;
  let panStart = null;
  /* Once the user pans/zooms/drags, stop auto-framing — refitting under
     someone mid-inspection would yank the view out from under them. */
  let userAdjusted = false;
  const particles = []; // {edge, t, speed}

  /** Loads a new dataset and (re)seeds a physics-ready node list. Positions
   *  seed on a circle so the simulation doesn't start from a degenerate
   *  single point, then force-settles from there. */
  function setData(graph, opts2) {
    opts2 = opts2 || {};
    const degree = new Map();
    for (const e of graph.edges) { degree.set(e.from, (degree.get(e.from) || 0) + 1); degree.set(e.to, (degree.get(e.to) || 0) + 1); }
    nodes = graph.nodes.map((n, i) => {
      const ang = (i / graph.nodes.length) * Math.PI * 2;
      const r = 60 + Math.sqrt(graph.nodes.length) * 14;
      return { ...n, x: Math.cos(ang) * r, y: Math.sin(ang) * r, vx: 0, vy: 0,
        deg: degree.get(n.id) || 0, fx: null, fy: null };
    });
    byId = new Map(nodes.map(n => [n.id, n]));
    edges = graph.edges.map(e => ({ ...e, a: byId.get(e.from), b: byId.get(e.to) })).filter(e => e.a && e.b);
    particles.length = 0;
    if (!reduced) for (let i = 0; i < Math.min(140, edges.length); i++) {
      const e = edges[(i * 7) % edges.length];
      particles.push({ edge: e, t: Math.random(), speed: 0.09 + Math.random() * 0.10 });
    }
    settled = false; settleFrames = 0; userAdjusted = false;
    if (opts2.focusId) focusOn(opts2.focusId, true);
  }

  function neighborsOf(id) {
    const set = new Set();
    for (const e of edges) { if (e.from === id) set.add(e.to); else if (e.to === id) set.add(e.from); }
    return set;
  }

  /* ---- physics ---- */
  function applyForces(dt) {
    const REPEL = 2600, SPRING = 0.02, SPRING_LEN = 70, CENTER = 0.0035, DAMP = 0.86;
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i];
      if (a.fx != null) continue;
      let fx = -a.x * CENTER, fy = -a.y * CENTER;
      for (let j = 0; j < nodes.length; j++) {
        if (i === j) continue;
        const b = nodes[j];
        let dx = a.x - b.x, dy = a.y - b.y;
        let d2 = dx * dx + dy * dy || 0.01;
        if (d2 > 90000) continue; // ignore far-apart pairs — negligible force, real speedup
        const d = Math.sqrt(d2), f = REPEL / d2;
        fx += (dx / d) * f; fy += (dy / d) * f;
      }
      a._fx = fx; a._fy = fy;
    }
    for (const e of edges) {
      const dx = e.b.x - e.a.x, dy = e.b.y - e.a.y;
      const d = Math.sqrt(dx * dx + dy * dy) || 0.01;
      const f = (d - SPRING_LEN) * SPRING;
      const ux = dx / d, uy = dy / d;
      if (e.a.fx == null) { e.a._fx += ux * f; e.a._fy += uy * f; }
      if (e.b.fx == null) { e.b._fx -= ux * f; e.b._fy -= uy * f; }
    }
    let maxV = 0;
    for (const n of nodes) {
      if (n.fx != null) { n.x = n.fx; n.y = n.fy; n.vx = 0; n.vy = 0; continue; }
      n.vx = (n.vx + n._fx * dt) * DAMP; n.vy = (n.vy + n._fy * dt) * DAMP;
      n.x += n.vx * dt; n.y += n.vy * dt;
      maxV = Math.max(maxV, Math.abs(n.vx) + Math.abs(n.vy));
    }
    if (maxV < 0.05) settleFrames++; else settleFrames = 0;
    if (settleFrames > 30 && !settled) {
      settled = true;
      // First time the layout comes to rest, frame it. Without this the
      // graph keeps whatever scale it started at, and a larger corpus
      // simply spills past the canvas edges with labels clipped — which is
      // exactly what happened when the corpus grew from 374 to 584 nodes.
      if (!userAdjusted) fitToView();
    }
  }

  /** Fits every node inside the viewport with padding, accounting for the
   *  legend strip along the top so nodes don't render underneath it. */
  function fitToView() {
    if (!nodes.length || !W || !H) return;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const n of nodes) {
      if (n.x < minX) minX = n.x; if (n.x > maxX) maxX = n.x;
      if (n.y < minY) minY = n.y; if (n.y > maxY) maxY = n.y;
    }
    // padX is generous because labels are drawn CENTRED on their node and
    // extend well past it — fitting to node coordinates alone clips long
    // names like "Cardarine (GW-501516)" at the edges.
    const padX = 120, padTop = 78, padBottom = 46;   // padTop clears the legend
    const gw = Math.max(1, maxX - minX), gh = Math.max(1, maxY - minY);
    const s = Math.min((W - padX * 2) / gw, (H - padTop - padBottom) / gh);
    cam.scale = Math.max(0.12, Math.min(1.6, s));
    cam.x = -(minX + maxX) / 2;
    // bias the centre down slightly so the top padding is respected
    cam.y = -(minY + maxY) / 2 + ((padTop - padBottom) / 2) / cam.scale;
  }

  function focusOn(id, instant) {
    selectedId = id;
    const n = byId.get(id); if (!n) return;
    const target = { x: -n.x, y: -n.y };
    if (instant || reduced) { cam.x = target.x; cam.y = target.y; cam.scale = 1.4; }
    else camFlight = { fromX: cam.x, fromY: cam.y, fromS: cam.scale, toX: target.x, toY: target.y, toS: 1.4, t: 0, dur: 0.7 };
  }
  let camFlight = null;

  /* ---- rendering ---- */
  function resize() {
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = w * dpr; canvas.height = h * dpr;
    }
    W = w; H = h;
  }
  /** Minimum node degree required to earn a standing label. Rises with
   *  corpus size and falls as the user zooms in. */
  function labelMinDeg() {
    const base = nodes.length > 700 ? 8 : nodes.length > 450 ? 6 : nodes.length > 250 ? 4 : 3;
    return Math.max(2, Math.round(base / Math.max(0.5, cam.scale)));
  }
  function worldToScreen(x, y) { return [W / 2 + (x + cam.x) * cam.scale, H / 2 + (y + cam.y) * cam.scale]; }
  function screenToWorld(x, y) { return [(x - W / 2) / cam.scale - cam.x, (y - H / 2) / cam.scale - cam.y]; }

  function draw(t) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const focusSet = selectedId ? neighborsOf(selectedId) : null;

    ctx.lineWidth = 1;
    for (const e of edges) {
      const dim = focusSet && !(e.from === selectedId || e.to === selectedId);
      const [ax, ay] = worldToScreen(e.a.x, e.a.y), [bx, by] = worldToScreen(e.b.x, e.b.y);
      ctx.strokeStyle = dim ? 'rgba(140,160,180,0.05)' : 'rgba(140,170,200,0.16)';
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke();
    }
    if (!reduced) for (const p of particles) {
      p.t = (p.t + p.speed * 0.016) % 1;
      const x = p.edge.a.x + (p.edge.b.x - p.edge.a.x) * p.t, y = p.edge.a.y + (p.edge.b.y - p.edge.a.y) * p.t;
      const [sx, sy] = worldToScreen(x, y);
      ctx.fillStyle = 'rgba(0,229,176,0.55)';
      ctx.beginPath(); ctx.arc(sx, sy, 1.4 * Math.sqrt(cam.scale), 0, 7); ctx.fill();
    }

    for (const n of nodes) {
      const [sx, sy] = worldToScreen(n.x, n.y);
      if (sx < -30 || sx > W + 30 || sy < -30 || sy > H + 30) continue;
      const dim = focusSet && n.id !== selectedId && !focusSet.has(n.id);
      const isHover = n.id === hoverId, isSel = n.id === selectedId;
      const base = 3.4 + Math.min(9, Math.sqrt(n.deg) * 2.1);
      const glow = n.type === 'compound' ? (EVIDENCE_GLOW[n.evidenceLevel] ?? 0.4) : 0.5;
      const pulse = reduced ? 1 : 1 + Math.sin(t * (1.4 + glow * 1.6) + n.x * 0.01) * 0.12 * glow;
      const r = (base * (isSel ? 1.5 : isHover ? 1.25 : 1)) * pulse * Math.sqrt(cam.scale);
      const color = TYPE_COLOR[n.type] || '#8aa0b8';

      if (!dim && !reduced) {
        const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, r * 3.2);
        g.addColorStop(0, color + '55'); g.addColorStop(1, color + '00');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(sx, sy, r * 3.2, 0, 7); ctx.fill();
      }
      ctx.globalAlpha = dim ? 0.18 : 1;
      ctx.fillStyle = color;
      ctx.beginPath(); ctx.arc(sx, sy, r, 0, 7); ctx.fill();
      if (isSel || isHover) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.4; ctx.stroke(); }
      ctx.globalAlpha = 1;

      /* Label budget scales with corpus size: on a large graph only the
         genuinely well-connected hubs get a standing label, otherwise
         hundreds of labels overlap into noise. Zooming in lowers the bar,
         and hover/selection always wins. */
      if ((cam.scale > 0.55 && n.deg >= labelMinDeg()) || isHover || isSel) {
        ctx.font = (isSel ? 600 : 500) + ' ' + Math.max(9, 10.5 * Math.sqrt(cam.scale)) + 'px system-ui,sans-serif';
        ctx.fillStyle = dim ? 'rgba(200,210,220,0.28)' : 'rgba(235,240,245,0.92)';
        ctx.textAlign = 'center';
        ctx.fillText(n.label, sx, sy - r - 6);
      }
    }
  }

  /* ---- interaction ---- */
  const ray = { x: 0, y: 0 };
  function pick(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const [wx, wy] = screenToWorld(clientX - rect.left, clientY - rect.top);
    let best = null, bestD = 14 / cam.scale;
    for (const n of nodes) {
      const d = Math.hypot(n.x - wx, n.y - wy);
      if (d < bestD) { bestD = d; best = n; }
    }
    return { node: best, wx, wy };
  }
  function onDown(e) {
    const { node, wx, wy } = pick(e.clientX, e.clientY);
    dragged = false;
    if (node) { dragNode = node; node.fx = wx; node.fy = wy; userAdjusted = true; }
    else panStart = { x: e.clientX, y: e.clientY, camX: cam.x, camY: cam.y };
  }
  function onMove(e) {
    if (dragNode) {
      dragged = true;
      const rect = canvas.getBoundingClientRect();
      const [wx, wy] = screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
      dragNode.fx = wx; dragNode.fy = wy;
    } else if (panStart) {
      dragged = true; userAdjusted = true;
      cam.x = panStart.camX + (e.clientX - panStart.x) / cam.scale;
      cam.y = panStart.camY + (e.clientY - panStart.y) / cam.scale;
    } else {
      const { node } = pick(e.clientX, e.clientY);
      const id = node ? node.id : null;
      if (id !== hoverId) { hoverId = id; canvas.style.cursor = id ? 'pointer' : 'grab'; if (opts.onHover) opts.onHover(node); }
    }
  }
  function onUp(e) {
    if (dragNode) { if (!dragged) selectNode(dragNode); dragNode.fx = null; dragNode.fy = null; dragNode = null; }
    else if (panStart && !dragged) selectNode(pick(e.clientX, e.clientY).node);
    panStart = null;
  }
  function onWheel(e) {
    e.preventDefault();
    userAdjusted = true;
    const rect = canvas.getBoundingClientRect();
    const before = screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
    cam.scale = Math.min(3.2, Math.max(0.18, cam.scale * (1 - Math.sign(e.deltaY) * 0.1)));
    const after = screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
    cam.x += after[0] - before[0]; cam.y += after[1] - before[1];
  }
  function selectNode(node) {
    selectedId = node ? node.id : null;
    if (opts.onSelect) opts.onSelect(node);
  }

  canvas.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  canvas.addEventListener('wheel', onWheel, { passive: false });

  /* ---- loop ---- */
  let last = 0;
  function frame(ts) {
    if (!running) return;
    raf = requestAnimationFrame(frame);
    resize();
    const dt = last ? Math.min(2, (ts - last) / 16.7) : 1; last = ts;
    if (camFlight) {
      camFlight.t += dt / 60 / camFlight.dur;
      const e = camFlight.t >= 1 ? 1 : 1 - Math.pow(1 - camFlight.t, 3);
      cam.x = camFlight.fromX + (camFlight.toX - camFlight.fromX) * e;
      cam.y = camFlight.fromY + (camFlight.toY - camFlight.fromY) * e;
      cam.scale = camFlight.fromS + (camFlight.toS - camFlight.fromS) * e;
      if (camFlight.t >= 1) camFlight = null;
    }
    if (!settled || dragNode) applyForces(dt);
    draw(ts / 1000);
  }
  function start() { if (running) return; running = true; last = 0; raf = requestAnimationFrame(frame); }
  function stop() { running = false; if (raf) cancelAnimationFrame(raf); raf = 0; }
  function resetView() { selectedId = null; userAdjusted = false; camFlight = null; fitToView(); }
  function dispose() {
    stop();
    canvas.removeEventListener('pointerdown', onDown);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    canvas.removeEventListener('wheel', onWheel);
  }

  return { setData, start, stop, dispose, resetView, focusOn, get selected() { return selectedId; } };
}
