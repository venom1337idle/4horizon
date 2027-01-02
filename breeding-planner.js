'use strict';
// breeding-planner.js: the Breeding planner of the main process, between the accounts (roster.js), the calculation (breeding-box.js, breeding-engine.js through
// breeding-worker.js) and the screen (breeding-ui.js in the dashboard, which asks with 'breeding:ask').
//   - keeps the projects, the history of breedings and which Pokémon came from one in breeding.json (the user-data folder). The history has no limit: no breeding ever leaves it (owner, 2026-12-28)
//   - follows the main line: when the egg of the main line hatches, its child is the new main line
//   - works a plan out when the player presses Calculate (owner, 2026-12-24), and by itself only when a project has no plan yet; one at a time, and only while the screen is open
//   - follows the steps of that plan live (where the two are, what to do next, started or not) without working anything out again
// Nothing is asked of the game and nothing is sent to it. An egg's own result is never here: only its projection, as the game shows it (owner's rule).
const fs = require('fs'), path = require('path');
const B = require('./breeding-box'), E = require('./breeding-engine');
let W = require('./breeding-worker'), roster = require('./roster');
let electron = null; try { electron = require('electron'); } catch (e) { electron = null; }

const MAX_PROJECTS = 30, MAX_BRED = 5000, MAX_OFF = 5000, ROWS = 7, NEAR = 30, MIN_FOOD = 1500, LOWER = [MIN_FOOD, 1600, 1700];          // (NEAR: two foods this close, 0.03, are about as good. LOWER: the minimum qualities the screen may suggest, never below 1.50: owner, 2027-01-01)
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

// the evolutions: a project's food is its species (sid), its main line may be an evolved one of it (owner, 2026-12-25: a Mamoswine raised with Swinubs, which are easier to catch).
// The game only breeds two of the same species, so the food evolves before it meets the main line.
function chain(from, to) { const S = game().species, out = [to]; let k = to; while (k !== from) { k = S[k] && S[k].f; if (!k || out.includes(k)) return null; out.unshift(k); } return out; }          // [from ... to], or null: not an evolution of it
const kin = sid => { const L = Object.keys(game().species).map(Number).map(k => chain(sid, k)).filter(Boolean).sort((a, c) => a.length - c.length).map(c => c[c.length - 1]); return L.length ? L : [sid]; };          // the species and every evolution of it
const line = sid => { const S = game().species, out = [sid]; while (S[out[0]] && S[out[0]].f && !out.includes(S[out[0]].f)) out.unshift(S[out[0]].f); return out; };          // the first stage ... the species itself
const kinOf = p => [...new Set(line(p.msid).concat(kin(p.msid)))];          // every stage the project may have bred
// the stages whose Pokémon are food (owner, 2026-12-25: one or more of them), the first one first; never one above the main line's
// (the stages of the project: up to the main line's, or up to a food's above it: a child may hatch as the first stage, and what was food before stays food)
const stagesOf = p => (p.food || []).map(k => chain(p.msid, k)).filter(Boolean).reduce((a, c) => (line(p.msid).length + c.length - 1 > a.length ? line(p.msid).concat(c.slice(1)) : a), line(p.msid));
const foodOf = p => { const L = stagesOf(p), f = L.filter(k => (p.food || chain(p.sid, p.msid) || []).includes(k)); return f.length ? f : [p.msid]; };

// ---------- what is kept on disk ----------
let fileName = null, store = null, tried = false;
const file = () => fileName || (fileName = (() => { try { return require('./datadir').file('breeding.json'); } catch (e) { return path.join(__dirname, 'breeding.json'); } })());
// a main line the player typed in (owner, 2026-12-25): it is on no account. Its id starts with 'new-', the game's are numbers
const isMade = id => /^new-/.test(String(id)), cleanMade = m => (m && typeof m === 'object' && isInt(m.sid) && isInt(m.iv) && m.iv >= 6 && m.iv <= 192 && num(m.q) && m.q >= 800 && m.q <= 5000 ? { sid: m.sid, q: cut(m.q), iv: m.iv, shiny: m.shiny === true } : null);
function cleanProject(p) {
  if (!p || typeof p !== 'object' || typeof p.id !== 'string' || !isInt(p.sid) || p.main == null) return null;
  const made = isMade(p.main) ? cleanMade(p.made) : null; if (isMade(p.main) && !made) return null;
  return { id: p.id.slice(0, 20), sid: p.sid, main: String(p.main).slice(0, 40), tq: isInt(p.tq) && p.tq >= 1000 && p.tq <= 5000 ? cut(p.tq) : 4000,
    avoid: p.avoid !== false, all: !!made || p.all !== false, off: (Array.isArray(p.off) ? p.off : []).map(x => String(x).slice(0, 40)).slice(-MAX_OFF), min: isInt(p.min) && p.min > 0 && p.min <= 5000 ? cut(p.min) : 0, limit: p.limit === true, locked: p.locked === true, trained: p.trained === true, shiny: made ? made.shiny : p.shiny === true, made, msid: made ? made.sid : isInt(p.msid) ? p.msid : p.sid,
    food: Array.isArray(p.food) && p.food.some(isInt) ? [...new Set(p.food.filter(isInt))].slice(0, 8) : null, grown: (Array.isArray(p.grown) ? p.grown : []).map(x => String(x).slice(0, 40)).slice(-500) };          // (grown: foods that evolved for a step, into a stage that is not food)
           // (shiny, msid: the main line's kind and species, kept for when it is in an egg or its account is not logged in)
}
function load() {
  if (store) return store;
  // no file yet: nothing is kept. One that cannot be read now (Windows or an antivirus holds it): tried again at the next question, and never saved over. A damaged one: a copy of it stays
  let text = null, o = null, held = null;
  for (let k = tried ? 1 : 4; k > 0; k--) { try { text = fs.readFileSync(file(), 'utf8'); held = null; break; } catch (e) { if (e.code === 'ENOENT') { held = null; break; } held = e; if (k > 1) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 40); } }
  if (text !== null) { try { o = JSON.parse(text.replace(/^\uFEFF/, '')); if (!o || typeof o !== 'object') throw new Error('not a list of projects'); } catch (e) { o = null; try { fs.copyFileSync(file(), file() + '.damaged-' + Date.now()); console.log('[breeding] the file was damaged: a copy was kept'); } catch (x) { held = x; } } }
  if (held) { if (!tried) console.log('[breeding] not read: ' + (held.code || held.message)); tried = true; return { projects: [], cur: null, history: [], bred: [], depot: null, held: true }; }
  tried = false; o = o || {};
  store = { projects: (Array.isArray(o.projects) ? o.projects : []).map(cleanProject).filter(Boolean).slice(0, MAX_PROJECTS), cur: typeof o.cur === 'string' ? o.cur : null,
    history: (Array.isArray(o.history) ? o.history : []).filter(h => h && typeof h === 'object' && h.eggId != null && isInt(h.sid)), bred: (Array.isArray(o.bred) ? o.bred : []).map(String).slice(-MAX_BRED), depot: typeof o.depot === 'boolean' ? o.depot : null };          // (depot: does the player have a Depósito família, as the game said the last time; null: not known yet)
  return store;
}
function save() { if (!store) return; try { const f = file(); fs.writeFileSync(f + '.tmp', JSON.stringify(store)); fs.renameSync(f + '.tmp', f); } catch (e) { console.log('[breeding] not saved: ' + e.message); } }

// where the main line is: on an account, or typed in (account 0)
const where = p => (p.made ? { id: p.main, made: true, account: 0, speciesId: p.made.sid, quality: p.made.q / 1000, iv: p.made.iv, shiny: p.made.shiny, level: 1, slot: null, box: true, locked: false } : roster.whereIs(p.main));
// Two Pokémon with the same quality and the same IV are the same food (owner, 2026-12-29): the player cannot tell which of them a step means, so any of them will do
const like = (s, m) => !!m && m.q === s.q && m.iv === s.iv && (typeof m.shiny !== 'boolean' || typeof s.shiny !== 'boolean' || m.shiny === s.shiny);
// a typed-in main line that was bred for real: the same IV, with the food of its step (or of exactly its quality). From here on it is followed like any other, into its egg and its child
function found(p, h) {
  if (!p.made || !h.parents || !kinOf(p).includes(h.sid)) return;
  const eaten = s => { const f = s.a.main ? s.b : s.a; return h.parents.find(y => y && y.id === f.id) || h.parents.find(y => like(f, y)); }, st = ((plans[p.id] || {}).frozen || []).find(s => (s.a.main || s.b.main) && eaten(s)), food = st && eaten(st).id;
  const real = h.parents.find(y => y && y.id !== food && y.iv === p.made.iv && (y.shiny === null || y.shiny === p.made.shiny) && (food || y.q === p.made.q)); if (!real) return;
  if (st) (st.a.main ? st.a : st.b).id = real.id;
  p.main = real.id; p.made = null;
}

