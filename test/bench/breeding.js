'use strict';
// breeding.js: the benchmark of the Breeding plan. It plays whole projects to the end, turn by turn, with two versions of breeding-engine.js, and says which one is better on which kind of box.
//
//   node test/bench/breeding.js --old <file>     the engine of this project against another copy of breeding-engine.js (e.g. the one of the last release)
//   node test/bench/breeding.js                  the engine of this project against the results kept in breeding-results.json (the last accepted version)
//   --save <name>    keep the new results as the ones to compare with (only after a change was accepted)
//   --only a,b       some boxes      --games 0.5   fewer (or more) games      --jobs 6   how many at once
//
// Why (2026-12-25): a plan was judged by its chance alone, and 1.2.1 went out with a plan that bred 30 times where 9 were enough: the chance was the same. Run it by hand before a change of the pairing is
// accepted. It takes 15 to 30 minutes, so it is not a suite: run-all.js and GitHub do not run it.
//
// Every game of a kind has its own made-up box (numbers only). The same game has the same box and the same luck for both versions, and gives the same result every time it is run.
const path = require('path'), fs = require('fs'), os = require('os'), W = require('worker_threads');
const ROOT = path.join(__dirname, '..', '..'), KEPT = path.join(__dirname, 'breeding-results.json');

// main: [quality, IV] · goal: how much higher the goal is · bred / caught: how many, [lowest, highest] quality, [lowest, highest] IV · inc: incubators · turns apart: half of the incubators start half a turn later
const BOXES = {
  small:   { what: 'small box, 1 incubator',            games: 40, main: [2.5, 170], goal: 0.55, inc: 1, bred: [3, [2.2, 2.6], [90, 160]], caught: [4, [2.2, 2.5], [60, 150]], perfect: { games: 24, bred: [2, [2.2, 2.6], [90, 160]], caught: [3, [2.2, 2.5], [60, 150]] } },          // (perfect: five foods, the most that can be solved exactly in a few seconds)
  caught:  { what: 'only caught foods',                 games: 60, main: [2.2, 160], goal: 0.6,  inc: 2, caught: [40, [1.5, 1.8], [60, 150]] },
  mixed:   { what: 'some bred, many caught',            games: 60, main: [2.7, 180], goal: 0.6,  inc: 4, bred: [10, [1.9, 2.5], [80, 150]], caught: [60, [1.5, 1.8], [60, 160]] },
  easy:    { what: 'many bred, easy goal',              games: 20, main: [3.15, 188], goal: 0.45, inc: 6, bred: [32, [1.9, 2.75], [75, 145]], caught: [3, [1.55, 1.65], [130, 150]] },
  hard:    { what: 'many bred, hard goal',              games: 20, main: [3.15, 188], goal: 0.65, inc: 6, bred: [32, [1.9, 2.75], [75, 145]], caught: [3, [1.55, 1.65], [130, 150]] },
  allow:   { what: 'many bred, leftovers allowed',      games: 16, main: [3.0, 185], goal: 0.55, inc: 4, bred: [22, [1.9, 2.7], [75, 145]], caught: [10, [1.5, 1.8], [60, 150]], avoid: false },
  shiny:   { what: 'shiny: few foods',                  games: 60, main: [2.0, 165], goal: 0.55, inc: 2, caught: [12, [1.5, 1.95], [50, 160]] },
  items:   { what: 'few Adupokes and stones',           games: 32, main: [2.8, 180], goal: 0.55, inc: 3, bred: [16, [1.9, 2.6], [80, 150]], caught: [20, [1.5, 1.8], [60, 150]], stock: { ad: 7, units: 50 } },
  lowiv:   { what: 'main line with a low IV',           games: 40, main: [2.7, 112], goal: 0.45, inc: 3, bred: [14, [1.9, 2.6], [70, 160]], caught: [30, [1.5, 1.8], [50, 170]] },
  apart:   { what: 'incubators free at different times', games: 20, main: [2.9, 184], goal: 0.55, inc: 4, bred: [18, [1.9, 2.6], [80, 150]], caught: [20, [1.5, 1.8], [60, 150]], apart: true },
  far:     { what: 'far goal, big box',                 games: 8,  main: [3.0, 186], goal: 0.95, inc: 6, bred: [8, [1.9, 2.6], [80, 150]], caught: [350, [1.5, 1.85], [50, 170]] },
  start:   { what: 'little food, keeps catching',       games: 20, main: [2.2, 184], goal: 1.4,  inc: 6, caught: [30, [1.5, 1.85], [50, 170]], more: { per: 6 } },          // (more: new caught ones every turn, until: the last turn that brings some. Added 2026-12-29: no box here showed what a minimum gap does)
  stop:    { what: 'little food, stops catching',       games: 20, main: [2.2, 184], goal: 1.4,  inc: 6, caught: [30, [1.5, 1.85], [50, 170]], more: { per: 6, until: 10 } }
};
// (fewer simulations than the app uses, or a game would take minutes: both versions get the same)
const RUNS = { probe: 100, runs: 400, finalRuns: 2400, exactLines: 4 };

