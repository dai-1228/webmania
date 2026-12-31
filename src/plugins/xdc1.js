'use strict';

// XDC1 4K osu!mania difficulty algorithm, ported from TheBagelOfMan/Daniel
// (xdc1/xdc1.cpp, dan_scale.py and the dan mapping in daniel.py).

// --- Constants ---

const WINDOW_MS = 500.0;
const LN_TAP_MS = 80.0;

// technique constants
const TECH_WINDOW_MS = 244.92;
const TECH_SCALE = 0.001;
const MOTION_X_COEF = 0.39104;
const MOTION_W = 5.7561;
const MOTION_REPEAT_W = 0.55187;
const FINGER_MIX_P = 2.3762;
const FLAM_MS = 11.247;
const FINGER_JACK_CRIT_MS = 218.21;
const JACK_FLOOR_MS = 35.809;
const MINIJACK_MS = 72.836;
const LN_HOLD_OCC = 0.754;
const ALT_CRIT_MS = 21.197;
const WRIST_W = 3.3377;
const WRIST_CHORD_W = 0.81919;
const WRIST_GAP_POW = 2.6413;
const WRIST_GAP_PIVOT_MS = 100.0;
const STROKE_CAP_MS = 1000.0;
const STROKE_TIE_FRAC = 0.125;
const CHORD_PHASE = 0.26009;
const ANCHOR_RUN_LO = 16.0;
const ANCHOR_RUN_HI = 48.0;
const MANIP_TOL_MS = 76.009;
const MANIP_TOL_POW = 2.6;
const MANIP_WINDOW = 12;
const MANIP_PERIOD_MAX = 12;
const MANIP_PERIOD_COST = 0.02;
const MANIP_PACE = 0.25;
const MANIP_PACE_FLOOR_MS = 4.0;
const MANIP_FLAM_MS = 10.0;
const MANIP_CONS_LO = 0.15;
const MANIP_CONS_HI = 0.75;
const WRIST_BLEND_MS = 64.443;
const JITTER_ONSET_MS = 95.0;
const JITTER_POW = 1.5;
const JITTER_REP_LO = 3.0;
const JITTER_REP_HI = 7.0;

// stamina constants
const STAMINA_GAIN = 2.2908;
const STAMINA_PROP = 0.90996;
const STAMINA_CAP = 1.6526;
const STAMINA_TANK = 50.918;
const STAMINA_REFILL_REST_MS = 5000.0;
const STAMINA_REFILL_LEVEL_MS = 15000.0;
const STAM_INTERVAL_MS = 500.0;
const STAMINA_DURABILITY = 0.029925;
const STAMINA_LEVEL_POW = 5.0;
const STAMINA_EASY = 0.17545;
const STAMINA_EASY_WINDOW_MS = 4000.0;

// hand combine constants
const HAND_P_SYNC = 6.1324;
const HAND_P_ALT = 2.526;
const SWITCH_MIX = 0.16864;
const SWITCH_WINDOW_MS = 500.0;

// hold constants
const HOLD_PRESS_W = [
  [0.00, 1.00, 0.20, 0.15],
  [1.00, 0.00, 0.20, 0.20],
  [0.20, 0.20, 0.00, 1.00],
  [0.15, 0.20, 1.00, 0.00],
];
const LN_WEIGHT = 0.05;
const REL_GAIN = 0.75;
const REL_MID = 0.75;
const REL_GAP_WEIGHT = 0.5;
const LX_GAIN = 0.8;
const LX_RAMP_MS = 150.0;
const LX_STACK = 1.0;

// rating constants
const RATING_SCALE = 7.528655953984781;
const AGG_POWER = 3.8724;
const AGG_TARGET_LOSS = 0.02;
const SKILLSET_SHARE_POW = 0.7;
const SOLVE_STEPS = 40;
const NOTE_DAMP_N = 60.0;
const SCALE_A = 30.0;
const SCALE_C = 290.0;

// pattern classifier constants
const NUM_SKILLSETS = 7;
const SS_STREAM = 0;
const SS_JUMPSTREAM = 1;
const SS_HANDSTREAM = 2;
const SS_SPEEDJACK = 3;
const SS_CHORDJACK = 4;
const SS_TECHNICAL = 5;
const SS_RELEASE = 6;
const NUM_PATTERN_SKILLSETS = 6;
const PI = 3.14159265358979323846;

const WINDOW_TAPER_MS = 50.0;
const STREAM_JS_DENSITY = 1.25;
const JS_SPLIT_SLOPE = 60.0;
const HANDSTREAM_REACH = 2;
const JACK_ANCHOR_MID = 4.5;
const JACK_DENSITY_MID = 2.3;
const JACK_ANCHOR_SLOPE = 1.0;
const JACK_DENSITY_SLOPE = 1.5;
const JACK_ANCHOR_W = 0.46;
const JACK_BINARY_SHARP = 6.0;
const ANCHOR_FULL_RUNS = 0.5;
const STREAM_BRACKET_MAX = 1;

const GRACE_RATIO = 0.30;
const GRACE_REACH = 3;
const GRACE_FULL_MS = 30.0;
const GRACE_MAX_MS = 60.0;
const GRACE_GROUP_MAX_MS = 70.0;

const TECH_CHAOS_W = 1.50;
const TECH_MINIJACK_W = 2.00;
const TECH_BALANCE_W = 2.00;
const TECH_MINIJACK_MAX_RUN = 2;
const TECH_MINIJACK_FLOOR = 0.45;
const TECH_MINIJACK_JACK_LO = 0.20;
const TECH_MINIJACK_JACK_HI = 0.45;
const TECH_CHAOS_DEADBAND = 0.15;
const TECH_BALANCE_DEADBAND = 0.10;
const TECH_GAIN = 4.0;
const TECH_SPEED_FLOOR_MS = 150.0;
const TECH_BREAK_RATIO = 4.0;
const TECH_RES_GAIN = 0.5;
const TECH_BALANCE_ROWS = 4;

const RELEASE_TAIL_MS = 150.0;
const RELEASE_MEMB_WEIGHT = 0.05;

// analysis constants
const GRID_MS = 25.0;
const DUP_MS = 10;
const LN_W = 3.997;
const LN_X = 1.3275;
// Pathological charts (for example a placeholder note at 1e9 ms) would make
// the 25ms strain grid huge enough to freeze low-end machines.
const MAX_GRID_POINTS = 120000;
const MAX_NOTES = 50000;

// dan scale constants (dan_scale.py)
const POINTS_A = 30.0;
const POINTS_C = 290.0;
const DAN_LNR0 = 6.1400000000000006;
const DAN_STEP = 0.01;
const DAN_SLOPE_LO = 1.3636185681423285;
const DAN_SLOPE_HI = 3.997036617938226;
const DAN_KNOT = [
  1.695971286, 1.710070004, 1.726156061, 1.74431758, 1.764518862, 1.786724452,
  1.810899133, 1.837007933, 1.865016118, 1.894889196, 1.926592916, 1.960093267,
  1.995356482, 2.032349033, 2.071037632, 2.111389234, 2.153371034, 2.196950469,
  2.242095217, 2.288773195, 2.336952564, 2.386601724, 2.437689317, 2.490184226,
  2.544055575, 2.599272728, 2.655805291, 2.713623112, 2.772696278, 2.83299512,
  2.894490206, 2.957152348, 3.0209526, 3.085862253, 3.151852842, 3.218896144,
  3.286964174, 3.35602919, 3.426063691, 3.497040416, 3.568932347, 3.641712705,
  3.715354954, 3.789832796, 3.865120178, 3.941191285, 4.018020544, 4.095582625,
  4.173852435, 4.252805125, 4.332416087, 4.412660954, 4.493515598, 4.574956134,
  4.656958918, 4.739500547, 4.822557858, 4.90610793, 4.990128083, 5.074595879,
  5.159489118, 5.244785844, 5.330464341, 5.416503135, 5.502880991, 5.589576917,
  5.676570161, 5.763840213, 5.851366802, 5.939129902, 6.027109723, 6.11528672,
  6.203641587, 6.292155261, 6.380808918, 6.469583976, 6.558462094, 6.647425171,
  6.73645535, 6.825535011, 6.914646779, 7.003773517, 7.092898331, 7.182004567,
  7.271075813, 7.360095896, 7.449048888, 7.537919097, 7.626691076, 7.715349617,
  7.803879755, 7.892266764, 7.98049616, 8.068553699, 8.156425381, 8.244097444,
  8.331556367, 8.418788873, 8.505781924, 8.592522722, 8.678998713, 8.765129072,
  8.847562069, 8.92525146, 8.99922594, 9.070405297, 9.139606951, 9.207552277,
  9.274872708, 9.342115621, 9.409750021, 9.47817201, 9.547710055, 9.618630059,
  9.691140229, 9.765395753, 9.841503289, 9.919525256, 9.999483957, 10.08136551,
  10.16512359, 10.25068303, 10.33794323, 10.42678139, 10.51705558, 10.60860768,
  10.7012661, 10.79484844, 10.88916389, 10.98401555, 11.07920262, 11.17452236,
  11.26977201, 11.36475051, 11.45926015, 11.55310799, 11.64610728, 11.73807865,
  11.82885126, 11.91826377, 12.00616524, 12.09241594, 12.17688797, 12.25946587,
  12.34004706, 12.41854226, 12.49487574, 12.56898551, 12.64082346, 12.71035534,
  12.77756075, 12.84243296, 12.90497877, 12.96521816, 13.02318401, 13.07892167,
  13.13248849, 13.18395331, 13.23339588, 13.28090625, 13.32658407, 13.37054314,
  13.41316551, 13.45468367, 13.49516651, 13.53468145, 13.5732945, 13.61107021,
  13.6480717, 13.68436066, 13.71999732, 13.75504049, 13.78954752, 13.82357435,
  13.85717546, 13.89040388, 13.92331124, 13.9559477, 13.98836198, 14.02060138,
  14.05271174, 14.08473748, 14.11672156, 14.14870553, 14.18072948, 14.21283205,
  14.24505047, 14.27742051, 14.30997652, 14.34275138, 14.37577656, 14.40908208,
  14.44269651, 14.47664701, 14.51095928, 14.54565757, 14.58076472, 14.6163021,
  14.65228968, 14.68874594, 14.72568797, 14.76313139, 14.80109039, 14.83957773,
  14.87860471, 14.91818121, 14.95831567, 14.99901507, 15.04028497, 15.0821295,
  15.12455132, 15.16755168, 15.21113037, 15.25528576, 15.30001477, 15.34531288,
  15.39117413, 15.43759113, 15.48455505, 15.5320556, 15.58008107, 15.62861832,
  15.67765275, 15.72716833, 15.77714759, 15.82757162, 15.87842008, 15.92967118,
  15.98130169, 16.03328695, 16.08560085, 16.13821585, 16.19110297, 16.24423178,
  16.29757043, 16.35108562, 16.40474261, 16.45850522, 16.51233583, 16.56619539,
  16.6200434, 16.67383793, 16.72753561, 16.78109163, 16.83445972, 16.88759221,
  16.94043996, 16.9929524, 17.04507754, 17.09676191, 17.14795064, 17.19858739,
  17.24861441, 17.2979725, 17.346601, 17.39443785, 17.44141951, 17.48748103,
  17.53255602, 17.57657663, 17.61947358, 17.66117617, 17.70162357,
];

