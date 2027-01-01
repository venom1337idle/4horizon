// run-breeding-engine.js: breeding-engine.js, the Breeding planner's calculations. First v3's own tests (4horizon_breeding_engine_spec_v3.md, section 14) at v3's roll step of 0.01:
// the same chances to the last digit; then what the owner agreed to change: rolls of 0.001, the limit by Adupokes and stones, no wasted +1 IV, the rules read from the game's data.
let pass = 0, fail = 0; const ok = (l, c, x) => { console.log((c ? '  PASS  ' : '  FAIL  ') + l + (c ? '' : '   ' + String(JSON.stringify(x)).slice(0, 600))); c ? pass++ : fail++; };
const E = require('./breeding-engine');
const L = (q, iv, built = true) => ({ id: q + '/' + iv, q, iv, built }), near = (a, b, t) => Math.abs(a - b) <= t;
const pos = (main, lines, target, x) => Object.assign({ main, lines, gap: 200, target, budget: 300 }, x);
const boxOf = (n, seed) => { const r = E.makeRng(seed), out = []; for (let i = 0; i < n; i++) { const q = r() < .07 ? 1590 : 1700 + Math.floor(r() * 101), iv = Math.max(61, Math.min(158, Math.round(102 + 34 * (r() + r() + r() + r() - 2)))); out.push({ id: 'r' + i, q, iv, built: false }); } return out; };
const foods = [[3430, 116], [2770, 111], [2350, 98], [2170, 70], [2080, 86], [2070, 95], [2050, 79]].map(a => L(...a));
const byId = (p, id) => (id === p.main.id ? p.main : p.lines.find(x => x.id === id));
// is a list of moves allowed by the game, with each Pokémon used once and what is on hand?
const legal = (p, batch) => { const seen = new Set(); let ad = 0, un = 0; for (const m of batch) { for (const id of [m.a, m.b]) { if (seen.has(id)) return false; seen.add(id); } const a = byId(p, m.a), b = byId(p, m.b); if (!a || !b || Math.abs(a.q - b.q) > p.gap) return false;
  if ((a === p.main || b === p.main) && E.dominant(a, b) !== p.main) return false; ad += E.RULES.options[m.option].ad; un += E.RULES.options[m.option].units; } const s = p.stock || {}; return ad <= (s.ad === undefined ? 1e9 : s.ad) && un <= (s.units === undefined ? 1e9 : s.units); };

// ---------- v3's own tests, at its step of 0.01 ----------
E.setRules(null, { cap: 4000, step: 10 });
ok('v3: average of Doubled + Adupoke 0.275, chance of +0.16 or more 99.4%, of +0.22 or more 84.1%', near(E.AVG.DA, 275, .01) && near(E.chance('DA', 160, 999), .9943, .001) && near(E.chance('DA', 220, 999), .8409, .001));
ok('v3: the higher IV is the dominant parent; on a tie, the higher quality', E.dominant(L(2080, 113), L(2170, 106)).q === 2080 && E.dominant(L(3130, 189), L(3760, 189)).q === 3760);
ok('v3: the cheapest bonus that is sure to land in the window; none when nothing is sure', E.cheapest(2370, 2460, 2860, ['N', 'D', 'DA']) === 'D' && E.cheapest(2660, 2900, 3300, ['N', 'D', 'DA']) === null);
const cases = [
  ['Magnemite', pos(L(2780, 184), [L(2350, 151), L(2390, 107)], 2930), .7955, '2350/151+2390/107', .7876],
  ['Eevee', pos(L(3170, 165), [L(2940, 121), L(2720, 145), L(2560, 117), L(1960, 108)], 3320), 1, '2560/117+2720/145', 1],
  ['Ralts', pos(L(3380, 176), [L(2240, 168), L(2200, 155), L(2480, 137), L(2070, 160), L(2260, 141)], 3390), 0, null, 0],
  ['Magikarp', pos(L(3760, 181), [L(3390, 176), L(3270, 131), L(2860, 129), L(2590, 115), L(2650, 110)], 4000), .7365, null, .725],
  ['Aron', pos(L(3490, 181), [L(3420, 141), L(3370, 144), L(3470, 153)], 4000), .7009, '3490/181+3370/144', .675],
  ['Torchic', pos(L(2460, 170), [L(2720, 163), L(2880, 152), L(2980, 142), L(2620, 138)], 3400), .4729, '2460/170+2620/138', .435]
];
const solve = i => cases.map(c => { const x = E.solveExact(c[1], 3e6), s = E.simulate(c[1], [], 4000, 3); return { n: c[0], p: x.p, sim: s.p, first: x.move && x.move.a + '+' + x.move.b, want: c[i], move: c[3] }; });
let r = solve(2);
ok('v3: the exact chances of its six boxes, and the first moves it gives', r.every(x => near(x.p, x.want, .001) && (!x.move || x.first === x.move)), r);
ok('v3: the playing policy comes within 3 points of the exact answer', r.every(x => near(x.sim, x.p, .03)), r);