// ---------- the breedings seen (roster.js tells when an egg is made or hatches) ----------
const snap = p => (p ? { id: String(p.id), shiny: typeof p.shiny === 'boolean' ? p.shiny : null, q: num(p.quality) ? T(p.quality) : null, iv: num(p.iv) ? p.iv : null } : null);
function collect() {
  const S = load(), eggs = roster.eggsNow(); let changed = false; if (S.held) return false;
  roster.breeds().forEach(({ account, b, child }) => {
    if (!b.eggId) return;
    let h = S.history.find(x => x.eggId === b.eggId);
    if (!h && !isInt(b.speciesId)) return;
    if (!h) { h = { eggId: b.eggId, sid: b.speciesId, account: account, at: b.at, parents: b.parents ? b.parents.map(snap) : null, o: b.parents ? (b.doubled ? 'D' : b.adupoke ? 'NA' : 'N') + (b.doubled && b.adupoke ? 'A' : '') : null, child: null, hatchedAt: null }; if (eggs[account] && eggs[account].char) h.char = eggs[account].char; if (b.strength) h.strength = true; if (b.qualityPotion) h.quality = true; S.history.push(h); changed = true; S.projects.forEach(p => found(p, h)); }
    if (b.childId && !h.child) {
      h.child = snap(child) || { id: String(b.childId), q: null, iv: null }; h.hatchedAt = b.hatchedAt; changed = true;
      if (!S.bred.includes(h.child.id)) S.bred.push(h.child.id);
      if (h.parents) S.projects.forEach(p => { if (h.parents.some(x => x && x.id === p.main)) p.main = h.child.id; });          // the main line goes on in its child
    }
  });
  // an egg that is in no incubator any more, and whose hatching was not seen: it hatched while 4horizon was closed (gone). Taken back if it shows up again
  const E1 = Object.keys(eggs).map(n => eggs[n]), inc = new Set(E1.flatMap(x => x.ids));
  S.history.forEach(h => { if (h.child) { if (h.gone) { delete h.gone; changed = true; } return; }
    if (inc.has(h.eggId)) { if (h.gone) { delete h.gone; changed = true; } return; }
    const at = h.char ? E1.find(x => x.char === h.char) : num(h.at) && Date.now() - h.at > E.RULES.eggHours * 3600e3 ? eggs[h.account] : null; if (!h.gone && at && at.known) { h.gone = true; changed = true; } });
  if (changed) { S.bred = S.bred.slice(-MAX_BRED); save(); }
  return changed;
}

// the egg of the main line hatched while 4horizon was closed: which Pokémon can be its child (its IV, or up to 2 more; inside its range; not one that is already known). The player says which one it is
const lostEgg = p => load().history.find(h => h.gone && !h.child && h.parents && h.parents.some(y => y && y.id === p.main)) || null;
function guess(p) {
  const h = lostEgg(p), r = h && histRow(h).range; if (!r) return [];
  const iv = Math.max(...h.parents.map(y => y.iv)), old = h.parents.find(y => y.id === p.main), known = new Set(load().bred), mains = mainsBut(p);
  return kinOf(p).flatMap(k => roster.species(k).pokemon).filter(m => num(m.quality) && num(m.iv) && m.iv >= iv && m.iv <= Math.min(192, iv + 2) && T(m.quality) >= r[0] && T(m.quality) <= r[1] && (old.shiny === null || !!m.shiny === old.shiny) && !known.has(String(m.id)) && !mains.has(String(m.id)) && !h.parents.some(y => y.id === String(m.id)))
    .sort((a, c) => (c.account === h.account) - (a.account === h.account) || a.iv - c.iv || c.quality - a.quality).slice(0, 5).map(m => ({ id: String(m.id), q: T(m.quality), iv: m.iv, account: m.account, name: nameOf(m.speciesId) }));
}
function isChild(p, id) {
  const S = load(), h = lostEgg(p); if (!h || !guess(p).some(m => m.id === id)) return null; const was = p.main;
  h.child = snap(roster.whereIs(id)); h.hatchedAt = Date.now(); delete h.gone; if (!S.bred.includes(id)) S.bred.push(id);
  S.projects.forEach(q => { if (q.main === was) q.main = id; }); save(); return true;
}

// ---------- one project: the box as the engine wants it ----------
function boxOf(p, min) {          // (min: with another minimum food quality than the project's)
  const S = load(), G = game().G, at = where(p);
  if (at && isInt(at.speciesId) && at.speciesId !== p.msid) { p.msid = at.speciesId; save(); }          // (the main line evolved)
  const F = foodOf(p); if (p.sid !== F[0]) { p.sid = F[0]; save(); }
  const sids = stagesOf(p), box = roster.species(sids[0]), built = {};          // every stage up to the main line's: a step is followed whatever its two are now
  sids.slice(1).forEach(k => { const o = roster.species(k); box.pokemon = box.pokemon.concat(o.pokemon); ['breeds', 'eggs'].forEach(w => Object.keys(o[w]).forEach(n => { box[w][n] = (box[w][n] || []).concat(o[w][n]); })); });
  if (p.made && Object.keys(box.readyAt).some(n => box.readyAt[n])) box.pokemon.push(at);
  const bred = new Set(S.bred); box.pokemon.forEach(m => { if (bred.has(String(m.id))) built[B.keyOf(m)] = true; });
  let key = at && (!p.made || box.pokemon.includes(at)) ? at.account + ':' + p.main : null, inEgg = null;
  if (!at) { const h = S.history.find(x => !x.child && x.parents && x.parents.some(y => y && y.id === p.main)); if (h) Object.keys(box.eggs).forEach(n => box.eggs[n].forEach(e => { if (e.id === h.eggId) { key = n + ':egg:' + e.id; inEgg = e; } })); }
  if (!key) return { box, error: Object.keys(box.readyAt).some(n => box.readyAt[n]) ? 'main-gone' : 'no-login' };
  Object.keys(box.eggs).forEach(n => box.eggs[n].forEach(e => { if (potionEgg(e.id)) e.qualityPotion = true; }));
  // the main line of another project, and its egg, are never food
  const mains = mainsBut(p), theirs = {}, theirEgg = e => { const h = S.history.find(z => z.eggId === e.id); return !!h && !!h.parents && h.parents.some(y => y && mains.has(y.id)); }; if (mains.size) box.pokemon.forEach(m => { if (mains.has(String(m.id))) theirs[B.keyOf(m)] = true; });
  const off = {}, ign = new Set(p.off); if (ign.size) box.pokemon.forEach(m => { if (ign.has(String(m.id))) off[B.keyOf(m)] = true; });
  // the food: the stages chosen; one that was bred (or is in an egg) or evolved for a step counts from the first of them up
  const was = {}, from = sids.indexOf(F[0]), up = m => sids.indexOf(m.speciesId) >= from, isMain = m => String(m.id) === String(p.main);
  ((plans[p.id] || {}).frozen || []).forEach(s => [s.a, s.b].forEach(y => { was[y.id] = y.sid; }));          // (what each one of the steps was when they were worked out)
  box.pokemon.forEach(m => { const k = String(m.id); if (!F.includes(m.speciesId) && up(m) && was[k] && was[k] !== m.speciesId && !isMain(m) && !p.grown.includes(k)) { p.grown.push(k); save(); } });
  const eat = Object.assign({}, box, { eggs: {}, pokemon: box.pokemon.filter(m => isMain(m) || F.includes(m.speciesId) || (up(m) && (bred.has(String(m.id)) || p.grown.includes(String(m.id))))) }); Object.keys(box.eggs).forEach(n => { eat.eggs[n] = box.eggs[n].filter(e => e === inEgg || (up(e) && !theirEgg(e))); });
  const b = B.build(eat, typesOf(p.sid), G, { off, theirs, main: key, target: p.tq, sameAccount: !p.all, noLimit: !p.limit, locked: p.locked, trained: p.trained, min: min === undefined ? p.min : min, built, eggs: true });
  return { box, b, inEgg, error: b.error };
}
const mainsBut = p => new Set(load().projects.filter(q => q.id !== p.id && q.main !== p.main).map(q => q.main));
const SMALL = 100;                   // up to this many caught ones, each of them counts: other foods in the same number are another box
const step10 = n => (n > 0 ? Math.round(Math.log(n) * 10) : 0);          // (about 10% steps: a plan is not worked out again for every capture)
function signature(p, x) {
  const b = x.b, L = b.pos.lines, caught = L.filter(l => !l.built), raw = caught.length, st = b.pos.stock || {};
  return JSON.stringify([p.tq, p.avoid, p.all, p.limit, p.locked, p.trained, p.min, foodOf(p), bare(b.pos.main.id), b.pos.main.q, b.pos.main.iv, L.filter(l => l.built).map(l => (isEgg(l.id) ? l.id : bare(l.id))).sort(), raw <= SMALL ? caught.map(l => l.q + '/' + l.iv).sort().join() : step10(raw), b.slots, b.incubators,
    p.limit ? [step10(st.ad), step10(st.units)] : 0]);
}