// dan label mapping (daniel.py)
const DAN_MEANS = {
  '4th': 3.74,
  '5th': 5.62,
  '6th': 6.54,
  '7th': 7.44,
  '8th': 9.00,
  '9th': 9.45,
  '10th': 10.30,
  'Alpha': 11.28,
  'Beta': 12.04,
  'Gamma': 13.11,
  'Delta': 13.97,
  'Epsilon': 15.12,
  'Zeta': 15.71,
  'Eta': 16.98,
  'Theta': 18.21,
  'Iota': 19.00,
  'Kappa': 19.60,
};
const DAN_ORDER = Object.keys(DAN_MEANS);
const DAN_ORDER_START = 4;

function precomputeDanBoundaries() {
  const means = DAN_ORDER.map(d => DAN_MEANS[d]);
  const boundaries = [];
  for (let i = 0; i < DAN_ORDER.length; i++) {
    const mean = means[i];
    const lower = i > 0 ? (means[i - 1] + mean) / 2 : mean - ((means[1] + mean) / 2 - mean);
    const upper = i < means.length - 1 ? (mean + means[i + 1]) / 2 : mean + (mean - means[i - 1]) / 2;
    boundaries.push([lower, upper]);
  }
  return boundaries;
}
const DAN_BOUNDARIES = precomputeDanBoundaries();