// ---------- rolls of 0.001 (the default) ----------
E.setRules(null, { step: 1 });
ok('fine rolls, the child cut to 2 decimals like the game: Doubled + Adupoke gives 0.15 to 0.40, average 0.27 (0.275 before the cut); the chances add up to 1', E.PMF.DA[0].r === 150 && E.PMF.DA[1].r === 160 && E.PMF.DA[E.PMF.DA.length - 1].r === 400 && near(E.AVG.DA, 270.5, .1) && ['N', 'D', 'NA', 'DA'].every(o => near(E.PMF[o].reduce((s, x) => s + x.p, 0), 1, 1e-9)));
ok('...every child of a simulation has 2 decimals too', (x => x.q10 % 10 === 0 && x.q50 % 10 === 0 && x.q90 % 10 === 0)(E.simulate(pos(L(3840, 192), foods, 5000), [], 300, 3)));
r = solve(4);
ok('...the six boxes: Magnemite is exactly the chance of rolling 0.23 or more; the others within 1.5 points of the checked values (Aron: 70% before the game cut the child to 2 decimals, two rolls in a row lose 0.01); the policy within 3', near(r[0].p, E.chance('DA', 230, 999), 1e-6) && r.every(x => near(x.p, x.want, .015) && near(x.sim, x.p, .03)), r);

// ---------- big boxes ----------
E.setRules(null, { cap: 5000 });
const big = pos(L(3840, 192), foods.concat(boxOf(372, 9)), 4000, { gap: 195 });
let t0 = Date.now(), shares = []; const p1 = E.plan(big, { slots: 4, onProgress: s => shares.push(s) }), ms = Date.now() - t0;
ok('379 Pokémon, 4 incubators: v3\u2019s two sure first moves are in the plan, 4 allowed pairs, over 98% for 4.00', p1.outlook.p > .98 && p1.batch.length === 4 && legal(big, p1.batch) && ['2350/98+2170/70', '2070/95+2050/79'].every(k => p1.batch.some(m => m.a + '+' + m.b === k)), p1);
ok('...the progress only goes up, to 1', shares.length > 10 && shares.every((s, i) => !i || s >= shares[i - 1] - 1e-9) && shares[shares.length - 1] === 1, shares.slice(-5));
ok('...in seconds (v3 took about 31 s for this)', ms < 25000, ms);
ok('...the same box gives the same plan', JSON.stringify(E.plan(big, { slots: 1, runs: 300, finalRuns: 600 }).batch) === JSON.stringify(E.plan(big, { slots: 1, runs: 300, finalRuns: 600 }).batch));
const huge = pos(L(3840, 192), foods.concat(boxOf(2500, 4)), 4000), h = E.plan(huge, { slots: 2, runs: 200, finalRuns: 400 });
ok('2,507 Pokémon as food: still an allowed plan', h.batch.length >= 1 && h.batch.length <= 2 && legal(huge, h.batch) && h.outlook.p > .95, h);

