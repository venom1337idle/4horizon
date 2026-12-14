// run-safari.js (lang-85): the Safari (safari.js): the runs the game sends (at the login and when the Safari is used), the window gets them, the notification
// "Safari training done" once per run when its time is up (not for a run that had already ended when first seen), "Pegar" takes the run away. And the reader hands it over.
const out = console.log.bind(console);
let pass = 0, fail = 0; const ok = (l, c, x) => { out((c ? '  PASS  ' : '  FAIL  ') + l + (c ? '' : '   ' + JSON.stringify(x))); c ? pass++ : fail++; };
const S = require('./safari');
const T0 = 1797000000000, H = 3600000;
let NOW = T0; S._setNow(() => NOW);
const shown = []; S._setNotify({ event: (n, kind, title, body, key) => { shown.push({ n, kind, title, body, key }); return true; }, label: n => 'trainer' + n });
const win = []; S.setWindow((n, d) => win.push([n, d]));
const names = { species: id => ({ 257: 'Blaziken', 388: 'Turtwig' })[id] || '#' + id, hunt: id => ({ 'grass-300': 'Bosque dos Treecko' })[id] || id };
const mon = (id, sp, lv, shiny) => ({ id: id, speciesId: sp, level: lv, shiny: !!shiny });
const run = (slot, p, hunt, hours, startedAt) => ({ slot: slot, pokemon: p, huntId: hunt, mode: 'gold', hours: hours, xpPerHour: 9, xpShare: 0.2, killsPerHour: 900, vip: true, startedAt: startedAt });

// the login: two runs, one going (ends in 40 min), one that ended before the app saw it
S.handle(2, 'safari', { type: 'safari', now: T0 - 700, unlocked: 2, runs: [run(0, mon('p1', 257, 316), 'grass-300', 1, T0 - 20 * 60000), run(1, mon('p2', 388, 1, true), 'rock-1', 6, T0 - 7 * H)] }, names);
let w = win[win.length - 1];
ok('the window gets the runs of the account: name, hunt name, hours, start and end on the PC’s clock (the game’s clock is 0.7 s behind)', w[0] === 2 && w[1].safariSlots === 2 && w[1].safari.length === 2 && w[1].safari[0].name === 'Blaziken' && w[1].safari[0].hunt === 'Bosque dos Treecko' &&
  w[1].safari[0].endAt === T0 - 20 * 60000 + 700 + H && w[1].safari[1].shiny === true && w[1].safari[1].hunt === 'rock-1', w);
ok('a run that had already ended when first seen is not announced (like the eggs: a restart repeats no old news)', shown.length === 0, shown);
NOW = T0 + 39 * 60000; S.tick();
ok('...nor the other one before its time', shown.length === 0);
NOW = T0 + 41 * 60000; S.tick();
ok('its time is up: "trainer2: Safari training done", "Blaziken finished 1h in Bosque dos Treecko. Press Pegar in the Safari."', shown.length === 1 && shown[0].kind === 'safariDone' && shown[0].title === 'trainer2: Safari training done' &&
  shown[0].body === 'Blaziken finished 1h in Bosque dos Treecko. Press Pegar in the Safari.' && shown[0].n === 2, shown);