// ---------- the calculation ----------
const lightOn = () => { try { return require('./light').isOn(); } catch (e) { return false; } };          // Light mode: the calculation rests half of the time
let job = null;                      // the calculation running, or the last one: { pid, auto, base, share, steps, why, goals, done, error, cancel }
let plans = {};                      // the plan of each project, as it was worked out: a job once it has its steps, with frozen: the pairs, which only change with the next calculation
const isEgg = id => /:egg:/.test(id), bare = id => String(id).slice(String(id).indexOf(':') + 1);          // (bare: without the account, which changes in a trade)
const goalOf = p => JSON.stringify([p.tq, p.avoid, p.all, p.limit, p.locked, p.trained, p.min, foodOf(p)]), optsOf = p => goalOf(p) + p.off.join();
let tables = [];                     // the goals tables worked out: [{ key, goals }]. The chosen goal is not part of the key: choosing another one changes no chance
const tableKey = (p, x) => p.id + signature(Object.assign({}, p, { tq: 0, avoid: true }), x);
const kidsOf = (p, shiny, K = kinOf(p)) => load().history.filter(h => K.includes(h.sid) && h.child && (h.child.shiny == null || h.child.shiny === shiny)).map(h => h.eggId);
// what a plan was made from, to know later what changed
function baseOf(p, x) {
  const b = x.b, L = b.pos.lines, st = b.pos.stock || {};
  return { goal: goalOf(p), opts: optsOf(p), kids: kidsOf(p, b.shiny), built: L.filter(l => l.built && !isEgg(l.id)).map(l => bare(l.id)), raw: L.filter(l => !l.built).map(l => bare(l.id)), ad: st.ad, units: st.units, accounts: Object.keys(x.box.readyAt).filter(n => x.box.readyAt[n]).length, q: b.pos.main.q };
}
function stop() { if (!job || job.done) return; job.cancel(); const old = plans[job.pid]; if (old === job) job.cut = true; else if (old) old.again = job.auto ? 'auto' : 'asked'; job = null; }          // (worked out again when it is looked at. cut: its steps are there, its chances are not; again: another plan is still shown)
function start(p, x, auto) {
  stop();
  const old = plans[p.id]; if (old) { old.cut = false; old.again = null; }          // (once: one that fails is not tried for ever)
  const me = job = { pid: p.id, auto: !!auto, base: baseOf(p, x), share: 0, steps: null, frozen: null, goals: null, why: null, done: false, error: null, stop: false, run: null };
  me.cancel = () => { me.stop = true; if (me.run) me.run.cancel(); };
  const G = game().G, b = x.b, now = {}; b.pos.lines.concat(b.pos.main).forEach(l => { now[bare(l.id)] = l.id; if (isEgg(l.id)) l.wait = true; });
  const keep = old && old.frozen && old.base.goal === me.base.goal ? old.frozen.map(s => ({ a: now[s.a.id], b: now[s.b.id], option: s.o })).filter(s => s.a && s.b) : [];          // (the steps not started yet stay when they are still as good)
  const hold = keep.length > 0 && old.base.q === me.base.q && !me.base.kids.some(k => !old.base.kids.includes(k)) && !me.base.built.some(k => !old.base.built.includes(k));          // (nothing hatched since: the trades and moves already made for them are not for nothing)
  const quiet = hold && (L => L.every(z => z.state === 'open' || z.state === 'done') && changed(old, p, x, L) === null)(follow(old, p, x));          // (nothing new at all: the same plan. An incubator it left empty on purpose is not filled because the button was pressed again)
  const calc = (kind, pos, opt, from, to) => { me.run = W.run({ kind, pos, opt, rules: G, rest: lightOn() }, s => { me.share = from + (to - from) * s; }); return me.run.promise; };
  const key = tableKey(p, x), known = tables.find(t => t.key === key); if (known) me.goals = known.goals;
  // A lower minimum food quality to suggest (owner, 2027-01-01): only where it lets more food in. Not for a shiny project: every wild shiny is far above these. The chance is worked out just like the one on the screen, so it is the one shown after it is used
  const mn = p.min, lower = (b.shiny ? [] : LOWER.filter(m => m < mn)).map(m => ({ min: m, pos: boxOf(p, m).b.pos })).filter((y, i, A) => y.pos.lines.length > b.pos.lines.length && (!A[i + 1] || A[i + 1].pos.lines.length !== y.pos.lines.length)); lower.forEach(y => y.pos.lines.concat(y.pos.main).forEach(l => { if (isEgg(l.id)) l.wait = true; }));
  const better = async (had, slots) => {          // (the highest one with a chance of 85% or more, else the lowest one; nothing when it is not at least 5 points better)
    const at = async y => { const o = await calc('goals', y.pos, { slots, only: tq }, 0.97, 0.99); return me.stop || !o ? null : { min: y.min, p: o.table.length ? o.table[0].p : 0 }; };
    const low = await at(lower[0]); if (!low || low.p < had + 0.05) return null;
    if (low.p >= 0.85) for (const y of lower.slice(1).reverse()) { const o = await at(y); if (!o) return null; if (o.p >= 0.85) return o; }
    return low;
  };
  const quality = async () => {
    const r = await calc('plan', b.pos, { slots: quiet ? keep.length : Math.max(1, b.slots), avoidLeftovers: p.avoid, keep, hold, exactLines: 4 }, 0, 0.6); if (me.stop || !r) return;
    me.why = r.why; me.steps = r.batch;
    const slots = Math.min(6, b.incubators);          // (the chances: the first steps of each goal. All the incubators, not only the free ones: a busy one must not lower a chance. Six at most: three, four or six first steps gave nearly the same chance, and each one takes time)
    let g = me.goals; if (!g) { g = await calc('goals', b.pos, { slots, step: E.RULES.cap - b.pos.main.q > 2000 ? 200 : 100 }, 0.6, 0.95); if (me.stop || !g) return; }
    if (tq > b.pos.main.q && !g.table.some(r => r.target === tq)) { const o = await calc('goals', b.pos, { slots, only: tq }, 0.95, 1); if (me.stop || !o) return; g = { table: g.table.concat(o.table).sort((r, s) => r.target - s.target), recommended: g.recommended }; }
    me.goals = g; tables = tables.filter(t => t.key !== key).concat({ key, goals: g }).slice(-6);
    // below 80% (as the screen rounds it): how many more foods the goal needs. Not when the mochila limits the plan (food is not all that is missing then), nor for a shiny project (the qualities of wild shinies are not known)
    const row = tq > b.pos.main.q && g.table.find(r => r.target === tq);
    if (lower.length && tq > b.pos.main.q && (row ? row.p < 0.775 : !b.pos.lines.length)) { const y = await better(row ? row.p : 0, slots); if (me.stop) return; if (y) me.lower = Object.assign({ target: tq, from: mn }, y); }
    if (row && row.p < 0.775 && !p.limit && !b.shiny) { const m = await calc('missing', b.pos, { min: mn }, 0.99, 1); if (me.stop) return; if (m && m.n) me.more = Object.assign({ target: tq, min: mn }, m); }
  }, tq = p.tq;          // (the goal may be changed while it is worked out)
  me.promise = quality().then(() => { me.done = true; me.share = 1; me.run = null; }, e => { me.error = String((e && e.message) || e).slice(0, 200); me.done = true; me.run = null; });
}
// the steps of a calculation that is ready become the plan: from here on its pairs stay the same
function adopt(me, p, x) {
  const b = x.b, by = {}, byId = {}; b.pos.lines.concat(b.pos.main).forEach(l => { by[bare(l.id)] = l; byId[l.id] = l; });
  const live = me.steps.map(s => ({ a: by[bare(s.a)], b: by[bare(s.b)], option: s.option })).filter(s => s.a && s.b).map(s => ({ a: s.a.id, b: s.b.id, option: s.option })), ready = live.filter(s => !isEgg(s.a) && !isEgg(s.b));
  const keep = l => ({ id: bare(l.id), q: l.q, iv: l.iv, account: l.account, shiny: b.shiny, built: l.built, main: l === b.pos.main, sid: l.sid });
  me.waiting = live.length - ready.length || (me.why === 'wait-egg' ? 1 : 0);
  me.frozen = assign(ready.slice(0, Math.max(1, b.slots)), b, x.box, p.all).map(s => { const A = byId[s.a], C = byId[s.b], D = E.dominant(A, C); return { a: keep(D), b: keep(D === A ? C : A), o: s.option, to: s.to }; });
  me.seen = new Set(load().history.map(h => h.eggId));          // (the breedings made before this plan are none of its steps)
  me.leave = Math.max(0, b.slots - me.frozen.length);          // (incubators left empty on purpose)
  // The order on the screen (owner, 2026-12-27): the main line's breeding first, then account by account as in Saved accounts (the account where it is bred). It is set once: a trade does not make the steps jump.
  // frozen itself keeps the order of the plan, the most useful pair first: that one gets a free incubator and the items of the family deposit before the others
  follow(me, p, x); const place = s => (s.a.main || s.b.main ? 0 : s.to || 99); me.frozen.slice().sort((s, z) => place(s) - place(z)).forEach((s, i) => { s.show = i; });
  plans[p.id] = me;
}
// The steps of a plan with the ones that are just like theirs: a step whose pair was bred with one like it is done; one that is gone, or has more left to do before it can be bred, gives its place to a free one like it.
// Two steps can trade places in this way, so that none is lost while there are enough of them. The main line is always itself.
function twins(plan, p, x, mons) {
  const S = plan.frozen, all = S.flatMap(s => [s.a, s.b]), K = kinOf(p), H = load().history.filter(h => K.includes(h.sid) && h.parents && h.parents.every(Boolean) && !(plan.seen && plan.seen.has(h.eggId))), give = (y, id) => { if (y.id === id) return; const o = all.find(z => z.id === id); if (o) o.id = y.id; y.id = id; };
  const done = s => H.some(h => [s.a, s.b].every(y => h.parents.some(q => q.id === y.id))), is = (y, m) => y.id === m.id || (!y.main && like(y, m));
  H.forEach(h => { const [u, w] = h.parents; if (S.some(s => [s.a, s.b].every(y => y.id === u.id || y.id === w.id))) return;
    const k = S.filter(s => !done(s)).flatMap(s => [[s.a, u, s.b, w], [s.a, w, s.b, u]]).filter(z => is(z[0], z[1]) && is(z[2], z[3])).map(z => ({ z, n: (z[0].id === z[1].id) + (z[2].id === z[3].id) })).sort((a, c) => c.n - a.n)[0]; if (k) { give(k.z[0], k.z[1].id); give(k.z[2], k.z[3].id); } });
  const eaten = new Set(H.flatMap(h => h.parents.map(q => q.id)));
  S.filter(s => !done(s)).forEach(s => [[s.a, s.b], [s.b, s.a]].forEach(([y, other]) => {
    if (y.main) return; const o = mons[other.id], at = s.to === null ? o && o.account : s.to;
    const work = m => (!m || eaten.has(String(m.id)) ? 99 : (at !== undefined && m.account !== at ? 10 : 0) + (o && o.speciesId !== m.speciesId ? 1 : 0) + B.needs({ a: 'a' }, { meta: { a: m } }, x.box).length), now = work(mons[y.id]); if (!now) return;
    const t = x.b.pos.lines.filter(l => like(y, l) && !isEgg(l.id) && l.built === y.built && l.sid === y.sid && !all.some(z => z.id === bare(l.id))).map(l => ({ id: bare(l.id), n: work(mons[bare(l.id)]) })).sort((a, c) => a.n - c.n)[0]; if (t && t.n < now) give(y, t.id); }));
}
// where each step of the plan is now: 'done' (the breeding of those two started), 'lost' (one was used in another breeding), 'missing' (one is on no account: in the middle of a trade, sold or released) or
// 'open', with its two Pokémon (A, C), the account it goes to and whether that one has an incubator for it. Only read, nothing is worked out.
const ORDER = ['depot', 'evolve', 'not-active', 'leave-team', 'unlock', 'trade', 'to-breeding-box'];
function follow(plan, p, x) {
  const H = load().history, mons = {}, left = {}, inc = x.box.incubators; x.box.pokemon.forEach(m => { mons[String(m.id)] = m; });
  const accs = p.all ? Object.keys(inc).map(Number) : [x.b.pos.main.account]; accs.forEach(n => { left[n] = inc[n] && num(inc[n].slots) ? Math.max(0, inc[n].slots - (inc[n].used || 0)) : 0; });
  twins(plan, p, x, mons);
  const L = plan.frozen.map(s => {
    const ids = [s.a.id, s.b.id], used = H.filter(h => h.parents && h.parents.some(y => y && ids.includes(y.id))), both = used.find(h => ids.every(k => h.parents.some(y => y && y.id === k))), z = { s, slot: false, A: mons[s.a.id], C: mons[s.b.id] };
    if (both) return Object.assign(z, { state: 'done', h: both });
    if (used.length) return Object.assign(z, { state: 'lost', gone: [s.a, s.b].filter(y => used.some(h => h.parents.some(q => q && q.id === y.id))) });
    if (!z.A || !z.C) return Object.assign(z, { state: 'missing', gone: [s.a, s.b].filter(y => !mons[y.id]) });
    return Object.assign(z, { state: 'open' }); });
  const DEP = x.box.depot, depOf = n => (DEP ? DEP.list.find(d => d.account === n) || null : null);
  const open = L.filter(z => z.state === 'open'), take = (z, n) => { z.s.to = n; z.slot = true; left[n]--; };
  open.forEach(z => { if (z.A.account === z.C.account && left[z.A.account] > 0) take(z, z.A.account); });          // (both already together where an incubator is free: there, whatever the plan said)
  open.forEach(z => { if (!z.slot && z.s.to !== null && left[z.s.to] > 0) take(z, z.s.to); });
  open.forEach(z => { if (z.slot) return; const n = [z.A.account, z.C.account].concat(accs).find(a => left[a] > 0); if (n !== undefined) take(z, n); });          // (the incubator of its account was taken by another breeding: any other that is free)
  open.forEach(z => {
    const real = n => (depOf(n) ? null : n), at = z.s.to === null ? real(z.A.account) || real(z.C.account) || (DEP ? DEP.reach[0] : 0) : z.s.to, all = B.needs({ a: 'a', b: 'b' }, { meta: { a: z.A, b: z.C } }, x.box).filter(n => n.what !== 'other-account'), key = { [B.keyOf(z.A)]: z.s.a, [B.keyOf(z.C)]: z.s.b };
    const up = chain(z.A.speciesId, z.C.speciesId) ? [z.A, z.C] : [z.C, z.A]; if (z.A.speciesId !== z.C.speciesId) all.push({ what: 'evolve', id: B.keyOf(up[0]), name: nameOf(up[1].speciesId) });          // (the game only breeds two of the same species)
    [z.A, z.C].forEach(m => { const d = depOf(m.account); if (d) all.push({ what: 'depot', id: B.keyOf(m), to: d.reach.includes(at) ? at : d.reach[0] }); else if (!m.made && m.account !== at) all.push({ what: 'trade', id: B.keyOf(m), from: m.account, to: at }); });
    // one that trains in the Safari (owner, 2026-12-28): it has to come out first, whatever comes next for the other one. From the team the game's own button takes it straight to the breeding box: only one that goes to another account leaves the team before
    const away = new Set([z.A, z.C].filter(m => m.safari).map(B.keyOf)), trades = new Set(all.filter(n => n.what === 'trade').map(n => n.id)), todo = all.filter(n => (n.what === 'safari' || n.what === 'level-lost' || !away.has(n.id)) && (n.what !== 'leave-team' || trades.has(n.id)));
    const next = ORDER.find(w => todo.some(n => n.what === w));          // one thing at a time: the next one to do
    z.next = next || (away.size ? 'safari' : null); z.at = at; z.needs = todo.filter(n => n.what === next || n.what === 'safari' || (n.what === 'level-lost' && n.level >= B.TRAINED)).map(n => ({ what: n.what, id: n.id, q: key[n.id].q, iv: key[n.id].iv, level: n.level, from: n.from, to: n.to, name: n.name, team: n.team, until: n.until })); });
  return L;
}
// A step that breeds two bred foods together while the main line may be able to eat one of them as it is (owner, 2026-12-29). It is only said: the steps, their pairs and the chances stay as they are.
//   egg: the main line is in its egg, and that food is enough in at least a third of the ways it can hatch;  hatched: the main line came out of its egg after this plan;
//   now: it could eat it when the plan was made (with only a few foods left the plan breeds two good ones together, so that none is left over).
// Nothing is said when another food that is left would do as well, or when the main line is in a step itself. At most one step says it: the main line can only eat one of them.
const MAYBE = 1 / 3;
function enough(main, egg, l, gap, goal) {          // the chance that the main line can eat l as it is
  if (!E.beats(main, l)) return 0;
  if (!egg) return Math.abs(main.q - l.q) <= gap ? 1 : 0;
  const from = T(egg.from.start / 1000), ways = E.PMF[(egg.doubled ? 'D' : 'N') + (egg.adupoke ? 'A' : '')], pot = egg.qualityPotion ? B.POTION.chance : 0;
  const at = add => ways.reduce((s, w) => { const q = Math.min(E.RULES.cap, T((from + w.r + add) / 1000)); return s + (q < goal && Math.abs(q - l.q) <= gap ? w.p : 0); }, 0);
  return (1 - pot) * at(0) + (pot ? pot * at(B.POTION.add) : 0);
}
function noteOf(plan, p, x, L) {
  const M = x.b.pos.main, open = L.filter(z => z.state === 'open'), used = new Set(L.flatMap(z => [z.s.a.id, z.s.b.id])), can = l => enough(M, x.inEgg, l, x.b.pos.gap, p.tq);
  if ((!x.inEgg && M.q >= p.tq) || open.some(z => z.s.a.main || z.s.b.main)) return null;
  const best = open.filter(z => z.s.a.built && z.s.b.built).flatMap(z => [z.s.a, z.s.b].map(l => ({ z, l, c: can(l) }))).filter(y => y.c >= MAYBE).sort((y, w) => w.c - y.c || y.l.q - w.l.q || y.l.iv - w.l.iv)[0];
  if (!best || x.b.pos.lines.some(l => !isEgg(l.id) && !used.has(bare(l.id)) && can(l) >= MAYBE)) return null;
  const late = load().history.some(h => h.child && h.child.id === p.main && !plan.base.kids.includes(h.eggId));
  return { z: best.z, note: { kind: x.inEgg ? 'egg' : late ? 'hatched' : 'now', q: best.l.q, main: M.q, chance: best.c } };
}
// what changed since the plan that is worth a new calculation, or null. What its own steps used up does not count.
function changed(plan, p, x, L) {
  const b = x.b, was = plan.base, now = baseOf(p, x), did = L.filter(z => z.state === 'done'), open = L.filter(z => z.state === 'open' || z.state === 'missing').length, far = (a, c) => Math.abs(a - c) > a * 0.1;
  if (was.opts !== now.opts) return 'options';
  { const M = mainsBut(p); if (L.some(z => z.state === 'open' && [z.s.a, z.s.b].some(y => M.has(y.id)))) return 'options'; }          // (one of a step became the main line of another project)
  if (L.some(z => z.state === 'lost')) return 'lost';
  if (now.kids.some(k => !was.kids.includes(k))) return 'hatched';
  if (b.slots - open > plan.leave) return 'free';
  const eaten = new Set(did.flatMap(z => [z.s.a.id, z.s.b.id])), had = new Set(was.raw), has = new Set(now.raw), other = now.raw.filter(k => !had.has(k)).length + was.raw.filter(k => !has.has(k) && !eaten.has(k)).length; if (now.built.some(k => !was.built.includes(k)) || other > was.raw.length * 0.1) return 'food';          // (other: caught since, or gone in another way than the steps)
  if (p.limit) { const ad = did.filter(z => /A$/.test(z.s.o)).length, un = did.reduce((n, z) => n + (/^D/.test(z.s.o) ? 2 : 1), 0); if (num(now.ad) !== num(was.ad) || (num(now.ad) && far(was.ad, now.ad + ad)) || (num(now.units) && num(was.units) && far(was.units, now.units + un))) return 'items'; }
  return null;
}