// ---------- what is on hand ----------
const st = (ad, units, x) => Object.assign({}, big, { stock: { ad, units } }, x), q = { slots: 3, runs: 200, finalRuns: 500 };
let s0 = E.plan(st(0, 500), q), s1 = E.plan(st(10, 120), q), s2 = E.plan(st(1000, 1000), q);
ok('no Adupokes: no step uses one', s0.batch.length > 0 && s0.batch.every(m => !/A/.test(m.option)) && s0.outlook.ad === 0, s0);
ok('few Adupokes: never more than there are, and the plan says from which quality the foods should use them', legal(st(10, 120), s1.batch) && s1.outlook.ad <= 10 && s1.adFrom > 0, s1);
ok('...which reaches the target far more often than spending them on the first pairs', s1.outlook.p > E.simulate(st(10, 120), [], 500, 3).p + .2, s1.outlook);
ok('plenty of both: the same chance as with no limit', near(s2.outlook.p, p1.outlook.p, .02) && s2.adFrom === 0, s2.outlook);
ok('few stones: a run stops when they are gone, and says so', (x => x.units <= 6 && x.p < .05 && x.outOfStones > .9)(E.simulate(st(100, 6), [], 500, 3)));
ok('no stones: no plan, with the reason', (x => x.batch.length === 0 && x.why === 'no-stones')(E.plan(st(100, 0), q)));
const one = E.plan(st(100, 1), { slots: 3, runs: 100, finalRuns: 200 });
ok('stones for one Normal breeding only: one step, not doubled', one.batch.length === 1 && !/D/.test(one.batch[0].option), one.batch);
const aron = cases[4][1]; E.setRules(null, { cap: 4000 });
const a0 = E.solveExact(Object.assign({}, aron, { stock: { ad: 0, units: 99 } }), 3e6), a9 = E.solveExact(Object.assign({}, aron, { stock: { ad: 99, units: 99 } }), 3e6), aN = E.solveExact(aron, 3e6);
ok('small boxes too: no Adupokes lowers the exact chance, plenty of them is the same as no limit', a0.p < aN.p - .1 && a9.p === aN.p && (!a0.move || !/A/.test(a0.move.option)), [a0, a9, aN]);
const b = E.bands(cases[0][1], { a: '2350/151', b: '2390/107', option: 'DA' });
ok('"if it lands between X and Y, do Z": the bands cover every result once, without holes', b.length >= 2 && b[0].lo === 2500 && b[b.length - 1].hi === 2750 && b.every((x, i) => !i || x.lo === b[i - 1].hi + 1) && near(b.reduce((s, x) => s + x.chance, 0), 1, 1e-6), b);

