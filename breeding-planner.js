'use strict';
// breeding-planner.js: the Breeding planner of the main process, between the accounts (roster.js), the calculation (breeding-box.js, breeding-engine.js through
// breeding-worker.js) and the screen (breeding-ui.js in the dashboard, which asks with 'breeding:ask').
//   - keeps the projects, the history of breedings and which Pokémon came from one in breeding.json (the user-data folder)
//   - follows the main line: when the egg of the main line hatches, its child is the new main line
//   - works a plan out only while the screen asks for it, one at a time, and again only when something that matters changed
// Nothing is asked of the game and nothing is sent to it. An egg's own result is never here: only its projection, as the game shows it (owner's rule).
const fs = require('fs'), path = require('path');
const B = require('./breeding-box'), E = require('./breeding-engine');
let W = require('./breeding-worker'), roster = require('./roster');
let electron = null; try { electron = require('electron'); } catch (e) { electron = null; }

const MAX_PROJECTS = 30, MAX_HISTORY = 300, MAX_BRED = 5000, MAX_OFF = 5000, ROWS = 7, NEAR = 30;          // (NEAR: two foods this close, 0.03, are about as good)
const isInt = Number.isInteger, num = v => typeof v === 'number' && isFinite(v), T = B.cut, cut = n => (num(n) ? T(n / 1000) : n);          // (qualities in thousandths, cut to 2 decimals like the game; cut: one saved with 3)

// ---------- the game data (hunt-data.js): the names and types of the species and the breeding rules ----------
let data = null;
function game() {
  if (data) return data;
  let d = {}; try { const s = fs.readFileSync(path.join(__dirname, 'hunt-data.js'), 'utf8'); d = JSON.parse(s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1)); } catch (e) { d = {}; }
  data = { species: d.species || {}, G: (d.cfg && d.cfg.breeding) || null };
  if (data.G) E.setRules(data.G);
  return data;
}
const nameOf = sid => { const s = game().species[sid]; return s && s.n ? s.n : '#' + sid; };
const typesOf = sid => { const s = game().species[sid]; return s && Array.isArray(s.t) ? s.t : []; };

// ---------- what is kept on disk ----------
let fileName = null, store = null;
const file = () => fileName || (fileName = (() => { try { return require('./datadir').file('breeding.json'); } catch (e) { return path.join(__dirname, 'breeding.json'); } })());
function cleanProject(p) {
  if (!p || typeof p !== 'object' || typeof p.id !== 'string' || !isInt(p.sid) || p.main == null) return null;
  return { id: p.id.slice(0, 20), sid: p.sid, main: String(p.main).slice(0, 40), tq: isInt(p.tq) && p.tq >= 1000 && p.tq <= 5000 ? cut(p.tq) : 4000,
    avoid: p.avoid !== false, all: p.all !== false, off: (Array.isArray(p.off) ? p.off : []).map(x => String(x).slice(0, 40)).slice(-MAX_OFF), min: isInt(p.min) && p.min > 0 && p.min <= 5000 ? cut(p.min) : 0, limit: p.limit === true, locked: p.locked === true, trained: p.trained === true, shiny: p.shiny === true };          // (shiny: the main line's, kept for when it is in an egg or its account is not logged in)
}
function load() {
  if (store) return store;
  let o = null; try { o = JSON.parse(fs.readFileSync(file(), 'utf8')); } catch (e) { o = null; }
  o = o && typeof o === 'object' ? o : {};
  store = { projects: (Array.isArray(o.projects) ? o.projects : []).map(cleanProject).filter(Boolean).slice(0, MAX_PROJECTS), cur: typeof o.cur === 'string' ? o.cur : null,
    history: (Array.isArray(o.history) ? o.history : []).filter(h => h && typeof h === 'object' && h.eggId != null && isInt(h.sid)).slice(-MAX_HISTORY), bred: (Array.isArray(o.bred) ? o.bred : []).map(String).slice(-MAX_BRED) };
  return store;
}
function save() { try { const f = file(); fs.writeFileSync(f + '.tmp', JSON.stringify(store)); fs.renameSync(f + '.tmp', f); } catch (e) { console.log('[breeding] not saved: ' + e.message); } }