function boxOf(E, B, game) {
  const rnd = E.makeRng(7001 + game * 7907), between = r => r[0] + rnd() * (r[1] - r[0]), q = x => Math.round(x * 100) * 10, L = [];
  const main = { id: 'main', q: q(B.main[0]), iv: B.main[1], built: true, account: 1, box: false };
  for (const [k, built] of [['bred', true], ['caught', false]]) if (B[k]) for (let i = 0; i < B[k][0]; i++) L.push({ id: k[0] + i, q: q(between(B[k][1])), iv: Math.round(between(B[k][2])), built, account: 1 + i % 4, box: false });
  return { main, lines: L, gap: E.RULES.maxGap, target: main.q + Math.round(B.goal * 1000), budget: 1000, stock: Object.assign({}, B.stock) };
}
const asked = pos => Object.assign({}, pos, { main: Object.assign({}, pos.main), lines: pos.lines.map(x => Object.assign({}, x)), stock: Object.assign({}, pos.stock) });

// one project, played like a player who starts every step at once and presses Calculate when an incubator is free. An egg is known only by its average until it hatches, as in the app
function play(E, B, game) {
  const pos = boxOf(E, B, game), rnd = E.makeRng(90001 + game * 104729), R = E.RULES, slots = [], roll = o => { let s = 0; for (const [a, b] of R.options[o].rolls) s += a * 10 + Math.floor(rnd() * ((b - a) * 10 + 1)); return Math.floor(s / 10) * 10; };
  let tick = 0, n = 0, ad = 0, units = 0, next = 0, last = 0, gaveUp = 0, wild = 0; const field = E.makeRng(50021 + game * 6151), one = r => r[0] + field() * (r[1] - r[0]), brings = () => !!B.more && (B.more.until === undefined || tick / 2 <= B.more.until);
  for (; tick < 2000; tick++) {          // (a breeding takes two ticks)
    for (let i = slots.length - 1; i >= 0; i--) if (slots[i].ready <= tick) {          // hatch
      const { egg, q } = slots[i]; slots.splice(i, 1); last = tick; delete egg.wait; egg.q = q;
    }
    if (pos.main.q >= pos.target && !pos.main.wait) break;
    if (tick && tick % 2 === 0 && brings()) for (let i = 0; i < B.more.per; i++) pos.lines.push({ id: 'w' + wild++, q: Math.round(one(B.caught[1]) * 100) * 10, iv: Math.round(one(B.caught[2])), built: false, account: 1 + wild % 4, box: false });
    const open = (B.apart && tick === 0 ? Math.ceil(B.inc / 2) : B.inc) - slots.length;
    if (open > 0) {
      const o = E.plan(asked(pos), Object.assign({ slots: open, avoidLeftovers: B.avoid !== false, seed: 1 + tick }, RUNS));
      if (!o.batch.length && !slots.length && !brings()) { gaveUp = o.outlook ? o.outlook.p : 0; break; }          // nothing to breed (gaveUp: the chance the plan itself still saw: high = it is stuck, a bug)
      for (const m of o.batch) {
        const by = id => (id === 'main' ? pos.main : pos.lines.find(x => x.id === id)), a = by(m.a), b = by(m.b), c = R.options[m.option];
        if (!a || !b || a === b || a.wait || b.wait || Math.abs(a.q - b.q) > pos.gap) throw new Error('a step that the game refuses: ' + JSON.stringify(m));
        if (pos.stock.ad < c.ad || pos.stock.units < c.units) throw new Error('a step without the items: ' + JSON.stringify(m));
        const d = E.dominant(a, b), egg = { id: d === pos.main || a === pos.main || b === pos.main ? 'main' : 'n' + next++, q: Math.floor(Math.min(R.cap, d.q + E.AVG[m.option]) / 10) * 10, iv: d.iv, built: true, account: d.account, box: false, wait: true };
        if (pos.stock.ad !== undefined) { pos.stock.ad -= c.ad; pos.stock.units -= c.units; }
        n++; ad += c.ad; units += c.units; pos.lines = pos.lines.filter(x => x !== a && x !== b); if (egg.id === 'main') pos.main = egg; else pos.lines.push(egg);
        slots.push({ ready: tick + 2, egg, q: Math.min(R.cap, d.q + roll(m.option)) });
      }
    }
  }
  return { ok: pos.main.q >= pos.target ? 1 : 0, turns: last / 2, breeds: n, ad, units, q: pos.main.q / 1000, gaveUp: Math.round(gaveUp * 100) / 100 };
}