// ---------- efficient pairs (owner, 2026-12-25): a box like a real one, 32 bred foods and 6 free incubators ----------
{ E.setRules(null, { cap: 5000 }); const F = '2.76/121 2.77/90 2.73/104 2.68/86 2.73/131 2.72/75 2.70/135 2.67/106 2.66/145 2.62/96 2.66/126 2.65/74 2.65/115 2.65/88 2.65/129 2.65/86 2.29/116 2.29/109 2.27/118 2.24/103 2.21/128 2.23/116 2.03/143 2.01/103 2.02/121 2.02/95 1.99/133 1.91/133 1.96/93 1.96/76 2.61/104 2.34/102 1.59/138 1.59/146 1.59/150'.split(' ');
  const P = pos(L(3160, 189), F.map((s, i) => ({ id: s, q: Math.round(s.split('/')[0] * 1000), iv: +s.split('/')[1], built: i < 32 })), 3800), go = (x, o) => E.plan(Object.assign({}, P, x), Object.assign({ slots: 6, avoidLeftovers: true, probe: 100, runs: 400, finalRuns: 2000 }, o)), by = id => id === P.main.id ? P.main : P.lines.find(x => x.id === id), o = go();
  const used = new Set(o.batch.flatMap(m => [m.a, m.b])), W = o.batch.map(m => E.waste(by(m.a), by(m.b), P.lines, P.gap, x => !used.has(x.id))), low = o.batch.filter(m => by(m.a).q < 2350 && by(m.b).q < 2350).length;
  ok('no incubator is left empty while low foods can be bred', o.batch.length >= 5 && low >= 1 && legal(P, o.batch), o.batch);
  ok('the partner is a cheap one: never a good food where a cheaper one, still free, gives the same child (2.76 with 2.61, not with 2.77)', W.every(w => w <= 60) && E.waste(by('2.76/121'), by('2.77/90'), P.lines, 200, () => true) > 100, [o.batch, W]);
  // pressed again with other luck: the steps on the screen stay
  const k = m => [m.a, m.b].sort().join('+') + m.option, again = new Set(go(null, { seed: 9, keep: o.batch }).batch.map(k)); ok('Calculate again, other luck: the steps on the screen stay (3 of 6 changed)', o.batch.filter(m => !again.has(k(m))).length <= 1, [o.batch, [...again]]);
  // ...and all of them while nothing hatched since (owner, 2026-12-28)
  const held = go(null, { seed: 9, keep: o.batch, hold: true }).batch; ok('...all of them, in the same order, while nothing hatched since', held.length >= o.batch.length && o.batch.every((m, i) => k(m) === k(held[i])) && legal(P, held), [o.batch, held]);
  // an easy goal: nothing is bred only to fill an incubator or to have fewer leftovers
  const easy = go({ target: 3500 }), n = b => E.simulate(Object.assign({}, P, { target: 3500, avoidLeftovers: true }), b, 1500, 77).breeds; ok('a goal that is sure anyway: no breeding for nothing (it bred 6 pairs, each one more than needed)', easy.batch.length >= 2 && n(easy.batch) < n([]) + 0.4 * easy.batch.length, [easy.batch, n(easy.batch), n([])]);
  // two bred foods whose IV is under every caught one: 1.2.1 gave no step at all here ("no pair"), with 120 foods left and a chance of about 90%. Found by test/bench/breeding.js
  const stuck = pos(L(3830, 186), [{ id: 'b0', q: 2790, iv: 83, built: true }, { id: 'b1', q: 3240, iv: 74, built: true }].concat(Array.from({ length: 120 }, (_, i) => ({ id: 'c' + i, q: 1500 + (i * 37 % 35) * 10, iv: 84 + i * 7 % 86, built: false }))), 3950), sk = E.plan(Object.assign(stuck, { budget: 1000 }), { slots: 6, avoidLeftovers: true, probe: 60, runs: 150, finalRuns: 600 });
  ok('never stuck: while the caught foods can still be bred, there is a step', sk.outlook.p > 0.5 && sk.batch.length >= 1 && legal(stuck, sk.batch), [sk.outlook.p, sk.why, sk.batch]);
  // few Adupokes: they are not spent on low foods
  const few = go({ target: 3600, stock: { ad: 4, units: 200 } }); ok('few Adupokes: a low food is bred without them', few.batch.length >= 2 && few.batch.every(m => Math.max(by(m.a).q, by(m.b).q) > 2350 || m.option === 'D') && few.batch.filter(m => m.option === 'DA').length <= 4, few.batch);
  const lp = E.lowPairs(P, () => true, 12); ok('low pairs: each allowed, the most efficient first', lp.length > 5 && lp.every(m => legal(P, [m])) && by(lp[0].a).q < 2350, lp); }

// ---------- a far goal (more than 100 breedings): waiting is measured anew for each incubator (2026-12-26). 1.2.2 used the result of the step before, a lucky one, and gave 3 steps for 4 incubators here ----------
{ E.setRules(null, { cap: 5000 }); const g = E.makeRng(38), ls = []; for (let i = 0; i < 8; i++) ls.push({ id: 'b' + i, q: 1900 + Math.floor(g() * 60) * 10, iv: 80 + Math.floor(g() * 70), built: true });
  for (let i = 0; i < 220; i++) ls.push({ id: 'c' + i, q: 1550 + Math.floor(g() * 30) * 10, iv: 50 + Math.floor(g() * 120), built: false });
  const p = pos(L(3000, 186), ls, 3800, { budget: 1000 }), o = E.plan(p, { slots: 4, avoidLeftovers: true, probe: 60, runs: 150, finalRuns: 600 });
  ok('a far goal: no incubator is left empty while useful pairs are ready', o.outlook.breeds > 100 && o.batch.length === 4 && legal(p, o.batch), [o.outlook.breeds, o.batch]); }
