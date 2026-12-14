// safari.js (lang-85): the game's Safari (Pokémon training in a hunt for some hours, also while the game is closed): the Safari card of the Overview and the
// notification "Safari training done". Read only: nothing is sent to the game.
// The messages (from the game's own code, checked with the probe of lang-85, owner's report 2026-12-12):
//   "safari"          { now, unlocked, runs: [{ slot, pokemon, huntId, mode: gold|diamond, hours, xpPerHour, xpShare, killsPerHour, vip, startedAt }] }
//                     The game sends it at the login (no need to open the Safari), and again when the Safari window is used. A run ends at startedAt + hours;
//                     the game sends NOTHING when it ends, so a timer looks every 20 s. "now" is the game's clock: the end is moved to the PC's clock with it.
//   "safari-result"   { speciesId, shiny, name, huntId, mode, hours, kills, xp, levelFrom, levelTo }: after "Pegar"; that run is gone.
// (ready.pokemonLocks turned out to be something else: their times ended long ago, and a Pokémon in a run had none.)
// Each run is announced once. A run that has already ended when the app first sees it is not announced (like the eggs), so a restart does not repeat old news;
// the card shows it as done. The window gets the runs (the "stats" channel, field "safari") when a message changes them; it works out the time left itself.

let notify = null;
const N = () => { if (!notify) { try { notify = require('./notify'); } catch (e) { notify = { event() { return false; }, label: n => 'Account ' + n }; } } return notify; };
let i18n = null; try { i18n = require('./i18n'); } catch (e) {}
const t = (en, p) => (i18n && i18n.t ? i18n.t(en, p) : String(en).replace(/\{(\w+)\}/g, (m, k) => (p && p[k] !== undefined ? p[k] : m)));

const EVENTS = 20;
const acc = {};
const A = n => acc[n] || (acc[n] = { ev: [], runs: null, runsAt: 0, unlocked: null, clockMs: null, told: {}, n: { safari: 0, result: 0, sent: 0 } });
const fin = v => typeof v === 'number' && isFinite(v);
const msOf = v => (fin(v) ? (v > 1e12 ? v : v > 1e9 ? v * 1000 : null) : null);          // a time from the game: ms (or s); anything else is not a time
const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : null);
const push = (a, e) => { a.ev.push(e); if (a.ev.length > EVENTS) a.ev.shift(); };
let now = () => Date.now();
let timer = null;
let toWindow = null;          // set by the reader (its "send"): (account, data)

// what the window gets: one entry per run, with its end on the PC's clock
const forWindow = a => (a.runs || []).map(r => ({ slot: r.slot, speciesId: r.speciesId, name: r.name, shiny: r.shiny, huntId: r.huntId, hunt: r.hunt, mode: r.mode, hours: r.hours, startAt: r.startAt, endAt: r.endAt }));
const tellWindow = (account, a) => { try { if (toWindow) toWindow(account, { safari: forWindow(a), safariSlots: a.unlocked || 0 }); } catch (e) {} };

function safari(account, msg, names) {
  const a = A(account), at = now(), gm = msOf(msg.now);
  a.n.safari++;
  a.clockMs = gm !== null ? gm - at : null;                     // the game's clock minus the PC's
  const shift = a.clockMs !== null && Math.abs(a.clockMs) < 6 * 3600000 ? a.clockMs : 0;
  const told = {};
  a.runs = (Array.isArray(msg.runs) ? msg.runs : []).slice(0, 6).filter(r => r && typeof r === 'object').map(r => {
    const p = r.pokemon && typeof r.pokemon === 'object' ? r.pokemon : {}, st = msOf(r.startedAt), h = fin(r.hours) && r.hours > 0 ? r.hours : null;
    const sp = fin(p.speciesId) ? p.speciesId : null, hunt = str(r.huntId, 40);
    const run = { slot: fin(r.slot) ? r.slot : null, speciesId: sp, name: sp !== null && names && names.species ? String(names.species(sp) || '').slice(0, 40) : '', shiny: p.shiny === true,
      level: fin(p.level) ? p.level : null, huntId: hunt, hunt: hunt && names && names.hunt ? String(names.hunt(hunt) || hunt).slice(0, 60) : hunt, mode: str(r.mode, 10), hours: h,
      startAt: st !== null ? st - shift : null, endAt: st !== null && h !== null ? st - shift + h * 3600000 : null };
    run.key = run.slot + ':' + st;
    // already announced (or already ended when first seen): not again
    told[run.key] = a.told[run.key] !== undefined ? a.told[run.key] : (run.endAt !== null && run.endAt <= at);
    return run;
  });
  a.told = told; a.runsAt = at; a.unlocked = fin(msg.unlocked) ? msg.unlocked : null;
  push(a, { at: at, type: 'safari', unlocked: a.unlocked, clockMs: a.clockMs, runs: a.runs.map(r => ({ slot: r.slot, speciesId: r.speciesId, level: r.level, hunt: r.huntId, mode: r.mode, hours: r.hours,
    leftSec: r.endAt !== null ? Math.round((r.endAt - at) / 1000) : null })) });
  tellWindow(account, a);
  tick();
}