// a box of five foods: what the best possible player would reach is known exactly. How much of that chance the first step of the plan gives away (from four foods on the app itself plays the exact best)
function perfect(E, B, game) {
  const pos = boxOf(E, Object.assign({}, B, B.perfect), game), best = p => (p.main.q >= p.target ? 1 : p.lines.length ? E.solveExact(p, 2e6).p : 0), start = best(pos);
  const m = E.plan(asked(pos), Object.assign({ slots: 1, avoidLeftovers: false, seed: 1 }, RUNS)).batch[0]; if (!m) return { best: start, lost: start };
  const by = id => (id === 'main' ? pos.main : pos.lines.find(x => x.id === id)), a = by(m.a), b = by(m.b), d = E.dominant(a, b), isMain = a === pos.main || b === pos.main, rest = pos.lines.filter(x => x !== a && x !== b); let e = 0;
  for (const { r, p } of E.PMF[m.option]) { const c = { id: isMain ? 'main' : 'n', q: Math.min(E.RULES.cap, d.q + r), iv: d.iv, built: true, account: 1, box: false }; e += p * best(Object.assign({}, pos, { main: isMain ? c : pos.main, lines: isMain ? rest : rest.concat(c) })); }
  return { best: start, lost: Math.max(0, start - e) };
}

if (!W.isMainThread) {
  global.window = {}; require(path.join(ROOT, 'hunt-data.js')); const cache = {};
  const load = f => { if (!cache[f]) { cache[f] = require(f); cache[f].setRules(global.window.HUNT_DATA.cfg.breeding); } return cache[f]; };
  W.parentPort.on('message', j => {
    const t = Date.now(); let r; try { const E = load(j.file); r = (j.perfect ? perfect : play)(E, BOXES[j.box], j.game); } catch (e) { r = { error: String(e && e.message || e).slice(0, 300) }; }
    W.parentPort.postMessage(Object.assign({ ms: Date.now() - t }, r));
  });
} else main().catch(e => { console.error(e); process.exit(1); });