// Calculate pressed again before the steps are started (owner, 2026-12-28): the trades and moves already made must not be for nothing. 1.2.3 changed 3 of the 6 steps here, and 4 with other luck
{ const g = E.makeRng(12), ls = []; for (let i = 0; i < 8; i++) ls.push({ id: 'b' + i, q: 1900 + Math.floor(g() * 60) * 10, iv: 80 + Math.floor(g() * 70), built: true });
  for (let i = 0; i < 220; i++) ls.push({ id: 'c' + i, q: 1550 + Math.floor(g() * 30) * 10, iv: 50 + Math.floor(g() * 120), built: false });
  const p = pos(L(3000, 186), ls, 3800, { budget: 1000 }), go = x => E.plan(Object.assign({}, p), Object.assign({ slots: 6, avoidLeftovers: true, probe: 60, runs: 150, finalRuns: 600 }, x)), k = m => [m.a, m.b].sort().join('+') + m.option;
  const o = go(), gone = seed => { const x = new Set(go({ keep: o.batch, hold: true, seed }).batch.map(k)); return o.batch.filter(m => !x.has(k(m))).length; }, n = [gone(1), gone(9)];
  ok('a far goal, Calculate again: the steps on the screen stay', o.outlook.breeds > 100 && o.batch.length === 6 && n[0] === 0 && n[1] === 0, [n, o.batch]);
  const used = new Set(o.batch.slice(0, 4).flatMap(m => [m.a, m.b])), q = Object.assign({}, p, { lines: ls.filter(x => !used.has(x.id)) }), two = E.plan(q, { slots: 4, keep: o.batch, hold: true, avoidLeftovers: true, probe: 60, runs: 150, finalRuns: 600 }).batch;
  ok('...also when only some were started: the ones not started yet stay, and the free incubators get new ones', o.batch.slice(4).every(m => two.some(x => k(x) === k(m))) && two.length === 4 && legal(q, two), [o.batch, two]); }

// ---------- random boxes: every suggestion is allowed ----------
E.setRules(null, { cap: 5000 }); let bad = null;
for (let k = 0; k < 25 && !bad; k++) { const g = E.makeRng(100 + k), ls = []; for (let i = 0; i < 12; i++) ls.push({ id: 'p' + i, q: 1600 + Math.floor(g() * 1200), iv: 60 + Math.floor(g() * 110), built: g() < .5 });
  const p = pos(L(2500, 175), ls, 3000, { gap: 195, stock: k % 3 ? undefined : { ad: k % 5, units: 3 + k } }), o = E.plan(p, { slots: 3, probe: 40, runs: 60, finalRuns: 150, avoidLeftovers: k % 2 === 0 }); if (!legal(p, o.batch)) bad = [k, o.batch]; }
ok('25 random boxes, some with few Adupokes and stones: only allowed pairs, each Pokémon once, nothing that is not on hand', !bad, bad);

// ---------- goals ----------
const g = E.goals(big, { runs: 300 });
ok('goals: the chance goes down as the target goes up; the recommended one is the highest with 80% or more', g.table.length >= 5 && g.table.every((x, i) => !i || x.p <= g.table[i - 1].p + .06) && g.recommended === Math.max(...g.table.filter(x => x.p >= .8).map(x => x.target)) && g.recommended >= 4000, [g.recommended, g.table.map(x => [x.target, x.p])]);
{ const few = t => pos(L(2570, 161), [[2410, 154], [2340, 141], [2330, 132], [2380, 120]].map(([q, iv]) => Object.assign(L(q, iv), { built: false })), t), G = E.goals(few(3000), {}), H = E.goals(few(3200), {}), one = E.goals(few(3000), { only: 3000 }).table[0], ex = E.solveExact(few(3000), 300000).p;
  ok('a small box of caught ones (a shiny project): the chance is the best play\u2019s (it said 67% instead of 87%), and the same whatever goal is chosen', near(G.table.find(x => x.target === 3000).p, ex, .03) && ex > .8 && JSON.stringify(G) === JSON.stringify(H) && one.p === G.table.find(x => x.target === 3000).p, [ex, one.p, G, H]); }