// ---------- the breedings seen (roster.js tells when an egg is made or hatches) ----------
const snap = p => (p ? { id: String(p.id), shiny: typeof p.shiny === 'boolean' ? p.shiny : null, q: num(p.quality) ? T(p.quality) : null, iv: num(p.iv) ? p.iv : null } : null);
function collect() {
  const S = load(); let changed = false;
  roster.breeds().forEach(({ account, b, child }) => {
    if (!b.eggId) return;
    let h = S.history.find(x => x.eggId === b.eggId);
    if (!h && !isInt(b.speciesId)) return;
    if (!h) { h = { eggId: b.eggId, sid: b.speciesId, account: account, at: b.at, parents: b.parents ? b.parents.map(snap) : null, o: b.parents ? (b.doubled ? 'D' : b.adupoke ? 'NA' : 'N') + (b.doubled && b.adupoke ? 'A' : '') : null, child: null, hatchedAt: null }; if (b.strength) h.strength = true; if (b.qualityPotion) h.quality = true; S.history.push(h); changed = true; }
    if (b.childId && !h.child) {
      h.child = snap(child) || { id: String(b.childId), q: null, iv: null }; h.hatchedAt = b.hatchedAt; changed = true;
      if (!S.bred.includes(h.child.id)) S.bred.push(h.child.id);
      if (h.parents) S.projects.forEach(p => { if (h.parents.some(x => x && x.id === p.main)) p.main = h.child.id; });          // the main line goes on in its child
    }
  });
  if (changed) { S.history = S.history.slice(-MAX_HISTORY); S.bred = S.bred.slice(-MAX_BRED); save(); }
  return changed;
}

// ---------- one project: the box as the engine wants it ----------
function boxOf(p) {
  const S = load(), G = game().G, at = roster.whereIs(p.main);
  if (at && at.speciesId !== p.sid && isInt(at.speciesId)) { p.sid = at.speciesId; save(); }          // (the main line evolved: its species is the new one)
  const box = roster.species(p.sid), built = {};
  const bred = new Set(S.bred); box.pokemon.forEach(m => { if (bred.has(String(m.id))) built[B.keyOf(m)] = true; });
  let key = at ? at.account + ':' + p.main : null, inEgg = null;
  if (!at) { const h = S.history.find(x => !x.child && x.parents && x.parents.some(y => y && y.id === p.main)); if (h) Object.keys(box.eggs).forEach(n => box.eggs[n].forEach(e => { if (e.id === h.eggId) { key = n + ':egg:' + e.id; inEgg = e; } })); }
  if (!key) return { box, error: Object.keys(box.readyAt).some(n => box.readyAt[n]) ? 'main-gone' : 'no-login' };
  Object.keys(box.eggs).forEach(n => box.eggs[n].forEach(e => { if (potionEgg(e.id)) e.qualityPotion = true; }));
  const off = {}, ign = new Set(p.off); if (ign.size) box.pokemon.forEach(m => { if (ign.has(String(m.id))) off[B.keyOf(m)] = true; });
  const b = B.build(box, typesOf(p.sid), G, { off, main: key, target: p.tq, sameAccount: !p.all, noLimit: !p.limit, locked: p.locked, trained: p.trained, min: p.min, built, eggs: true });
  return { box, b, inEgg, error: b.error };
}
const step10 = n => (n > 0 ? Math.round(Math.log(n) * 10) : 0);          // (about 10% steps: a plan is not worked out again for every capture)
function signature(p, x) {
  const b = x.b, L = b.pos.lines, raw = L.filter(l => !l.built).length, st = b.pos.stock || {};
  return JSON.stringify([p.tq, p.avoid, p.all, p.limit, p.locked, p.trained, p.min, bare(b.pos.main.id), b.pos.main.q, b.pos.main.iv, L.filter(l => l.built).map(l => (isEgg(l.id) ? l.id : bare(l.id))).sort(), step10(raw), b.slots, b.incubators,
    p.limit ? [step10(st.ad), step10(st.units)] : 0]);
}