async function main() {
  const arg = n => { const i = process.argv.indexOf('--' + n); return i < 0 ? null : process.argv[i + 1]; };
  const only = arg('only') ? arg('only').split(',') : Object.keys(BOXES), share = +(arg('games') || 1), jobs = Math.max(1, +(arg('jobs') || Math.min(8, os.cpus().length - 4))), old = arg('old') ? path.resolve(arg('old')) : null;
  const bad = only.filter(b => !BOXES[b]); if (bad.length) throw new Error('no such box: ' + bad.join(', '));
  const kept = fs.existsSync(KEPT) ? JSON.parse(fs.readFileSync(KEPT, 'utf8')) : null; if (!old && !kept && !arg('save')) throw new Error('nothing to compare with: use --old <a copy of breeding-engine.js>');
  const sides = [['now', path.join(ROOT, 'breeding-engine.js')]].concat(old ? [['old', old]] : []), todo = [], got = { now: {}, old: {} }, t0 = Date.now();
  for (const b of only) for (let g = 0; g < Math.max(2, Math.round(BOXES[b].games * share)); g++) for (const [side, file] of sides) todo.push({ box: b, game: g, side, file });
  for (const b of only.filter(x => BOXES[x].perfect)) for (let g = 0; g < Math.max(2, Math.round(BOXES[b].perfect.games * share)); g++) for (const [side, file] of sides) todo.push({ box: b, game: g, side, file, perfect: true });
  const slow = { start: 10, stop: 10, far: 9, hard: 5, easy: 3, apart: 3, allow: 3 }; todo.sort((x, y) => (slow[y.box] || 1) - (slow[x.box] || 1) || x.game - y.game);          // (the long ones first: no thread is left alone at the end)
  const total = todo.length; let done = 0, said = 0; const errors = [];
  console.log(`${total} games, ${jobs} at once: ${only.join(', ')}`);
  await Promise.all(Array.from({ length: Math.min(jobs, total) }, () => new Promise((ok, no) => {
    const w = new W.Worker(__filename); let j = null; const next = () => { j = todo.shift(); if (!j) { w.terminate(); return ok(); } w.postMessage(j); };
    w.on('error', no); w.on('message', r => {
      const L = got[j.side][j.box] = got[j.side][j.box] || { games: [], perfect: [] }; if (r.error) errors.push(`${j.side} ${j.box} #${j.game}: ${r.error}`); else L[j.perfect ? 'perfect' : 'games'][j.game] = r;
      done++; if (Date.now() - said > 60000) { said = Date.now(); console.log(`  ${done} of ${total} · ${Math.round((Date.now() - t0) / 60000)} min`); } next();
    }); next();
  })));
  if (!old && kept) got.old = kept.boxes;
  report(only, got, old ? path.basename(old) : kept ? kept.name : null);
  if (errors.length) { console.log('\nERRORS'); errors.slice(0, 10).forEach(e => console.log('  ' + e)); }
  console.log(`\n${Math.round((Date.now() - t0) / 6000) / 10} min · seconds a game: ` + only.map(b => b + ' ' + ['old', 'now'].filter(x => old || x === 'now').map(x => { const L = ((got[x][b] || {}).games || []).filter(Boolean); return L.length ? (L.reduce((t, g) => t + g.ms, 0) / L.length / 1000).toFixed(0) : '-'; }).join('/')).join(', '));
  if (arg('save') && !errors.length) {
    const slim = {}; for (const b of only) slim[b] = { games: got.now[b].games.map(({ ms, ...r }) => r), perfect: got.now[b].perfect.map(({ ms, ...r }) => r) };
    fs.writeFileSync(KEPT, '{\n "name": ' + JSON.stringify(arg('save')) + ',\n "boxes": {\n' + Object.keys(slim).map(b => '  ' + JSON.stringify(b) + ': ' + JSON.stringify(slim[b])).join(',\n') + '\n }\n}\n'); console.log('kept as ' + arg('save'));
  }
  process.exit(errors.length ? 1 : 0);
}