// The chance follows the plan (2026-12-26): a box like a real one, 17 bred foods and 3 caught. For 4.00 the simulated player alone said 21%; played to the end with the app's steps, about half of the projects got there
{ const F = '3.12/121 3.08/135 3.01/115 3.00/145 2.97/131 2.97/126 2.92/104 2.87/129 2.61/104 2.60/128 2.54/119 2.53/116 2.34/102 2.28/122 2.28/93 2.26/143 2.22/133 1.59/138 1.59/146 1.59/150'.split(' '), box = t => pos(L(3160, 189), F.map((s, i) => ({ id: s, q: Math.round(s.split('/')[0] * 1000), iv: +s.split('/')[1], built: i < 17 })), t);
  const T = E.goals(box(3600), { slots: 3, step: 200 }).table, at = t => T.find(x => x.target === t), one = E.goals(box(4000), { slots: 3, only: 4000 }).table[0], alone = E.simulate(box(4000), [], 1200, 5).p;
  ok('a hard goal: its chance counts the steps the plan gives, not the simulated player alone', alone < .27 && at(4000).p > alone + .08 && at(4000).p < .55, [alone, T.map(x => [x.target, x.p])]);
  ok('...and it is the same number whether the goal is chosen or not', JSON.stringify(one) === JSON.stringify(at(4000)), [one, at(4000)]);
  ok('...a goal that is nearly sure or out of reach stays quick and as it was', at(3400).p >= .95 && at(3400).p === E.simulate(box(3400), [], 1200, 5).p, at(3400)); }

// ---------- the minimum gap (a player's idea, owner 2026-12-29): while the goal is far a bred food is not eaten by one that is hardly better ----------
E.setRules(null, { cap: 5000 });
{ const quick = { slots: 3, avoidLeftovers: true, probe: 60, runs: 150, finalRuns: 600, exactLines: 4 }, key = m => [m.a, m.b].sort().join('+'), egg = Object.assign(L(2050, 90), { id: 'egg', wait: true }), gapOf = (p, m) => { const a = byId(p, m.a), b = byId(p, m.b), d = E.dominant(a, b); return d.q - (d === a ? b : a).q; };
  // 2.20 with a bred 2.19 and bred ones that are all about as good: with an egg on its way they wait, and with nothing on its way the close pair is bred
  const same = [L(2190, 150), L(2180, 140), L(2200, 130), L(2180, 120), L(2190, 110)], wait = E.plan(pos(L(2200, 184), same.concat(egg), 3600), quick), go = E.plan(pos(L(2200, 184), same, 3600), quick);
  ok('a far goal: 2.20 does not eat a bred 2.19 while an egg is on its way', !wait.batch.length && wait.why === 'wait-egg', [wait.batch, wait.why]);
  ok('...with nothing on its way there is nothing to wait for: a close pair is bred, never stuck', go.batch.length >= 1 && legal(pos(L(2200, 184), same, 3600), go.batch), [go.batch, go.why]);
  const cheap = pos(L(2200, 184), same.concat(L(2050, 100), egg), 3600), c = E.plan(cheap, quick); ok('...a cheaper one is there: it is the one that is eaten', c.batch.length >= 1 && c.batch.every(m => gapOf(cheap, m) >= 50) && c.batch.some(m => key(m).includes('2050/100')), c.batch);
  const stay = E.plan(pos(L(2200, 184), same.concat(egg), 3600), Object.assign({}, quick, { keep: go.batch, hold: true })); ok('...a step already on the screen stays', go.batch.every(m => stay.batch.some(x => key(x) === key(m))), [go.batch, stay.batch]);
  const T = (t, a, b) => E.tooClose({ main: L(2200, 184), target: t }, a, b); ok('...near the goal (0.55 or less) any pair will do, and a caught food is never held back', T(2760, L(2200, 184), L(2190, 150)) && !T(2750, L(2200, 184), L(2190, 150)) && !T(3600, L(2200, 184), L(2150, 150)) && T(3600, L(2200, 184), L(2300, 150)) && !T(3600, L(1800, 160), L(1790, 100, false)));
  let bad = null; for (let k = 0; k < 6 && !bad; k++) { const g = E.makeRng(400 + k), ls = [egg]; for (let i = 0; i < 14; i++) ls.push({ id: 'p' + i, q: 1600 + Math.floor(g() * 60) * 10, iv: 60 + Math.floor(g() * 110), built: i < 8 }); const p = pos(L(2200, 184), ls, 3400), o = E.plan(p, quick); if (!legal(p, o.batch) || o.batch.some(m => E.tooClose(p, byId(p, m.a), byId(p, m.b)))) bad = [k, o.batch]; }
  ok('...random boxes: no step under the minimum gap while something is incubating', !bad, bad); }