S.tick(); S.handle(2, 'safari', { type: 'safari', now: NOW, unlocked: 2, runs: [run(0, mon('p1', 257, 316), 'grass-300', 1, T0 - 20 * 60000), run(1, mon('p2', 388, 1, true), 'rock-1', 6, T0 - 7 * H)] }, names);
ok('...once only (the timer again, the Safari sent again)', shown.length === 1, shown);
// Pegar: the result takes the run away, the window is told
S.handle(2, 'safari-result', { type: 'safari-result', speciesId: 257, shiny: false, name: 'Nick', huntId: 'grass-300', mode: 'gold', hours: 1, kills: 900, xp: 412772, levelFrom: 316, levelTo: 330 }, names);
w = win[win.length - 1];
ok('"Pegar" (safari-result): that run is gone from the card at once, the other stays', w[1].safari.length === 1 && w[1].safari[0].name === 'Turtwig', w);
// a new run on that slot: announced when it ends
S.handle(2, 'safari', { type: 'safari', now: NOW, unlocked: 2, runs: [run(0, mon('p3', 257, 330), 'grass-300', 2, NOW), run(1, mon('p2', 388, 1, true), 'rock-1', 6, T0 - 7 * H)] }, names);
NOW += 2 * H + 1000; S.tick();
ok('a new run on the same slot is announced in its turn', shown.length === 2 && /finished 2h/.test(shown[1].body) && shown[1].key !== shown[0].key, shown);
// a shiny, the name not known, switched off
S.handle(3, 'safari', { type: 'safari', now: NOW, unlocked: 1, runs: [run(0, mon('q1', 999, 5, true), 'cave-9', 1, NOW - H + 5000)] }, names);
NOW += 6000; S.tick();
ok('a shiny gets its star; a name or hunt not known: its number and the game’s id', shown.length === 3 && shown[2].body === '✦ #999 finished 1h in cave-9. Press Pegar in the Safari.', shown[2]);
// review 2026-12-13: the Pokémon evolved while it trained (the result names another species): the ended run of that hunt and length goes all the same
S.handle(3, 'safari-result', { type: 'safari-result', speciesId: 1000, shiny: true, name: 'x', huntId: 'cave-9', mode: 'gold', hours: 1, kills: 1, xp: 1, levelFrom: 5, levelTo: 40 }, names);
w = win[win.length - 1];
ok('"Pegar" for a Pokémon that evolved while it trained: its run is gone too (by its hunt and length)', w[0] === 3 && w[1].safari.length === 0, w);
S._setNotify({ event: () => false, label: n => 'trainer' + n });
S.handle(4, 'safari', { type: 'safari', now: NOW, unlocked: 1, runs: [run(0, mon('r1', 257, 5), 'grass-300', 1, NOW - H + 1000)] }, names);
NOW += 2000; S.tick();
let I = S.info().find(x => x.n === 4);
ok('switched off (or quiet hours): counted as told, not shown, and the report says so', I.runs[0].told === true && I.counts.sent === 0 && I.events.some(e => e.type === 'told' && e.sent === false), I);
I = S.info().find(x => x.n === 2);
ok('the report: counts (safari 3, result 1, shown 2), the runs with their time left, the events (no Pokémon names kept)', I.counts.safari === 3 && I.counts.result === 1 && I.counts.sent === 2 && I.runs.length === 2 && I.events.some(e => e.type === 'result' && e.levelTo === 330) && JSON.stringify(I).indexOf('Nick') < 0, I);
S.handle(1, 'safari', { type: 'safari', now: 'x', unlocked: 1, runs: [{ slot: 0, pokemon: null, huntId: 5, hours: 'x', startedAt: 'soon' }, null] }, names);
I = S.info().find(x => x.n === 1);
ok('odd values: no crash, the run has no end and is never announced', I.runs.length === 1 && I.runs[0].leftSec === null && I.clockMs === null, I);
for (let i = 0; i < 30; i++) S.handle(1, 'safari', { type: 'safari', now: NOW, unlocked: 1, runs: [] }, names);
ok('only the last ' + S.EVENTS + ' events are kept; no run: the window gets an empty list (the card goes)', S.info().find(x => x.n === 1).events.length === S.EVENTS && JSON.stringify(win[win.length - 1]) === '[1,{"safari":[],"safariSlots":1}]', win[win.length - 1]);

// the reader hands the Safari messages to safari.js with the names and its way to the window
{
  S._reset(); S._setNow(() => Date.now());
  const real = console.log; console.log = () => {};
  Object.keys(require.cache).forEach(k => { if (/ws-reader\.js/.test(k)) delete require.cache[k]; });
  const R = require('./ws-reader'); let h; const sent = [];
  R.attachReader({ debugger: { attach() {}, isAttached: () => true, sendCommand: async () => {}, on(ev, f) { if (ev === 'message') h = f; } }, isDestroyed: () => false, once() {}, on() {}, executeJavaScript: async () => '' }, 3, (a, d) => sent.push([a, d]));
  const feed = o => h({}, 'Network.webSocketFrameReceived', { response: { payloadData: JSON.stringify(o) } });
  feed({ type: 'safari', now: Date.now(), unlocked: 1, nextSlotPrice: 20, shares: { gold: 0.2, diamond: 0.5 }, runs: [run(0, mon('q1', 436, 500), 'bronzor', 1, Date.now())] });
  feed({ type: 'safari-result', speciesId: 436, shiny: false, name: 'x', huntId: 'bronzor', mode: 'gold', hours: 1, kills: 1, xp: 1, levelFrom: 1, levelTo: 2 });
  console.log = real;
  const x = S.info().find(y => y.n === 3), toWin = sent.filter(s => s[1].safari);
  ok('the reader: the Safari and its result reach safari.js', x && x.counts.safari === 1 && x.counts.result === 1 && x.runs[0].hunt === 'bronzor', x);
  ok('...the window gets the runs for that account (through the reader)', toWin.length === 1 && toWin[0][0] === 3 && toWin[0][1].safari[0].huntId === 'bronzor', toWin);
  const f = require('./diag').collect().fields;
  ok('...their field names are in the report (names only)', f.safari && f.safari.indexOf('runs[].startedAt') >= 0 && f['safari-result'] && f['safari-result'].indexOf('levelTo') >= 0, [f.safari, f['safari-result']]);
  S._reset();
}
out('\n' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
