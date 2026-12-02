/* Lattice Explorer — UI, rendering and interaction */
(function () {
  'use strict';

  const O = window.Ornament;
  const $ = (id) => document.getElementById(id);

  // ---------------------------------------------------------------------------------
  //  STATE
  // ---------------------------------------------------------------------------------
  const ARRAY_DEFAULTS = { cols: 2, rows: 2, spaceX: 1, spaceY: 1, lock: true };
  const DISPLAY_DEFAULTS = { fill: false, wedge: true, cons: true, points: false, grid: true };

  const state = {
    params: Object.assign({}, O.DEFAULTS),
    view: 'module',
    array: Object.assign({}, ARRAY_DEFAULTS),
    display: Object.assign({}, DISPLAY_DEFAULTS)
  };

  let result = null;        // last build result
  let lastGood = null;      // last successful build (shown faded on error)
  let modulePath = null;    // Path2D of the outline, world units
  let wedgePath = null;
  const cam = { scale: 1, x: 0, y: 0 }; // world point at the canvas centre, px per unit

  const canvas = $('canvas');
  const ctx = canvas.getContext('2d');
  let dpr = window.devicePixelRatio || 1;
  let W = 0, H = 0;

  const SEG_COLORS = {
    A: '#0a84ff', B: '#bf5af2', C: '#30b0c7', D: '#ff9f0a', E: '#34c759',
    F: '#bf5af2', G: '#ff375f', H: '#8e8e93', I: '#5e5ce6'
  };

  // ---------------------------------------------------------------------------------
  //  PARAMETER PANEL
  // ---------------------------------------------------------------------------------
  const fieldEls = {};

  function decimals(step) {
    const s = String(step);
    return s.includes('.') ? s.split('.')[1].length : 0;
  }

  function setRangeFill(r) {
    const min = +r.min, max = +r.max, v = +r.value;
    r.style.setProperty('--p', ((Math.min(Math.max(v, min), max) - min) / (max - min) * 100) + '%');
  }

  function buildPanel() {
    const host = $('paramGroups');
    const groups = [];
    for (const p of O.PARAMS) {
      let g = groups.find((x) => x.name === p.group);
      if (!g) groups.push(g = { name: p.group, items: [] });
      g.items.push(p);
    }
    const collapsed = JSON.parse(localStorage.getItem('lattice.collapsed') || '[]');

    for (const g of groups) {
      const wrap = document.createElement('div');
      wrap.className = 'group' + (collapsed.includes(g.name) ? ' collapsed' : '');
      const title = document.createElement('button');
      title.className = 'group-title';
      title.innerHTML = '<span>' + g.name + '</span><svg class="chev" viewBox="0 0 12 12"><path d="M3 4.5l3 3 3-3"/></svg>';
      title.addEventListener('click', () => {
        wrap.classList.toggle('collapsed');
        const now = [...document.querySelectorAll('.group.collapsed .group-title span')].map((s) => s.textContent);
        localStorage.setItem('lattice.collapsed', JSON.stringify(now));
      });
      const body = document.createElement('div');
      body.className = 'group-body';
      for (const p of g.items) body.appendChild(buildField(p));
      wrap.append(title, body);
      host.appendChild(wrap);
    }
  }

  function unitLabel(p) {
    return { mm: 'mm', ratio: '× Size', deg: '°', x: '× chord', enum: '' }[p.unit] || '';
  }

  function buildField(p) {
    const f = document.createElement('div');
    f.className = 'field';
    const row = document.createElement('div');
    row.className = 'field-row';
    const label = document.createElement('label');
    label.innerHTML = p.label + (unitLabel(p) ? '<span class="unit">' + unitLabel(p) + '</span>' : '');
    label.title = (p.hint ? p.hint + ' · ' : '') + p.key + ' · default ' + O.DEFAULTS[p.key] + ' · double-click to reset';
    label.addEventListener('dblclick', () => { setParam(p.key, O.DEFAULTS[p.key]); commit(); });
    row.appendChild(label);

    const els = { field: f, p };

    if (p.unit === 'enum') {
      const seg = document.createElement('div');
      seg.className = 'segmented small';
      for (const [val, text] of p.options) {
        const b = document.createElement('button');
        b.textContent = text;
        b.dataset.value = val;
        b.addEventListener('click', () => { setParam(p.key, val); commit(); });
        seg.appendChild(b);
      }
      row.appendChild(seg);
      f.appendChild(row);
      els.seg = seg;
    } else {
      if (p.unit === 'ratio') {
        const mm = document.createElement('span');
        mm.className = 'mm';
        row.appendChild(mm);
        els.mm = mm;
      }
      const num = document.createElement('input');
      num.type = 'number';
      num.className = 'num';
      num.step = p.step;
      num.addEventListener('input', () => { if (num.value !== '' && isFinite(+num.value)) setParam(p.key, +num.value, 'num'); });
      num.addEventListener('change', () => { if (num.value === '' || !isFinite(+num.value)) syncField(p.key); commit(); });
      num.addEventListener('keydown', (e) => { if (e.key === 'Enter') num.blur(); });
      row.appendChild(num);

      const range = document.createElement('input');
      range.type = 'range';
      range.min = p.min; range.max = p.max; range.step = p.step;
      range.setAttribute('aria-label', p.label);
      range.addEventListener('input', () => setParam(p.key, +range.value, 'range'));
      range.addEventListener('change', commit);
      f.append(row, range);
      els.num = num; els.range = range;
    }
    if (p.hint) {
      const h = document.createElement('div');
      h.className = 'hint';
      h.textContent = p.hint;
      f.appendChild(h);
    }
    fieldEls[p.key] = els;
    return f;
  }

  function syncField(key, from) {
    const els = fieldEls[key];
    if (!els) return;
    const v = state.params[key];
    const p = els.p;
    els.field.classList.toggle('changed', Math.abs(v - O.DEFAULTS[key]) > 1e-12);
    if (els.seg) {
      for (const b of els.seg.children) b.classList.toggle('active', +b.dataset.value === Math.round(v));
      return;
    }
    if (from !== 'num') els.num.value = (+v).toFixed(decimals(p.step));
    if (from !== 'range') els.range.value = v;
    setRangeFill(els.range);
    if (els.mm) els.mm.textContent = (v * state.params.Size).toFixed(2) + ' mm';
  }

  function syncAllFields() { for (const k in fieldEls) syncField(k); }

  function setParam(key, value, from) {
    state.params[key] = value;
    syncField(key, from);
    if (key === 'Size') for (const k in fieldEls) if (fieldEls[k].mm) syncField(k);
    rebuild();
  }

  // ---------------------------------------------------------------------------------
  //  ARRAY + DISPLAY PANEL
  // ---------------------------------------------------------------------------------
  function bindPair(rangeId, numId, getter, setter) {
    const r = $(rangeId), n = $(numId);
    const apply = (v, from) => { setter(v); syncArray(from === 'num' ? numId : rangeId); scheduleDraw(); };
    r.addEventListener('input', () => apply(+r.value, 'range'));
    r.addEventListener('change', commit);
    n.addEventListener('input', () => { if (n.value !== '' && isFinite(+n.value)) apply(+n.value, 'num'); });
    n.addEventListener('change', () => { syncArray(); commit(); });
    n.addEventListener('keydown', (e) => { if (e.key === 'Enter') n.blur(); });
  }

  const clampInt = (v) => Math.max(1, Math.min(20, Math.round(v) || 1));

  function bindArrayPanel() {
    bindPair('colsRange', 'colsNum', null, (v) => { state.array.cols = clampInt(v); fitView(); });
    bindPair('rowsRange', 'rowsNum', null, (v) => { state.array.rows = clampInt(v); fitView(); });
    bindPair('spaceXRange', 'spaceXNum', null, (v) => {
      v = Math.max(0.05, v);
      state.array.spaceX = v; if (state.array.lock) state.array.spaceY = v;
    });
    bindPair('spaceYRange', 'spaceYNum', null, (v) => {
      v = Math.max(0.05, v);
      state.array.spaceY = v; if (state.array.lock) state.array.spaceX = v;
    });
    $('lockSpacing').addEventListener('change', (e) => {
      state.array.lock = e.target.checked;
      if (state.array.lock) state.array.spaceY = state.array.spaceX;
      syncArray(); scheduleDraw(); commit();
    });

    const opts = { optFill: 'fill', optWedge: 'wedge', optCons: 'cons', optPoints: 'points', optGrid: 'grid' };
    for (const id in opts) {
      $(id).addEventListener('change', (e) => { state.display[opts[id]] = e.target.checked; saveLocal(); scheduleDraw(); });
    }
  }

  function syncArray(skip) {
    const a = state.array;
    const set = (id, v, d) => { if (id !== skip) $(id).value = d === undefined ? v : (+v).toFixed(d); };
    set('colsRange', a.cols); set('colsNum', a.cols);
    set('rowsRange', a.rows); set('rowsNum', a.rows);
    set('spaceXRange', a.spaceX); set('spaceXNum', a.spaceX, 3);
    set('spaceYRange', a.spaceY); set('spaceYNum', a.spaceY, 3);
    ['colsRange', 'rowsRange', 'spaceXRange', 'spaceYRange'].forEach((id) => setRangeFill($(id)));
    $('lockSpacing').checked = a.lock;
    $('arrayCard').classList.toggle('disabled', state.view !== 'array');
    const S = state.params.Size;
    const b = (lastGood || {}).bounds;
    const half = b ? b.maxX : S / 2;
    const wTot = (a.cols - 1) * a.spaceX * S + 2 * half;
    const hTot = (a.rows - 1) * a.spaceY * S + 2 * half;
    $('arraySummary').textContent = a.cols + ' × ' + a.rows + ' = ' + (a.cols * a.rows) + ' modules · ' +
      wTot.toFixed(1) + ' × ' + hTot.toFixed(1) + ' mm';
  }

  function syncDisplay() {
    $('optFill').checked = state.display.fill;
    $('optWedge').checked = state.display.wedge;
    $('optCons').checked = state.display.cons;
    $('optPoints').checked = state.display.points;
    $('optGrid').checked = state.display.grid;
  }

  // ---------------------------------------------------------------------------------
  //  GEOMETRY
  // ---------------------------------------------------------------------------------
  function segsToPath(segs, close) {
    const path = new Path2D();
    const s0 = O.segStart(segs[0]);
    path.moveTo(s0.x, s0.y);
    for (const s of segs) {
      if (s.type === 'line') path.lineTo(s.p1.x, s.p1.y);
      else if (s.type === 'arc') path.arc(s.cx, s.cy, s.r, s.a0, s.a0 + s.sweep, s.sweep < 0);
      else for (const c of O.toCubics(s, 8)) {
        const q = c.pts;
        if (q.length === 4) path.bezierCurveTo(q[1].x, q[1].y, q[2].x, q[2].y, q[3].x, q[3].y);
        else if (q.length === 3) path.quadraticCurveTo(q[1].x, q[1].y, q[2].x, q[2].y);
        else path.lineTo(q[q.length - 1].x, q[q.length - 1].y);
      }
    }
    if (close) path.closePath();
    return path;
  }

  function rebuild() {
    result = O.build(state.params);
    if (result.ok) {
      lastGood = result;
      modulePath = segsToPath(result.outline, true);
      wedgePath = segsToPath(result.wedge, false);
    }
    showMessages();
    syncArray();
    scheduleSave();
    scheduleDraw();
  }

  function showMessages() {
    const host = $('messages');
    host.innerHTML = '';
    const add = (cls, title, text) => {
      const d = document.createElement('div');
      d.className = 'msg ' + cls;
      d.innerHTML = '<b>' + title + '</b><span></span>';
      d.lastChild.textContent = text;
      host.appendChild(d);
    };
    if (!result.ok) add('error', 'Ornament error', result.error + (lastGood ? ' Showing the last valid shape.' : ''));
    else for (const w of result.warnings) add('warn', 'Warning', w);
  }

  // ---------------------------------------------------------------------------------
  //  CAMERA
  // ---------------------------------------------------------------------------------
  function tileCentres() {
    const S = state.params.Size;
    if (state.view === 'module') return [[0, 0]];
    const a = state.array, dx = a.spaceX * S, dy = a.spaceY * S;
    const out = [];
    for (let j = 0; j < a.rows; j++)
      for (let i = 0; i < a.cols; i++)
        out.push([(i - (a.cols - 1) / 2) * dx, ((a.rows - 1) / 2 - j) * dy]);
    return out;
  }

  function contentBounds() {
    const half = lastGood ? lastGood.bounds.maxX : state.params.Size / 2;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of tileCentres()) {
      x0 = Math.min(x0, x - half); x1 = Math.max(x1, x + half);
      y0 = Math.min(y0, y - half); y1 = Math.max(y1, y + half);
    }
    if (state.view === 'module') { const L = 0.56 * state.params.Size; x0 = Math.min(x0, -L); y0 = Math.min(y0, -L); x1 = Math.max(x1, L); y1 = Math.max(y1, L); }
    return { x0, y0, x1, y1 };
  }

  function fitView() {
    if (!W || !H) return;
    const b = contentBounds();
    const pad = 70;
    cam.scale = Math.min((W - 2 * pad) / (b.x1 - b.x0), (H - 2 * pad - 40) / (b.y1 - b.y0));
    cam.x = (b.x0 + b.x1) / 2;
    cam.y = (b.y0 + b.y1) / 2;
    scheduleDraw();
  }

  const toScreen = (x, y) => [W / 2 + (x - cam.x) * cam.scale, H / 2 - (y - cam.y) * cam.scale];
  const toWorld = (sx, sy) => [cam.x + (sx - W / 2) / cam.scale, cam.y - (sy - H / 2) / cam.scale];

  /** Canvas transform for world drawing, with the module centred at (ox, oy). */
  function worldTransform(ox, oy) {
    const [sx, sy] = toScreen(ox, oy);
    ctx.setTransform(dpr * cam.scale, 0, 0, -dpr * cam.scale, dpr * sx, dpr * sy);
  }

  // ---------------------------------------------------------------------------------
  //  DRAW
  // ---------------------------------------------------------------------------------
  let drawPending = false;
  function scheduleDraw() {
    if (drawPending) return;
    drawPending = true;
    requestAnimationFrame(() => { drawPending = false; draw(); });
  }

  function niceStep(target) {
    const p = Math.pow(10, Math.floor(Math.log10(target)));
    for (const m of [1, 2, 5, 10]) if (m * p >= target) return m * p;
    return 10 * p;
  }

  function drawGrid() {
    const step = niceStep(24 / cam.scale);
    const major = step * 5;
    const [x0, y1] = toWorld(0, 0), [x1, y0] = toWorld(W, H);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineWidth = 1;
    const lines = (s, color) => {
      ctx.strokeStyle = color;
      ctx.beginPath();
      for (let x = Math.ceil(x0 / s) * s; x <= x1; x += s) { const X = Math.round(toScreen(x, 0)[0]) + 0.5; ctx.moveTo(X, 0); ctx.lineTo(X, H); }
      for (let y = Math.ceil(y0 / s) * s; y <= y1; y += s) { const Y = Math.round(toScreen(0, y)[1]) + 0.5; ctx.moveTo(0, Y); ctx.lineTo(W, Y); }
      ctx.stroke();
    };
    lines(step, 'rgba(0,0,0,0.035)');
    lines(major, 'rgba(0,0,0,0.06)');
  }

  function draw() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (state.display.grid) drawGrid();

    const g = lastGood;
    if (!g) return;
    const faded = !result.ok;
    const centres = tileCentres();
    const px = 1 / cam.scale;                       // one screen pixel in world units
    const ink = getComputedStyle(document.documentElement).getPropertyValue('--ink').trim() || '#c8102e';

    ctx.save();
    ctx.globalAlpha = faded ? 0.25 : 1;
    const lw = state.view === 'array' ? Math.max(0.8, Math.min(1.5, cam.scale * g.S / 120)) : 1.6;
    for (const [x, y] of centres) {
      worldTransform(x, y);
      if (state.display.fill) {
        ctx.fillStyle = 'rgba(200,16,46,0.10)';
        ctx.fill(modulePath, 'evenodd');
      }
      ctx.lineWidth = lw * px;
      ctx.strokeStyle = ink;
      ctx.lineJoin = 'round';
      ctx.stroke(modulePath);
    }
    ctx.restore();

    // overlays on the module closest to the origin
    let cx = 0, cy = 0, best = Infinity;
    for (const [x, y] of centres) { const d = x * x + y * y; if (d < best - 1e-9) { best = d; cx = x; cy = y; } }
    if (!faded) {
      if (state.display.cons && state.view === 'module') drawConstruction(g, cx, cy, px);
      if (state.display.wedge) drawWedge(g, cx, cy, px);
      if (state.display.points) drawPoints(g, cx, cy);
    }
    updateHud();
  }

  function drawConstruction(g, ox, oy, px) {
    const c = g.construction;
    worldTransform(ox, oy);
    ctx.save();
    ctx.lineWidth = px;
    // axes
    ctx.strokeStyle = 'rgba(0,0,0,0.22)';
    ctx.setLineDash([6 * px, 5 * px]);
    ctx.beginPath();
    for (const [a, b] of c.axes) { ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); }
    ctx.stroke();
    // bounding square
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(0,0,0,0.12)';
    ctx.beginPath();
    c.square.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.stroke();
    // circles
    ctx.setLineDash([3 * px, 3 * px]);
    ctx.strokeStyle = 'rgba(0,113,227,0.38)';
    for (const ci of c.circles) {
      ctx.beginPath(); ctx.arc(ci.c.x, ci.c.y, ci.r, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(0,113,227,0.5)';
      ctx.beginPath(); ctx.arc(ci.c.x, ci.c.y, 2 * px, 0, Math.PI * 2); ctx.fill();
      ctx.setLineDash([3 * px, 3 * px]);
    }
    // blend control polygons
    ctx.setLineDash([]);
    for (const poly of c.polygons) {
      ctx.strokeStyle = 'rgba(191,90,242,0.7)';
      ctx.beginPath();
      poly.pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.stroke();
      ctx.fillStyle = '#fff';
      for (const p of poly.pts) {
        ctx.beginPath(); ctx.arc(p.x, p.y, 2.6 * px, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
    }
    ctx.restore();
  }

  function drawWedge(g, ox, oy, px) {
    worldTransform(ox, oy);
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const labelled = state.view === 'module';
    for (const s of g.wedge) {
      const path = segsToPath([s], false);
      ctx.strokeStyle = labelled ? SEG_COLORS[s.name] : '#0a84ff';
      ctx.lineWidth = 3.2 * px;
      ctx.stroke(path);
    }
    ctx.restore();
    if (!labelled) return;
    // segment letters
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.font = '600 11px ' + getComputedStyle(document.body).fontFamily;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const s of g.wedge) {
      const m = O.segPoint(s, 0.5);
      const a = O.segPoint(s, 0.45), b = O.segPoint(s, 0.55);
      let nx = -(b.y - a.y), ny = b.x - a.x;
      const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
      const [sx, sy] = toScreen(ox + m.x, oy + m.y);
      const lx = sx + nx * 14, ly = sy - ny * 14;
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(lx, ly, 9, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = SEG_COLORS[s.name];
      ctx.fillText(s.name, lx, ly + 0.5);
    }
  }

  function drawPoints(g, ox, oy) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.font = '500 10.5px ' + getComputedStyle(document.body).fontFamily;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (const p of g.points) {
      const [sx, sy] = toScreen(ox + p.x, oy + p.y);
      ctx.fillStyle = '#1d1d1f';
      ctx.beginPath(); ctx.arc(sx, sy, 3, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(29,29,31,0.75)';
      ctx.fillText(String(p.index), sx + 5, sy - 7);
    }
  }

  function updateHud() {
    const n = state.view === 'module' ? 1 : state.array.cols * state.array.rows;
    const g = lastGood;
    const cont = g ? (g.cont === 2 ? 'G2' : 'G1') : '';
    $('hudInfo').textContent = (state.view === 'module' ? 'Module' : state.array.cols + ' × ' + state.array.rows + ' array · ' + n + ' modules') +
      ' · ' + state.params.Size + ' mm · ' + cont;
    $('hudZoom').textContent = Math.round(cam.scale * 100) + '%';
  }

  // ---------------------------------------------------------------------------------
  //  CANVAS INTERACTION: pan, zoom, coordinates
  // ---------------------------------------------------------------------------------
  function resize() {
    const r = canvas.getBoundingClientRect();
    dpr = window.devicePixelRatio || 1;
    const first = !W;
    W = r.width; H = r.height;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    if (first) fitView(); else scheduleDraw();
  }

  function bindCanvas() {
    let drag = null;
    canvas.addEventListener('pointerdown', (e) => {
      drag = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y };
      canvas.setPointerCapture(e.pointerId);
      canvas.classList.add('dragging');
    });
    canvas.addEventListener('pointermove', (e) => {
      const r = canvas.getBoundingClientRect();
      const [wx, wy] = toWorld(e.clientX - r.left, e.clientY - r.top);
      $('hudCursor').textContent = 'x ' + wx.toFixed(1) + '  y ' + wy.toFixed(1);
      if (!drag) return;
      cam.x = drag.cx - (e.clientX - drag.x) / cam.scale;
      cam.y = drag.cy + (e.clientY - drag.y) / cam.scale;
      scheduleDraw();
    });
    const end = () => { drag = null; canvas.classList.remove('dragging'); };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('dblclick', fitView);
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      const r = canvas.getBoundingClientRect();
      const sx = e.clientX - r.left, sy = e.clientY - r.top;
      const [wx, wy] = toWorld(sx, sy);
      const k = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015));
      cam.scale = Math.max(0.01, Math.min(500, cam.scale * k));
      cam.x = wx - (sx - W / 2) / cam.scale;
      cam.y = wy + (sy - H / 2) / cam.scale;
      scheduleDraw();
    }, { passive: false });
    new ResizeObserver(resize).observe(canvas);
  }

  // ---------------------------------------------------------------------------------
  //  VIEW SWITCH
  // ---------------------------------------------------------------------------------
  function setView(v) {
    state.view = v;
    for (const b of $('viewSwitch').children) b.classList.toggle('active', b.dataset.view === v);
    syncArray();
    fitView();
    scheduleSave();
  }

  // ---------------------------------------------------------------------------------
  //  HISTORY (undo / redo)
  // ---------------------------------------------------------------------------------
  const history = [];
  let hIndex = -1;
  const snapshot = () => JSON.stringify({ params: state.params, array: state.array });

  function commit() {
    const s = snapshot();
    if (history[hIndex] === s) return;
    history.splice(hIndex + 1);
    history.push(s);
    if (history.length > 200) history.shift();
    hIndex = history.length - 1;
    syncUndo();
  }

  function restore(s) {
    const o = JSON.parse(s);
    state.params = Object.assign({}, O.DEFAULTS, o.params);
    state.array = Object.assign({}, ARRAY_DEFAULTS, o.array);
    syncAllFields();
    rebuild();
  }

  function undo() { if (hIndex > 0) { hIndex--; restore(history[hIndex]); syncUndo(); } }
  function redo() { if (hIndex < history.length - 1) { hIndex++; restore(history[hIndex]); syncUndo(); } }
  function syncUndo() {
    $('undoBtn').disabled = hIndex <= 0;
    $('redoBtn').disabled = hIndex >= history.length - 1;
  }

  // ---------------------------------------------------------------------------------
  //  PERSISTENCE: URL hash (shareable) + localStorage
  // ---------------------------------------------------------------------------------
  function encodeHash() {
    const parts = [];
    for (const k in O.DEFAULTS) if (Math.abs(state.params[k] - O.DEFAULTS[k]) > 1e-12) parts.push(k + '=' + +(+state.params[k]).toFixed(6));
    parts.push('view=' + state.view);
    const a = state.array;
    parts.push('cols=' + a.cols, 'rows=' + a.rows, 'sx=' + a.spaceX, 'sy=' + a.spaceY);
    if (!a.lock) parts.push('lock=0');
    return parts.join('&');
  }

  function decodeHash(h) {
    const q = new URLSearchParams(h.replace(/^#/, ''));
    if (![...q.keys()].length) return false;
    for (const k in O.DEFAULTS) if (q.has(k) && isFinite(+q.get(k))) state.params[k] = +q.get(k);
    if (q.get('view') === 'array' || q.get('view') === 'module') state.view = q.get('view');
    if (q.has('cols')) state.array.cols = clampInt(+q.get('cols'));
    if (q.has('rows')) state.array.rows = clampInt(+q.get('rows'));
    if (q.has('sx') && +q.get('sx') > 0) state.array.spaceX = +q.get('sx');
    if (q.has('sy') && +q.get('sy') > 0) state.array.spaceY = +q.get('sy');
    if (q.get('lock') === '0') state.array.lock = false;
    return true;
  }

  let saveTimer = 0;
  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveLocal, 250);
  }
  function saveLocal() {
    const h = encodeHash();
    try { window.history.replaceState(null, '', '#' + h); } catch (e) { /* file:// in some browsers */ }
    try { localStorage.setItem('lattice.state', h); localStorage.setItem('lattice.display', JSON.stringify(state.display)); } catch (e) { /* private mode */ }
  }

  function loadInitial() {
    if (!decodeHash(location.hash)) {
      const s = localStorage.getItem('lattice.state');
      if (s) decodeHash(s);
    }
    try { Object.assign(state.display, JSON.parse(localStorage.getItem('lattice.display') || '{}')); } catch (e) { /* ignore */ }
  }

  // ---------------------------------------------------------------------------------
  //  VARIATION
  // ---------------------------------------------------------------------------------
  function variation() {
    const base = Object.assign({}, state.params);
    for (let attempt = 0; attempt < 60; attempt++) {
      const trial = Object.assign({}, base);
      for (const p of O.PARAMS) {
        if (p.key === 'Size' || p.unit === 'enum') continue;
        const span = (p.max - p.min) * 0.05;
        const g = (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;   // soft bell curve
        let v = base[p.key] + g * span;
        v = Math.max(p.min, Math.min(p.max, v));
        trial[p.key] = +v.toFixed(decimals(p.step));
      }
      const r = O.build(trial);
      if (r.ok && !r.warnings.length) {
        state.params = trial;
        syncAllFields();
        rebuild();
        commit();
        toast('New variation');
        return;
      }
    }
    toast('No clean variation found nearby — try again');
  }

  // ---------------------------------------------------------------------------------
  //  RANDOM: every input over its full slider range, except Size
  // ---------------------------------------------------------------------------------
  function randomize(quiet) {
    let fallback = null;
    for (let attempt = 0; attempt < 4000; attempt++) {
      const trial = { Size: state.params.Size };
      for (const p of O.PARAMS) {
        if (p.key === 'Size') continue;
        if (p.unit === 'enum') { trial[p.key] = p.options[Math.floor(Math.random() * p.options.length)][0]; continue; }
        const v = p.min + Math.random() * (p.max - p.min);
        trial[p.key] = +v.toFixed(decimals(p.step));
      }
      const r = O.build(trial);
      if (!r.ok) continue;
      if (!r.warnings.length) { applyRandom(trial, quiet ? 0 : attempt + 1); return; }
      if (!fallback) fallback = trial;
    }
    if (fallback) { applyRandom(fallback, 0); if (!quiet) toast('Random result overlaps its neighbours, try again'); }
    else if (!quiet) toast('No valid random shape found, try again');
  }

  function applyRandom(params, tries) {
    state.params = Object.assign({}, O.DEFAULTS, params);
    syncAllFields();
    rebuild();
    commit();
    if (tries) toast('Random shape · ' + (tries === 1 ? 'first try' : tries + ' tries'));
  }

  // ---------------------------------------------------------------------------------
  //  PLAY: keep randomising until pressed again
  // ---------------------------------------------------------------------------------
  let playTimer = 0;
  let playCount = 0;
  const playDelay = () => Math.round(+$('playSpeed').value * 1000);

  function setPlaying(on) {
    const btn = $('playBtn');
    clearTimeout(playTimer);
    playTimer = 0;
    btn.classList.toggle('playing', on);
    btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    btn.querySelector('span').textContent = on ? 'Stop' : 'Play';
    if (on) {
      playCount = 0;
      const step = () => {
        randomize(true);
        playCount++;
        playTimer = setTimeout(step, playDelay());
      };
      step();
    } else if (playCount) {
      toast(playCount + (playCount === 1 ? ' shape' : ' shapes') + ' · ⌘Z steps back through them');
    }
  }
  const togglePlay = () => setPlaying(!playTimer);

  // ---------------------------------------------------------------------------------
  //  EXPORT / IMPORT
  // ---------------------------------------------------------------------------------
  function download(name, blob) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  function stamp() {
    const d = new Date();
    const z = (n) => String(n).padStart(2, '0');
    return d.getFullYear() + z(d.getMonth() + 1) + z(d.getDate()) + '-' + z(d.getHours()) + z(d.getMinutes());
  }

  function exportSvg() {
    if (!result || !result.ok) { toast('Fix the error before exporting'); return; }
    const centres = tileCentres();
    const half = result.bounds.maxX;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const [x, y] of centres) { x0 = Math.min(x0, x - half); x1 = Math.max(x1, x + half); y0 = Math.min(y0, y - half); y1 = Math.max(y1, y + half); }
    const m = state.params.Size * 0.05;
    x0 -= m; y0 -= m; x1 += m; y1 += m;
    const w = x1 - x0, h = y1 - y0;
    const paths = centres.map(([x, y]) => '    <path d="' + O.pathData(result.outline, x, y) + '"/>').join('\n');
    const meta = JSON.stringify({ params: state.params, array: state.view === 'array' ? state.array : null });
    const svg = '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<!-- Lattice Explorer · 8-fold ornament · units: mm · ' + meta.replace(/--/g, '- -') + ' -->\n' +
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + w.toFixed(3) + 'mm" height="' + h.toFixed(3) + 'mm" viewBox="' +
      x0.toFixed(4) + ' ' + (-y1).toFixed(4) + ' ' + w.toFixed(4) + ' ' + h.toFixed(4) + '">\n' +
      '  <g id="outline" fill="none" stroke="#c8102e" stroke-width="' + (state.params.Size / 400).toFixed(3) + '">\n' + paths + '\n  </g>\n</svg>\n';
    const name = state.view === 'array' ? 'ornament-' + state.array.cols + 'x' + state.array.rows : 'ornament-module';
    download(name + '-' + stamp() + '.svg', new Blob([svg], { type: 'image/svg+xml' }));
    toast('SVG exported');
  }

  function exportPng() {
    canvas.toBlob((blob) => download('ornament-' + state.view + '-' + stamp() + '.png', blob), 'image/png');
  }

  function exportJson() {
    const data = { app: 'Lattice Explorer', version: 1, params: state.params, array: state.array };
    download('ornament-preset-' + stamp() + '.json', new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  }

  function importJson(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(reader.result);
        const params = data.params || data;
        for (const k in O.DEFAULTS) if (k in params && isFinite(+params[k])) state.params[k] = +params[k];
        if (data.array) state.array = Object.assign({}, ARRAY_DEFAULTS, data.array, { cols: clampInt(data.array.cols), rows: clampInt(data.array.rows) });
        syncAllFields();
        rebuild();
        commit();
        fitView();
        toast('Preset loaded');
      } catch (e) {
        toast('That file is not a valid preset');
      }
    };
    reader.readAsText(file);
  }

  async function copyText(text, msg) {
    try { await navigator.clipboard.writeText(text); toast(msg); }
    catch (e) {
      const ta = document.createElement('textarea');
      ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); toast(msg); } catch (e2) { toast('Copy failed'); }
      ta.remove();
    }
  }

  function copyGh() {
    const lines = O.PARAMS.map((p) => p.key + '\t' + state.params[p.key]);
    copyText(lines.join('\n'), 'Values copied — one input per line');
  }

  // ---------------------------------------------------------------------------------
  //  TOAST
  // ---------------------------------------------------------------------------------
  let toastTimer = 0;
  function toast(text) {
    const t = $('toast');
    t.textContent = text;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 1800);
  }

  // ---------------------------------------------------------------------------------
  //  KEYBOARD
  // ---------------------------------------------------------------------------------
  function bindKeys() {
    window.addEventListener('keydown', (e) => {
      const typing = e.target.matches('input[type=number], input[type=text], textarea');
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'z') {
        if (typing) return;
        e.preventDefault();
        e.shiftKey ? redo() : undo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'y') { if (!typing) { e.preventDefault(); redo(); } return; }
      if (typing || mod || e.altKey) return;
      if (e.key === 'f' || e.key === 'F') fitView();
      else if (e.key === '1') setView('module');
      else if (e.key === '2') setView('array');
      else if (e.key === 'R' && e.shiftKey) randomize();
      else if (e.key === ' ' && !e.target.matches('button')) { e.preventDefault(); togglePlay(); }
      else if (e.key === 'Escape' && playTimer) setPlaying(false);
      else if (e.key === 'r') variation();
    });
  }

  // ---------------------------------------------------------------------------------
  //  INIT
  // ---------------------------------------------------------------------------------
  function init() {
    loadInitial();
    buildPanel();
    bindArrayPanel();
    syncAllFields();
    syncDisplay();
    for (const b of $('viewSwitch').children) {
      b.addEventListener('click', () => setView(b.dataset.view));
      b.classList.toggle('active', b.dataset.view === state.view);
    }
    $('undoBtn').addEventListener('click', undo);
    $('redoBtn').addEventListener('click', redo);
    $('fitBtn').addEventListener('click', fitView);
    $('variantBtn').addEventListener('click', variation);
    $('randomBtn').addEventListener('click', () => randomize());
    $('playBtn').addEventListener('click', togglePlay);
    $('playSpeed').addEventListener('input', () => {
      $('playSpeedOut').textContent = (+$('playSpeed').value).toFixed(1) + ' s';
      setRangeFill($('playSpeed'));
    });
    setRangeFill($('playSpeed'));
    $('resetAllBtn').addEventListener('click', () => {
      state.params = Object.assign({}, O.DEFAULTS);
      syncAllFields(); rebuild(); commit(); toast('All parameters reset');
    });
    $('exportSvgBtn').addEventListener('click', exportSvg);
    $('exportPngBtn').addEventListener('click', exportPng);
    $('exportJsonBtn').addEventListener('click', exportJson);
    $('importJsonBtn').addEventListener('click', () => $('importFile').click());
    $('importFile').addEventListener('change', (e) => { if (e.target.files[0]) importJson(e.target.files[0]); e.target.value = ''; });
    $('copyGhBtn').addEventListener('click', copyGh);
    $('shareBtn').addEventListener('click', () => { saveLocal(); copyText(location.href, 'Link copied'); });
    bindCanvas();
    bindKeys();
    const fallback = O.build(O.DEFAULTS);           // something to show if a shared link is invalid
    if (fallback.ok) { lastGood = fallback; modulePath = segsToPath(fallback.outline, true); wedgePath = segsToPath(fallback.wedge, false); }
    rebuild();
    commit();
    resize();
    setView(state.view);
  }

  init();
})();
