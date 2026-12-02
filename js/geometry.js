/* =====================================================================================
 *  8-FOLD ORNAMENT  -  geometry kernel
 *  Faithful JavaScript port of the Grasshopper C# script component (RunScript).
 *  Everything is built on ONE 1/8 wedge (between +Y and the 45 degree diagonal),
 *  then mirrored: diagonal -> vertical axis -> horizontal axis.
 *
 *  Pure functions, no DOM. Works in the browser (window.Ornament) and in Node.
 * ===================================================================================== */
(function (root) {
  'use strict';

  const DEG = Math.PI / 180;
  const TWO_PI = 2 * Math.PI;

  // ---------------------------------------------------------------------------------
  //  DEFAULT VALUES (identical to the C# constants)
  // ---------------------------------------------------------------------------------
  const DEFAULTS = {
    Size: 200.0,
    BulbHeight: 0.1021,
    NeckHalfWidth: 0.0412,
    BulbRadius: 0.0707,
    LeadInAngle: 3.1,
    NeckTension: 0.57,
    ArcTension: 0.86,
    OuterCenterU: 0.0948,
    OuterCenterV: 0.2896,
    OuterRadius: 0.0854,
    OuterStartAngle: 17.3,
    CapRadius: 0.0182,
    CapAngle: -65.4,
    HoleCenterU: 0.0782,
    HoleCenterV: 0.2966,
    HoleEndAngle: 198.0,
    FlowTensionStart: 0.60,
    FlowTensionEnd: 1.45,
    CuspU: 0.1126,
    CuspV: 0.1621,
    CuspAngle: -31.2,
    PetalRadius: 0.1006,
    SpineHalfWidth: 0.0255,
    CornerFillet: 0.0174,
    BlendContinuity: 2
  };

  // UI metadata: group, slider range, step and unit for every RunScript input.
  // unit: 'mm' model units, 'ratio' fraction of Size, 'deg' degrees, 'x' tension multiplier
  const PARAMS = [
    { key: 'Size',             group: 'Module',       label: 'Size',               unit: 'mm',    min: 20,     max: 600,  step: 1,      hint: 'Overall width, tip to tip' },

    { key: 'BulbHeight',       group: 'A · Bulb',     label: 'Bulb height',        unit: 'ratio', min: 0,      max: 0.25, step: 0.0001, hint: 'Tip to neck distance' },
    { key: 'NeckHalfWidth',    group: 'A · Bulb',     label: 'Neck half width',    unit: 'ratio', min: 0,      max: 0.15, step: 0.0001, hint: 'Half width of the bulb at the neck' },
    { key: 'BulbRadius',       group: 'A · Bulb',     label: 'Bulb radius',        unit: 'ratio', min: 0.001,  max: 0.25, step: 0.0001, hint: 'Clamped to half the tip-neck chord' },

    { key: 'LeadInAngle',      group: 'B · Neck blend', label: 'Lead-in angle',    unit: 'deg',   min: -90,    max: 90,   step: 0.1,    hint: 'Direction of the curl at the neck' },
    { key: 'NeckTension',      group: 'B · Neck blend', label: 'Neck tension',     unit: 'x',     min: 0,      max: 3,    step: 0.01,   hint: 'End speed at the neck' },
    { key: 'ArcTension',       group: 'B · Neck blend', label: 'Arc tension',      unit: 'x',     min: 0,      max: 3,    step: 0.01,   hint: 'End speed at the outer arc' },

    { key: 'OuterCenterU',     group: 'C · Outer curl', label: 'Centre U',         unit: 'ratio', min: 0,      max: 0.35, step: 0.0001 },
    { key: 'OuterCenterV',     group: 'C · Outer curl', label: 'Centre V',         unit: 'ratio', min: 0,      max: 0.5,  step: 0.0001 },
    { key: 'OuterRadius',      group: 'C · Outer curl', label: 'Outer radius',     unit: 'ratio', min: 0.001,  max: 0.25, step: 0.0001 },
    { key: 'OuterStartAngle',  group: 'C · Outer curl', label: 'Start angle',      unit: 'deg',   min: -180,   max: 180,  step: 0.1,    hint: 'Where the outer arc starts' },

    { key: 'CapRadius',        group: 'D · End cap',  label: 'Cap radius',         unit: 'ratio', min: 0.001,  max: 0.1,  step: 0.0001, hint: 'Must be smaller than the outer radius' },
    { key: 'CapAngle',         group: 'D · End cap',  label: 'Cap angle',          unit: 'deg',   min: -180,   max: 180,  step: 0.1,    hint: 'Position of the cap on the outer circle' },

    { key: 'HoleCenterU',      group: 'E · Hole',     label: 'Centre U',           unit: 'ratio', min: 0,      max: 0.35, step: 0.0001 },
    { key: 'HoleCenterV',      group: 'E · Hole',     label: 'Centre V',           unit: 'ratio', min: 0,      max: 0.5,  step: 0.0001 },
    { key: 'HoleEndAngle',     group: 'E · Hole',     label: 'End angle',          unit: 'deg',   min: 0,      max: 360,  step: 0.1,    hint: 'Where the hole arc ends (radius is derived)' },

    { key: 'FlowTensionStart', group: 'F · Flow blend', label: 'Tension at hole',  unit: 'x',     min: 0,      max: 3,    step: 0.01 },
    { key: 'FlowTensionEnd',   group: 'F · Flow blend', label: 'Tension at cusp',  unit: 'x',     min: 0,      max: 3,    step: 0.01 },
    { key: 'CuspU',            group: 'F · Flow blend', label: 'Cusp U',           unit: 'ratio', min: 0,      max: 0.35, step: 0.0001 },
    { key: 'CuspV',            group: 'F · Flow blend', label: 'Cusp V',           unit: 'ratio', min: 0,      max: 0.5,  step: 0.0001 },
    { key: 'CuspAngle',        group: 'F · Flow blend', label: 'Cusp angle',       unit: 'deg',   min: -180,   max: 180,  step: 0.1,    hint: 'Direction of the flow curve at the cusp' },

    { key: 'PetalRadius',      group: 'G–I · Petal & spine', label: 'Petal radius',     unit: 'ratio', min: 0.001, max: 0.3,  step: 0.0001 },
    { key: 'SpineHalfWidth',   group: 'G–I · Petal & spine', label: 'Spine half width', unit: 'ratio', min: 0,     max: 0.1,  step: 0.0001 },
    { key: 'CornerFillet',     group: 'G–I · Petal & spine', label: 'Corner fillet',    unit: 'ratio', min: 0,     max: 0.08, step: 0.0001, hint: '0 = sharp corner on the diagonal' },

    { key: 'BlendContinuity',  group: 'Blends',       label: 'Continuity',         unit: 'enum',  min: 1,      max: 2,    step: 1,      options: [[1, 'G1 · cubic'], [2, 'G2 · quintic']] }
  ];

  class OrnamentError extends Error {}

  // ---------------------------------------------------------------------------------
  //  small vector helpers
  // ---------------------------------------------------------------------------------
  const P = (x, y) => ({ x, y });
  const add = (a, b) => P(a.x + b.x, a.y + b.y);
  const sub = (a, b) => P(a.x - b.x, a.y - b.y);
  const mul = (a, s) => P(a.x * s, a.y * s);
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const unit = (v) => { const l = Math.hypot(v.x, v.y); return l > 0 ? P(v.x / l, v.y / l) : P(0, 0); };

  /** Reads a number; null / invalid -> default (C# Num). */
  function num(v, def) {
    if (v === null || v === undefined || v === '') return def;
    const n = typeof v === 'number' ? v : parseFloat(v);
    if (!isFinite(n)) return def;
    return n;
  }

  /** Positive modulo. */
  function mod(a, b) {
    const r = a % b;
    return r < 0 ? r + b : r;
  }

  // ---------------------------------------------------------------------------------
  //  SEGMENTS   { type:'arc'|'line'|'bezier', ... , name }
  // ---------------------------------------------------------------------------------

  /** Arc by centre, radius, start angle and signed sweep (+ = counter-clockwise). */
  function arcBySweep(c, r, a0, sweep, name) {
    if (r <= 0 || Math.abs(sweep) < 1e-9) return null;
    if (Math.abs(sweep) > TWO_PI - 1e-9) return null;      // 3-point arc would be degenerate
    return { type: 'arc', cx: c.x, cy: c.y, r, a0, sweep, name };
  }

  function lineSeg(p0, p1, name) {
    return { type: 'line', p0, p1, name };
  }

  function bezierSeg(pts, name) {
    return { type: 'bezier', pts: pts.map((p) => P(p.x, p.y)), name };
  }

  function bezierPoint(pts, t) {
    let q = pts.slice();
    for (let k = q.length - 1; k > 0; k--)
      for (let i = 0; i < k; i++) q[i] = P(q[i].x + (q[i + 1].x - q[i].x) * t, q[i].y + (q[i + 1].y - q[i].y) * t);
    return q[0];
  }

  function bezierDeriv(pts, t) {
    const n = pts.length - 1;
    const d = [];
    for (let i = 0; i < n; i++) d.push(mul(sub(pts[i + 1], pts[i]), n));
    return n === 1 ? d[0] : bezierPoint(d, t);
  }

  function segPoint(s, t) {
    switch (s.type) {
      case 'arc': { const a = s.a0 + s.sweep * t; return P(s.cx + s.r * Math.cos(a), s.cy + s.r * Math.sin(a)); }
      case 'line': return P(s.p0.x + (s.p1.x - s.p0.x) * t, s.p0.y + (s.p1.y - s.p0.y) * t);
      default: return bezierPoint(s.pts, t);
    }
  }
  const segStart = (s) => segPoint(s, 0);
  const segEnd = (s) => segPoint(s, 1);

  function segSample(s, n) {
    const out = [];
    for (let i = 0; i <= n; i++) out.push(segPoint(s, i / n));
    return out;
  }

  /** Orthogonal linear map m = [a, b, c, d]  :  (x, y) -> (a x + b y, c x + d y). */
  function mapPt(m, p) { return P(m[0] * p.x + m[1] * p.y, m[2] * p.x + m[3] * p.y); }

  function segTransform(s, m) {
    const det = m[0] * m[3] - m[1] * m[2];
    switch (s.type) {
      case 'arc': {
        const c = mapPt(m, P(s.cx, s.cy));
        const d = mapPt(m, P(Math.cos(s.a0), Math.sin(s.a0)));
        return { type: 'arc', cx: c.x, cy: c.y, r: s.r, a0: Math.atan2(d.y, d.x), sweep: s.sweep * det, name: s.name };
      }
      case 'line': return lineSeg(mapPt(m, s.p0), mapPt(m, s.p1), s.name);
      default: return bezierSeg(s.pts.map((p) => mapPt(m, p)), s.name);
    }
  }

  function segReverse(s) {
    switch (s.type) {
      case 'arc': return { type: 'arc', cx: s.cx, cy: s.cy, r: s.r, a0: s.a0 + s.sweep, sweep: -s.sweep, name: s.name };
      case 'line': return lineSeg(s.p1, s.p0, s.name);
      default: return bezierSeg(s.pts.slice().reverse(), s.name);
    }
  }

  const chainTransform = (segs, m) => segs.map((s) => segTransform(s, m));
  const chainReverse = (segs) => segs.slice().reverse().map(segReverse);

  /**
   * Converts any bezier of degree > 3 into a chain of cubic pieces (Hermite fit of the
   * exact end points and end derivatives). With 8 pieces the deviation is far below
   * display / fabrication tolerance, and every piece end lies exactly on the quintic.
   */
  function toCubics(s, pieces) {
    if (s.type !== 'bezier' || s.pts.length <= 4) return [s];
    const out = [];
    for (let i = 0; i < pieces; i++) {
      const t0 = i / pieces, t1 = (i + 1) / pieces, dt = t1 - t0;
      const p0 = bezierPoint(s.pts, t0), p3 = bezierPoint(s.pts, t1);
      const d0 = bezierDeriv(s.pts, t0), d1 = bezierDeriv(s.pts, t1);
      out.push(bezierSeg([p0, add(p0, mul(d0, dt / 3)), sub(p3, mul(d1, dt / 3)), p3], s.name));
    }
    return out;
  }

  // ---------------------------------------------------------------------------------
  //  BLEND (C# BlendPoints)
  //  cont = 1 : cubic  (G1)
  //  cont = 2 : quintic, also matches signed curvatures k0 / k1 (G2); k > 0 turns left
  //  s0 / s1  : tension = end speed as a multiple of the chord length
  // ---------------------------------------------------------------------------------
  function blendPoints(P0, T0, k0, P1, T1, k1, s0, s1, cont) {
    const chord = dist(P0, P1);
    const a0 = s0 * chord;
    const a1 = s1 * chord;
    T0 = unit(T0);
    T1 = unit(T1);

    if (cont <= 1) {
      return [P0, add(P0, mul(T0, a0 / 3)), sub(P1, mul(T1, a1 / 3)), P1];
    }
    const N0 = P(-T0.y, T0.x);
    const N1 = P(-T1.y, T1.x);
    return [
      P0,
      add(P0, mul(T0, a0 / 5)),
      add(add(P0, mul(T0, 2 * a0 / 5)), mul(N0, k0 * a0 * a0 / 20)),
      add(sub(P1, mul(T1, 2 * a1 / 5)), mul(N1, k1 * a1 * a1 / 20)),
      sub(P1, mul(T1, a1 / 5)),
      P1
    ];
  }

  // ---------------------------------------------------------------------------------
  //  BUILD  (C# RunScript)
  //  Returns { ok:true, ... } or { ok:false, error } — never throws.
  // ---------------------------------------------------------------------------------
  function build(input) {
    const p = Object.assign({}, DEFAULTS, input || {});
    try {
      return buildUnsafe(p);
    } catch (e) {
      return { ok: false, error: e instanceof OrnamentError ? e.message : 'Unexpected error: ' + e.message, warnings: [] };
    }
  }

  function buildUnsafe(p) {
    const warnings = [];

    // ---------- read inputs (invalid -> default) ----------
    let S = num(p.Size, DEFAULTS.Size);
    if (S <= 0) S = DEFAULTS.Size;

    const bulbH = num(p.BulbHeight, DEFAULTS.BulbHeight) * S;
    const neckU = num(p.NeckHalfWidth, DEFAULTS.NeckHalfWidth) * S;
    let Rb = num(p.BulbRadius, DEFAULTS.BulbRadius) * S;

    const leadA = num(p.LeadInAngle, DEFAULTS.LeadInAngle) * DEG;
    const tN = num(p.NeckTension, DEFAULTS.NeckTension);
    const tO = num(p.ArcTension, DEFAULTS.ArcTension);

    const ouU = num(p.OuterCenterU, DEFAULTS.OuterCenterU) * S;
    const ouV = num(p.OuterCenterV, DEFAULTS.OuterCenterV) * S;
    const Ro = num(p.OuterRadius, DEFAULTS.OuterRadius) * S;
    const th1 = num(p.OuterStartAngle, DEFAULTS.OuterStartAngle) * DEG;

    const rc = num(p.CapRadius, DEFAULTS.CapRadius) * S;
    const thC = num(p.CapAngle, DEFAULTS.CapAngle) * DEG;

    const hcU = num(p.HoleCenterU, DEFAULTS.HoleCenterU) * S;
    const hcV = num(p.HoleCenterV, DEFAULTS.HoleCenterV) * S;
    const phiE = num(p.HoleEndAngle, DEFAULTS.HoleEndAngle) * DEG;

    const tI = num(p.FlowTensionStart, DEFAULTS.FlowTensionStart);
    const tK = num(p.FlowTensionEnd, DEFAULTS.FlowTensionEnd);

    const kU = num(p.CuspU, DEFAULTS.CuspU) * S;
    const kV = num(p.CuspV, DEFAULTS.CuspV) * S;
    const psi = num(p.CuspAngle, DEFAULTS.CuspAngle) * DEG;

    const rp = num(p.PetalRadius, DEFAULTS.PetalRadius) * S;
    let w = num(p.SpineHalfWidth, DEFAULTS.SpineHalfWidth) * S;
    let rf = num(p.CornerFillet, DEFAULTS.CornerFillet) * S;

    let cont = Math.round(num(p.BlendContinuity, DEFAULTS.BlendContinuity));
    if (cont < 1) cont = 1;
    if (cont > 2) cont = 2;

    // ---------- sanity checks ----------
    if (Ro <= 0 || rc <= 0 || rp <= 0 || Rb <= 0)
      throw new OrnamentError('Radii must be greater than zero.');
    if (rc >= Ro)
      throw new OrnamentError('CapRadius must be smaller than OuterRadius.');
    if (w < 0) w = 0;
    if (rf < 0) rf = 0;

    const tol = Math.max(S * 1e-6, 1e-9);
    const Hh = 0.5 * S;

    // ---- A: bulb arc (tip T -> neck N, clockwise around the bulb circle) ----
    const T = P(0, Hh);
    const N = P(neckU, Hh - bulbH);
    const chord = sub(N, T);
    const dch = Math.hypot(chord.x, chord.y);
    if (dch < tol) throw new OrnamentError('BulbHeight and NeckHalfWidth cannot both be zero.');
    if (Rb < 0.5 * dch) Rb = 0.5 * dch;
    const rN = P(chord.y / dch, -chord.x / dch);
    const hb = Math.sqrt(Math.max(Rb * Rb - 0.25 * dch * dch, 0));
    const Cb = P(0.5 * (T.x + N.x) + hb * rN.x, 0.5 * (T.y + N.y) + hb * rN.y);
    const aT = Math.atan2(T.y - Cb.y, T.x - Cb.x);
    const aNb = Math.atan2(N.y - Cb.y, N.x - Cb.x);
    const segA = arcBySweep(Cb, Rb, aT, -mod(aT - aNb, TWO_PI), 'A');

    // ---- B: blend neck N -> start of the outer arc O1 ----
    const Co = P(ouU, ouV);
    const O1 = P(Co.x + Ro * Math.cos(th1), Co.y + Ro * Math.sin(th1));
    const TO1 = P(Math.sin(th1), -Math.cos(th1));
    const TN = P(Math.cos(leadA), Math.sin(leadA));
    const cpB = blendPoints(N, TN, 0, O1, TO1, -1 / Ro, tN, tO, cont);
    const segB = bezierSeg(cpB, 'B');

    // ---- C: outer arc (clockwise) from O1 to the cap ----
    const segC = arcBySweep(Co, Ro, th1, -mod(th1 - thC, TWO_PI), 'C');
    const To = P(Co.x + Ro * Math.cos(thC), Co.y + Ro * Math.sin(thC));

    // ---- D: end cap (circle tangent to the outer circle from the inside) ----
    const Cc = P(Co.x + (Ro - rc) * Math.cos(thC), Co.y + (Ro - rc) * Math.sin(thC));
    const Ci = P(hcU, hcV);
    const Ri = dist(Ci, Cc) - rc;
    if (Ri <= tol)
      throw new OrnamentError('Hole circle collapsed: move HoleCenter away from the cap or reduce CapRadius.');
    const angI = Math.atan2(Cc.y - Ci.y, Cc.x - Ci.x);
    const Ti = P(Ci.x + Ri * Math.cos(angI), Ci.y + Ri * Math.sin(angI));
    const segD = arcBySweep(Cc, rc, thC, -mod(thC - (angI + Math.PI), TWO_PI), 'D');

    // ---- E: hole arc (counter-clockwise) from the cap to HoleEndAngle ----
    const segE = arcBySweep(Ci, Ri, angI, mod(phiE - angI, TWO_PI), 'E');
    const I2 = P(Ci.x + Ri * Math.cos(phiE), Ci.y + Ri * Math.sin(phiE));
    const TI = P(-Math.sin(phiE), Math.cos(phiE));

    // ---- F: flow blend hole -> cusp K ----
    const K = P(kU, kV);
    const TK = P(Math.cos(psi), Math.sin(psi));
    const cpF = blendPoints(I2, TI, 1 / Ri, K, TK, 0, tI, tK, cont);
    const segF = bezierSeg(cpF, 'F');

    // ---- G: petal arc, tangent to the spine wall x = w ----
    const Cpu = w + rp;
    const dd = rp * rp - (K.x - Cpu) * (K.x - Cpu);
    if (dd < 0)
      throw new OrnamentError('Petal circle cannot reach the cusp: adjust PetalRadius, SpineHalfWidth or CuspU.');
    const cyc = K.y - Math.sqrt(dd);
    if (cyc <= w + tol)
      throw new OrnamentError('Petal arc ends below the diagonal: increase CuspV or PetalRadius, or reduce SpineHalfWidth.');
    const Cp = P(Cpu, cyc);
    const aK = Math.atan2(K.y - cyc, K.x - Cpu);
    const segG = arcBySweep(Cp, rp, aK, mod(Math.PI - aK, TWO_PI), 'G');

    // ---- H: spine wall and I: corner fillet ----
    rf = Math.min(rf, cyc - w);
    const W = P(w, cyc);
    const Wb = P(w, w + rf);
    const segH = dist(W, Wb) > tol ? lineSeg(W, Wb, 'H') : null;

    let segI = null;
    let Cf = null;
    let Dend = P(w, w);
    const hasFillet = rf > tol;
    if (hasFillet) {
      Cf = P(w + rf, w + rf);
      segI = arcBySweep(Cf, rf, Math.PI, 0.25 * Math.PI, 'I');
      Dend = P(Cf.x + rf * Math.cos(1.25 * Math.PI), Cf.y + rf * Math.sin(1.25 * Math.PI));
    }

    // ---------- join the wedge ----------
    const wedge = [segA, segB, segC, segD, segE, segF, segG, segH, segI].filter(Boolean);
    if (!wedge.length) throw new OrnamentError('Could not join the wedge segments.');

    // gaps between consecutive segments (Rhino JoinCurves would return several pieces)
    const joinTol = tol * 10;
    let pieces = 1;
    for (let i = 1; i < wedge.length; i++)
      if (dist(segEnd(wedge[i - 1]), segStart(wedge[i])) > joinTol) pieces++;

    // wedge must stay inside its 1/8 sector (0 <= u <= v)
    let leaves = false;
    for (const s of wedge) {
      for (const q of segSample(s, 48)) {
        if (q.x < -10 * tol || q.x > q.y + 10 * tol) { leaves = true; break; }
      }
      if (leaves) break;
    }
    if (leaves)
      warnings.push('The base segment leaves its 1/8 sector (crosses an axis or the diagonal). Mirrored copies will overlap — reduce the curl size or move it away from the axis.');

    // ---------- mirroring: diagonal -> vertical -> horizontal (8 copies) ----------
    // As one ordered closed chain: quadrant = wedge + reversed diagonal mirror,
    // then the D4 symmetry lets us rotate the quadrant by -90 deg three times.
    const mDiag = [0, 1, 1, 0];
    const rotCW = [0, 1, -1, 0];
    const quadrant = wedge.concat(chainReverse(chainTransform(wedge, mDiag)));
    let outline = quadrant.slice();
    let q = quadrant;
    for (let k = 0; k < 3; k++) { q = chainTransform(q, rotCW); outline = outline.concat(q); }

    if (pieces > 1) {
      warnings.push('The outline came out in ' + (pieces * 8) + ' pieces.');
      warnings.push('The outline is not closed — check the input values.');
    }

    // ---------- construction geometry ----------
    const L = 0.56 * S;
    const construction = {
      axes: [[P(-L, -L), P(L, L)], [P(0, -L), P(0, L)], [P(-L, 0), P(L, 0)]],
      square: [P(-Hh, -Hh), P(Hh, -Hh), P(Hh, Hh), P(-Hh, Hh), P(-Hh, -Hh)],
      circles: [
        { name: 'Bulb', c: Cb, r: Rb },
        { name: 'Outer', c: Co, r: Ro },
        { name: 'Cap', c: Cc, r: rc },
        { name: 'Hole', c: Ci, r: Ri },
        { name: 'Petal', c: Cp, r: rp }
      ].concat(hasFillet ? [{ name: 'Fillet', c: Cf, r: rf }] : []),
      polygons: [{ name: 'B', pts: cpB }, { name: 'F', pts: cpF }],
      segments: wedge
    };

    // ---------- key points (same order as the C# Points output) ----------
    const points = [
      ['Tip', T], ['Neck', N], ['Outer arc start', O1], ['Outer arc end', To],
      ['Cap centre', Cc], ['Cap end', Ti], ['Hole arc end', I2], ['Cusp', K],
      ['Wall top', W], ['Wall bottom', Wb], ['Wedge end', Dend], ['Bulb centre', Cb],
      ['Outer centre', Co], ['Hole centre', Ci], ['Petal centre', Cp]
    ].concat(hasFillet ? [['Fillet centre', Cf]] : []).concat([['Origin', P(0, 0)]])
      .map(([name, pt], i) => ({ index: i, name, x: pt.x, y: pt.y }));

    // ---------- bounds of the outline ----------
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const s of quadrant) for (const pt of segSample(s, 24)) {
      // the full outline is D4-symmetric: |x| and |y| bounds of one quadrant are enough
      const m = Math.max(Math.abs(pt.x), Math.abs(pt.y));
      if (m > maxX) maxX = m;
    }
    minX = minY = -maxX; maxY = maxX;

    return {
      ok: true,
      warnings,
      S, Hh, tol, cont,
      derived: { BulbRadius: Rb / S, HoleRadius: Ri / S, CornerFillet: rf / S },
      wedge,
      outline,
      construction,
      points,
      bounds: { minX, minY, maxX, maxY }
    };
  }

  // ---------------------------------------------------------------------------------
  //  SVG path data   (y is flipped so +Y points up, like Rhino)
  // ---------------------------------------------------------------------------------
  function fmt(v) { return (Math.abs(v) < 5e-7 ? 0 : v).toFixed(4).replace(/\.?0+$/, ''); }

  function pathData(segs, dx, dy) {
    dx = dx || 0; dy = dy || 0;
    const X = (x) => fmt(x + dx), Y = (y) => fmt(-(y + dy));
    let d = '';
    const s0 = segStart(segs[0]);
    d += 'M' + X(s0.x) + ' ' + Y(s0.y);
    for (const seg of segs) {
      if (seg.type === 'line') {
        d += 'L' + X(seg.p1.x) + ' ' + Y(seg.p1.y);
      } else if (seg.type === 'arc') {
        const halves = Math.abs(seg.sweep) > Math.PI * 0.999 ? 2 : 1;
        for (let h = 1; h <= halves; h++) {
          const a = seg.a0 + seg.sweep * h / halves;
          const large = Math.abs(seg.sweep / halves) > Math.PI ? 1 : 0;
          const sweepFlag = seg.sweep > 0 ? 0 : 1;
          d += 'A' + fmt(seg.r) + ' ' + fmt(seg.r) + ' 0 ' + large + ' ' + sweepFlag + ' ' +
            X(seg.cx + seg.r * Math.cos(a)) + ' ' + Y(seg.cy + seg.r * Math.sin(a));
        }
      } else {
        for (const c of toCubics(seg, 8)) {
          const q = c.pts;
          d += 'C' + X(q[1].x) + ' ' + Y(q[1].y) + ' ' + X(q[2].x) + ' ' + Y(q[2].y) + ' ' + X(q[3].x) + ' ' + Y(q[3].y);
        }
      }
    }
    return d;
  }

  const api = {
    DEFAULTS, PARAMS, build, blendPoints, pathData, toCubics,
    segPoint, segStart, segEnd, segSample, segTransform, segReverse, mod
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Ornament = api;
})(typeof window !== 'undefined' ? window : this);
