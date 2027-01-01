'use strict';
// breeding-engine.js: the Breeding planner's calculations. Pure logic: no network, no AI, no page. Quality is an integer in thousandths (3.843 -> 3843).
//
// From 4horizon_breeding_engine_spec_v3.md (section 13), with the changes the owner agreed to on 2026-12-23:
//   - rolls in steps of 0.001 (RULES.step 1), their sum CUT to 0.01, never rounded: since the game update of 2026-12-24 a quality counts with 2 decimals (3.999 is 3.99), for the
//     difference between the parents and for the child. Step 10 gives v3's own 0.01 rolls: the tests use it to compare with v3's numbers;
//   - a limit by the Adupokes and stones on hand (pos.stock); with few Adupokes the plan also finds from which quality they are worth using (pos.adFrom);
//   - a +1 IV is never wasted on a stat already at 32 (owner's fact);
//   - the numbers (cap, bonuses, costs) come from the game's data (setRules), not from a table in here;
//   - the raws (caught, never bred) are kept sorted, so a box of thousands is as quick as a small one.

// ---------- 1. rules ----------
const RULES = {
  cap: 5000, maxGap: 200, eggHours: 6, step: 1,
  options: {                       // rolls in hundredths, inclusive; several rolls are ADDED. units: 1 = one set of stones (and the gold of one breeding)
    N:  { rolls: [[5, 10]],           units: 1, ad: 0 },
    D:  { rolls: [[10, 20]],          units: 2, ad: 0 },
    NA: { rolls: [[5, 10], [5, 20]],  units: 1, ad: 1 },
    DA: { rolls: [[10, 20], [5, 20]], units: 2, ad: 1 }
  }
};
const ORDER = ['N', 'D', 'NA', 'DA'];            // cheapest first
const PMF = {}, MIN = {}, MAX = {}, AVG = {};