function report(only, got, name) {
  const avg = L => L.reduce((s, x) => s + x, 0) / Math.max(1, L.length), se = L => { const m = avg(L); return L.length > 1 ? Math.sqrt(L.reduce((s, x) => s + (x - m) * (x - m), 0) / (L.length - 1) / L.length) : Infinity; };
  const f = (x, n) => (Number.isFinite(x) ? x.toFixed(n) : '-'), col = (s, n) => String(s).padStart(n);
  console.log('\n' + 'box'.padEnd(38) + col('games', 6) + (name ? `   goal reached    turns           breeds          verdict (now against ${name})` : '   goal reached    turns           breeds'));
  const verdicts = {};
  for (const b of only) {
    const N = (got.now[b] || { games: [] }).games, O = ((got.old || {})[b] || { games: [] }).games.filter((x, i) => N[i]), both = N.map((x, i) => [x, O[i]]).filter(p => p[0] && p[1]), v = [];
    const cell = (k, d, L) => f(avg(L.filter(x => x && (k === 'ok' || x.ok)).map(x => x[k] * (k === 'ok' ? 100 : 1))), d);
    if (both.length) {
      // (2.5 standard errors: some thirty numbers are compared at once, and at 2 one or two of them would look different by luck alone: the first full run had one, 20 games were too few)
      // (turns and breeds are compared only on the games that both versions finished: a project that fails ends early)
      const fin = both.filter(p => p[0].ok && p[1].ok), dif = (k, P) => { const D = P.map(p => p[0][k] - p[1][k]), m = avg(D), e = se(D); return D.length > 3 && Math.abs(m) > 2.5 * e ? Math.sign(m) : 0; };
      const r = dif('ok', both), t = dif('turns', fin), n = dif('breeds', fin); if (r) v.push(r > 0 ? '+chance' : '-chance'); if (t) v.push(t < 0 ? '+faster' : '-slower'); if (n) v.push(n < 0 ? '+cheaper' : '-dearer');
      const plus = v.some(x => x[0] === '+'), minus = v.some(x => x[0] === '-'); verdicts[b] = plus && minus ? 'MIXED' : minus ? 'WORSE' : plus ? 'better' : 'same';
    }
    const pair = (k, d, u) => (both.length ? cell(k, d, O) + u + ' > ' : '') + cell(k, d, N) + u;
    console.log((b + ': ' + BOXES[b].what).padEnd(38) + col(N.filter(Boolean).length, 6) + '   ' + pair('ok', 0, '%').padEnd(16) + pair('turns', 1, '').padEnd(16) + pair('breeds', 1, '').padEnd(16) + (verdicts[b] ? verdicts[b] + (v.length ? ' (' + v.map(x => x.slice(1)).join(', ') + ')' : '') : ''));
  }
  for (const b of only.filter(x => BOXES[x].perfect)) for (const side of ['old', 'now']) {
    const P = (((got[side] || {})[b] || {}).perfect || []).filter(x => x && Number.isFinite(x.lost) && Number.isFinite(x.best)); if (P.length) console.log(`\nfive foods, ${side}: the best possible chance is ${f(100 * avg(P.map(x => x.best)), 1)}%, the first step gives away ${f(100 * avg(P.map(x => x.lost)), 1)} points of it (+-${f(200 * se(P.map(x => x.lost)), 1)})`);
  }
  for (const side of ['old', 'now']) { const L = only.map(b => [b, (((got[side] || {})[b] || {}).games || []).filter(x => x && x.gaveUp > 0.2).length]).filter(x => x[1]); if (L.length) console.log(`\n${side}: STUCK, no step although the plan still saw a chance: ` + L.map(x => x[0] + ' ' + x[1]).join(', ')); }
  return verdicts;
}