// ---------- the calculation ----------
const lightOn = () => { try { return require('./light').isOn(); } catch (e) { return false; } };          // Light mode: the calculation rests half of the time
let job = null;                      // { pid, sig, share, plan, goals, done, error, cancel }
const isEgg = id => /:egg:/.test(id), bare = id => String(id).slice(String(id).indexOf(':') + 1);          // (bare: without the account, which changes in a trade)
let shown = null;                    // the steps on the screen { pid, goal, steps }: a new plan keeps the ones that are still as good
const goalOf = p => JSON.stringify([p.tq, p.avoid, p.all, p.limit, p.locked, p.trained, p.min]);
let tables = [];                     // the goals tables worked out: [{ key, goals }]. The chosen goal is not part of the key: choosing another one changes no chance
const tableKey = (p, x) => p.id + signature(Object.assign({}, p, { tq: 0, avoid: true }), x);
function start(p, x, sig, fresh) {
  if (job && job.cancel) job.cancel();
  const me = job = { pid: p.id, sig, share: 0, steps: null, goals: null, why: null, done: false, error: null, stop: false, run: null };
  me.cancel = () => { me.stop = true; if (me.run) me.run.cancel(); };
  const G = game().G, b = x.b, now = {}; b.pos.lines.concat(b.pos.main).forEach(l => { now[bare(l.id)] = l.id; if (isEgg(l.id)) l.wait = true; });
  const keep = !fresh && shown && shown.pid === p.id && shown.goal === goalOf(p) ? shown.steps.map(s => ({ a: now[bare(s.a)], b: now[bare(s.b)], option: s.option })).filter(s => s.a && s.b) : [];
  const calc = (kind, pos, opt, from, to) => { me.run = W.run({ kind, pos, opt, rules: G, rest: lightOn() }, s => { me.share = from + (to - from) * s; }); return me.run.promise; };
  const key = tableKey(p, x); if (fresh) tables = tables.filter(t => t.key !== key);
  const known = tables.find(t => t.key === key); if (known) me.goals = known.goals;
  const quality = async () => {
    const r = await calc('plan', b.pos, { slots: Math.max(1, b.slots), avoidLeftovers: p.avoid, keep, exactLines: 4 }, 0, 0.6); if (me.stop || !r) return;
    me.why = r.why; me.steps = r.batch;
    let g = me.goals; if (!g) { g = await calc('goals', b.pos, { step: E.RULES.cap - b.pos.main.q > 2000 ? 200 : 100 }, 0.6, 0.95); if (me.stop || !g) return; }
    if (p.tq > b.pos.main.q && !g.table.some(r => r.target === p.tq)) { const o = await calc('goals', b.pos, { only: p.tq }, 0.95, 1); if (me.stop || !o) return; g = { table: g.table.concat(o.table).sort((r, s) => r.target - s.target), recommended: g.recommended }; }
    me.goals = g; tables = tables.filter(t => t.key !== key).concat({ key, goals: g }).slice(-6);
  };
  me.promise = quality().then(() => { me.done = true; me.share = 1; me.run = null; }, e => { me.error = String((e && e.message) || e).slice(0, 200); me.done = true; me.run = null; });
}