function pmfOf(rolls, step) {                     // -> [{r: thousandths, p}]
  let m = new Map([[0, 1]]);
  for (const [a, b] of rolls) {
    const n = new Map(), k = Math.round((b - a) * 10 / step) + 1, w = 1 / k;
    for (const [v, p] of m) for (let i = 0; i < k; i++) { const x = v + a * 10 + i * step; n.set(x, (n.get(x) || 0) + p * w); }
    m = n;
  }
  const cut = new Map(); for (const [r, p] of m) { const k = Math.floor(r / 10) * 10; cut.set(k, (cut.get(k) || 0) + p); }          // (the child's quality is cut to 0.01)
  return [...cut].sort((x, y) => x[0] - y[0]).map(([r, p]) => ({ r, p }));
}
// the game's own settings (hunt-data.js cfg.breeding) and, for the tests, step / cap
function setRules(g, x) {
  if (g) {
    const h = d => [Math.round(d.min * 100), Math.round(d.max * 100)], R = d => (Array.isArray(d) ? h({ min: d[0], max: d[1] }) : h(d));
    if (g.qualityCap) RULES.cap = Math.round(g.qualityCap * 1000);
    if (g.maxQualityDiff) RULES.maxGap = Math.round(g.maxQualityDiff * 1000);
    if (g.incubateMs) RULES.eggHours = g.incubateMs / 3600e3;
    if (g.normalDelta && g.doubledDelta && g.adupokeDelta) {
      const n = R(g.normalDelta), d = R(g.doubledDelta), a = R(g.adupokeDelta);
      if ([n, d, a].some(r => !(r[0] >= 0 && r[1] >= r[0]))) throw new Error('breeding settings not understood');
      RULES.options.N.rolls = [n]; RULES.options.D.rolls = [d]; RULES.options.NA.rolls = [n, a]; RULES.options.DA.rolls = [d, a];
    }
  }
  if (x) { if (x.cap) RULES.cap = x.cap; if (x.step) RULES.step = x.step; }
  for (const o of ORDER) {
    PMF[o] = pmfOf(RULES.options[o].rolls, RULES.step);
    MIN[o] = PMF[o][0].r; MAX[o] = PMF[o][PMF[o].length - 1].r;
    AVG[o] = PMF[o].reduce((s, y) => s + y.r * y.p, 0);
  }
  return RULES;
}
setRules();
function makeRng(seed) {                          // mulberry32: same input -> same plan
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const roll = (o, rnd) => { const st = RULES.step; let s = 0; for (const [a, b] of RULES.options[o].rolls) s += a * 10 + Math.floor(rnd() * ((b - a) * 10 / st + 1)) * st; return Math.floor(s / 10) * 10; };
const chance = (o, lo, hi) => PMF[o].reduce((s, x) => s + (x.r >= lo && x.r <= hi ? x.p : 0), 0);

// ---------- 2. one breeding ----------
const beats = (a, b) => a.iv > b.iv || (a.iv === b.iv && a.q >= b.q);      // is a the dominant parent?
const dominant = (a, b) => beats(a, b) ? a : b;
const gapOk = (a, b, gap) => Math.abs(a.q - b.q) <= gap;
function describe(a, b, o) {
  const d = dominant(a, b), p = d === a ? b : a, c = RULES.cap;
  return { dominant: d.id, partner: p.id, option: o, lo: Math.min(c, d.q + MIN[o]), hi: Math.min(c, d.q + MAX[o]),
    avg: PMF[o].reduce((s, x) => s + x.p * Math.min(c, d.q + x.r), 0), iv: d.iv, ivMaybe: /A/.test(o) && d.iv < 192 ? d.iv + 1 : d.iv,
    lost: Math.max(0, p.q - d.q) };
}
// cheapest option whose WHOLE range fits [lo, hi]; null when none is guaranteed
function cheapest(q, lo, hi, allowed) {
  for (const o of ORDER) if (allowed.includes(o) && q + MIN[o] >= lo && q + MAX[o] <= hi) return o;
  return null;
}
// what is on hand: { ad: breedings with Adupoke, units: sets of stones }. Nothing known = no limit.
const stockOf = pos => { const s = pos.stock || {}, n = v => (typeof v === 'number' && v >= 0 ? Math.floor(v) : Infinity); return { ad: n(s.ad), units: n(s.units) }; };
const can = (S, o) => S.ad >= RULES.options[o].ad && S.units >= RULES.options[o].units;
const FALL = { DA: ['DA', 'D', 'NA', 'N'], D: ['D', 'N'], NA: ['NA', 'N'], N: ['N'] };          // (never a bigger bonus than the one wanted: it could strand the next food)
const affordable = (S, want) => { for (const o of FALL[want]) if (can(S, o)) return o; return null; };

// ---------- 3. cost table: average breedings to raise a line, everything built from raws ----------
function costTable(rawQ, gap, cap) {              // rawQ, gap, cap in thousandths; table in hundredths
  const R = Math.floor(rawQ / 10), G = Math.floor(gap / 10), T = Math.floor(cap / 10) + 1, build = new Float64Array(T + 1);
  for (let t = R + 1; t <= T; t++) {
    const up = new Float64Array(t + 60);
    for (let q = t - 1; q >= R; q--) {
      let s = 0; for (const { r, p } of PMF.DA) { const n = q + r / 10; if (n < t) s += p * up[n]; }
      up[q] = 1 + build[Math.max(0, q - G)] + s;
    }
    build[t] = up[R];
  }
  return { R, G, build };
}
// average breedings for a main line at q to reach target, first food included
function costToTarget(tab, q, target) {
  const t = Math.ceil(target / 10), q0 = Math.floor(q / 10), up = new Float64Array(t + 60);
  for (let x = t - 1; x >= q0; x--) {
    let s = 0; for (const { r, p } of PMF.DA) { const n = x + r / 10; if (n < t) s += p * up[n]; }
    up[x] = 1 + tab.build[Math.max(0, x - tab.G)] + s;
  }
  return q0 >= t ? 0 : up[q0];
}

// ---------- 4. the playing policy (used inside the simulations) ----------
// Which line to raise: one IV point counts as much as 0.008 of quality. A line can only eat foods with less IV than its own, so a low one runs out of partners long before the food ends.
// Measured on a box of 1,760 (weights 0.5 to 40, goals 4.00 to 4.70): 8 is the best or level with it; v3's 0.5 gave 85% instead of 94% at 4.50, and 14% more breedings at 4.20.
const IVW = 8;
// The raws of a position, sorted once and shared by every run: by quality (then IV) for "the worst one it can eat", by worth for "the best one to raise".
function rawIndex(lines) {
  const byQ = lines.filter(x => !x.built).map(x => ({ id: x.id, q: x.q, iv: x.iv, built: false, k: 0 })).sort((a, b) => a.q - b.q || a.iv - b.iv);
  byQ.forEach((x, k) => { x.k = k; });
  const byWorth = byQ.slice().sort((a, b) => (b.q + IVW * b.iv) - (a.q + IVW * a.iv)), ids = new Map(byQ.map(x => [x.id, x]));
  // the same lists as plain numbers: they are searched millions of times in one plan
  const I = (L, g) => Int32Array.from(L, g), W = byWorth;
  return { byQ, byWorth, ids, used: new Uint8Array(byQ.length), qQ: I(byQ, x => x.q), qIv: I(byQ, x => x.iv), wQ: I(W, x => x.q), wIv: I(W, x => x.iv), wK: I(W, x => x.k), wW: Float64Array.from(W, x => x.q + IVW * x.iv) };
}
// S = { main, built, raw, used, n, rnd, gap, cap, target, budget, ad, units, adFrom }
function take(S, x) { if (!x.built) { S.used[x.k] = 1; return; } const i = S.built.indexOf(x); S.built[i] = S.built[S.built.length - 1]; S.built.pop(); }
function give(S, x) { if (!x.built) S.used[x.k] = 0; else S.built.push(x); }
// Leftovers (2026-12-25): w is how much a line counts when it is never used. One MADE by this plan counts whole (it was a breeding for nothing), two of them bred together still count as two. A bred one that was
// already in the box counts a little (it is used before a caught one, but never bred only to be rid of it: counted whole, each breeding for nothing looked like one leftover fewer)
const OLD = 0.1, bredIn = x => (x.built ? x.w || OLD : 0);
function breed(S, d, o, p) {                      // d is already known to be dominant (p: the other one); both parents are already taken
  S.n++; S.ad -= RULES.options[o].ad; S.units -= RULES.options[o].units;
  S.adUsed += RULES.options[o].ad; S.unitsUsed += RULES.options[o].units;
  return { id: 'x', q: Math.min(S.cap, d.q + roll(o, S.rnd)), iv: d.iv, built: true, w: Math.max(1, bredIn(d) + (p ? bredIn(p) : 0)) };
}
function partner(S, c, lo, hi) {                  // the lowest quality in the window that c dominates, then the lowest IV
  let best = null; const Q = S.raw.byQ;
  for (const x of S.built) if (x.q >= lo && x.q <= hi && beats(c, x) && (!best || x.q < best.q || (x.q === best.q && x.iv < best.iv))) best = x;
  const qQ = S.raw.qQ, qIv = S.raw.qIv, used = S.used, n = qQ.length, cq = c.q, civ = c.iv, bq = best ? best.q : Infinity, biv = best ? best.iv : 0;
  let i = 0, j = n; while (i < j) { const m = (i + j) >> 1; if (qQ[m] < lo) i = m + 1; else j = m; }
  for (; i < n; i++) { const q = qQ[i], iv = qIv[i]; if (q > hi || q > bq || (q === bq && iv >= biv)) break; if (used[i] === 0 && (civ > iv || (civ === iv && cq >= q))) { best = Q[i]; break; } }
  return best;
}
function toRaise(S, c, lo, tried, fresh) {        // the best line below the window that c dominates (fresh: only a caught one, to start a new line)
  let best = null, sb = -1;
  if (!fresh) for (const y of S.built) if (y.q < lo && beats(c, y) && !tried.includes(y)) { const s = y.q + IVW * y.iv; if (s > sb) { sb = s; best = y; } }
  const { wW, wQ, wIv, wK, byWorth } = S.raw, used = S.used, n = wW.length, cq = c.q, civ = c.iv;
  for (let i = 0; i < n && wW[i] > sb; i++) { const iv = wIv[i]; if (iv > civ || used[wK[i]] === 1) continue; const q = wQ[i]; if (q < lo && (civ > iv || cq >= q) && !tried.includes(byWorth[i])) return byWorth[i]; }
  return best;
}
// a partner for chief c with lo <= q <= hi. Returns null when it cannot be made.
function obtain(S, c, lo, hi, depth) {
  const best = partner(S, c, lo, hi);
  if (best) { take(S, best); return best; }
  if (depth > 40) return null;
  const tried = [];
  // raise the best line below the window. When the best six are stuck (every food left has a higher IV than theirs), new lines are started from the caught ones: a player would not stop with
  // hundreds of foods left, and a simulation that did made good pairs look bad
  for (let k = 0; k < 9; k++) {
    const x = toRaise(S, c, lo, tried, k >= 6); if (!x) { if (k < 6) { k = 5; continue; } return null; }
    tried.push(x); take(S, x);
    let line = x;
    while (line.q < lo && S.n < S.budget && S.units >= 1) {
      const p = obtain(S, line, line.q - S.gap, line.q + S.gap, depth + 1);
      if (!p) break;
      const o = S.n < S.budget ? affordable(S, line.q >= S.adFrom ? 'DA' : 'D') : null;
      if (!o) { give(S, p); break; }              // (the stones ran out while its partner was being made)
      line = breed(S, line, o, p);
    }
    if (line.q >= lo && line.q <= hi) return line;
    give(S, line); if (line !== x) tried.push(line);
    if (S.n >= S.budget || S.units < 1) return null;
  }
  return null;
}
// bonus for a meal: the biggest one that does not strand the next ready food
function mealOption(S, food) {
  let next = null;
  for (const x of S.built) if (x !== food && beats(S.main, x) && x.q > S.main.q - S.gap && x.q <= S.main.q + S.gap + 300 && (!next || x.q > next.q)) next = x;
  if (!next || S.main.q + MIN.DA >= S.target) return 'DA';
  for (const o of ['DA', 'D', 'N']) if (S.main.q + MAX[o] - next.q <= S.gap) return o;
  return 'DA';
}
// few raws left or foods near the main line: the exact solver plays the endgame (its memory is shared by all runs)
function endgame(S) {
  if (!S.book) return null;
  // a small box (a shiny project): the last few foods are played the best way even when they were caught, not bred (2026-12-24: without this the same goal had two very different chances)
  if (S.raw.byQ.length && S.raw.byQ.length < 20) {
    const few = S.raw.byQ.filter(x => !S.used[x.k]);
    if (few.length && few.length + S.built.length <= S.bookMax) { const r = S.book.best(S.main.q, S.built.concat(few), S.ad, S.units); return r.move && r.p >= S.bookMin ? r.move : null; }
  }
  let n = 0; for (const x of S.built) if (x.q >= S.main.q - 2 * S.gap) n++;
  if (n < 2 || n > S.bookMax) return null;
  const r = S.book.best(S.main.q, S.built.filter(x => x.q >= S.main.q - 2 * S.gap), S.ad, S.units);
  return r.move && r.p >= S.bookMin ? r.move : null;
}
function playOut(S) {
  while (S.main.q < S.target && S.n < S.budget && S.units >= 1) {
    const m = endgame(S);
    if (m) {
      // (the solver works on a grid of 0.01: the line it means is the nearest one)
      const pick = y => { let r = null; for (const x of S.built) if (x.iv === y.iv && Math.floor(x.q / 10) === Math.floor(y.q / 10)) { r = x; break; } if (!r && S.raw.byQ.length < 20) r = S.raw.byQ.find(x => !S.used[x.k] && x.iv === y.iv && Math.floor(x.q / 10) === Math.floor(y.q / 10)) || null; if (r) take(S, r); return r; };
      const b = pick(m.b), a = !b || m.isMain ? null : pick(m.a);
      const d = m.isMain ? S.main : a && b ? dominant(a, b) : null, p = m.isMain ? b : d === a ? b : a;
      if (d && p && gapOk(d, p, S.gap) && beats(d, p)) { const c = breed(S, d, m.option, p); if (m.isMain) S.main = c; else S.built.push(c); continue; }
      if (a) give(S, a); if (b) give(S, b);        // (a pair that is only just out of reach with every decimal: the policy below decides)
    }
    const f = obtain(S, S.main, S.main.q - S.gap, S.main.q + S.gap, 0);
    if (!f) break;
    const o = S.n < S.budget ? affordable(S, mealOption(S, f)) : null;
    if (!o) { give(S, f); break; }
    S.main = breed(S, S.main, o);
  }
  let left = 0; for (const x of S.built) left += bredIn(x);
  return { q: S.main.q, n: S.n, left };
}

// ---------- 5. simulation of a position, optionally with forced moves first ----------
// Light mode (2026-12-24): called often during a calculation, so that its thread can rest (breeding-worker.js). It never changes a result.
let breathe = null;
function setBreathe(f) { breathe = typeof f === 'function' ? f : null; }
function simulate(pos, forced, runs, seed) {
  const book = pos.book || solver(pos, 60000), raw = pos.raw || rawIndex(pos.lines), built = pos.lines.filter(x => x.built), many = raw.byQ.length >= 20;
  const cap = RULES.cap, st = stockOf(pos), qs = [], ns = []; let hit = 0, left = 0, sq = 0, sn = 0, ad = 0, un = 0, adOut = 0, unOut = 0;
  for (let k = 0; k < runs; k++) {
    if (breathe) breathe();
    raw.used.fill(0);
    const S = { main: pos.main, built: built.slice(), raw, used: raw.used, n: 0, rnd: makeRng(seed + k * 7919), gap: pos.gap, cap, target: pos.target, budget: pos.budget || 300,
      ad: st.ad, units: st.units, adFrom: pos.adFrom || 0, adUsed: 0, unitsUsed: 0, book, bookMin: many ? 0.6 : 0.02, bookMax: many ? 3 : 4 };
    for (const m of forced) {
      const byId = id => id === S.main.id ? S.main : raw.ids.get(id) || S.built.find(x => x.id === id);
      const a = byId(m.a), b = byId(m.b), d = dominant(a, b), child = breed(S, d, m.option, d === a ? b : a);
      if (a === S.main || b === S.main) { take(S, a === S.main ? b : a); child.id = S.main.id; S.main = child; }
      else { take(S, a); take(S, b); child.id = d.id + '+'; S.built.push(child); }
    }
    const r = playOut(S), ok = r.q >= pos.target;
    if (ok) hit++; else { if (S.units < 1) unOut++; else if (S.ad < 1) adOut++; }
    left += r.left; sq += r.q; sn += r.n; ad += S.adUsed; un += S.unitsUsed; qs.push(r.q); ns.push(r.n);
  }
  qs.sort((a, b) => a - b); ns.sort((a, b) => a - b);
  const pc = (v, p) => v[Math.min(v.length - 1, Math.floor(p * v.length))], P = hit / runs, N = sn / runs;
  // se: how far the score of these runs can be from the real one by luck (one standard error, in "breedings", as score() counts)
  // ad: breedings with Adupoke, units: sets of stones (averages); outOfStones / outOfAdupokes: how often a run that failed had none left
  return { p: hit / runs, mean: sq / runs, q10: pc(qs, .1), q50: pc(qs, .5), q90: pc(qs, .9), breeds: sn / runs, n10: pc(ns, .1), n50: pc(ns, .5), n90: pc(ns, .9), left: left / runs,
    se: Math.sqrt((160000 * P * (1 - P) + ns.reduce((s, x) => s + (x - N) * (x - N), 0) / runs) / runs), ad: ad / runs, units: un / runs, outOfStones: unOut / runs, outOfAdupokes: adOut / runs };
}

// ---------- 6. candidate moves ----------
function candidates(pos, wide) {          // wide: how many pairs of caught ones to offer for each line (a far goal fills every incubator)
  const { main, gap } = pos, built = pos.lines.filter(x => x.built), raw = pos.lines.filter(x => !x.built), out = [], seen = new Set(), st = stockOf(pos);
  const few = st.ad < 60, add = (a, b, o) => { const k = a.id + '|' + b.id + '|' + o; if (can(st, o) && gapOk(a, b, gap) && !seen.has(k)) { seen.add(k); out.push({ a: a.id, b: b.id, option: o }); } };
  const big = (a, b) => { add(a, b, 'DA'); if (few || !can(st, 'DA')) add(a, b, 'D'); if (!can(st, 'D')) { add(a, b, 'NA'); add(a, b, 'N'); } };          // (few Adupokes: the same pair without them; few stones: the single options)
  pos.lines.filter(x => beats(main, x) && gapOk(main, x, gap)).sort((a, b) => a.q - b.q).slice(0, 4).forEach(f => { big(main, f); add(main, f, 'D'); add(main, f, 'N'); });
  // a cheaper bonus is offered only when a line that has nothing ready to eat is sure to be able to eat the child
  const cheap = (x, y) => {
    const d = dominant(x, y);
    for (const c of built.concat(main)) {
      if (c === x || c === y || !beats(c, d)) continue;
      const o = cheapest(d.q, c.q - gap, c.q + gap, ['N', 'D']); if (!o) continue;
      if (pos.lines.some(z => z !== x && z !== y && z !== c && beats(c, z) && gapOk(c, z, gap))) continue;
      return o;
    }
    return null;
  };
  const pair = (x, y) => { if (!gapOk(x, y, gap)) return; big(x, y); const o = cheap(x, y); if (o) add(x, y, o); };
  // (many built lines: only the closest partners of each, the pairs that lose the least quality)
  if (built.length <= 14) { for (let i = 0; i < built.length; i++) for (let j = i + 1; j < built.length; j++) pair(built[i], built[j]); }
  else built.slice().sort((a, b) => b.q - a.q).slice(0, 14).forEach(c => built.filter(x => x !== c && beats(c, x) && gapOk(c, x, gap)).sort((a, b) => a.q - b.q || a.iv - b.iv).slice(0, 2).forEach(x => pair(c, x)));
  for (const c of built.slice().sort((a, b) => b.q - a.q).slice(0, 14)) { const p = raw.filter(x => beats(c, x) && gapOk(c, x, gap)).sort((a, b) => a.q - b.q || a.iv - b.iv)[0]; if (p) pair(c, p); }
  // raw pairs: their IV must stay below the line that will eat them, so they are made for the lowest built lines
  const by = new Map(raw.map(x => [x.id, x])), rawPair = m => big(by.get(m.a), by.get(m.b));
  built.slice().sort((a, b) => a.q - b.q).slice(0, 3).forEach(c => rawPairs(raw.filter(x => x.iv < c.iv), gap, wide || 2).forEach(rawPair));
  if (built.length < 2) rawPairs(raw, gap, Math.max(3, wide || 0)).forEach(rawPair);
  return out;
}
// raw + raw: best dominant (quality, then IV) with the worst partner it can legally take
function rawPairs(raw, gap, k) {
  const pool = raw.slice().sort((a, b) => (b.q + 0.5 * b.iv) - (a.q + 0.5 * a.iv)), low = raw.slice().sort((a, b) => a.q - b.q || a.iv - b.iv), used = new Set(), out = [];
  for (const c of pool) {
    if (out.length >= k) break; if (used.has(c)) continue;
    const p = low.find(x => x !== c && !used.has(x) && beats(c, x) && gapOk(c, x, gap));
    if (p) { used.add(c); used.add(p); out.push({ a: c.id, b: p.id, option: 'DA' }); }
  }
  return out;
}

// Efficient pairs (owner, 2026-12-25): only the dominant parent's quality counts, so the other one should be the cheapest it can take (2.65 + 2.45, not 2.65 + 2.65). Cheap: a low quality, and a low IV
// too (a food with a low IV can lead nothing else). waste: how much dearer the partner is than the cheapest one there is (thousandths, one IV point = 0.001), among the lines still free
const dear = x => x.q + x.iv;
function waste(a, b, lines, gap, free) {
  const d = dominant(a, b), p = d === a ? b : a; let m = dear(p);
  for (const x of lines) if (x !== a && x !== b && !x.wait && dear(x) < m && free(x) && gapOk(d, x, gap) && beats(d, x)) m = dear(x);
  return dear(p) - m;
}
// the pairs that candidates() leaves out in a box with many bred foods (it offers the 14 best lines): each bred one with its cheapest partner, bred or caught, the most efficient first
function lowPairs(pos, free, k) {
  const L = pos.lines.filter(x => !x.wait && free(x)).sort((a, b) => dear(a) - dear(b)), C = L.filter(x => x.built), out = [];
  for (const c of C) { const p = L.find(x => x !== c && beats(c, x) && gapOk(c, x, pos.gap)); if (p) out.push({ a: c.id, b: p.id, option: 'DA', w: Math.max(0, p.q - c.q) * 3 + (pos.gap - (c.q - p.q)) + (c.q - C[0].q) / 5, q: c.q }); }
  return out.sort((x, y) => x.w - y.w || x.q - y.q).slice(0, k).map(m => ({ a: m.a, b: m.b, option: m.option }));
}

// ---------- 7. exact solver for small pools: P(target) first, then fewest breedings ----------
function solver(pos, maxStates) {
  const memo = new Map(), cap = RULES.cap; let states = 0;
  const order = (u, v) => u.q - v.q || u.iv - v.iv;
  const lam = pos.avoidLeftovers ? 0.05 : 0;      // one built line left over is worth 5 points of chance
  const end = (p, L) => { let l = 0; for (const x of L) l += bredIn(x); return { p, e: 0, l, move: null }; };
  const better = (p, e, b) => p > b.p + 1e-9 || (p > b.p - 1e-9 && e < b.e - 1e-9);
  function V(m, L, ad, un) {
    if (m >= pos.target) return end(1, L);
    // every breeding uses one line up: more than one Adupoke breeding and two sets of stones a line can never be used
    ad = Math.min(ad, L.length); un = Math.min(un, 2 * L.length);
    let k = m + '|'; for (const x of L) k += x.q + ',' + x.iv + (x.built ? 'b' + bredIn(x) + ';' : ';'); if (ad < L.length || un < 2 * L.length) k += '|' + ad + '/' + un;
    const hit = memo.get(k); if (hit) return hit;
    if (++states > maxStates) throw new Error('too big');
    if (breathe && !(states & 255)) breathe();
    const best = end(0, L), M = { q: m, iv: pos.main.iv }, OPT = un < 2 * L.length ? ['DA', 'D', 'NA', 'N'] : ['DA', 'D', 'N'];
    const tryIt = (a, b, isMain, rest) => {
      const d = isMain ? M : dominant(a, b);
      for (const o of OPT) {
        const c = RULES.options[o]; if (ad < c.ad || un < c.units) continue;
        let p = 0, e = 1, l = 0;
        for (const x of PMF[o]) {
          const q = Math.min(cap, d.q + x.r);
          const r = isMain ? V(q, rest, ad - c.ad, un - c.units) : V(m, rest.concat({ q, iv: d.iv, built: true, w: Math.max(1, bredIn(a) + bredIn(b)) }).sort(order), ad - c.ad, un - c.units);
          p += x.p * r.p; e += x.p * r.e; l += x.p * r.l;
        }
        if (p > 1e-9 && better(p - lam * l, e, { p: best.p - lam * best.l, e: best.e })) { best.p = p; best.e = e; best.l = l; best.move = { a, b, isMain, option: o }; }
      }
    };
    for (let i = 0; i < L.length; i++) {
      const rest = L.filter((_, z) => z !== i);
      if (beats(M, L[i]) && gapOk(M, L[i], pos.gap)) tryIt(M, L[i], true, rest);
      for (let j = i + 1; j < L.length; j++) if (gapOk(L[i], L[j], pos.gap)) tryIt(L[i], L[j], false, L.filter((_, z) => z !== i && z !== j));
    }
    memo.set(k, best); return best;
  }
  const none = { p: 0, e: 0, l: 0, move: null };
  // grid: every quality is a step of 0.01, so the solver's memory is shared by the runs
  const G = q => Math.floor(q / 10) * 10;
  return { states: () => states, best(m, lines, ad, un, exact) {
    try { return V(exact ? m : Math.min(G(m), pos.target - 1), lines.map(x => ({ q: exact ? x.q : G(x.q), iv: x.iv, built: !!x.built, w: bredIn(x) })).sort(order), ad, un); } catch (err) { if (err.message !== 'too big') throw err; return none; }
  } };
}
function solveExact(pos, maxStates) {
  const S = solver(pos, maxStates), st = stockOf(pos), r = S.best(pos.main.q, pos.lines, st.ad, st.units, true);
  if (S.states() > maxStates) return null;        // too many lines: the caller falls back to simulation
  if (!r.move) return { p: r.p, breeds: r.e, left: r.l, move: null, states: S.states() };
  const { a, b, isMain, option } = r.move, same = (x, y) => x.q === y.q && x.iv === y.iv, B = pos.lines.find(x => same(x, b));
  const A = isMain ? pos.main : pos.lines.find(x => x !== B && same(x, a));
  return { p: r.p, breeds: r.e, left: r.l, move: { a: A.id, b: B.id, option }, states: S.states() };
}

// a far goal takes many breedings in every run: fewer runs then, so that a box of thousands does not take minutes (1 = all the runs)
function loadOf(pos, seed) { const n = simulate(pos, [], 60, seed).breeds; return n > 100 ? Math.max(0.08, 100 / n) : 1; }

// ---------- 8. the decision: next breedings, one per free incubator ----------
function score(r, base, avoidLeftovers) {         // smaller is better, in "breedings"
  return (base.p - r.p) * 400 + r.breeds + (avoidLeftovers ? 6 * r.left : 0);
}
// few Adupokes: they are worth more on the higher lines (each step up costs more breedings). From which quality on should the food lines use them?
function adupokesFrom(pos, runs, seed) {
  const st = stockOf(pos); if (st.ad === Infinity) return 0;
  const free = simulate(Object.assign({}, pos, { adFrom: 0, stock: { units: st.units } }), [], Math.min(200, runs), seed); if (free.n90 <= st.ad) return 0;          // (enough for nearly every run)
  let best = 0, sb = Infinity, base = null;
  for (const f of [0, -1800, -1500, -1200, -900, -600, -300, RULES.cap].map(d => (d ? pos.main.q + d : 0))) {
    if (f < 0) continue;
    const r = simulate(Object.assign({}, pos, { adFrom: f }), [], runs, seed); if (!base) base = r;
    const s = score(r, base, pos.avoidLeftovers); if (s < sb - 0.5) { sb = s; best = f; }
  }
  return best;
}
const SURE = 4000;
// how much longer the project gets with one more pair, in breedings: 0 = its child is always needed, 1 = never (a breeding for nothing). A lower chance counts too, unless luck alone can explain it
const longer = (x, from) => { const dp = 400 * (from.p - x.p); return (Math.abs(dp) <= 2 * Math.hypot(x.se, from.se) ? 0 : dp) + x.breeds - from.breeds; };
const NEED = 0.5, NEED_LOW = 0.85;          // up to here an incubator is better used than empty (played to the end, 3.60 with 6 incubators: 9 breedings in 3-4 turns; the version before bred 30 in 10). A low pair costs little: more is allowed
// The minimum gap (a player's idea, owner 2026-12-29): while the goal is far a bred food is only eaten by a leader at least GAP above it (2.20 + 2.19 waits, 2.20 + 2.10 goes ahead): only the leader's quality counts, so the
// 2.19 is worth more to a better line. Near the goal (NEAR: about two breedings) any pair will do. A caught food costs one catch whatever its quality: it is free of this. An incubator may stay empty for it (15% > 19% of them).
// Whole projects from little food, the player catching every turn, 2.20 to 3.60: 27.0 > 23.4 turns, 137 > 112 breedings; one who stopped catching after 10 turns: 0% > 50% reached the goal. A gap of 0.10 was not better.
const GAP = 50, NEAR = 550;
function tooClose(pos, a, b) { const d = dominant(a, b), p = d === a ? b : a; return pos.target - pos.main.q > NEAR && !!p.built && d.q - p.q < GAP; }
function plan(pos, opt) {
  // a line with wait: true is still in its egg: it counts for the chances, but no step uses it yet. opt.keep: the steps shown before [{ a, b, option }]: they stay when they are as good (hold: nothing hatched since they were worked out)
  opt = Object.assign({ slots: 1, keep: [], hold: false, avoidLeftovers: false, probe: 300, runs: 1500, finalRuns: 6000, seed: 1, exactLines: 5, close: false, onProgress: null }, opt);          // (close: true = pairs under the minimum gap are allowed too)
  pos = Object.assign({ budget: 300 }, pos, { avoidLeftovers: !!opt.avoidLeftovers });
  const tell = x => { if (opt.onProgress) opt.onProgress(Math.min(1, x)); };
  if (!pos.lines.length || pos.main.q >= pos.target || stockOf(pos).units < 1) return { method: 'none', outlook: null, batch: [], why: pos.main.q >= pos.target ? 'reached' : !pos.lines.length ? 'no-food' : 'no-stones' };
  if (pos.lines.length <= opt.exactLines) {
    const ex = solveExact(pos, 300000);
    // (the exact chance; the typical and unlucky numbers and the costs come from playing it out)
    if (ex && !(ex.move && [ex.move.a, ex.move.b].some(id => (id === pos.main.id ? pos.main : pos.lines.find(x => x.id === id)).wait))) return { method: 'exact', outlook: Object.assign(simulate(pos, [], 1500, opt.seed), { p: ex.p, breeds: ex.breeds }), batch: ex.move ? [ex.move] : [], why: ex.move ? null : 'out-of-reach' };
  }
  pos.book = solver(pos, 60000); pos.raw = rawIndex(pos.lines);          // shared by every simulation of this plan
  const load = loadOf(pos, opt.seed), noise = 1 / Math.sqrt(load), less = (n, min) => (load < 1 ? Math.max(min, Math.round(n * load)) : n);
  const full = less(opt.finalRuns, 700); if (load < 1) { opt.probe = less(opt.probe / 2, 25); opt.runs = less(opt.runs / 2, 70); opt.finalRuns = less(opt.finalRuns / 3, 220); }          // (the numbers shown get the most runs)
  pos.adFrom = adupokesFrom(pos, less(600, 150), opt.seed + 11);
  const base = simulate(pos, [], full, opt.seed); tell(0.1);
  const far = load < 1, batch = [], used = new Set(), left = stockOf(pos), lines = new Map(pos.lines.map(x => [x.id, x])), eggs = !!pos.main.wait || pos.lines.some(x => x.wait);
  const byId = id => id === pos.main.id ? pos.main : lines.get(id), same = (m, k) => m.option === k.option && ((m.a === k.a && m.b === k.b) || (m.a === k.b && m.b === k.a)), kept = m => opt.keep.some(k => same(m, k));
  let cand = candidates(pos, far ? opt.slots + 2 : 0);
  opt.keep.forEach(k => { const a = byId(k.a), b = byId(k.b); if (a && b && a !== b && RULES.options[k.option] && gapOk(a, b, pos.gap) && !cand.some(m => same(m, k))) cand.push({ a: k.a, b: k.b, option: k.option }); });
  let held = 0; const wide = m => { if (opt.close || kept(m) || !tooClose(pos, byId(m.a), byId(m.b))) return true; held++; return false; };          // (a step already on the screen stays)
  cand = cand.filter(m => !byId(m.a).wait && !byId(m.b).wait && wide(m));
  let current = base, waited = null;
  // opt.hold (owner, 2026-12-28): nothing hatched since the steps on the screen were worked out, so they stay, and only the incubators that are left get new ones. Worked out again, many of them were swapped for
  // others that were only as good (1 in 10 on a far goal, 1 in 2 on a near one), and the trades and moves already made were for nothing. After a hatch the box is another one: they stay only when they are as good
  if (opt.hold) {
    for (const k of opt.keep) { const m = batch.length < opt.slots && cand.find(x => same(x, k)); if (!m || used.has(m.a) || used.has(m.b) || !can(left, m.option)) continue; batch.push(m); used.add(m.a); used.add(m.b); left.ad -= RULES.options[m.option].ad; left.units -= RULES.options[m.option].units; }
    if (batch.length) current = simulate(pos, batch, opt.finalRuns, opt.seed + 1e6);
  }
  while (batch.length < opt.slots) {
    let free = cand.filter(m => !used.has(m.a) && !used.has(m.b) && can(left, m.option)); const keeps = free.filter(kept), many = !far && batch.length ? Math.max(700, Math.round(opt.finalRuns / 2)) : opt.finalRuns;          // (many: the steps after the first are measured with half the runs: a plan for six incubators must not take three times as long)
    const at = f => tell(0.1 + 0.9 * (batch.length + f) / opt.slots);
    const cut = (list, runs, keep, from, to) => list.map((m, i) => { const s = score(simulate(pos, batch.concat(m), runs, opt.seed), base, opt.avoidLeftovers); at(from + (to - from) * (i + 1) / list.length); return { m, s }; })
      .sort((x, y) => x.s - y.s).slice(0, keep).map(x => x.m);
    let quick;
    if (far) {          // hundreds of breedings to go: one pair changes the result less than luck does, so what wastes least decides, not a ranking of noise
      const n = {}; quick = free.map(m => ({ m, t: tie(m) })).sort((x, y) => x.t - y.t).map(x => x.m).filter(m => { const k = m.a + '|' + m.b; n[k] = (n[k] || 0) + 1; return n[k] <= 2; }).slice(0, 12);
    } else { if (free.length > 14) free = cut(free, opt.probe, 14, 0, 0.25); quick = cut(free, opt.runs, 6, 0.25, 0.5); }
    keeps.forEach(m => { if (!quick.includes(m)) quick.push(m); });          // (the steps on the screen are always looked at again: a quick look must not lose them)
    const fin = quick.map((m, i) => { const r = simulate(pos, batch.concat(m), many, opt.seed + 1e6); at(far ? 0.4 * (i + 1) / quick.length : 0.5 + 0.5 * (i + 1) / quick.length); return { m, r, s: score(r, base, opt.avoidLeftovers) }; }).sort((x, y) => x.s - y.s);
    const lim = !fin.length ? 0 : fin[0].s + (far ? Math.max(0.5 * noise, fin[0].r.se) : Math.max(0.5, Math.min(2, fin[0].r.se)));                   // closer than this is simulation noise: use the tie-breaks
    const near = fin.filter(c => c.s <= lim).sort((x, y) => tie(x.m) - tie(y.m) || x.s - y.s); let pick = null;
    // Owner's rules: an incubator is never left empty while a useful pair is ready (as good as waiting = useful: it saves six hours), and nothing is bred that lowers the chance or is wasted.
    // Several pairs are tried before one stays empty. The first one that is not worse is taken; else the best of them, if luck alone can explain that it looks worse.
    const S = x => score(x, base, opt.avoidLeftovers), seen = new Set(), must = !batch.length && !eggs;          // (must: nothing to wait for)
    const tries = near.concat(fin.filter(c => c.s > lim)).filter(c => { const k = c.m.a + '|' + c.m.b, d = !seen.has(k); seen.add(k); return d; }).slice(0, 5);
    if (!far) {
      const room = c => 0.01 + Math.min(0.75, 2 * Math.hypot(c.r.se, current.se));          // (under one breeding: a wasted one is never let through)
      pick = must ? near[0] || null : tries.find(c => c.s <= S(current) + room(c)) || tries.find(c => longer(c.r, current) <= NEED) || null;
    } else {
      // a far goal hides the difference in luck: each pair and waiting are played many more times. A wrong pair (a food whose IV was needed for something else) can cost many points of chance
      const sure = (moves, own) => simulate(pos, moves, SURE, opt.seed + 2e6 + (own || 0));
      if (!waited) waited = sure(batch); at(0.5); let best = null; const good = () => best && (must || S(best.r) <= S(waited) + 2 * Math.hypot(best.r.se, waited.se));
      for (let i = 0; i < tries.length && !pick; i++) {
        const c = tries[i]; c.r = sure(batch.concat(c.m)); at(0.5 + 0.5 * (i + 1) / tries.length); if (!best || S(c.r) < S(best.r)) best = c;
        if (S(c.r) <= S(waited) + (kept(c.m) ? 2 : 0.5) * Math.hypot(c.r.se, waited.se)) pick = c;          // (a step already on the screen stays unless it is clearly worse)
      }
      if (!pick && good()) pick = best;
      // Before an incubator stays empty, waiting is measured anew, with other luck (2026-12-26). Until here it is the result of the step before, the luckiest of several: beside it pairs that were level
      // looked 7 to 13 breedings worse. (Only here: measured anew for every incubator, many more steps changed and 40 far projects took 5% more breedings. Perhaps luck, but nothing was gained)
      if (!pick && batch.length) { waited = sure(batch, 1e6); if (good()) pick = best; }
    }
    // a step already on the screen stays unless it is clearly worse than the best one now (another run of luck must not change the plan under the player)
    if (!far && keeps.length && !(pick && kept(pick.m))) { const k = fin.find(c => kept(c.m)); if (k && (!pick || k.s <= pick.s + 2 * Math.hypot(k.r.se, pick.r.se)) && (must || k.s <= S(current) + 2 * Math.hypot(k.r.se, current.se))) pick = k; }
    // the low foods, which are not among the pairs above in a box with many bred ones (owner, 2026-12-25): they are bred sooner or later, and their children are the cheap partners of the good lines.
    // The first incubator is for the pair that takes the project further. Near goals: they compete for the others. Far goals (each one played many more times): only before an incubator would stay empty.
    // A step already on the screen stays.
    if (!pick ? true : !far && batch.length && !kept(pick.m)) {
      const tried = new Set(fin.map(c => c.m.a + '|' + c.m.b + c.m.option)), runs = far ? SURE : many, luckOf = opt.seed + (far ? 2e6 : 3e6), S0 = far ? waited : simulate(pos, batch, runs, luckOf), isFree = x => !used.has(x.id);
      // (S0: waiting, measured anew. The result of the step before was the luckiest of many: beside it every pair looked worse)
      let low = lowPairs(pos, isFree, far ? 4 : pick ? 6 : 12); if (!pick) low = low.concat(rawPairs(pos.lines.filter(x => !x.built && !x.wait && isFree(x)), pos.gap, 2));          // (two caught ones: only before it would stay empty)
      low = low.filter(wide);
      // few Adupokes: the same pair without them too, or a low food would use up what a good one needs
      low = low.flatMap(m => (byId(m.a).q < pos.adFrom ? ['D'] : left.ad < 60 ? ['DA', 'D'] : ['DA']).map(option => ({ a: m.a, b: m.b, option }))).filter(m => can(left, m.option) && !tried.has(m.a + '|' + m.b + m.option));
      if (!far && low.length > 4) low = low.map(m => ({ m, s: S(simulate(pos, batch.concat(m), Math.max(100, opt.runs / 2), opt.seed)) })).sort((x, y) => x.s - y.s).slice(0, pick ? 3 : 5).map(x => x.m).sort((x, y) => low.indexOf(x) - low.indexOf(y));
      const fine = [];
      for (const m of low) {
        // (a chance that only luck can explain as lower counts as the same: a tie is useful, an incubator is not left empty by a throw of the dice. A whole breeding for nothing is not let through)
        const x = simulate(pos, batch.concat(m), runs, luckOf);
        if (must || (far ? 400 * (S0.p - x.p) + x.breeds - S0.breeds <= 2 * Math.hypot(x.se, S0.se) : longer(x, S0) <= NEED_LOW)) fine.push({ m, r: x });
      }
      // of those as good as the best one, the pair that wastes least, then the lowest: its child is the cheap partner (2.45) that a good line (2.65) needs later
      if (fine.length) { const top = Math.min(...fine.map(c => S(c.r))), c = fine.filter(c => S(c.r) <= top + 1).sort((x, y) => low.indexOf(x.m) - low.indexOf(y.m))[0]; if (!pick || S(c.r) < S(pick.r)) pick = c; }
    }
    if (!pick) break;
    if (far) waited = pick.r;
    batch.push(pick.m); used.add(pick.m.a); used.add(pick.m.b); current = pick.r; left.ad -= RULES.options[pick.m.option].ad; left.units -= RULES.options[pick.m.option].units;
  }
  function tie(m) {                               // lossless first, then the cheapest partner, then built food, then a safe gap, then both on one account (no trade), then the ones already in the breeding box, then cost
    const a = byId(m.a), b = byId(m.b), d = describe(a, b, m.option), g = Math.abs(a.q - b.q);
    return Math.round(d.lost / 10) * 3 + (a.built && b.built ? 0 : a.built || b.built ? 2 : 4) + (g > pos.gap - 10 ? 5 : 0) + (a.account !== b.account ? 1.5 : 0) + (a.box === false ? 0.5 : 0) + (b.box === false ? 0.5 : 0) + (m.option === 'DA' ? 0 : 1) - (kept(m) ? 6 : 0) + Math.min(6, waste(a, b, pos.lines, pos.gap, x => !used.has(x.id)) / 25);
  }
  if (!batch.length && held && !eggs) return plan(pos, Object.assign({}, opt, { close: true, onProgress: null }));          // (nothing is incubating, so there is nothing to wait for: a close pair is better than none)
  tell(1);
  return { method: 'simulation', outlook: base, batch, adFrom: pos.adFrom, why: batch.length ? null : eggs ? 'wait-egg' : 'no-pair' };
}

// "if the result is ... then do ...": the best next move for every possible roll, grouped (small pools only)
function bands(pos, move) {
  const byId = id => id === pos.main.id ? pos.main : pos.lines.find(x => x.id === id), a = byId(move.a), b = byId(move.b);
  const d = dominant(a, b), isMain = a === pos.main || b === pos.main, out = [], st = stockOf(pos), c = RULES.options[move.option];
  for (const { r, p } of PMF[move.option]) {
    const q = Math.min(RULES.cap, d.q + r), child = { id: isMain ? pos.main.id : 'NEW', q, iv: d.iv, built: true };
    const next = Object.assign({}, pos, { main: isMain ? child : pos.main, lines: pos.lines.filter(x => x !== a && x !== b).concat(isMain ? [] : child), stock: { ad: st.ad - c.ad, units: st.units - c.units } });
    const s = q >= pos.target && isMain ? { p: 1, move: null } : solveExact(next, 300000); if (!s) return null;
    const k = s.move ? s.move.a + '+' + s.move.b + ' ' + s.move.option : s.p >= 1 ? 'done' : 'stop', last = out[out.length - 1];
    if (last && last.k === k) { last.hi = q; last.chance += p; last.p.push(s.p); } else out.push({ k, lo: q, hi: q, chance: p, p: [s.p], move: s.move });
  }
  if (out.length) { out[0].lo = Math.min(RULES.cap, d.q + MIN[move.option]); out[out.length - 1].hi = Math.min(RULES.cap, d.q + MAX[move.option]); }
  if (RULES.step < 10) for (let i = 1; i < out.length; i++) { const cut = Math.floor((out[i].lo - d.q) / 10) * 10 + d.q; out[i].lo = cut; out[i - 1].hi = cut - 1; }          // (no holes between two bands)
  return out;
}

// ---------- 9. goals ----------
// The ONE place the chances on the screen come from: a goal has the same numbers whether it is the chosen one or a row of the table.
// recommended: the highest goal with a good chance (minChance) with the food there is. only: just this goal (one that is not a step of the table).
// The simulated player alone plays worse than the plan: on a hard goal it said 21% where the plan's steps reach it about half of the time. So each goal that is neither nearly sure nor out of reach gets a quick
// plan of its own (slots: the incubators), whose steps are played first (2026-12-26). Every goal the same way, never only the chosen one: that would give it two chances again. A far goal keeps the player alone.
const QUICK = { probe: 40, runs: 120, finalRuns: 500, exactLines: 4, seed: 1, avoidLeftovers: true };
function goals(pos, opt) {
  opt = Object.assign({ step: 100, runs: 1200, seed: 5, minChance: 0.8, only: null, slots: 1, onProgress: null }, opt);
  if (!pos.lines.length) return { table: [], recommended: null };
  const raw = rawIndex(pos.lines), row = (t, tell) => {
    const P = Object.assign({ budget: 300 }, pos, { target: t, raw }); P.book = solver(P, 60000); const load = loadOf(P, opt.seed); P.adFrom = adupokesFrom(P, Math.max(100, Math.round(300 * load)), opt.seed);
    const play = steps => simulate(P, steps, Math.min(opt.runs, Math.max(300, Math.round(opt.runs * load))), opt.seed); let r = play([]);
    if (load === 1 && r.p >= 0.02 && r.p < 0.95) { const s = plan(Object.assign({}, pos, { target: t }), Object.assign({ slots: opt.slots, onProgress: tell }, QUICK)).batch, x = s.length ? play(s) : r; if (x.p > r.p) r = x; }
    return { target: t, p: r.p, breeds: r.breeds, n50: r.n50, n90: r.n90, ad: r.ad, units: r.units, outOfStones: r.outOfStones, outOfAdupokes: r.outOfAdupokes };
  };
  if (opt.only) return { table: [row(opt.only, opt.onProgress)], recommended: null };
  const out = [], from = Math.ceil((pos.main.q + 1) / opt.step) * opt.step, tell = (t, f) => { if (opt.onProgress) opt.onProgress((t - from + f * opt.step) / (RULES.cap - from + opt.step)); };
  for (let t = from; t <= RULES.cap; t += opt.step) { const r = row(t, f => tell(t, f)); out.push(r); tell(t, 1); if (r.p < 0.02) break; }
  const top = () => out.filter(g => g.p >= opt.minChance).reduce((m, g) => Math.max(m, g.target), 0);
  // (steps of 0.20: the 0.10 above the best one is looked at too)
  if (opt.step > 100) { const t = (top() || from - opt.step) + 100; if (t > pos.main.q && t <= RULES.cap && !out.some(g => g.target === t)) { out.push(row(t)); out.sort((a, b) => a.target - b.target); } }
  return { table: out, recommended: top() || null };
}

// ---------- 10. how many more to catch ----------
// What a wild one is worth is luck, the same in every hunt: the share of the catches in each band of quality (tools/build-hunts.mjs has their averages); each of the six IVs is 1 to 32. Not for shiny ones: their qualities are not known.
const WILD = [[0.05, 800, 900], [0.05, 900, 1000], [0.3403846, 1000, 1100], [0.2, 1100, 1200], [0.1, 1200, 1300], [0.1, 1300, 1400], [0.1, 1400, 1500], [0.05, 1500, 1600], [0.0067308, 1700, 1800], [0.0028846, 1800, 1801]];
const MORE_MAX = 1000;
const IV_BELOW = (() => { let d = [1]; for (let i = 0; i < 6; i++) { const e = new Array(d.length + 32).fill(0); d.forEach((p, t) => { for (let v = 1; v <= 32; v++) e[t + v] += p / 32; }); d = e; } let sum = 0; return d.map(p => { const before = sum; sum += p; return before; }); })();          // [iv]: the share of the wild ones with a lower one
const wildBands = min => WILD.map(([p, from, to]) => [p * Math.max(0, Math.min(1, (to - min) / (to - from))), Math.max(from, min), to]).filter(b => b[0] > 0);
// How many more foods like the wild ones (of the quality min or better) this goal needs for a chance of 80%: { n, catches: how many catches that takes, share }; { far: true, n: MORE_MAX }: not even that many; n 0: enough food already; null: no wild one is that good
function missing(pos, opt) {
  const min = (opt && opt.min) || 0, seed = (opt && opt.seed) || 1, bands = wildBands(min), good = bands.reduce((s, b) => s + b[0], 0), top = Math.min(192, pos.main.iv), share = good * (top > 6 ? IV_BELOW[top] : 0); if (!(share > 0)) return null;
  const rnd = makeRng(seed + 4242), all = [], ivs = () => { let t; do { t = 0; for (let i = 0; i < 6; i++) t += 1 + Math.floor(rnd() * 32); } while (t >= top); return t; }, steady = top < 60 ? () => top - 1 : ivs;          // (a main line with hardly any IV: no long search)
  const one = () => { let x = rnd() * good, b = bands[bands.length - 1]; for (const c of bands) { if (x < c[0]) { b = c; break; } x -= c[0]; } return { id: 'more:' + all.length, q: Math.floor((b[1] + rnd() * (b[2] - b[1])) / 10) * 10, iv: steady(), built: false, account: pos.main.account, box: true }; };
  const p = (k, runs) => { while (all.length < k) all.push(one()); const lines = pos.lines.concat(all.slice(0, k)); return lines.length ? simulate(Object.assign({}, pos, { lines, budget: Math.max(300, lines.length), stock: {}, book: null, raw: null }), [], runs, seed + 99).p : 0; };
  const say = n => ({ n, catches: Math.round(n / share), share }); if (p(0, 300) >= 0.8) return say(0);
  let lo = 0, hi = 4; while (p(hi, 100) < 0.8) { if (hi >= MORE_MAX) return { far: true, n: MORE_MAX }; lo = hi; hi = Math.min(MORE_MAX, Math.ceil(hi * 1.35)); }
  while (hi - lo > Math.max(1, hi * 0.05)) { const k = Math.round((lo + hi) / 2); if (p(k, 300) >= 0.8) hi = k; else lo = k; }
  return say(hi);
}

module.exports = { missing, setBreathe, RULES, PMF, MIN, MAX, AVG, setRules, beats, dominant, describe, cheapest, chance, costTable, costToTarget, simulate, candidates, rawPairs, lowPairs, waste, solveExact, bands, plan, goals, makeRng, tooClose };