// each step goes to an account that has a free incubator. Taken out of the family deposit, it can be bred on any of its accounts: the one that has the most of what the breeding needs (2026-12-25).
// Two caught ones on another account are replaced by two as good that are already there; else it is said which to trade.
function assign(steps, b, box, all) {
  const free = {}, used = new Set(), by = {}; b.pos.lines.concat(b.pos.main).forEach(l => { by[l.id] = l; });
  const accs = all ? Object.keys(box.incubators).map(Number) : [b.pos.main.account]; accs.forEach(n => { const i = box.incubators[n]; free[n] = i && num(i.slots) ? Math.max(0, i.slots - (i.used || 0)) : 0; });
  steps.forEach(s => { used.add(s.a); used.add(s.b); });
  const order = steps.map((s, i) => ({ s, i })).sort((x, y) => { const k = z => { const A = by[z.s.a], C = by[z.s.b]; if (box.depot && [A, C].every(l => box.depot.list.some(d => d.account === l.account))) return 3; return A.built || C.built || A === b.pos.main || C === b.pos.main ? (A.account === C.account ? 0 : 1) : 2; }; return k(x) - k(y) || x.i - y.i; });          // (the ones that cannot be swapped choose first; the ones in the family deposit last: they can go anywhere)
  const out = [], G = game() && game().G, stock = {}; accs.forEach(n => { stock[n] = Object.assign({}, box.stock && box.stock[n]); });
  const uses = (d, o) => { if (!G) return {}; const c = B.cost(o, typesOf(d.sid), !!b.shiny, G); return Object.assign({}, c.stones, c.adupokes ? { [G.adupokeItemId || 'adupoke']: c.adupokes } : {}); };
  const lacks = (n, u) => Object.keys(u).reduce((a, id) => a + Math.max(0, u[id] - (stock[n][id] || 0)) / u[id], 0);          // (0: it has everything; 1 for each kind it has none of)
  const inDepot = l => !!box.depot && box.depot.list.some(d => d.account === l.account), reach = l => box.depot.list.find(d => d.account === l.account).reach;
  order.forEach(({ s, i }) => {
    let A = by[s.a], C = by[s.b], to = null;
    if (A.account === C.account && free[A.account] > 0) to = A.account;
    if (to === null && !A.built && !C.built && A !== b.pos.main && C !== b.pos.main) {
      const D = E.dominant(A, C);
      for (const n of accs) { if (!(free[n] > 0)) continue;
        const own = b.pos.lines.filter(l => l.account === n && !l.built && (!used.has(l.id) || l === A || l === C)).sort((x, y) => y.q - x.q), d = own.find(l => l.q >= D.q - 20 && own.some(y => y !== l && Math.abs(l.q - y.q) <= b.pos.gap && E.beats(l, y))); if (!d) continue;
        const partner = own.filter(y => y !== d && Math.abs(d.q - y.q) <= b.pos.gap && E.beats(d, y)).sort((x, y) => (x.sid !== d.sid) - (y.sid !== d.sid) || x.q - y.q)[0];
        A = d; C = partner; to = n; used.add(A.id); used.add(C.id); break; }
    }
    if (to === null && inDepot(A) && inDepot(C)) {
      const u = uses(E.dominant(A, C), s.option), at = accs.filter(n => free[n] > 0 && reach(A).includes(n) && reach(C).includes(n)).map(n => ({ n, k: lacks(n, u) - (n === b.pos.main.account ? 0.01 : 0) })).sort((x, y) => x.k - y.k)[0]; if (at) to = at.n; }          // (the same everywhere: the main line's account)
    if (to === null) { const have = accs.filter(n => free[n] > 0); to = have.find(n => n === A.account) || have.find(n => n === C.account) || (box.depot && have.find(n => box.depot.list.some(d => (d.account === A.account || d.account === C.account) && d.reach.includes(n)))) || have[0] || null; }
    if (to !== null) { free[to]--; const u = uses(E.dominant(A, C), s.option); Object.keys(u).forEach(id => { stock[to][id] = Math.max(0, (stock[to][id] || 0) - u[id]); }); }
    // two of different species: a caught one is swapped for one about as good of the other's species, so that nothing has to evolve for it
    if (A.sid !== C.sid) { const D0 = E.dominant(A, C), swap = (l, o, top) => (l.built || l === b.pos.main ? null : b.pos.lines.filter(y => !y.built && y.sid === o.sid && y.account === l.account && !used.has(y.id) && Math.abs(y.q - l.q) <= 100 && Math.abs(y.q - o.q) <= b.pos.gap && (top ? E.beats(y, o) : E.beats(o, y))).sort((x, y) => Math.abs(x.q - l.q) - Math.abs(y.q - l.q))[0]);
      const low = D0 === A ? C : A, r = swap(low, D0, false), t = r ? null : swap(D0, low, true); if (r) { used.add(r.id); if (low === A) A = r; else C = r; } else if (t) { used.add(t.id); if (D0 === A) A = t; else C = t; } }
    // two caught ones about as good: the one that is already in the breeding box, so that fewer have to be moved
    const D = E.dominant(A, C), boxed = (l, other, top) => {
      if (l.built || l.box || l === b.pos.main) return l;
      const r = b.pos.lines.filter(y => y.box && !y.built && y.sid === l.sid && y.account === l.account && !used.has(y.id) && Math.abs(y.q - l.q) <= NEAR && Math.abs(y.q - other.q) <= b.pos.gap && (top ? E.beats(y, other) : E.beats(other, y))).sort((x, y) => Math.abs(x.q - l.q) - Math.abs(y.q - l.q))[0];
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
  const own = B.cost('DA', typesOf(p.msid), x.b.shiny, G).stones, extra = Object.keys(own).filter(k => !c.stones[k]);          // (extra: a stone only the evolved main line needs)
  const items = Object.keys(c.stones).filter(k => k !== shiny).concat(extra, shiny, 'adupoke', POTIONS.strength, POTIONS.quality), accs = Object.keys(x.box.stock).map(Number).sort((a, z) => a - z);
  const has = (n, k) => { const s = x.box.stock[n]; return s ? s[k === 'adupoke' ? G.adupokeItemId || 'adupoke' : k] || 0 : null; };
  const dep = x.box.depot ? x.box.depot.stock : null, inD = k => dep[k === 'adupoke' ? G.adupokeItemId || 'adupoke' : k] || 0;
  return { accounts: accs, rows: items.map(k => ({ id: k, need: need[k] || (extra.includes(k) ? own[k] : 0), n: accs.map(a => has(a, k)), depot: dep ? inD(k) : null })), depotBreeds: dep ? Math.min(...Object.keys(need).map(k => Math.floor(inD(k) / need[k]))) : null, breeds: accs.map(a => (x.box.stock[a] ? Math.min(...Object.keys(need).map(k => Math.floor(has(a, k) / need[k]))) : null)) };
}
// the potions of the steps (owner, 2026-12-24): Força only on the main line (the IV of a food is lost when it is eaten); Qualidade on the main line first, then on the foods of a high quality,
// best first, while there are some. Not where they can do nothing or harm: Força at IV 192; Qualidade on a food that could get too far above the main line,
// or on one that is bred with less than Doubled + Adupoke: a cheaper option means that its child is only there to be eaten by a line that has nothing else, and the quality of what is eaten is lost (owner, 2026-12-30).
function potions(steps, b, box, all) {
  const left = {}, M = b.pos.main, accs = all ? Object.keys(box.stock || {}).map(Number) : [M.account]; accs.forEach(n => { left[n] = Object.assign({}, box.stock && box.stock[n]); });
  if (all && box.depot) box.depot.list.forEach(d => { accs.push(d.account); left[d.account] = Object.assign({}, d.stock); });          // (last: only what no account has)
  const by = {}; b.pos.lines.concat(M).forEach(l => { by[l.id] = l; }); const out = steps.map(() => []);
  steps.map((s, i) => { const A = by[s.a], C = by[s.b], D = E.dominant(A, C); return { s, i, D, main: D === M }; }).filter(z => z.main || z.D.q >= HIGH).sort((x, y) => y.main - x.main || y.D.q - x.D.q).forEach(({ s, i, D, main }) => {
    const d = E.describe(by[s.a], by[s.b], s.option), at = s.to || D.account, cap = E.RULES.cap;
    const good = { strength: main && d.iv < 192, quality: d.lo < cap && (main || (s.option === 'DA' && d.hi + B.POTION.add <= M.q + b.pos.gap)) };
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
  const S = load(), at = where(p), K = kinOf(p), eggs = {}; let changed = false; K.forEach(k => { const box = roster.species(k).eggs || {}; Object.keys(box).forEach(n => box[n].forEach(e => { eggs[e.id] = !!e.shiny; })); });
  const kind = h => {
    if (typeof h.shiny === 'boolean') return h.shiny;
    const q = (h.parents || []).concat(h.child).filter(Boolean), k = q.find(y => typeof y.shiny === 'boolean'), l = k || h.child && roster.whereIs(h.child.id), s = l ? !!l.shiny : eggs[h.eggId];
    if (s === undefined) return false; h.shiny = s; changed = true; return s; };
  const L = S.history.filter(h => K.includes(h.sid)).map(h => ({ h, s: kind(h) })); if (changed) save();
  const own = L.find(z => !z.h.child && z.h.parents && z.h.parents.some(y => y && y.id === p.main)), mine = at ? !!at.shiny : own ? own.s : null;
  return L.filter(z => mine === null || z.s === mine).map(z => z.h);
}
// everything the screen shows of one project. opt.calc: the player pressed Calculate; one already running for this project goes on
function view(pid, opt) {
  collect();
  const S = load(), p = S.projects.find(x => x.id === pid); if (!p) return null;
  const dep = roster.depotInfo(); if (dep && S.depot !== dep.has) { S.depot = dep.has; save(); }
  if (S.cur !== p.id) { S.cur = p.id; save(); }
  const G = game().G, base = { project: Object.assign({}, p), name: nameOf(p.msid), cap: E.RULES.cap, history: historyOf(p).reverse().map(h => histRow(h)),
    depot: dep ? (dep.has ? { age: Math.floor(Math.max(0, Date.now() - dep.at) / 60000) * 60000, blocked: dep.blocked } : null) : S.depot === false ? null : { ask: true, sure: S.depot === true } };          // (the shared deposit: how long ago it was seen; ask: not opened since the start; sure: they have one. Nothing for a player the game said has none)
  if (!G) return Object.assign(base, { error: 'no-data' });
  const x = boxOf(p); if (x.error) return Object.assign(base, { error: x.error, lostEgg: x.error === 'main-gone' && !!lostEgg(p), guess: x.error === 'main-gone' ? guess(p) : [] });
  base.project = Object.assign({}, p, { off: undefined }); base.name = nameOf(p.msid); { const L = stagesOf(p), on = foodOf(p); base.foods = L.length > 1 ? stages(L).map(f => ({ sid: f.sid, name: f.name, n: p.shiny ? f.shiny : f.n, on: on.includes(f.sid) })) : null; }
  const b = x.b, M = b.meta[b.pos.main.id];
  if (job && job.pid === p.id && plans[p.id] !== job && (job.steps || (job.done && job.error && !plans[p.id]))) { if (job.steps) adopt(job, p, x); else plans[p.id] = job; }
  const running = () => !!job && job.pid === p.id && !job.done; let plan = plans[p.id], L = plan && plan.frozen ? follow(plan, p, x) : [];
  // by itself only with no plan to show, or when more accounts logged in after a plan that nobody asked for
  if (!running() && plan && plan.again) start(p, x, plan.again === 'auto');
  if (!running() && (!plan || plan.cut || (plan.auto && p.all && baseOf(p, x).accounts > plan.base.accounts && !L.some(z => z.state === 'done')))) start(p, x, true);
  if (opt && opt.calc && !running()) start(p, x, false);
  const J = plan || job, busy = running(), out = Object.assign(base, { busy, share: busy ? job.share : 1, why: J.why, failed: !!J.error || (!busy && !!job && job.pid === p.id && !!job.error), free: b.slots, incubators: b.incubators, notes: b.notes, stones: Object.assign({}, G.stoneNames || {}), types: typesOf(p.msid).map(y => ({ type: String(y).toUpperCase(), stone: (G.typeStones || {})[String(y).toUpperCase()] || null })),
    main: { id: p.main, q: b.pos.main.q, iv: b.pos.main.iv, account: b.pos.main.account, shiny: !!M.shiny, made: !!p.made, safari: M.safari || null, level: M.level || 1, egg: x.inEgg ? { readyAt: x.inEgg.readyAt, lo: M.lo, hi: M.hi } : null } });
  // every incubator busy: a step cannot be started, and the eggs may change it. It is kept, but not shown (owner, 2026-12-29); later: how many are kept back
  out.changed = plan && plan.frozen ? changed(plan, p, x, L) : null; out.later = 0;
  if (!b.slots) { const n = L.length; L = L.filter(z => z.state === 'done' || z.state === 'lost'); out.later = n - L.length; }
  // the steps, as they are now
  const open = L.filter(z => z.state === 'open'), lineOf = m => (B.keyOf(m) === b.pos.main.id ? b.pos.main : { id: B.keyOf(m), q: T(m.quality), iv: m.iv, account: m.account, sid: m.speciesId }), side = (s, m) => ({ q: s.q, iv: s.iv, account: m ? m.account : s.account, locked: !!(m && m.locked), main: s.main, shiny: s.shiny });
  open.forEach(z => { z.la = lineOf(z.A); z.lc = lineOf(z.C); });
  const drink = potions(open.map(z => ({ a: z.la.id, b: z.lc.id, option: z.s.o, to: z.s.to })), { pos: Object.assign({}, b.pos, { lines: open.flatMap(z => [z.la, z.lc]).filter(l => l !== b.pos.main) }) }, x.box, p.all); out.mochila = mochila(p, x);
  const lack = B.short(open.map(z => ({ option: z.s.o, at: z.at, types: typesOf(chain(z.A.speciesId, z.C.speciesId) ? z.C.speciesId : z.A.speciesId) })), typesOf(p.sid), b.shiny, G, x.box.stock, p.all ? x.box.depot : null);
  open.forEach((z, i) => { z.potions = drink[i]; z.lack = lack[i]; }); L.sort((y, z) => y.s.show - z.s.show);
  out.waiting = J.waiting || 0; out.leave = J.leave || 0; out.reached = !x.inEgg && b.pos.main.q >= p.tq;
  const said = plan && plan.frozen ? noteOf(plan, p, x, L) : null;
  out.steps = plan && plan.frozen ? L.map(z => {
    const s = z.s, o = z.h && z.h.o || s.o, d = E.describe(s.a, s.b, o), pot = z.potions || (z.h ? ['strength', 'quality'].filter(k => z.h[k]).map(k => ({ id: k, from: null })) : []), qp = pot.some(y => y.id === 'quality');
    return { state: z.state, a: side(s.a, z.A), b: side(s.b, z.C), o, lo: d.lo, hi: Math.min(E.RULES.cap, d.hi + (qp ? B.POTION.add : 0)), avg: Math.min(E.RULES.cap, Math.round(d.avg + (qp ? B.POTION.add * B.POTION.chance : 0))), iv: d.iv, ivMaybe: d.ivMaybe, potions: pot, needs: z.needs || [], ready: z.state === 'open' && !z.next && z.slot, slot: z.slot, gone: (z.gone || []).map(y => ({ q: y.q, iv: y.iv })), lack: z.lack || null, note: said && said.z === z ? said.note : null, to: s.to, kind: s.a.main ? 'main' : !s.a.built && !s.b.built ? 'new' : 'raise' };
  }) : null;
  // the numbers
  // days: the incubators work side by side, but the main line's own breedings come one after another
  const O = J.goals ? J.goals.table.find(g => g.target === p.tq) : null, days = g => Math.max(Math.ceil(g.n50 / Math.max(1, b.incubators)), Math.min(g.n50, Math.ceil((g.target - J.base.q) / E.AVG.DA))) * E.RULES.eggHours / 24;
  if (O && J.more && J.more.target === p.tq && J.more.min === p.min) out.more = { n: nice(J.more.n), far: !!J.more.far, catches: J.more.far ? null : Math.max(nice(J.more.n), nice(J.more.catches)), share: J.more.share || null, min: p.min };
  if (J.lower && J.lower.target === p.tq && J.lower.from === p.min) out.lower = { min: J.lower.min, p: J.lower.p };          // (a lower minimum food quality with a clearly better chance)
  if (O) out.outlook = { p: O.p, n50: nice(O.n50), n90: nice(O.n90), days: days(O), cost: costRow(O.breeds ? O.units / O.breeds * nice(O.n50) : 0, O.breeds ? O.ad / O.breeds * nice(O.n50) : 0, p, b), outOfStones: O.outOfStones || 0, outOfAdupokes: O.outOfAdupokes || 0 };
  if (J.goals) {
    const rows = J.goals.table.map(g => ({ target: g.target, p: g.p, n50: nice(g.n50), n90: nice(g.n90), days: days(g), stones: (g.outOfStones || 0) > 0.3, goal: g.target === p.tq }));
    while (rows.length > ROWS) {          // too many: the ones closest to their neighbours go, never the goal, the recommended one or the highest
      let at = -1, gap = Infinity; rows.forEach((g, i) => { if (g.goal || g.target === J.goals.recommended || i === rows.length - 1) return; const d = rows[i + 1].target - (i ? rows[i - 1].target : J.base.q); if (d < gap) { gap = d; at = i; } }); rows.splice(at, 1); }
    out.goals = rows; out.recommended = J.goals.recommended;
  }
  // the Pokémon of the species
  const other1 = m => (m.speciesId && m.speciesId !== p.sid ? nameOf(m.speciesId) : null);          // (an evolved one: its name is shown)
  const stepOf = {}; L.forEach((z, i) => { if (z.state === 'open') { stepOf[z.la.id] = i + 1; stepOf[z.lc.id] = i + 1; } });
  const row = (l, use) => { const m = b.meta[l.id] || {}; return { id: m.egg ? null : String(m.id), box: !!m.box && !m.egg && !m.made, safari: !!m.safari, q: l.q, iv: l.iv, account: l.account, use, step: stepOf[l.id] || 0, locked: !!m.locked, shiny: !!m.shiny, name: other1(m), range: m.egg ? [m.lo, m.hi] : null }; };
  const sorted = b.pos.lines.slice().sort((a, c) => c.q - a.q || c.iv - a.iv), raw = sorted.filter(l => !l.built);
  const mons = {}; x.box.pokemon.forEach(m => { mons[B.keyOf(m)] = m; });
  out.low = b.excluded.filter(e => e.why === 'min').length;          // (below the lowest quality the player wants: only their number is shown)
  const no = b.excluded.filter(e => !['account', 'shiny', 'unknown', 'min'].includes(e.why) && mons[e.id]).map(e => { const m = mons[e.id]; return { id: String(m.id), box: !!m.box, safari: !!m.safari, q: T(m.quality), iv: m.iv, account: m.account, use: e.why, step: 0, locked: !!m.locked, shiny: !!m.shiny, name: other1(m) }; }).sort((a, c) => c.q - a.q);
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
  return { parents: h.parents ? h.parents.map(q => (q ? { q: cut(q.q), iv: q.iv } : null)) : null, o: h.o, potions: ['strength', 'quality'].filter(k => h[k]), range: r, child: h.child ? { q: cut(h.child.q), iv: h.child.iv } : null, gone: !h.child && !!h.gone, at: h.at };
}

// ---------- what the screen can ask ----------
const stages = L => { const l = roster.speciesList(); return L.map(k => ({ sid: k, name: nameOf(k), from: (game().species[k] || {}).f || null, n: l[k] ? l[k].n - l[k].shiny : 0, shiny: l[k] ? l[k].shiny : 0 })); };          // (n: the normal ones)
const eggOf = p => load().history.find(x => !x.child && x.parents && x.parents.some(y => y && y.id === p.main)), eggIv = p => { const h = eggOf(p); return h ? Math.max(...h.parents.map(y => (y && y.iv) || 0)) || null : null; };          // (the main line in its egg: the IV of the parent that leads)
const list = () => { const S = load(); let changed = false; S.projects.forEach(p => { const at = where(p); if (at && p.shiny !== !!at.shiny) { p.shiny = !!at.shiny; changed = true; } if (at && isInt(at.speciesId) && p.msid !== at.speciesId) { p.msid = at.speciesId; changed = true; } }); if (changed) save(); return { held: !!S.held, cur: S.cur, projects: S.projects.map(p => { const at = where(p); return Object.assign({}, p, { name: nameOf(p.msid), q: at && num(at.quality) ? T(at.quality) : null, iv: at ? at.iv : eggIv(p), shiny: !!p.shiny, kin: kinOf(p), acc: p.all ? 0 : at ? at.account : (eggOf(p) || {}).account || -1 }); }) }; };          // (kin, acc: whose eggs are its own: the species, and the account, 0: every one, -1: not known now)
function species() { const l = roster.speciesList(), G = game().G; return Object.keys(l).filter(k => !G || Number(k) !== G.ditto).map(k => ({ sid: Number(k), name: nameOf(k), n: l[k].n, best: T(l[k].best || 0), shiny: l[k].shiny })).sort((a, c) => c.n - a.n || a.sid - c.sid); }
// the candidates for the main line: the 60 highest IVs of the normal ones and of the shiny ones (two lists on screen: a shiny only breeds with a shiny)
// (60 of each evolution too: an evolved main line, raised with the food of this species)
function mons(sid) { const G = game().G, seen = {}; return kin(sid).flatMap(k => roster.species(k).pokemon).filter(m => num(m.quality) && num(m.iv) && !(G && m.base === G.ditto)).sort((a, c) => c.iv - a.iv || c.quality - a.quality).filter(m => { const k = m.speciesId + ':' + !!m.shiny; seen[k] = (seen[k] || 0) + 1; return seen[k] <= 60; }).map(m => ({ id: String(m.id), sid: m.speciesId, name: nameOf(m.speciesId), q: T(m.quality), iv: m.iv, account: m.account, shiny: !!m.shiny, level: m.level || 1, locked: !!m.locked, safari: !!m.safari })); }
// the main line asked for: one of the accounts (main) or typed in (made), and the stages that are its food (food; none said: sid, the species that was chosen)
let madeN = 0;
function pickMain(a, sid) {
  if (!a) return null; const ofFood = k => { const L = line(k), f = (Array.isArray(a.food) ? a.food : [sid]).filter(y => L.includes(y)); return { food: f.length ? f : [k], sid: L.find(y => f.includes(y)) || k }; };
  if (a.made) { const m = cleanMade(a.made); return m && game().species[m.sid] ? { main: 'new-' + Date.now().toString(36) + '-' + madeN++, made: m, ...ofFood(m.sid), msid: m.sid, q: m.q } : null; }
  const at = a.main != null ? roster.whereIs(String(a.main)) : null; return at ? { main: String(a.main), made: null, ...ofFood(at.speciesId), msid: at.speciesId, q: num(at.quality) ? T(at.quality) : 1000 } : null;
}
function add(a) {
  const S = load(), n = pickMain(a, a && a.sid); if (!n || S.held || S.projects.length >= MAX_PROJECTS) return null;
  const q = n.q, p = cleanProject({ id: 'p' + Date.now().toString(36) + Math.floor(Math.random() * 1000), sid: n.sid, msid: n.msid, main: n.main, made: n.made, food: n.food, tq: Math.min(E.RULES.cap, Math.ceil((q + 150) / 100) * 100), min: MIN_FOOD });          // (min: 1.50 at first, always, owner 2026-12-24 and 25; the screen says to lower it when the main line itself is below it and nothing can be bred)
  S.projects.push(p); S.cur = p.id; save(); return p.id;
}
const forget = id => { if (job && job.pid === id) { stop(); job = null; } delete plans[id]; };
function set(a) {
  const S = load(), i = S.projects.findIndex(p => a && p.id === a.id); if (i < 0) return null;
  const c = a.change && typeof a.change === 'object' ? a.change : {}, next = Object.assign({}, S.projects[i]);
  if (c.child !== undefined) return isChild(S.projects[i], String(c.child));
  ['tq', 'avoid', 'all', 'limit', 'locked', 'trained', 'min'].forEach(k => { if (c[k] !== undefined) next[k] = c[k]; });
  if (c.ignore && typeof c.ignore === 'object' && c.ignore.id != null) { const x = String(c.ignore.id); next.off = next.off.filter(y => y !== x); if (c.ignore.on) next.off.push(x); }
  if (c.main !== undefined || c.made !== undefined) { const n = pickMain(c.food ? c : Object.assign({}, c, { food: next.food || foodOf(next) }), next.sid); if (!n) return null; ['main', 'made', 'sid', 'msid', 'food'].forEach(k => { next[k] = n[k]; }); }          // (another main line: the plan was not for it)
  else if (Array.isArray(c.food)) { const L = stagesOf(next), f = L.filter(k => c.food.includes(k)); if (!f.length) return null; next.food = f; next.sid = f[0]; }
  const p = cleanProject(next); if (!p) return null; if (c.tq !== undefined && p.tq !== cut(c.tq)) p.tq = S.projects[i].tq;
  if (p.main !== S.projects[i].main) forget(p.id);
  S.projects[i] = p; save(); return true;
}
function del(id) { const S = load(), n = S.projects.length; S.projects = S.projects.filter(p => p.id !== id); if (S.projects.length === n) return null; if (S.cur === id) S.cur = S.projects[0] ? S.projects[0].id : null; forget(id); save(); return true; }
function ask(what, arg) {
  switch (what) {
    case 'list': collect(); return list();
    case 'species': return species();
    case 'mons': return mons(arg);
    case 'family': return isInt(arg) ? stages([...new Set(line(arg).concat(kin(arg)))]) : null;
    case 'add': return add(arg);
    case 'set': return set(arg);
    case 'del': return del(arg);
    case 'view': return arg && typeof arg === 'object' ? view(arg.id, arg) : null;
    case 'close': stop(); return true;          // the screen was closed: a calculation still running is stopped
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
module.exports = { init, ask, collect, assign, enough, _job: () => job, _plan: id => plans[id] || null, potionEgg, _potions: potions, _setGame: d => { data = d; if (d && d.G) E.setRules(d.G); }, _reset: f => { if (job && job.cancel) job.cancel(); job = null; plans = {}; tables = []; store = null; tried = false; fileName = f || null; }, _store: load };