// ---------- how many more foods to catch (owner, 2027-01-01) ----------
{ const ls = [L(2550, 141), L(2310, 133), L(1770, 64, false), L(1750, 131, false)], box = (t, x) => pos(L(2610, 186), ls.concat(x || []), t), M = (p, min) => E.missing(p, { min }), a = M(box(3400), 1500), c = M(box(3200), 1500), z = M(box(3400), 0);
  ok('how many more foods a goal needs for 80%, and the catches that takes: about 6 in 100 wild ones are 1.50 or better', a.n > 20 && a.n < 300 && near(a.share, .0596, .001) && near(a.catches, a.n / a.share, 1) && z.share > .99 && z.catches === z.n, [a, z]);
  ok('...the same box, the same number; an easier goal needs fewer, lower foods need more of them', JSON.stringify(M(box(3400), 1500)) === JSON.stringify(a) && c.n > 0 && c.n < a.n && z.n > a.n, [a, c, z]);
  const r = E.makeRng(77), more = Array.from({ length: a.n }, (_, i) => ({ id: 'n' + i, q: 1500 + Math.floor(r() * 10) * 10 + (r() < .16 ? 220 : 0), iv: 60 + Math.floor(r() * 80), built: false })), g = E.goals(box(3400, more), { only: 3400, slots: 4 }).table[0].p;
  ok('...with that many more in the box the screen says about 80%', g > .65 && g < .97, g);
  ok('...enough already: 0; not even 1,000 more: said so; a minimum no wild one reaches: nothing', M(box(2700), 1500).n === 0 && M(box(5000), 1500).far === true && M(box(5000), 1500).n === 1000 && M(box(3400), 1810) === null, [M(box(2700), 1500), M(box(5000), 1500), M(box(3400), 1810)]);
  ok('...a main line with a low IV: fewer of the wild ones can be eaten', near(M(pos(L(2610, 99), [L(2550, 90)], 2700), 1500).share, .03, .004), M(pos(L(2610, 99), [L(2550, 90)], 2700), 1500)); }
// ---------- the rules come from the game's data ----------
E.setRules({ qualityCap: 6, maxQualityDiff: .25, incubateMs: 4 * 3600e3, normalDelta: { min: .06, max: .1 }, doubledDelta: { min: .1, max: .2 }, adupokeDelta: { min: .05, max: .3 } });
ok('a game update that changes the cap, the gap or a bonus is followed (hunt-data.js cfg.breeding)', E.RULES.cap === 6000 && E.RULES.maxGap === 250 && E.RULES.eggHours === 4 && E.MIN.N === 60 && E.MAX.DA === 500);
let threw = false; try { E.setRules({ normalDelta: { min: 1, max: 0 }, doubledDelta: {}, adupokeDelta: {} }); } catch (e) { threw = true; }
ok('...settings it does not understand are refused, never guessed', threw);
console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