// each step goes to an account that has a free incubator. Two caught ones on another account are replaced by two as good that are already there; else it is said which to trade.
function assign(steps, b, box, all) {
  const free = {}, used = new Set(), by = {}; b.pos.lines.concat(b.pos.main).forEach(l => { by[l.id] = l; });
  const accs = all ? Object.keys(box.incubators).map(Number) : [b.pos.main.account]; accs.forEach(n => { const i = box.incubators[n]; free[n] = i && num(i.slots) ? Math.max(0, i.slots - (i.used || 0)) : 0; });
  steps.forEach(s => { used.add(s.a); used.add(s.b); });
  const order = steps.map((s, i) => ({ s, i })).sort((x, y) => { const k = z => { const A = by[z.s.a], C = by[z.s.b]; return A.built || C.built || A === b.pos.main || C === b.pos.main ? (A.account === C.account ? 0 : 1) : 2; }; return k(x) - k(y) || x.i - y.i; });          // (the ones that cannot be swapped choose first)
  const out = [];
  order.forEach(({ s, i }) => {
    let A = by[s.a], C = by[s.b], to = null;
    if (A.account === C.account && free[A.account] > 0) to = A.account;
    if (to === null && !A.built && !C.built && A !== b.pos.main && C !== b.pos.main) {
      const D = E.dominant(A, C);
      for (const n of accs) { if (!(free[n] > 0)) continue;
        const own = b.pos.lines.filter(l => l.account === n && !l.built && (!used.has(l.id) || l === A || l === C)).sort((x, y) => y.q - x.q), d = own.find(l => l.q >= D.q - 20 && own.some(y => y !== l && l.q - y.q <= b.pos.gap && E.beats(l, y))); if (!d) continue;
        const partner = own.filter(y => y !== d && Math.abs(d.q - y.q) <= b.pos.gap && E.beats(d, y)).sort((x, y) => x.q - y.q)[0];
        A = d; C = partner; to = n; used.add(A.id); used.add(C.id); break; }
    }
    if (to === null) { const have = accs.filter(n => free[n] > 0); to = have.find(n => n === A.account) || have.find(n => n === C.account) || have[0] || null; }
    if (to !== null) free[to]--;
    // two caught ones about as good: the one that is already in the breeding box, so that fewer have to be moved
    const D = E.dominant(A, C), boxed = (l, other, top) => {
      if (l.built || l.box || l === b.pos.main) return l;
      const r = b.pos.lines.filter(y => y.box && !y.built && y.account === l.account && !used.has(y.id) && Math.abs(y.q - l.q) <= NEAR && Math.abs(y.q - other.q) <= b.pos.gap && (top ? E.beats(y, other) : E.beats(other, y))).sort((x, y) => Math.abs(x.q - l.q) - Math.abs(y.q - l.q))[0];
      if (r) used.add(r.id); return r || l; };
    if (D === A) { A = boxed(A, C, true); C = boxed(C, A, false); } else { C = boxed(C, A, true); A = boxed(A, C, false); }
    out[i] = Object.assign({}, s, { a: A.id, b: C.id, to });
  });
  return out;
}

