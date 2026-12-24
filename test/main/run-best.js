// Feeds the REAL reader with captures the way the game sends them, and looks at what it reports to the dashboard.
const file = process.argv[2] || './ws-reader.js';
const { attachReader } = require(file);
const sent = [];
let h; attachReader({ debugger: { attach() {}, sendCommand: async () => {}, on(e, f) { h = f; } }, isDestroyed: () => false, once() {}, on() {}, executeJavaScript: async () => '' }, 4, (a, d) => sent.push(d));
const feed = o => h({}, 'Network.webSocketFrameReceived', { response: { payloadData: JSON.stringify(o) } });
const session = (startedAt, kills) => ({ type: 'hunt-session', session: { huntId: 'bug-60', startedAt, active: true, kills, xp: 0, captures: 0, lootValue: 0, captureValue: 0, ballCost: 0, potionCost: 0, elapsedMs: 1000, loot: {}, balls: {}, potions: {} } });
const catchMsg = (iv, quality, shiny) => { const g = Math.floor(iv / 6), r = iv - g * 6; return { type: 'catch-result', success: true, pokemon: { speciesId: 63, growth: { hp: g + r, atk: g, def: g, spa: g, spd: g, spe: g }, quality, shiny: !!shiny } }; };
const last = () => { for (let i = sent.length - 1; i >= 0; i--) if (sent[i].bestIV !== undefined || sent[i].catchesSeen !== undefined) return sent[i]; return {}; };
let pass = 0, fail = 0; const expect = (l, c, x) => { console.log((c ? '  PASS  ' : '  FAIL  ') + l + (c ? '' : '   ' + JSON.stringify(x))); c ? pass++ : fail++; };

feed({ type: 'character', character: { name: 'trainer4', level: 100, activePokemonId: 1, autoCatch: {} } });
feed(session(1, 0));
// a hunt like trainer4's: a 151 early on, then 200 ordinary captures (the reader keeps 60)
const plan = [];
for (let i = 0; i < 10; i++) plan.push([60 + i, 1.0, false]);
plan.push([151, 1.18, false]);                               // the one in the screenshot
plan.push([90, 1.5, true]);                                  // an early shiny
plan.push([100, 2.44, false]);                               // the best quality of the hunt
for (let i = 0; i < 200; i++) plan.push([70 + (i % 40), 1.05, false]);   // 70..109, never above 109
plan.forEach(([iv, q, s]) => feed(catchMsg(iv, q, s)));
const s = last();
console.log('   after ' + plan.length + ' captures the dashboard is told: bestIV ' + (s.bestIV && s.bestIV.iv) + ', bestQ \u00d7' + (s.bestQ && s.bestQ.quality) + ', shiny ' + s.shinyCaptured + ', seen ' + s.catchesSeen);
expect('best IV of the whole hunt is 151 (it was caught 200+ captures ago)', s.bestIV && s.bestIV.iv === 151, s.bestIV);
expect('best quality of the whole hunt is \u00d72.44', s.bestQ && s.bestQ.quality === 2.44, s.bestQ);
expect('best score (IV x quality) of the whole hunt is the 100 \u00d7 2.44 = 244', s.bestS && s.bestS.score === 244, s.bestS);
expect('the shiny caught early is still counted (1)', s.shinyCaptured === 1, s.shinyCaptured);
expect('every capture of the hunt is counted (213), not just 60', s.catchesSeen === plan.length, s.catchesSeen);
expect('the list of recent captures is still the last 12, newest first', s.recentCatches.length === 12 && s.lastCaught.iv === 70 + 199 % 40, s.recentCatches.length);

// a new hunt starts from zero
feed(session(2, 0));
feed(catchMsg(80, 1.1, false));
const n = last();
expect('a new hunt forgets the old bests: best IV is now 80, shiny 0, seen 1', n.bestIV.iv === 80 && n.shinyCaptured === 0 && n.catchesSeen === 1, n);
feed(catchMsg(120, 1.0, true)); feed(catchMsg(60, 1.0, false));
const m = last();
expect('...and builds up again: best 120, one shiny, 3 seen', m.bestIV.iv === 120 && m.shinyCaptured === 1 && m.catchesSeen === 3, m);
{ const q = [[1.999, '1.99'], [3.783, '3.78'], [1.15, '1.15'], [2.3, '2.30'], [4.35, '4.35']].map(([v, w]) => { feed(catchMsg(10, v, false)); return [last().lastCaught.rarity, w]; });
  expect('a quality has 2 decimals, cut and never rounded, like the game: 1.999 is Lend\u00e1ria \u00d71.99', q.every(([r, w]) => r.split('\u00d7')[1] === w) && q[0][0] === 'Lend\u00e1ria \u00d71.99', q); }
feed({ type: 'catch-result', success: false });
expect('a failed catch changes nothing', last().catchesSeen === 8);

// lang-83: an EMPTY session message (the game sends one now and then, then the same session again) keeps the bests; another hunt with the same start time does not
const R = require(file);
feed({ type: 'hunt-session', session: null }); feed(session(2, 5));
feed(catchMsg(61, 1.0, false));
expect('an empty session, then the same one again: the bests are kept (120, one shiny, 9 seen)', last().bestIV.iv === 120 && last().shinyCaptured === 1 && last().catchesSeen === 9, last());
expect('...counted for the report: 1 new session, 1 empty message ignored', R.catchInfo()[4].newSession === 1 && R.catchInfo()[4].emptyIgnored === 1, R.catchInfo()[4]);
// a restart of 4horizon while the game's session goes on: the bests come back (saved in best-catch.json), and the dashboard is told at once
R._catchFlush(); R._catchForget();
const sent2 = []; let h2;
attachReader({ debugger: { attach() {}, sendCommand: async () => {}, on(e, f) { h2 = f; } }, isDestroyed: () => false, once() {}, on() {}, executeJavaScript: async () => '' }, 4, (a, d) => sent2.push(d));
const feed2 = o => h2({}, 'Network.webSocketFrameReceived', { response: { payloadData: JSON.stringify(o) } });
feed2(session(2, 9));
const back = sent2.filter(d => d.bestIV !== undefined).pop() || {};
expect('after a restart, the same session: the best catch, shinies and count come back with the session message', back.bestIV && back.bestIV.iv === 120 && back.shinyCaptured === 1 && back.catchesSeen === 9 && back.recentCatches.length === 9, back);
expect('...counted as restored', R.catchInfo()[4].restored === 1, R.catchInfo()[4]);
R._catchFlush(); R._catchForget();
const sent3 = []; let h3;
attachReader({ debugger: { attach() {}, sendCommand: async () => {}, on(e, f) { h3 = f; } }, isDestroyed: () => false, once() {}, on() {}, executeJavaScript: async () => '' }, 4, (a, d) => sent3.push(d));
h3({}, 'Network.webSocketFrameReceived', { response: { payloadData: JSON.stringify(session(3, 0)) } });
expect('...after a restart on ANOTHER session: nothing old comes back', !sent3.some(d => d.bestIV), sent3.filter(d => d.bestIV));
try { require('fs').unlinkSync(R._catchPath()); } catch (e) {}
console.log('\n' + pass + ' passed, ' + fail + ' failed');