// --- Small helpers ---

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function firstNotBefore(a, v) {
  let lo = 0, hi = a.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (a[mid] < v) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function firstAfter(a, v) {
  let lo = 0, hi = a.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (a[mid] <= v) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function columnCount(mask) {
  return (mask & 1) + ((mask >> 1) & 1) + ((mask >> 2) & 1) + ((mask >> 3) & 1);
}

function hitWindowUnit() {
  const x = 0.3 * Math.sqrt((64.5 - Math.ceil(9.0 * 3.0)) / 500.0);
  return Math.min(x, 0.6 * (x - 0.09) + 0.09);
}

function windowIntegral(x, f, window, span) {
  const n = x.length;
  const out = new Array(n).fill(0.0);
  if (span) {
    span.length = n;
    span.fill(0.0);
  }
  if (n < 2) return out;
  const F = new Array(n).fill(0.0);
  for (let i = 1; i < n; i++) F[i] = F[i - 1] + f[i - 1] * (x[i] - x[i - 1]);
  let ca = 0, cb = 0;
  const xf = x[0], xb = x[n - 1];
  for (let i = 0; i < n; i++) {
    const a = clamp(x[i] - window, xf, xb);
    const b = clamp(x[i] + window, xf, xb);
    while (ca < n && x[ca] < a) ++ca;
    while (cb < n && x[cb] < b) ++cb;
    const ia = ca ? ca - 1 : 0, ib = cb ? cb - 1 : 0;
    out[i] = (F[ib] + f[ib] * (b - x[ib])) - (F[ia] + f[ia] * (a - x[ia]));
    if (span) span[i] = b - a;
  }
  return out;
}

function windowSum(x, f, window, scale) {
  const out = windowIntegral(x, f, window);
  for (let i = 0; i < out.length; i++) out[i] = scale * out[i];
  return out;
}

function windowAvg(x, f, window) {
  const span = [];
  const out = windowIntegral(x, f, window, span);
  for (let i = 0; i < out.length; i++) out[i] = span[i] > 0.0 ? out[i] / span[i] : 0.0;
  return out;
}

function addSpan(f, grid, t0, t1, val) {
  if (grid.length < 2 || t1 <= t0) return;
  let q = firstAfter(grid, t0);
  if (q > 0) --q;
  for (; q + 1 < grid.length && grid[q] < t1; ++q) {
    const lo = Math.max(t0, grid[q]), hi = Math.min(t1, grid[q + 1]);
    if (hi > lo) f[q] += val * (hi - lo) / (grid[q + 1] - grid[q]);
  }
}

function stepsToGrid(starts, vals, grid) {
  const out = new Array(grid.length).fill(0.0);
  if (vals.length === 0) return out;
  let c = 0;
  for (let i = 0; i < grid.length; i++) {
    while (c < vals.length && starts[c] <= grid[i]) ++c;
    out[i] = vals[c ? c - 1 : 0];
  }
  return out;
}

function headTimes(notes) {
  const ht = new Array(notes.length);
  for (let i = 0; i < notes.length; i++) ht[i] = notes[i].h;
  return ht;
}

function buildRows(notes) {
  const rows = [];
  for (let i = 0; i < notes.length; i++) {
    const n = notes[i];
    if (rows.length === 0 || rows[rows.length - 1].t !== n.h) {
      rows.push({ t: n.h, mask: 0, size: 0 });
    }
    const row = rows[rows.length - 1];
    row.mask |= 1 << n.k;
    row.size = columnCount(row.mask);
  }
  return rows;
}

function rowTimes(rows) {
  const times = new Array(rows.length);
  for (let i = 0; i < rows.length; i++) times[i] = rows[i].t;
  return times;
}

// --- Technique model ---

function softenGap(gapMs) {
  return Math.sqrt(gapMs * gapMs + FLAM_MS * FLAM_MS);
}

function gapRate(deltaMs, xTerm) {
  const d = 0.001 * deltaMs;
  return d > 0.0 ? (1.0 / d) * (1.0 / (d + xTerm)) : 0.0;
}

function techSum(grid, f) {
  return windowSum(grid, f, TECH_WINDOW_MS, TECH_SCALE);
}

function smoothstep01(u) {
  u = clamp(u, 0.0, 1.0);
  return u * u * (3.0 - 2.0 * u);
}

function minijackGaps(t) {
  const g = new Array(t.length > 1 ? t.length - 1 : 0);
  for (let i = 0; i < g.length; i++) g[i] = t[i + 1] - t[i];
  const out = g.slice();
  for (let i = 0; i < g.length; i++) {
    if (g[i] >= MINIJACK_MS) continue;
    const before = i > 0 ? Math.max(0.5 * (g[i - 1] - g[i]), 0.0) : MINIJACK_MS;
    const after = i + 1 < g.length ? Math.max(0.5 * (g[i + 1] - g[i]), 0.0) : MINIJACK_MS;
    out[i] = Math.min(g[i] + before + after, MINIJACK_MS);
  }
  return out;
}

function repeatCost(v, grid, rice) {
  const ft = [[], []];
  for (let i = 0; i < v.length; i++) ft[v[i].f].push(v[i].t);
  const sg = [minijackGaps(ft[0]), minijackGaps(ft[1])];
  const idx = [0, 0];
  const rate = new Array(grid.length).fill(0.0);
  const last = [-1.0, -1.0];
  const freeAt = [0.0, 0.0];
  for (let q = 0; q < v.length; q++) {
    const n = v[q];
    const f = n.f;
    const l = last[f];
    if (l >= 0.0 && n.t > l) {
      const raw = sg[f][idx[f] - 1];
      const gap = softenGap(raw - Math.min(LN_HOLD_OCC * freeAt[f], raw - 1.0));
      const c = FINGER_JACK_CRIT_MS / Math.sqrt(gap * gap + JACK_FLOOR_MS * JACK_FLOOR_MS);
      const pen = c * c;
      addSpan(rate, grid, l, n.t, (1.0 + pen) * gapRate(gap, 0.0) * raw / (n.t - l));
    }
    ++idx[f];
    last[f] = n.t;
    freeAt[f] = !rice && n.tail >= n.t ? Math.max(n.tail - n.t - LN_TAP_MS, 0.0) : 0.0;
  }
  return techSum(grid, rate);
}

function motionCost(x, v, grid) {
  const t = [];
  const m = [];
  for (let q = 0; q < v.length; q++) {
    const n = v[q];
    if (t.length !== 0 && t[t.length - 1] === n.t) {
      m[m.length - 1] |= 1 << n.f;
      continue;
    }
    t.push(n.t);
    m.push(1 << n.f);
  }
  const xt = MOTION_X_COEF * Math.pow(x, 0.25);
  const rate = new Array(grid.length).fill(0.0);
  for (let i = 0; i + 1 < t.length; i++) {
    const gap = softenGap(t[i + 1] - t[i]);
    const w = m[i + 1] === 3 ? 1.0
      : (m[i + 1] & m[i]) !== 0 ? MOTION_REPEAT_W
        : 1.0 + (ALT_CRIT_MS / gap) * (ALT_CRIT_MS / gap);
    addSpan(rate, grid, t[i], t[i + 1], w * gapRate(gap, xt));
  }
  return techSum(grid, rate);
}

function fingerMix(J, S) {
  const a = J, b = MOTION_W * S;
  const hi = Math.max(a, b);
  if (hi <= 0.0) return 0.0;
  return hi * Math.pow(1.0 + Math.pow(Math.min(a, b) / hi, FINGER_MIX_P), 1.0 / FINGER_MIX_P);
}

function groupStrokes(v) {
  const s = { t: [], width: [], size: [], mask: [], lead: [], first: [] };
  const ft = [[], []];
  for (let i = 0; i < v.length; i++) {
    const chord = (i > 0 && v[i - 1].t === v[i].t) || (i + 1 < v.length && v[i + 1].t === v[i].t);
    if (!chord) ft[v[i].f].push(v[i].t);
  }
  for (let i = 0; i < v.length;) {
    let j = i + 1;
    if (j < v.length && v[j].f !== v[i].f && v[j].t - v[i].t <= STROKE_CAP_MS &&
        !(j + 1 < v.length && v[j + 1].f === v[i].f &&
          v[j + 1].t - v[j].t < (v[j].t - v[i].t) * (1.0 - STROKE_TIE_FRAC))) {
      ++j;
    }
    s.t.push(0.5 * (v[i].t + v[j - 1].t));
    let w = v[j - 1].t - v[i].t;
    if (j - i === 1) {
      const o = ft[1 - v[i].f];
      let d = STROKE_CAP_MS;
      const q = firstNotBefore(o, v[i].t);
      if (q < o.length) d = Math.min(d, o[q] - v[i].t);
      if (q > 0) d = Math.min(d, v[i].t - o[q - 1]);
      w = d < STROKE_CAP_MS ? d : 0.0;
    }
    s.width.push(w);
    s.size.push(j - i);
    s.lead.push(v[i].f);
    s.first.push(i);
    let m = 0;
    for (let q = i; q < j; q++) m |= 1 << v[q].f;
    s.mask.push(m);
    i = j;
  }
  return s;
}

function noteConsistency(nt, nc, i) {
  const n = nt.length;
  const a = i >= MANIP_WINDOW ? i - MANIP_WINDOW : 0;
  const b = Math.min(n, i + MANIP_WINDOW + 1);
  let best = 0.0;
  for (let P = 1; P <= MANIP_PERIOD_MAX; P++) {
    if (b < a + P + 4) break;
    let miss = 0.0;
    let cnt = 0;
    for (let q = a; q + P < b; q++, cnt++) {
      if (q + P + 1 >= b) break;
      if (nc[q] !== nc[q + P] || nc[q + 1] !== nc[q + P + 1]) { miss += 1.0; continue; }
      const g1 = nt[q + 1] - nt[q], g2 = nt[q + P + 1] - nt[q + P];
      const med = 0.5 * (g1 + g2);
      const tol = Math.sqrt(MANIP_PACE * med * MANIP_PACE * med + MANIP_PACE_FLOOR_MS * MANIP_PACE_FLOOR_MS);
      miss += smoothstep01(Math.abs(g1 - g2) / tol);
    }
    best = Math.max(best, 1.0 - miss / cnt - MANIP_PERIOD_COST * (P - 1));
  }
  return best;
}

function strokeConsistency(hv, s) {
  const all = [];
  for (let h = 0; h < 2; h++) {
    for (let q = 0; q < hv[h].length; q++) {
      all.push({ t: hv[h][q].t, c: 2 * h + hv[h][q].f, h: h, q: q });
    }
  }
  all.sort((a, b) => a.t < b.t ? -1 : a.t > b.t ? 1 : a.c - b.c);
  for (let e = 0; e < all.length;) {
    let f = e + 1;
    while (f < all.length && all[f].t - all[e].t <= MANIP_FLAM_MS) all[f++].t = all[e].t;
    if (f - e > 1) {
      const sub = all.slice(e, f).sort((a, b) => a.c - b.c);
      for (let k = 0; k < sub.length; k++) all[e + k] = sub[k];
    }
    e = f;
  }
  const nt = new Array(all.length);
  const nc = new Array(all.length);
  for (let e = 0; e < all.length; e++) { nt[e] = all[e].t; nc[e] = all[e].c; }
  const per = [new Array(hv[0].length), new Array(hv[1].length)];
  for (let e = 0; e < all.length; e++) {
    per[all[e].h][all[e].q] = noteConsistency(nt, nc, e);
  }
  const out = [new Array(s[0].t.length), new Array(s[1].t.length)];
  for (let h = 0; h < 2; h++) {
    for (let k = 0; k < out[h].length; k++) {
      let sum = 0.0;
      for (let q = 0; q < s[h].size[k]; q++) sum += per[h][s[h].first[k] + q];
      out[h][k] = sum / s[h].size[k];
    }
  }
  return out;
}

function wristCost(v, s, cons, other, grid) {
  const n = s.t.length;
  const chord = new Array(n).fill(0.0);
  const manip = new Array(n).fill(0.0);
  const merged = new Array(n).fill(0.0);
  const strike = new Array(n).fill(0.0);
  for (let k = 0; k < n; k++) {
    let period = 0.0;
    if (k > 0) period = Math.max(period, s.t[k] - s.t[k - 1]);
    if (k + 1 < n) period = Math.max(period, s.t[k + 1] - s.t[k]);
    const phase = s.width[k] <= 0.0 ? 0.0 : period > 0.0 ? s.width[k] / period : 1.0;
    const near = 1.0 - smoothstep01(phase / CHORD_PHASE);
    const pair = s.size[k] === 2 && s.width[k] > 0.0;
    chord[k] = pair ? 0.0 : near;
    const loT = s.t[k] - 0.5 * s.width[k], hiT = s.t[k] + 0.5 * s.width[k];
    const q = firstNotBefore(other, loT);
    const across = q < other.length && other[q] > loT && other[q] < hiT;
    manip[k] = pair && !across
      ? 1.0 - (1.0 - near) * (1.0 - smoothstep01((cons[k] - MANIP_CONS_LO) / (MANIP_CONS_HI - MANIP_CONS_LO)))
      : 0.0;
    merged[k] = 1.0 - (1.0 - chord[k]) * (1.0 - manip[k]);
    strike[k] = s.size[k] === 1 ? 1.0 : smoothstep01((merged[k] - 0.2) / 0.6);
  }

  const run = new Array(n).fill(0.0);
  for (let f = 1; f <= 2; f <<= 1) {
    const fw = new Array(n).fill(0.0), bw = new Array(n).fill(0.0);
    for (let k = 0; k < n; k++) {
      if (s.mask[k] & f) {
        fw[k] = strike[k] * (1.0 + (k > 0 && (s.mask[k - 1] & f) ? fw[k - 1] : 0.0));
      }
    }
    for (let k = n - 1; k >= 0; k--) {
      if (s.mask[k] & f) {
        bw[k] = strike[k] * (1.0 + (k + 1 < n && (s.mask[k + 1] & f) ? bw[k + 1] : 0.0));
      }
    }
    for (let k = 0; k < n; k++) {
      if (s.mask[k] & f) run[k] = Math.max(run[k], fw[k] + bw[k] - strike[k]);
    }
  }

  const rep = new Array(n).fill(1.0);
  {
    const rt = [];
    const rm = [];
    const rowOf = new Array(v.length);
    for (let q = 0; q < v.length; q++) {
      if (rt.length === 0 || v[q].t !== rt[rt.length - 1]) { rt.push(v[q].t); rm.push(0); }
      rm[rm.length - 1] |= 1 << v[q].f;
      rowOf[q] = rt.length - 1;
    }
    const nr = rt.length;
    const jacked = new Array(nr).fill(0);
    for (let k = 0; k < nr; k++) {
      jacked[k] = (k > 0 && rm[k - 1] === rm[k]) || (k + 1 < nr && rm[k + 1] === rm[k]) ? 1 : 0;
    }
    const pace = (g1, g2) => 1.0 - smoothstep01(Math.max(g1, g2) / Math.max(Math.min(g1, g2), 1.0) - 2.0);
    const same = new Array(nr).fill(0.0);
    for (let k = 1; k < nr; k++) {
      if (rm[k] === rm[k - 1] || (jacked[k] && jacked[k - 1] && rm[k] !== 3 && rm[k - 1] !== 3)) {
        same[k] = pace(k >= 2 ? rt[k - 1] - rt[k - 2] : rt[k] - rt[k - 1], rt[k] - rt[k - 1]);
      }
    }
    const fw = new Array(nr).fill(0.0), bw = new Array(nr).fill(0.0);
    for (let k = 1; k < nr; k++) fw[k] = same[k] * (1.0 + fw[k - 1]);
    for (let k = nr - 1; k >= 1; k--) bw[k - 1] = same[k] * (1.0 + bw[k]);
    const sm = new Array(n).fill(0.0), sf = new Array(n).fill(0.0), sb = new Array(n).fill(0.0);
    for (let k = 1; k < n; k++) {
      if (s.mask[k] === s.mask[k - 1]) {
        sm[k] = pace(k >= 2 ? s.t[k - 1] - s.t[k - 2] : s.t[k] - s.t[k - 1], s.t[k] - s.t[k - 1]);
      }
    }
    for (let k = 1; k < n; k++) sf[k] = sm[k] * (1.0 + sf[k - 1]);
    for (let k = n - 1; k >= 1; k--) sb[k - 1] = sm[k] * (1.0 + sb[k]);
    for (let k = 0; k < n; k++) {
      const r = rowOf[s.first[k]];
      rep[k] = 1.0 + Math.max(fw[r] + bw[r], sf[k] + sb[k]);
    }
  }

  const rate = new Array(grid.length).fill(0.0);
  const rateM = new Array(grid.length).fill(0.0);
  const able = new Array(grid.length).fill(0.0);
  const mcurve = new Array(grid.length).fill(0.0);
  const jitw = new Array(grid.length).fill(0.0);
  for (let i = 0; i + 1 < n; i++) {
    const gap = s.t[i + 1] - s.t[i];
    const r = (s.mask[i + 1] & s.mask[i]) !== 0
      ? smoothstep01((run[i] - ANCHOR_RUN_LO) / (ANCHOR_RUN_HI - ANCHOR_RUN_LO))
      : 0.0;
    const a = 1.0 - (1.0 - chord[i]) * (1.0 - r);
    addSpan(able, grid, s.t[i], s.t[i + 1], a);
    addSpan(mcurve, grid, s.t[i], s.t[i + 1], manip[i]);
    const j = smoothstep01((rep[i] - JITTER_REP_LO) / (JITTER_REP_HI - JITTER_REP_LO));
    const share = gap > 0.0 && gap < JITTER_ONSET_MS ? Math.pow(gap / JITTER_ONSET_MS, JITTER_POW) : 1.0;
    addSpan(jitw, grid, s.t[i], s.t[i + 1], j * Math.min(1.0, (1.0 - share) / 0.1));
    const load = 1.0 + WRIST_CHORD_W * (s.size[i + 1] - 1.0);
    const off = s.size[i + 1] === 2 ? s.width[i + 1] / MANIP_TOL_MS : 0.0;
    const c = load * gapRate(gap, 0.0) *
      (gap > 0.0 ? Math.pow(WRIST_GAP_PIVOT_MS / gap, WRIST_GAP_POW - 2.0) : 1.0) *
      (1.0 - j * (1.0 - share));
    addSpan(rate, grid, s.t[i], s.t[i + 1], c);
    addSpan(rateM, grid, s.t[i], s.t[i + 1], c * (1.0 + Math.pow(off, MANIP_TOL_POW)));
  }
  const o = {
    cost: techSum(grid, rate),
    cost_manip: techSum(grid, rateM),
    able: windowAvg(grid, able, WRIST_BLEND_MS),
    manip: windowAvg(grid, mcurve, WRIST_BLEND_MS),
    jitw: windowAvg(grid, jitw, WRIST_BLEND_MS),
  };
  for (let i = 0; i < o.cost.length; i++) {
    o.cost[i] *= WRIST_W;
    o.cost_manip[i] *= WRIST_W;
  }
  return o;
}

function handCost(f, W, i) {
  const w = clamp(W.able[i], 0.0, 1.0), m = clamp(W.manip[i], 0.0, 1.0);
  const h = (1.0 - w) * ((1.0 - m) * f + m * Math.min(f, W.cost_manip[i])) + w * W.cost[i];
  const j = clamp(W.jitw[i], 0.0, 1.0);
  return (1.0 - j) * h + j * Math.min(h, W.cost_manip[i]);
}

function techniqueStrain(x, byCol, grid) {
  const hv = [[], []];
  const strokes = [null, null];
  for (let h = 0; h < 2; h++) {
    const v = hv[h];
    for (let c = 2 * h; c < 2 * h + 2; c++) {
      for (let q = 0; q < byCol[c].length; q++) {
        const n = byCol[c][q];
        v.push({ t: n.h, f: c - 2 * h, tail: n.t });
      }
    }
    v.sort((a, b) => a.t < b.t ? -1 : a.t > b.t ? 1 : a.f - b.f);
    strokes[h] = groupStrokes(v);
  }
  const cons = strokeConsistency(hv, strokes);
  const out = [new Array(grid.length).fill(0.0), new Array(grid.length).fill(0.0)];
  const rice = [new Array(grid.length).fill(0.0), new Array(grid.length).fill(0.0)];
  const able = [new Array(grid.length).fill(0.0), new Array(grid.length).fill(0.0)];
  for (let h = 0; h < 2; h++) {
    const v = hv[h];
    const J = repeatCost(v, grid, false);
    const S = motionCost(x, v, grid);
    const other = new Array(hv[1 - h].length);
    for (let q = 0; q < hv[1 - h].length; q++) other[q] = hv[1 - h][q].t;
    const W = wristCost(v, strokes[h], cons[h], other, grid);
    const Jr = repeatCost(v, grid, true);
    for (let i = 0; i < grid.length; i++) {
      out[h][i] = handCost(fingerMix(J[i], S[i]), W, i);
      rice[h][i] = handCost(fingerMix(Jr[i], S[i]), W, i);
      const w = clamp(W.able[i], 0.0, 1.0), m = clamp(W.manip[i], 0.0, 1.0);
      able[h][i] = w + (1.0 - w) * m;
    }
  }
  return { strain: out, able: able, rice: rice };
}

// --- Stamina ---

function mapLevel(grid, strain, w) {
  const n = strain[0].length;
  const both = new Array(n);
  for (let i = 0; i < n; i++) both[i] = 0.5 * (strain[0][i] + strain[1][i]);
  const g = windowAvg(grid, both, STAMINA_EASY_WINDOW_MS);
  let acc = 0.0, tw = 0.0;
  for (let h = 0; h < 2; h++) {
    for (let i = 0; i < n; i++) {
      if (!(g[i] > 0.0)) continue;
      const wd = Math.pow(g[i], STAMINA_LEVEL_POW) * w[h][i];
      acc += wd * g[i];
      tw += wd;
    }
  }
  if (tw <= 0.0 || acc <= 0.0) return 0.0;
  const easy = STAMINA_EASY * acc / tw;
  let acc5 = 0.0, tw5 = 0.0;
  for (let h = 0; h < 2; h++) {
    for (let i = 0; i < n; i++) {
      if (g[i] < easy) continue;
      const d = strain[h][i], d2 = d * d;
      acc5 += d2 * d2 * d * w[h][i];
      tw5 += w[h][i];
    }
  }
  if (tw5 <= 0.0 || acc5 <= 0.0) return 0.0;
  return Math.pow(acc5 / tw5, 0.2);
}

function runTank(grid, strain, level) {
  const modCurve = new Array(strain.length).fill(1.0);
  let tank = 1.0;
  let prev = 0.0;
  let work = 0.0;
  for (let i = 0; i < strain.length; i++) {
    const step = i === 0 ? 0.0 : (grid[i] - grid[i - 1]) / STAM_INTERVAL_MS;
    const avs = 0.5 * (prev + strain[i]);
    prev = strain[i];
    const rel = avs / level;
    if (rel > 1.0) {
      tank -= (rel - 1.0) * step / STAMINA_TANK;
    } else {
      const tau = STAMINA_REFILL_REST_MS + STAMINA_REFILL_LEVEL_MS * rel * rel;
      tank += (1.0 - tank) * (1.0 - Math.exp(-step * STAM_INTERVAL_MS / tau));
    }
    tank = Math.max(tank, 0.0);
    work += rel * step * STAM_INTERVAL_MS / 60000.0;
    modCurve[i] = (1.0 + (STAMINA_CAP - 1.0) * (1.0 - tank)) *
      (1.0 + STAMINA_DURABILITY * Math.sqrt(work));
  }
  return modCurve;
}

function applyStamina(grid, strain, w) {
  const level = STAMINA_PROP * mapLevel(grid, strain, w);
  if (!(level > 0.0)) return;
  for (let h = 0; h < 2; h++) {
    const mod = runTank(grid, strain[h], level);
    for (let i = 0; i < mod.length; i++) {
      strain[h][i] *= Math.max(0.0, 1.0 + STAMINA_GAIN * (mod[i] - 1.0));
    }
  }
}

// --- Hand combine ---

function handSync(able, rows, grid) {
  const s = new Array(able[0].length).fill(0.0);
  const sw = new Array(grid.length).fill(0.0);
  const pt = [], ch = [];
  for (let r = 1; r < rows.length; r++) {
    const a = rows[r - 1].mask, b = rows[r].mask;
    if (rows[r - 1].size !== 1 || rows[r].size !== 1) continue;
    pt.push(rows[r].t);
    ch.push(((a & 3) !== 0) !== ((b & 3) !== 0) ? 1.0 : 0.0);
  }
  const cum = new Array(ch.length + 1).fill(0.0);
  for (let k = 0; k < ch.length; k++) cum[k + 1] = cum[k] + ch[k];
  let lo = 0, hi = 0;
  for (let i = 0; i < grid.length; i++) {
    while (lo < pt.length && pt[lo] < grid[i] - SWITCH_WINDOW_MS) ++lo;
    while (hi < pt.length && pt[hi] <= grid[i] + SWITCH_WINDOW_MS) ++hi;
    sw[i] = hi > lo ? (cum[hi] - cum[lo]) / (hi - lo) : 0.0;
  }
  for (let i = 0; i < s.length; i++) {
    const a = clamp(0.5 * (able[0][i] + able[1][i]), 0.0, 1.0);
    s[i] = clamp((1.0 - SWITCH_MIX) * a + SWITCH_MIX * (1.0 - sw[i]), 0.0, 1.0);
  }
  return s;
}

function combineHands(strain, sync) {
  const out = new Array(strain[0].length).fill(0.0);
  for (let i = 0; i < out.length; i++) {
    const a = Math.max(strain[0][i], 0.0), b = Math.max(strain[1][i], 0.0);
    const hi = Math.max(a, b);
    if (hi <= 0.0) continue;
    if (Math.min(a, b) <= 0.0) { out[i] = hi; continue; }
    const s = clamp(sync[i], 0.0, 1.0);
    const p = HAND_P_ALT + (HAND_P_SYNC - HAND_P_ALT) * s;
    const lo = Math.min(a, b) / hi;
    out[i] = hi * Math.pow(1.0 + Math.pow(lo, p), 1.0 / p);
  }
  return out;
}

// --- Long notes ---

function holdCosts(x, byCol, noteSeq, grid) {
  const tailSeq = [];
  for (let i = 0; i < noteSeq.length; i++) {
    if (noteSeq[i].t >= 0) tailSeq.push(noteSeq[i]);
  }
  tailSeq.sort((p, q) => p.t - q.t);
  const Rstep = new Array(grid.length).fill(0.0);
  const Wstep = new Array(grid.length).fill(0.0);
  const Xstep = new Array(grid.length).fill(0.0);
  const Whstep = new Array(grid.length).fill(0.0);
  const Xhstep = new Array(grid.length).fill(0.0);
  const invX = 1.0 / x;
  const sigmoid = (I) => 1.0 / (1.0 + Math.exp(-5.0 * (I - REL_MID)));

  const colTimes = [[], [], [], []];
  for (let k = 0; k < 4; k++) colTimes[k] = headTimes(byCol[k]);

  const rel = [];
  const Ilist = [];
  for (let i = 0; i < tailSeq.length; i++) {
    const n = tailSeq[i];
    const len = n.t - n.h;
    if (len <= LN_TAP_MS) continue;
    let hj = 1e9;
    const times = colTimes[n.k];
    const idx = firstNotBefore(times, n.h);
    if (idx + 1 < times.length) hj = times[idx + 1];
    const sH = sigmoid(0.001 * (len - LN_TAP_MS) * invX);
    const sT = sigmoid(0.001 * Math.max(hj - n.t, 0.0) * invX);
    rel.push(n);
    Ilist.push((sH + REL_GAP_WEIGHT * sT) / (1.0 + REL_GAP_WEIGHT));
  }
  for (let i = 0; i + 1 < rel.length; i++) {
    const tStart = rel[i].t, tEnd = rel[i + 1].t;
    if (tEnd <= tStart) continue;
    const deltaR = 0.001 * (tEnd - tStart);
    const val = REL_GAIN * 0.08 / Math.sqrt(deltaR) * invX *
      (1.0 + 0.8 * (Ilist[i] + Ilist[i + 1]));
    addSpan(Rstep, grid, tStart, tEnd, val);
  }

  for (let i = 0; i < noteSeq.length; i++) {
    const n = noteSeq[i];
    if (n.t < 0) continue;
    const th = n.h;
    addSpan(Wstep, grid, th, th + 1.0, 1000.0 * LN_WEIGHT);
    if (n.t - n.h > LN_TAP_MS) addSpan(Whstep, grid, th, th + 1.0, 1000.0 * LN_WEIGHT);
  }

  const holds = [[], [], [], []];
  for (let k = 0; k < 4; k++) {
    for (let i = 0; i < byCol[k].length; i++) {
      if (byCol[k][i].t >= 0) holds[k].push(byCol[k][i]);
    }
  }
  const cur = [0, 0, 0, 0];
  for (let p = 0; p < noteSeq.length; p++) {
    const press = noteSeq[p];
    const t = press.h;
    let sum = 0.0, worst = 0.0, sumH = 0.0, worstH = 0.0;
    for (let k = 0; k < 4; k++) {
      if (k === press.k) continue;
      const hk = holds[k];
      while (cur[k] < hk.length && hk[cur[k]].t < t) ++cur[k];
      if (cur[k] >= hk.length) continue;
      const h = hk[cur[k]];
      const d = Math.min(t - h.h, h.t - t);
      if (d <= 0.0) continue;
      const pair = HOLD_PRESS_W[k][press.k] * Math.min(1.0, d / LX_RAMP_MS);
      sum += pair;
      worst = Math.max(worst, pair);
      if (h.t - h.h > LN_TAP_MS) { sumH += pair; worstH = Math.max(worstH, pair); }
    }
    if (sum <= 0.0) continue;
    const acc = worst + LX_STACK * (sum - worst);
    addSpan(Xstep, grid, t, t + 1.0, 1000.0 * LX_GAIN * acc);
    const accH = worstH + LX_STACK * (sumH - worstH);
    addSpan(Xhstep, grid, t, t + 1.0, 1000.0 * LX_GAIN * accH);
  }

  return {
    rel: windowSum(grid, Rstep, WINDOW_MS, 0.001),
    weight: windowSum(grid, Wstep, WINDOW_MS, 0.001),
    cross: windowSum(grid, Xstep, WINDOW_MS, 0.001),
    weight_held: windowSum(grid, Whstep, WINDOW_MS, 0.001),
    cross_held: windowSum(grid, Xhstep, WINDOW_MS, 0.001),
  };
}

// --- Rating aggregation ---

function binStrain(strain) {
  const bin = new Array(strain.length).fill(-1);
  const lo = Math.log(1e-4), step = Math.log(1.01);
  const groups = new Map();
  for (let i = 0; i < strain.length; i++) {
    if (strain[i] > 1e-4) {
      const key = Math.trunc((Math.log(strain[i]) - lo) / step);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(i);
    }
  }
  const keys = Array.from(groups.keys()).sort((a, b) => a - b);
  const dp = [];
  for (let q = 0; q < keys.length; q++) {
    const idx = groups.get(keys[q]);
    let sum = 0.0;
    for (let i = 0; i < idx.length; i++) sum += strain[idx[i]];
    for (let i = 0; i < idx.length; i++) bin[idx[i]] = dp.length;
    dp.push(Math.pow(sum / idx.length, AGG_POWER));
  }
  return { bin: bin, dp: dp };
}

function solveSkill(bw, dp, meanW) {
  const target = AGG_TARGET_LOSS * meanW;
  let cap = 0.0, dmax = 0.0;
  for (let b = 0; b < bw.length; b++) {
    if (bw[b] > 0.0) { cap += bw[b]; dmax = Math.max(dmax, dp[b]); }
  }
  if (cap <= target || dmax <= 0.0) return 0.0;
  let lo = Math.log(dmax) - 200.0, hi = Math.log(dmax) + 60.0;
  for (let it = 0; it < SOLVE_STEPS; it++) {
    const mid = 0.5 * (lo + hi), inv = Math.exp(-mid);
    let loss = 0.0;
    for (let b = 0; b < bw.length; b++) {
      if (bw[b] > 0.0) loss += bw[b] * (1.0 - Math.exp(-0.05 * dp[b] * inv));
    }
    if (loss > target) lo = mid; else hi = mid;
  }
  return Math.exp(0.5 * (lo + hi) / AGG_POWER);
}

function ratingFromBins(pd, w, totalNotes, normW) {
  if (normW === undefined) normW = 0.0;
  let totalW = 0.0;
  for (let i = 0; i < w.length; i++) totalW += w[i];
  if (totalW <= 0.0) return 0.0;
  const bw = new Array(pd.dp.length).fill(0.0);
  for (let i = 0; i < w.length; i++) {
    if (pd.bin[i] >= 0) bw[pd.bin[i]] += w[i];
  }
  let raw = solveSkill(bw, pd.dp, normW > 0.0 ? normW : totalW);
  raw *= totalNotes / (totalNotes + NOTE_DAMP_N);
  return raw * 0.975 * RATING_SCALE;
}

function noteWeights(grid, notes) {
  const ht = headTimes(notes);
  const n = grid.length;
  const w = new Array(n).fill(0.0);
  let lo = 0, hi = 0;
  for (let i = 0; i < n; i++) {
    while (lo < ht.length && ht[lo] < grid[i] - WINDOW_MS) ++lo;
    while (hi < ht.length && ht[hi] < grid[i] + WINDOW_MS) ++hi;
    const gap = i === 0 ? (grid[1] - grid[0]) / 2.0
      : i === n - 1 ? (grid[n - 1] - grid[n - 2]) / 2.0
        : (grid[i + 1] - grid[i - 1]) / 2.0;
    w[i] = (hi - lo) * gap;
  }
  return w;
}

function skillsetRating(pd, wSkill, totalW, totalNotes, overall) {
  let sumW = 0.0;
  for (let i = 0; i < wSkill.length; i++) sumW += wSkill[i];
  const share = totalW > 0.0 ? sumW / totalW : 0.0;
  const credit = Math.min(share + 2.0 * share * share * (1.0 - share), 1.0);
  const norm = Math.pow(sumW, SKILLSET_SHARE_POW) * Math.pow(totalW, 1.0 - SKILLSET_SHARE_POW);
  return Math.min(ratingFromBins(pd, wSkill, totalNotes * credit, norm), overall);
}

function ratingPoints(raw) {
  return raw > 0.0 ? SCALE_A * Math.log1p(raw / SCALE_C) : 0.0;
}

function strainPoints(strain) {
  return ratingPoints(strain * 0.975 * RATING_SCALE);
}

// --- Pattern classifier ---

function sigmoid(z) {
  return 1.0 / (1.0 + Math.exp(-z));
}

function sharpenSplit(b) {
  return 0.5 + 0.5 * Math.tanh(JACK_BINARY_SHARP * (b - 0.5)) / Math.tanh(0.5 * JACK_BINARY_SHARP);
}

function transitionIsJack(a, b) {
  return (a.mask & b.mask) !== 0;
}

function unforcedOverlap(a, b) {
  return columnCount(a.mask & b.mask) - Math.max(0, a.size + b.size - 4);
}

function minijackPair(a, b) {
  if (unforcedOverlap(a, b) > 0) return true;
  return Math.min(a.size, b.size) === 2 && Math.max(a.size, b.size) === 3;
}

function jackFlags(rows) {
  const f = [];
  if (rows.length < 2) return f;
  for (let i = 0; i + 1 < rows.length; i++) {
    f.push(transitionIsJack(rows[i], rows[i + 1]) ? 1 : 0);
  }
  return f;
}

function windowWeight(dt) {
  const slack = WINDOW_MS - Math.abs(dt);
  if (slack >= WINDOW_TAPER_MS) return 1.0;
  return slack > 0.0 ? slack / WINDOW_TAPER_MS : 0.0;
}

function windowMean(rows, times, center, weightFn) {
  const lo = firstNotBefore(times, center - WINDOW_MS);
  const hi = firstAfter(times, center + WINDOW_MS);
  if (hi <= lo) return 1.0;
  let s = 0.0, n = 0.0;
  for (let i = lo; i < hi; i++) {
    const w = windowWeight(times[i] - center);
    s += w * weightFn(rows[i]);
    n += w;
  }
  return n > 0.0 ? s / n : 1.0;
}

function windowDensity(rows, times, center) {
  return windowMean(rows, times, center, (r) => r.size);
}

function windowJumpDensity(rows, times, center) {
  return windowMean(rows, times, center, (r) => r.size === 2 ? 2.0 : 1.0);
}

function handstreamFlags(rows) {
  const n = rows.length;
  const hs = new Array(n < 2 ? 0 : n - 1).fill(0);
  if (n < 2) return hs;
  const FAR = n + 1;
  const dist = new Array(n).fill(FAR);
  let last = -FAR;
  for (let i = 0; i < n; i++) {
    if (rows[i].size >= 3) last = i;
    dist[i] = i - last;
  }
  last = 2 * FAR;
  for (let i = n - 1; i >= 0; i--) {
    if (rows[i].size >= 3) last = i;
    dist[i] = Math.min(dist[i], last - i);
  }
  for (let i = 0; i + 1 < n; i++) {
    hs[i] = Math.min(dist[i], dist[i + 1]) <= HANDSTREAM_REACH ? 1 : 0;
  }
  return hs;
}

function anchorRunLengths(rows) {
  const best = new Array(rows.length).fill(1);
  for (let c = 0; c < 4; c++) {
    let i = 0;
    while (i < rows.length) {
      if (!(rows[i].mask & (1 << c))) { ++i; continue; }
      let j = i;
      while (j < rows.length && (rows[j].mask & (1 << c))) ++j;
      const len = j - i;
      for (let q = i; q < j; q++) best[q] = Math.max(best[q], len);
      i = j;
    }
  }
  return best;
}

function windowAnchorLength(rows, times, center, fullRuns) {
  const lo = firstNotBefore(times, center - WINDOW_MS);
  const hi = firstAfter(times, center + WINDOW_MS);
  if (hi - lo < 2) return 1.0;
  let best = 1;
  const streak = [0, 0, 0, 0];
  for (let i = lo; i < hi; i++) {
    for (let c = 0; c < 4; c++) {
      streak[c] = rows[i].mask & (1 << c) ? streak[c] + 1 : 0;
      best = Math.max(best, streak[c]);
    }
  }
  let full = 1;
  for (let i = lo; i < hi; i++) full = Math.max(full, fullRuns[i]);
  return (1.0 - ANCHOR_FULL_RUNS) * best + ANCHOR_FULL_RUNS * full;
}

function forcedJackTransitions(rows) {
  const n = rows.length;
  const forced = new Array(n === 0 ? 0 : n - 1).fill(0);
  let i = 0;
  while (i < n) {
    if (rows[i].size !== 2) { ++i; continue; }
    const start = i;
    let end = i;
    while (end + 1 < n && rows[end + 1].size === 2) ++end;
    let left = start;
    let entered = false;
    if (start >= 2 && rows[start - 1].size === 1 && transitionIsJack(rows[start - 2], rows[start - 1])) {
      left = start - 1; entered = true;
    } else if (start >= 1 && transitionIsJack(rows[start - 1], rows[start])) {
      left = start; entered = true;
    }
    let right = end;
    let exited = false;
    if (end + 2 < n && rows[end + 1].size === 1 && transitionIsJack(rows[end + 1], rows[end + 2])) {
      right = end + 1; exited = true;
    } else if (end + 1 < n && transitionIsJack(rows[end], rows[end + 1])) {
      right = end; exited = true;
    }
    if (entered && exited) {
      for (let j = left; j < right && j < forced.length; j++) forced[j] = 1;
    }
    i = end + 1;
  }
  return forced;
}

function forcedBracketedStreamTransitions(rows, isJack) {
  const n = rows.length;
  const forced = new Array(n === 0 ? 0 : n - 1).fill(0);
  if (n < 2) return forced;
  let i = 0;
  const m = n - 1;
  while (i < m) {
    if (isJack[i]) { ++i; continue; }
    let j = i;
    while (j < m && !isJack[j]) ++j;
    const leftJack = i >= 1 && isJack[i - 1];
    const rightJack = j < m && isJack[j];
    if (leftJack && rightJack && j - i <= STREAM_BRACKET_MAX) {
      for (let q = i; q < j; q++) forced[q] = 1;
    }
    i = j;
  }
  return forced;
}

function graceMerge(rows) {
  const g = { rows: [], weight: [], any: false };
  const n = rows.length;
  if (n < 2) { g.rows = rows; return g; }
  const m = n - 1;
  const gap = new Array(m);
  const deg = new Array(m).fill(0.0);
  for (let i = 0; i < m; i++) gap[i] = rows[i + 1].t - rows[i].t;
  for (let i = 0; i < m; i++) {
    let before = 0.0, after = 0.0;
    for (let k = 1; k <= GRACE_REACH; k++) {
      if (i >= k) before = Math.max(before, gap[i - k]);
      if (i + k < m) after = Math.max(after, gap[i + k]);
    }
    const ref = (before > 0.0 && after > 0.0) ? Math.min(before, after) : Math.max(before, after);
    if (ref <= 0.0) continue;
    const rel = Math.min(Math.max(1.0 - (gap[i] / ref) / GRACE_RATIO, 0.0), 1.0);
    const cap = Math.min(Math.max((GRACE_MAX_MS - gap[i]) / (GRACE_MAX_MS - GRACE_FULL_MS), 0.0), 1.0);
    deg[i] = rel * cap;
  }
  const gdeg = [];
  for (let i = 0; i < n;) {
    const cur = { t: rows[i].t, mask: rows[i].mask, size: rows[i].size };
    let d = 1.0;
    let j = i;
    while (j + 1 < n && deg[j] > 0.0 && !(cur.mask & rows[j + 1].mask) &&
           rows[j + 1].t - rows[i].t <= GRACE_GROUP_MAX_MS) {
      cur.mask |= rows[j + 1].mask;
      d = Math.min(d, deg[j]);
      ++j;
    }
    cur.size = columnCount(cur.mask);
    g.rows.push(cur);
    gdeg.push(j > i ? d : 0.0);
    if (j > i) g.any = true;
    i = j + 1;
  }
  g.weight = new Array(g.rows.length - 1).fill(0.0);
  for (let k = 0; k + 1 < g.rows.length; k++) g.weight[k] = Math.max(gdeg[k], gdeg[k + 1]);
  return g;
}

function graceCurve(g, grid) {
  const on = new Array(g.weight.length);
  for (let i = 0; i < on.length; i++) on[i] = g.weight[i] > 0.0 ? 1.0 : 0.0;
  const times = rowTimes(g.rows);
  const num = windowAvg(grid, stepsToGrid(times, g.weight, grid), WINDOW_MS);
  const den = windowAvg(grid, stepsToGrid(times, on, grid), WINDOW_MS);
  for (let i = 0; i < num.length; i++) num[i] = den[i] > 1e-9 ? num[i] / den[i] : 0.0;
  return num;
}

function offInteger(gA, gB) {
  const lo = Math.min(gA, gB), hi = Math.max(gA, gB);
  if (lo <= 0.0) return 0.0;
  const prop = hi / lo;
  if (prop > TECH_BREAK_RATIO) return 0.0;
  let d = Math.abs(prop - Math.round(prop));
  d -= TECH_RES_GAIN * prop * Math.sqrt(1.0 / (lo * lo) + 1.0 / (hi * hi));
  if (d <= 0.0) return 0.0;
  const s = Math.sin(PI * d);
  return s * s;
}

function rect(v, deadband) {
  if (v <= deadband) return 0.0;
  return (v - deadband) / (1.0 - deadband);
}

function speedGate(gap) {
  if (gap <= TECH_SPEED_FLOOR_MS) return 1.0;
  if (gap >= 2.0 * TECH_SPEED_FLOOR_MS) return 0.0;
  return 1.0 - (gap - TECH_SPEED_FLOOR_MS) / TECH_SPEED_FLOOR_MS;
}

function chaosChannel(gaps) {
  const out = new Array(gaps.length).fill(0.0);
  for (let i = 1; i < gaps.length; i++) {
    out[i] = rect(offInteger(gaps[i], gaps[i - 1]), TECH_CHAOS_DEADBAND) * speedGate(gaps[i]);
  }
  return out;
}

function minijackChannel(rows, gaps, isJack) {
  const n = gaps.length;
  const out = new Array(n).fill(0.0);
  let i = 0;
  while (i < n) {
    if (!isJack[i]) { ++i; continue; }
    let j = i;
    while (j < n && isJack[j]) ++j;
    let chosen = true;
    for (let k = i; k < j; k++) {
      if (!minijackPair(rows[k], rows[k + 1])) { chosen = false; break; }
    }
    const flanked = i >= 1 && !isJack[i - 1] && j < n && !isJack[j];
    if (chosen && flanked && j - i <= TECH_MINIJACK_MAX_RUN) {
      const change = Math.max(offInteger(gaps[i], gaps[i - 1]), offInteger(gaps[j - 1], gaps[j]));
      const v = TECH_MINIJACK_FLOOR + (1.0 - TECH_MINIJACK_FLOOR) * change;
      const lo = i >= TECH_BALANCE_ROWS ? i - TECH_BALANCE_ROWS : 0;
      const hi = Math.min(n, j + TECH_BALANCE_ROWS);
      let js = 0.0;
      for (let q = lo; q < hi; q++) js += isJack[q] ? 1.0 : 0.0;
      const jf = js / (hi - lo);
      const keep = Math.min(Math.max((TECH_MINIJACK_JACK_HI - jf) /
        (TECH_MINIJACK_JACK_HI - TECH_MINIJACK_JACK_LO), 0.0), 1.0);
      for (let k = i; k < j; k++) out[k] = v * keep * speedGate(gaps[k]);
    }
    i = j;
  }
  return out;
}

function balanceChannel(rows, isJack) {
  const n = rows.length === 0 ? 0 : rows.length - 1;
  const out = new Array(n).fill(0.0);
  if (n < 1) return out;
  const log4 = Math.log(4.0);
  const R = TECH_BALANCE_ROWS;
  for (let i = 0; i < n; i++) {
    const lo = i + 1 >= R ? i + 1 - R : 0;
    const hi = Math.min(i + R + 1, rows.length);
    const cnt = [0.0, 0.0, 0.0, 0.0];
    let total = 0.0;
    for (let r = lo; r < hi; r++) {
      for (let c = 0; c < 4; c++) {
        if (rows[r].mask & (1 << c)) { cnt[c] += 1.0; total += 1.0; }
      }
    }
    const gate = Math.min((hi - lo) / (2 * R), 1.0);
    if (gate <= 0.0 || total <= 0.0) continue;
    const hand = Math.abs((cnt[0] + cnt[1]) - (cnt[2] + cnt[3])) / total;
    let entropy = 0.0;
    for (let c = 0; c < 4; c++) {
      if (cnt[c] > 0.0) {
        const p = cnt[c] / total;
        entropy += -p * Math.log(p);
      }
    }
    const finger = 1.0 - entropy / log4;
    const tHi = Math.min(hi, n);
    let js = 0.0;
    for (let q = lo; q < tHi; q++) js += isJack[q] ? 1.0 : 0.0;
    const jackFrac = tHi > lo ? js / (tHi - lo) : 0.0;
    out[i] = rect(0.5 * (hand + finger), TECH_BALANCE_DEADBAND) * (1.0 - jackFrac) * gate;
  }
  return out;
}

function technicalRaw(rows, isJack) {
  const n = rows.length === 0 ? 0 : rows.length - 1;
  const out = new Array(n).fill(0.0);
  if (n < 1) return out;
  const gaps = new Array(n);
  for (let i = 0; i < n; i++) gaps[i] = rows[i + 1].t - rows[i].t;
  const ch = chaosChannel(gaps);
  const mj = minijackChannel(rows, gaps, isJack);
  const ba = balanceChannel(rows, isJack);
  for (let i = 0; i < n; i++) {
    out[i] = TECH_CHAOS_W * ch[i] + TECH_MINIJACK_W * mj[i] + TECH_BALANCE_W * ba[i];
  }
  return out;
}

function membershipsOf(rows, grid) {
  const memb = [];
  for (let k = 0; k < NUM_PATTERN_SKILLSETS; k++) memb.push(new Array(grid.length).fill(0.0));
  if (rows.length < 2) return memb;
  const n = rows.length - 1;
  const times = rowTimes(rows);
  const jack = jackFlags(rows);
  const forced = forcedJackTransitions(rows);
  const bracketed = forcedBracketedStreamTransitions(rows, jack);
  const hs = handstreamFlags(rows);
  const fullRuns = anchorRunLengths(rows);
  const per = [];
  for (let k = 0; k < NUM_PATTERN_SKILLSETS; k++) per.push(new Array(n).fill(0.0));
  per[SS_TECHNICAL] = technicalRaw(rows, jack);
  for (let i = 0; i < n; i++) {
    const a = rows[i];
    const b = rows[i + 1];
    const center = 0.5 * (a.t + b.t);
    if (jack[i] || forced[i] || bracketed[i] || Math.max(a.size, b.size) >= 4) {
      const anchor = windowAnchorLength(rows, times, center, fullRuns);
      const density = windowDensity(rows, times, center);
      const blend = sharpenSplit(
        JACK_ANCHOR_W * sigmoid(JACK_ANCHOR_SLOPE * (anchor - JACK_ANCHOR_MID)) +
        (1.0 - JACK_ANCHOR_W) * sigmoid(JACK_DENSITY_SLOPE * (density - JACK_DENSITY_MID)));
      per[SS_CHORDJACK][i] = blend;
      per[SS_SPEEDJACK][i] = 1.0 - blend;
    } else if (hs[i]) {
      per[SS_HANDSTREAM][i] = 1.0;
    } else {
      const jd = windowJumpDensity(rows, times, center);
      const js = sigmoid(JS_SPLIT_SLOPE * (jd - STREAM_JS_DENSITY));
      per[SS_JUMPSTREAM][i] = js;
      per[SS_STREAM][i] = 1.0 - js;
    }
  }
  for (let k = 0; k < NUM_PATTERN_SKILLSETS; k++) {
    memb[k] = windowAvg(grid, stepsToGrid(times, per[k], grid), WINDOW_MS);
  }
  for (let i = 0; i < memb[SS_TECHNICAL].length; i++) {
    memb[SS_TECHNICAL][i] = 1.0 - Math.exp(-TECH_GAIN * memb[SS_TECHNICAL][i]);
  }
  return memb;
}

function patternMemberships(notes, grid) {
  const rows = buildRows(notes);
  const gm = membershipsOf(rows, grid);
  const grace = graceMerge(rows);
  if (grace.any) {
    const gw = graceCurve(grace, grid);
    const gg = membershipsOf(grace.rows, grid);
    for (let k = 0; k < NUM_PATTERN_SKILLSETS; k++) {
      for (let i = 0; i < gm[k].length; i++) {
        gm[k][i] += gw[i] * (gg[k][i] - gm[k][i]);
      }
    }
  }
  return gm;
}

function releaseMembership(notes, rel, crossHeld, weightHeld, grid) {
  let mask = new Array(grid.length).fill(0.0);
  for (let q = 0; q < notes.length; q++) {
    const n = notes[q];
    if (n.t < 0 || n.t - n.h <= LN_TAP_MS) continue;
    const lo = firstNotBefore(grid, n.h);
    const hi = firstAfter(grid, n.t + RELEASE_TAIL_MS);
    for (let i = lo; i < hi; i++) mask[i] = 1.0;
  }
  mask = windowAvg(grid, mask, WINDOW_MS);
  const gated = new Array(grid.length).fill(0.0);
  let gmax = 0.0;
  for (let i = 0; i < gated.length; i++) {
    gated[i] = rel[i] * mask[i] + crossHeld[i] + RELEASE_MEMB_WEIGHT * weightHeld[i];
    gmax = Math.max(gmax, gated[i]);
  }
  if (gmax > 0.0) {
    for (let i = 0; i < gated.length; i++) gated[i] /= gmax;
  }
  return gated;
}

// --- Full analysis ---

function analyse(notes) {
  const a = {
    rating: 0.0,
    rating_rice: 0.0,
    skillsets: new Array(NUM_SKILLSETS).fill(0.0),
    grid: [],
    graph: [],
  };
  const seq = [];
  const last = [-1, -1, -1, -1];
  for (let i = 0; i < notes.length; i++) {
    const n = notes[i];
    const j = last[n.k];
    if (j >= 0 && n.h - seq[j].h <= DUP_MS) {
      seq[j].t = Math.max(seq[j].t, n.t);
      continue;
    }
    last[n.k] = seq.length;
    seq.push({ k: n.k, h: n.h, t: n.t });
  }
  if (seq.length < 2) return a;

  const byCol = [[], [], [], []];
  const byHand = [[], []];
  let end = 0;
  let anyLn = false;
  for (let i = 0; i < seq.length; i++) {
    const n = seq[i];
    byCol[n.k].push(n);
    byHand[n.k >> 1].push(n);
    end = Math.max(end, n.h, n.t);
    anyLn = anyLn || n.t >= 0;
  }
  if (seq.length > MAX_NOTES || Math.floor((end + 1000.0) / GRID_MS) + 1 > MAX_GRID_POINTS) {
    return a;
  }
  const grid = a.grid;
  for (let t = 0.0; t <= end + 1000.0; t += GRID_MS) grid.push(t);
  const x = hitWindowUnit();

  const tech = techniqueStrain(x, byCol, grid);
  const strain = tech.strain;
  const able = tech.able;
  const strainRice = tech.rice;

  const holds = [null, null];
  for (let h = 0; h < 2; h++) {
    const cols = [[], [], [], []];
    for (let c = 2 * h; c < 2 * h + 2; c++) cols[c] = byCol[c];
    holds[h] = holdCosts(x, cols, byHand[h], grid);
    for (let i = 0; i < grid.length; i++) {
      const l = holds[h].rel[i] + holds[h].weight[i] + holds[h].cross[i];
      if (l > 0.0) strain[h][i] += LN_W * Math.pow(l, LN_X);
    }
  }
  const rested = [strain[0].slice(), strain[1].slice()];

  const w = [noteWeights(grid, byHand[0]), noteWeights(grid, byHand[1])];
  applyStamina(grid, strain, w);
  if (anyLn) applyStamina(grid, strainRice, w);

  const rows = buildRows(seq);
  const sync = handSync(able, rows, grid);
  const all = combineHands(strain, sync);
  const allRice = anyLn ? combineHands(strainRice, sync) : all;
  a.graph = combineHands(rested, sync);
  for (let i = 0; i < a.graph.length; i++) a.graph[i] = strainPoints(a.graph[i]);

  const weights = noteWeights(grid, seq);
  const tn = seq.length;
  const pd = binStrain(all);
  const pdRice = anyLn ? binStrain(allRice) : pd;
  const raw = ratingFromBins(pd, weights, tn);
  const rawRice = anyLn ? ratingFromBins(pdRice, weights, tn) : raw;
  a.rating = ratingPoints(raw);
  a.rating_rice = ratingPoints(rawRice);

  const memberships = new Array(NUM_SKILLSETS);
  const pm = patternMemberships(seq, grid);
  for (let k = 0; k < NUM_PATTERN_SKILLSETS; k++) memberships[k] = pm[k];
  const rel = new Array(grid.length).fill(0.0);
  const crossHeld = new Array(grid.length).fill(0.0);
  const weightHeld = new Array(grid.length).fill(0.0);
  for (let h = 0; h < 2; h++) {
    const hc = holds[h];
    for (let i = 0; i < grid.length; i++) {
      rel[i] += hc.rel[i];
      crossHeld[i] += hc.cross_held[i];
      weightHeld[i] += hc.weight_held[i];
    }
  }
  memberships[SS_RELEASE] = releaseMembership(seq, rel, crossHeld, weightHeld, grid);

  let totalW = 0.0;
  for (let i = 0; i < weights.length; i++) totalW += weights[i];
  for (let s = 0; s < NUM_SKILLSETS; s++) {
    const ws = new Array(grid.length).fill(0.0);
    for (let i = 0; i < grid.length; i++) ws[i] = weights[i] * Math.max(memberships[s][i], 0.0);
    a.skillsets[s] = ratingPoints(
      skillsetRating(s === SS_RELEASE ? pd : pdRice, ws, totalW, tn, raw));
  }
  return a;
}

// --- Dan conversion (dan_scale.py + daniel.py) ---

function pointsToRaw(points) {
  return points > 0.0 ? POINTS_C * Math.expm1(points / POINTS_A) : 0.0;
}

function toDan(raw) {
  if (!(raw > 0.0)) return 0.0;
  const x = (Math.log(raw) - DAN_LNR0) / DAN_STEP;
  const last = DAN_KNOT.length - 1;
  if (x <= 0.0) return DAN_KNOT[0] + DAN_SLOPE_LO * DAN_STEP * x;
  if (x >= last) return DAN_KNOT[last] + DAN_SLOPE_HI * DAN_STEP * (x - last);
  const i = Math.floor(x);
  const f = x - i;
  return DAN_KNOT[i] + f * (DAN_KNOT[i + 1] - DAN_KNOT[i]);
}

function getDanFromDiff(diff) {
  if (diff < DAN_BOUNDARIES[0][0]) return { label: '<' + DAN_ORDER[0] + ' Low', numeric: 'N/A' };
  if (diff >= DAN_BOUNDARIES[DAN_BOUNDARIES.length - 1][1]) return { label: '? ? ? ? ?', numeric: 'N/A' };
  for (let i = 0; i < DAN_ORDER.length; i++) {
    const lower = DAN_BOUNDARIES[i][0], upper = DAN_BOUNDARIES[i][1];
    if (lower <= diff && diff < upper) {
      const dan = DAN_ORDER[i];
      const mean = DAN_MEANS[dan];
      let t = diff < mean
        ? 0.5 * (diff - lower) / (mean - lower)
        : 0.5 + 0.5 * (diff - mean) / (upper - mean);
      t = Math.max(0.0, Math.min(t, 1.0));
      const numeric = Math.round((DAN_ORDER_START + i + t) * 100) / 100;
      const label = t < 1 / 3 ? dan + ' Low' : t < 2 / 3 ? dan + ' Mid' : dan + ' High';
      return { label: label, numeric: numeric };
    }
  }
  return { label: '? ? ? ? ?', numeric: 'N/A' };
}

// notes: webmania beatmap notes ({ key, startTime, endTime }).
// rate: playback rate (1.5 = DT, 0.75 = HT, etc.).
function calculate(notes, rate) {
  if (rate === undefined || rate === null) rate = 1.0;
  if (!Array.isArray(notes) || notes.length < 2) return null;
  const raw = [];
  let maxTime = 0;
  for (let i = 0; i < notes.length; i++) {
    const n = notes[i];
    let h = n.startTime;
    let t = (n.endTime !== undefined && n.endTime !== null && n.endTime > n.startTime) ? n.endTime : -1;
    if (rate !== 1.0) {
      h = Math.floor(h / rate);
      if (t >= 0) t = Math.floor(t / rate);
    }
    if (h < 0) throw new Error('negative note time');
    if (t >= 0 && t < h) t = -1;
    if (h > maxTime) maxTime = h;
    if (t > maxTime) maxTime = t;
    raw.push({ k: n.key, h: h, t: t });
  }
  if (raw.length > MAX_NOTES || Math.floor((maxTime + 1000.0) / GRID_MS) + 1 > MAX_GRID_POINTS) {
    return null;
  }
  raw.sort((a, b) => a.h !== b.h ? a.h - b.h : a.k - b.k);
  const result = analyse(raw);
  const danRating = toDan(pointsToRaw(result.rating));
  const dan = getDanFromDiff(danRating);
  return {
    rating: result.rating,
    rating_rice: result.rating_rice,
    skillsets: result.skillsets,
    danRating: danRating,
    dan: dan,
  };
}

export default {
  calculate,
  analyse,
  toDan,
  pointsToRaw,
  getDanFromDiff,
};