// what each account has for the breedings of this species, and how many it can pay for (Doubled + Adupoke). need: for one breeding (0: only shown)
const POTIONS = { strength: 'sci-strength', quality: 'sci-quality' }, HIGH = 3000;          // HIGH: from this quality on a food is worth a potion (Claude's choice, 2026-12-24)
function mochila(p, x) {
  const G = game().G, c = B.cost('DA', typesOf(p.sid), x.b.shiny, G), shiny = G.shinyStoneItemId || 'shiny-stone', need = Object.assign({}, c.stones, { adupoke: c.adupokes });
  const items = Object.keys(c.stones).filter(k => k !== shiny).concat(shiny, 'adupoke', POTIONS.strength, POTIONS.quality), accs = Object.keys(x.box.stock).map(Number).sort((a, z) => a - z);
  const has = (n, k) => { const s = x.box.stock[n]; return s ? s[k === 'adupoke' ? G.adupokeItemId || 'adupoke' : k] || 0 : null; };
  return { accounts: accs, rows: items.map(k => ({ id: k, need: need[k] || 0, n: accs.map(a => has(a, k)) })), breeds: accs.map(a => (x.box.stock[a] ? Math.min(...Object.keys(need).map(k => Math.floor(has(a, k) / need[k]))) : null)) };
}
// the potions of the steps (owner, 2026-12-24): Força only on the main line (the IV of a food is lost when it is eaten); Qualidade on the main line first, then on the foods of a high quality,
// best first, while there are some. Not where they can do nothing or harm: Força at IV 192; Qualidade on a food that could get too far above the main line.
function potions(steps, b, box, all) {
  const left = {}, M = b.pos.main, accs = all ? Object.keys(box.stock || {}).map(Number) : [M.account]; accs.forEach(n => { left[n] = Object.assign({}, box.stock && box.stock[n]); });
  const by = {}; b.pos.lines.concat(M).forEach(l => { by[l.id] = l; }); const out = steps.map(() => []);
  steps.map((s, i) => { const A = by[s.a], C = by[s.b], D = E.dominant(A, C); return { s, i, D, main: D === M }; }).filter(z => z.main || z.D.q >= HIGH).sort((x, y) => y.main - x.main || y.D.q - x.D.q).forEach(({ s, i, D, main }) => {
    const d = E.describe(by[s.a], by[s.b], s.option), at = s.to || D.account, cap = E.RULES.cap;
    const good = { strength: main && d.iv < 192, quality: d.lo < cap && (main || d.hi + B.POTION.add <= M.q + b.pos.gap) };
    Object.keys(POTIONS).forEach(k => { if (!good[k]) return; const n = [at].concat(accs).find(a => left[a] && left[a][POTIONS[k]] > 0); if (n === undefined) return; left[n][POTIONS[k]]--; out[i].push({ id: k, from: n === at ? null : n }); }); });
  return out;
}
// an egg made with a Poção da Qualidade: the egg itself does not say it, only the page's breed-start did (kept in the history)
const potionEgg = id => { const k = String(id).slice(0, 40), h = load().history.find(z => z.eggId === k); return h && h.quality ? true : roster.breeds().some(z => z.b.eggId === k && !!z.b.qualityPotion); };
// the numbers are estimates: they are rounded, so that they do not look surer than they are (647 -> 650)
const nice = n => { const s = n < 20 ? 1 : n < 100 ? 5 : n < 1000 ? 10 : 50; return Math.round(n / s) * s; };
function costRow(units, ad, p, b) {
  const c = B.costOf(units, ad, typesOf(p.sid), b.shiny, game().G), buy = {};
  c.adupokes = nice(c.adupokes); Object.keys(c.stones).forEach(k => { c.stones[k] = nice(c.stones[k]); const n = c.stones[k] - (b.have[k] || 0); if (n > 0) buy[k] = n; });
  const a = c.adupokes - (b.have.adupoke || 0); if (a > 0) buy.adupoke = a;
  return Object.assign(c, { buy });
}
// the breedings of the project's species and kind: normal ones for a normal main line, shiny ones for a shiny one (they never breed together)
function historyOf(p) {
  const S = load(), at = roster.whereIs(p.main), eggs = {}, box = roster.species(p.sid).eggs || {}; let changed = false; Object.keys(box).forEach(n => box[n].forEach(e => { eggs[e.id] = !!e.shiny; }));
  const kind = h => {
    if (typeof h.shiny === 'boolean') return h.shiny;
    const q = (h.parents || []).concat(h.child).filter(Boolean), k = q.find(y => typeof y.shiny === 'boolean'), l = k || h.child && roster.whereIs(h.child.id), s = l ? !!l.shiny : eggs[h.eggId];
    if (s === undefined) return false; h.shiny = s; changed = true; return s; };
  const L = S.history.filter(h => h.sid === p.sid).map(h => ({ h, s: kind(h) })); if (changed) save();
  const own = L.find(z => !z.h.child && z.h.parents && z.h.parents.some(y => y && y.id === p.main)), mine = at ? !!at.shiny : own ? own.s : null;
  return L.filter(z => mine === null || z.s === mine).map(z => z.h);
}
// everything the screen shows of one project (the calculation is started here when it is needed)
function view(pid, opt) {
  collect();
  const S = load(), p = S.projects.find(x => x.id === pid); if (!p) return null;
  if (S.cur !== p.id) { S.cur = p.id; save(); }
  const G = game().G, base = { project: Object.assign({}, p), name: nameOf(p.sid), cap: E.RULES.cap, history: historyOf(p).slice(-20).reverse().map(h => histRow(h)) };
  if (!G) return Object.assign(base, { error: 'no-data' });
  const x = boxOf(p); if (x.error) return Object.assign(base, { error: x.error });
  base.project = Object.assign({}, p, { off: undefined }); base.name = nameOf(p.sid);
  const b = x.b, M = b.meta[b.pos.main.id], by = {}; b.pos.lines.concat(b.pos.main).forEach(l => { by[l.id] = l; });
  const sig = signature(p, x);
  if (job && job.pid === p.id && job.steps) { const at = {}; Object.keys(by).forEach(k => { at[bare(k)] = k; }); job.steps.forEach(s => ['a', 'b'].forEach(k => { if (!by[s[k]] && at[bare(s[k])]) s[k] = at[bare(s[k])]; })); }          // (one moved to another account: the same step, from there)
  if (!job || job.pid !== p.id || job.sig !== sig || (opt && opt.again) || (job.done && job.steps && job.steps.some(s => !by[s.a] || !by[s.b]))) start(p, x, sig, !!(opt && opt.again));
  const J = job, out = Object.assign(base, { busy: !J.done, share: J.share, why: J.why, failed: !!J.error, free: b.slots, incubators: b.incubators, notes: b.notes, stones: Object.assign({}, G.stoneNames || {}), types: typesOf(p.sid).map(y => ({ type: String(y).toUpperCase(), stone: (G.typeStones || {})[String(y).toUpperCase()] || null })),
    main: { id: p.main, q: b.pos.main.q, iv: b.pos.main.iv, account: b.pos.main.account, shiny: !!M.shiny, level: M.level || 1, egg: x.inEgg ? { readyAt: x.inEgg.readyAt, lo: M.lo, hi: M.hi } : null } });
  // the steps
  const live = (J.steps || []).filter(s => by[s.a] && by[s.b]), ready = live.filter(s => !isEgg(s.a) && !isEgg(s.b)), show = assign(ready.slice(0, Math.max(1, b.slots)), b, x.box, p.all);
  if (J.steps) shown = { pid: p.id, goal: goalOf(p), steps: show.map(s => ({ a: s.a, b: s.b, option: s.option })) };
  const side = l => { const m = b.meta[l.id] || {}; return { q: l.q, iv: l.iv, account: l.account, locked: !!m.locked, main: l === b.pos.main, shiny: !!m.shiny }; };
  out.waiting = live.length - ready.length || (J.why === 'wait-egg' ? 1 : 0);
  const drink = potions(show, b, x.box, p.all); out.mochila = mochila(p, x);
  const lack = B.short(show.map(s => ({ option: s.option, at: s.to || E.dominant(by[s.a], by[s.b]).account })), typesOf(p.sid), b.shiny, G, x.box.stock);
  out.steps = J.steps ? show.map((s, i) => {
    const A = by[s.a], C = by[s.b], d = E.describe(A, C, s.option), D = d.dominant === A.id ? A : C, P = D === A ? C : A, qp = drink[i].some(y => y.id === 'quality');
    const needs = B.needs(s, b, x.box).filter(n => n.what !== 'other-account' && (n.what !== 'level-lost' || n.level >= B.TRAINED)).map(n => ({ what: n.what, id: n.id, q: by[n.id].q, iv: by[n.id].iv, level: n.level }));
    [D, P].forEach(l => { if (s.to !== null && l.account !== s.to) needs.push({ what: 'trade', id: l.id, q: l.q, iv: l.iv, to: s.to }); });
    return { a: side(D), b: side(P), o: s.option, lo: d.lo, hi: Math.min(E.RULES.cap, d.hi + (qp ? B.POTION.add : 0)), avg: Math.min(E.RULES.cap, Math.round(d.avg + (qp ? B.POTION.add * B.POTION.chance : 0))), iv: d.iv, ivMaybe: d.ivMaybe, potions: drink[i], needs, lack: lack[i], to: s.to, kind: D === b.pos.main ? 'main' : !D.built && !P.built ? 'new' : 'raise' };
  }) : null;
  // the numbers
  // days: the incubators work side by side, but the main line's own breedings come one after another
  const O = J.goals ? J.goals.table.find(g => g.target === p.tq) : null, days = g => Math.max(Math.ceil(g.n50 / Math.max(1, b.incubators)), Math.min(g.n50, Math.ceil((g.target - b.pos.main.q) / E.AVG.DA))) * E.RULES.eggHours / 24;
  if (O) out.outlook = { p: O.p, n50: nice(O.n50), n90: nice(O.n90), days: days(O), cost: costRow(O.breeds ? O.units / O.breeds * nice(O.n50) : 0, O.breeds ? O.ad / O.breeds * nice(O.n50) : 0, p, b), outOfStones: O.outOfStones || 0, outOfAdupokes: O.outOfAdupokes || 0 };
  if (J.goals) {
    const rows = J.goals.table.map(g => ({ target: g.target, p: g.p, n50: nice(g.n50), n90: nice(g.n90), days: days(g), stones: (g.outOfStones || 0) > 0.3, goal: g.target === p.tq }));
    while (rows.length > ROWS) {          // too many: the ones closest to their neighbours go, never the goal, the recommended one or the highest
      let at = -1, gap = Infinity; rows.forEach((g, i) => { if (g.goal || g.target === J.goals.recommended || i === rows.length - 1) return; const d = rows[i + 1].target - (i ? rows[i - 1].target : b.pos.main.q); if (d < gap) { gap = d; at = i; } }); rows.splice(at, 1); }
    out.goals = rows; out.recommended = J.goals.recommended;
  }
  // the Pokémon of the species
  const stepOf = {}; show.forEach((s, i) => { stepOf[s.a] = i + 1; stepOf[s.b] = i + 1; });
  const row = (l, use) => { const m = b.meta[l.id] || {}; return { id: m.egg ? null : String(m.id), box: !!m.box && !m.egg, q: l.q, iv: l.iv, account: l.account, use, step: stepOf[l.id] || 0, locked: !!m.locked, shiny: !!m.shiny, range: m.egg ? [m.lo, m.hi] : null }; };
  const sorted = b.pos.lines.slice().sort((a, c) => c.q - a.q || c.iv - a.iv), raw = sorted.filter(l => !l.built);
  const mons = {}; x.box.pokemon.forEach(m => { mons[B.keyOf(m)] = m; });
  out.low = b.excluded.filter(e => e.why === 'min').length;          // (below the lowest quality the player wants: only their number is shown)
  const no = b.excluded.filter(e => !['account', 'shiny', 'unknown', 'min'].includes(e.why) && mons[e.id]).map(e => { const m = mons[e.id]; return { id: String(m.id), box: !!m.box, q: T(m.quality), iv: m.iv, account: m.account, use: e.why, step: 0, locked: !!m.locked, shiny: !!m.shiny }; }).sort((a, c) => c.q - a.q);
  const all = !!(opt && opt.all);
  const ignored = no.filter(m => m.use === 'off'), other = no.filter(m => m.use !== 'off'), inStep = sorted.filter(l => !l.built && stepOf[l.id]);          // an ignored one stays at its place in the list, to be taken back
  const foods = (all ? sorted : sorted.filter(l => l.built).slice(0, 12).concat(inStep)).map(l => row(l, isEgg(l.id) ? 'egg' : 'food')).concat(all ? ignored : ignored.slice(0, 20)).sort((x, y) => y.q - x.q || y.iv - x.iv);
  out.list = [row(b.pos.main, 'main')].concat(foods, all ? other : other.slice(0, 6)); out.ignored = ignored.length;
  out.inBox = b.pos.lines.filter(l => l.box && !isEgg(l.id)).length;
  out.food = b.pos.lines.length; out.notUsed = no.length; out.raw = raw.length ? { n: raw.length, lo: raw[raw.length - 1].q, hi: raw[0].q } : null; out.all = all;
  return out;
}
function histRow(h) {
  let r = null; if (h.parents && h.o && h.parents.every(q => q && num(q.q) && num(q.iv))) { const [a, c] = h.parents.map(q => ({ q: cut(q.q), iv: q.iv })), d = E.describe(a, c, h.o); r = [d.lo, Math.min(E.RULES.cap, d.hi + (h.quality ? B.POTION.add : 0))]; }
  return { parents: h.parents ? h.parents.map(q => (q ? { q: cut(q.q), iv: q.iv } : null)) : null, o: h.o, potions: ['strength', 'quality'].filter(k => h[k]), range: r, child: h.child ? { q: cut(h.child.q), iv: h.child.iv } : null, at: h.at };
}