function result(account, msg) {
  const a = A(account), at = now();
  a.n.result++;
  push(a, { at: at, type: 'result', speciesId: fin(msg.speciesId) ? msg.speciesId : null, hunt: str(msg.huntId, 40), mode: str(msg.mode, 10),
    hours: fin(msg.hours) ? msg.hours : null, kills: fin(msg.kills) ? msg.kills : null, xp: fin(msg.xp) ? msg.xp : null, levelFrom: fin(msg.levelFrom) ? msg.levelFrom : null, levelTo: fin(msg.levelTo) ? msg.levelTo : null });
  // that run was collected: take it away (the ended run of that Pokémon and hunt; the soonest one if there are two)
  if (!a.runs) return;
  const ended = a.runs.filter(r => r.endAt !== null && r.endAt <= at + 60000 && (!msg.huntId || r.huntId === msg.huntId)).sort((x, y) => x.endAt - y.endAt);
  // by its Pokémon; if none matches, the Pokémon may have evolved while it trained (its levels go up: a Turtwig can come back a Grotle), so the ended run of that hunt and length
  const done = ended.find(r => r.speciesId === msg.speciesId) || ended.find(r => !fin(msg.hours) || r.hours === msg.hours);
  if (done) { a.runs = a.runs.filter(r => r !== done); tellWindow(account, a); }
}

function tell(account, a, r) {
  a.told[r.key] = true;
  const name = (r.shiny ? '✦ ' : '') + (r.name || (r.speciesId !== null ? '#' + r.speciesId : t('Your Pokémon')));
  const sent = N().event(account, 'safariDone', t('{who}: Safari training done', { who: N().label(account) }),
    t('{name} finished {hours}h in {hunt}. Press Pegar in the Safari.', { name: name, hours: r.hours, hunt: r.hunt || '?' }), 'safari:' + r.key);
  if (sent) a.n.sent++;
  push(a, { at: now(), type: 'told', slot: r.slot, sent: !!sent });
}

function tick() {
  const at = now();
  Object.keys(acc).forEach(n => { const a = acc[n]; (a.runs || []).forEach(r => { if (!a.told[r.key] && r.endAt !== null && r.endAt <= at) tell(Number(n), a, r); }); });
}

function handle(account, type, msg, names) {
  if (!msg || typeof msg !== 'object') return;
  if (names && typeof names.send === 'function') toWindow = names.send;          // the reader's way to the window (the same window for every account)
  if (type === 'safari') safari(account, msg, names);
  else if (type === 'safari-result') result(account, msg);
  if (!timer) { timer = setInterval(tick, 20000); if (timer.unref) timer.unref(); }
}

// for the report: per account, the counts, the runs as they are now, and the last events (how long ago)
function info() {
  const at = now();
  return Object.keys(acc).sort().map(n => { const a = acc[n];
    return { n: Number(n), counts: Object.assign({}, a.n), unlocked: a.unlocked, clockMs: a.clockMs, runsAgeSec: a.runs ? Math.round((at - a.runsAt) / 1000) : null,
      runs: a.runs ? a.runs.map(r => ({ slot: r.slot, speciesId: r.speciesId, level: r.level, hunt: r.huntId, mode: r.mode, hours: r.hours, leftSec: r.endAt !== null ? Math.round((r.endAt - at) / 1000) : null, told: !!a.told[r.key] })) : null,
      events: a.ev.map(e => Object.assign({ ageSec: Math.round((at - e.at) / 1000) }, e, { at: undefined })) };
  });
}

module.exports = { handle, info, tick, EVENTS, setWindow: f => { toWindow = f; },
  _reset: () => { Object.keys(acc).forEach(k => delete acc[k]); toWindow = null; if (timer) { clearInterval(timer); timer = null; } }, _setNow: f => { now = f; }, _setNotify: x => { notify = x; } };