// ---------- what the screen can ask ----------
const list = () => { const S = load(); let changed = false; S.projects.forEach(p => { const at = roster.whereIs(p.main); if (at && p.shiny !== !!at.shiny) { p.shiny = !!at.shiny; changed = true; } }); if (changed) save(); return { cur: S.cur, projects: S.projects.map(p => { const at = roster.whereIs(p.main); return Object.assign({}, p, { name: nameOf(p.sid), q: at && num(at.quality) ? T(at.quality) : null, iv: at ? at.iv : null, shiny: !!p.shiny }); }) }; };
function species() { const l = roster.speciesList(), G = game().G; return Object.keys(l).filter(k => !G || Number(k) !== G.ditto).map(k => ({ sid: Number(k), name: nameOf(k), n: l[k].n, best: T(l[k].best || 0), shiny: l[k].shiny })).sort((a, c) => c.n - a.n || a.sid - c.sid); }
// the candidates for the main line: the 60 highest IVs of the normal ones and of the shiny ones (two lists on screen: a shiny only breeds with a shiny)
function mons(sid) { const G = game().G, seen = { true: 0, false: 0 }; return roster.species(sid).pokemon.filter(m => num(m.quality) && num(m.iv) && !(G && m.base === G.ditto)).sort((a, c) => c.iv - a.iv || c.quality - a.quality).filter(m => ++seen[!!m.shiny] <= 60).map(m => ({ id: String(m.id), q: T(m.quality), iv: m.iv, account: m.account, shiny: !!m.shiny, level: m.level || 1, locked: !!m.locked })); }
function add(a) {
  const S = load(), at = a && a.main != null ? roster.whereIs(String(a.main)) : null; if (!at || S.projects.length >= MAX_PROJECTS) return null;
  const q = num(at.quality) ? T(at.quality) : 1000, p = cleanProject({ id: 'p' + Date.now().toString(36) + Math.floor(Math.random() * 1000), sid: at.speciesId, main: String(a.main), tq: Math.min(E.RULES.cap, Math.ceil((q + 150) / 100) * 100) });
  S.projects.push(p); S.cur = p.id; save(); return p.id;
}
function set(a) {
  const S = load(), i = S.projects.findIndex(p => a && p.id === a.id); if (i < 0) return null;
  const c = a.change && typeof a.change === 'object' ? a.change : {}, next = Object.assign({}, S.projects[i]);
  ['tq', 'avoid', 'all', 'limit', 'locked', 'trained', 'min'].forEach(k => { if (c[k] !== undefined) next[k] = c[k]; });
  if (c.ignore && typeof c.ignore === 'object' && c.ignore.id != null) { const x = String(c.ignore.id); next.off = next.off.filter(y => y !== x); if (c.ignore.on) next.off.push(x); }
  if (c.main !== undefined) { const at = roster.whereIs(String(c.main)); if (!at) return null; next.main = String(c.main); next.sid = at.speciesId; }
  const p = cleanProject(next); if (!p) return null; if (c.tq !== undefined && p.tq !== cut(c.tq)) p.tq = S.projects[i].tq;
  S.projects[i] = p; save(); return true;
}
function del(id) { const S = load(), n = S.projects.length; S.projects = S.projects.filter(p => p.id !== id); if (S.projects.length === n) return null; if (S.cur === id) S.cur = S.projects[0] ? S.projects[0].id : null; if (job && job.pid === id) { job.cancel(); job = null; } save(); return true; }
function ask(what, arg) {
  switch (what) {
    case 'list': collect(); return list();
    case 'species': return species();
    case 'mons': return mons(arg);
    case 'add': return add(arg);
    case 'set': return set(arg);
    case 'del': return del(arg);
    case 'view': return arg && typeof arg === 'object' ? view(arg.id, arg) : null;
    case 'close': if (job && !job.done) { job.cancel(); job = null; } return true;          // the screen was closed: a calculation still running is stopped
    default: return null;
  }
}

let started = false;
function init() {
  if (started || !electron || !electron.ipcMain || !electron.ipcMain.handle) return;
  started = true;
  let S = null; try { S = require('./settings'); } catch (e) { S = null; }
  roster.onBreed(collect);
  electron.ipcMain.handle('breeding:ask', (e, what, arg) => (S && S.fromOurWindow && S.fromOurWindow(e) ? ask(what, arg) : null));          // only the app's own window, never a game panel
}
module.exports = { init, ask, collect, assign, _job: () => job, potionEgg, _potions: potions, _setGame: d => { data = d; if (d && d.G) E.setRules(d.G); }, _reset: f => { if (job && job.cancel) job.cancel(); job = null; shown = null; tables = []; store = null; fileName = f || null; }, _store: load };
