// run-roster.js (lang-79): roster.js keeps every Pokémon of each account for the Leveling tool, from the game's own messages (ready, pokemon-update, catch-result,
// character), and the XP of a kill with its bonuses (one kill every few seconds). The window asks for one account ('roster:get'); only the app's own window is answered.
// Through the reader too: a kill message is opened at most once every few seconds, and the parse is shared with the Diagnostics sample.
const electron = require('electron');
let pass = 0, fail = 0; const ok = (l, c, x) => { console.log((c ? '  PASS  ' : '  FAIL  ') + l + (c ? '' : '   ' + String(JSON.stringify(x)).slice(0, 600))); c ? pass++ : fail++; };
const R = require('./roster');
R._reset();
const mon = (id, sp, lv, slot, extra) => Object.assign({ id: id, speciesId: sp, level: lv, xp: 1, hp: 10, maxHp: 10, shiny: false, nickname: null, teamSlot: slot, quality: 1.5, growth: { hp: 1, atk: 2, def: 3, spa: 4, spd: 5, spe: 6, extra: 9 }, tms: [] }, extra || {});
R.handle(2, 'ready', { type: 'ready', character: { activePokemonId: 'b' }, dex: { 387: { kills: 75000, stars: 5 }, 388: { kills: 12 } }, data: { pokemon: [mon('a', 260, 677, null), mon('b', 94, 500, 2), mon('c', 6, 300, 1, { nickname: 'Zard', shiny: true, tms: ['tm-take-down', { id: 'tm-earthquake', slot: 2, power: 1 }] }), mon('d', 1, 700, null)] } });
let g = R.get(2);
ok('ready: every Pokémon of the account, wherever it sits in the message (4), the active one', g.pokemon.length === 4 && g.activeId === 'b', g);
ok('...the team first by its slot, then the others by level, highest first', g.pokemon.map(m => m.id).join('') === 'cbda', g.pokemon.map(m => m.id));
const c = g.pokemon[0];
ok('...each with what the tool uses: species, level, quality, the 6 IVs (nothing else), shiny, nickname, slot, its TMs (names only)', c.speciesId === 6 && c.level === 300 && c.quality === 1.5 && JSON.stringify(c.growth) === '{"hp":1,"atk":2,"def":3,"spa":4,"spd":5,"spe":6}' && c.shiny === true && c.nickname === 'Zard' && c.slot === 1 && JSON.stringify(c.tms) === '["tm-take-down",{"id":"tm-earthquake"}]', c);
ok('...and not the rest of the record (hp, xp)', c.hp === undefined && c.xp === undefined, c);
R.handle(2, 'pokemon-update', { pokemon: { id: 'a', level: 678 } });
R.handle(2, 'pokemon-update', { pokemon: { id: 'd', teamSlot: 3, speciesId: 2 } });
R.handle(2, 'pokemon-update', { pokemon: { id: 'e', speciesId: 4, level: 5, teamSlot: null, quality: 1.1, growth: { hp: 31 } } });
g = R.get(2);
ok('pokemon-update: a level up, joining the team, an evolution (its species), a new one', g.pokemon.find(m => m.id === 'a').level === 678 && g.pokemon.find(m => m.id === 'd').slot === 3 && g.pokemon.find(m => m.id === 'd').speciesId === 2 && g.pokemon.find(m => m.id === 'e').growth.hp === 31 && g.pokemon.length === 5, g.pokemon);
R.handle(2, 'catch-result', { success: true, pokemon: { id: 'f', speciesId: 7, level: 1, teamSlot: null, quality: 2.1, growth: { hp: 3 } } });
R.handle(2, 'catch-result', { success: false, pokemon: { id: 'g', speciesId: 8, level: 1, teamSlot: null } });
R.handle(2, 'character', { character: { activePokemonId: 'c' } });
g = R.get(2);
ok('a capture adds the new Pokémon (a failed one does not); character changes the active one', g.pokemon.some(m => m.id === 'f') && !g.pokemon.some(m => m.id === 'g') && g.activeId === 'c', [g.pokemon.map(m => m.id), g.activeId]);
R.handle(2, 'ready', { type: 'ready', character: {} });
ok('a ready message without a roster keeps the list', R.get(2).pokemon.length === 6);
ok('an account that sent nothing: an empty list, no error', R.get(3).pokemon.length === 0 && R.get(3).activeId === null && R.get(3).kill === null);
// an account with thousands of captures (Lv 1) and its team at the very end of the list: the team and the active one are always there, then the 300 highest
const big = []; for (let i = 0; i < 6000; i++) big.push(mon('x' + i, 10 + (i % 50), 1, null, { quality: 1 + (i % 100) / 100 })); big.push(mon('mamo', 473, 779, 1)); big.push(mon('old', 65, 40, null, { nickname: 'Kadabra boy' }));
R.handle(5, 'ready', { type: 'ready', character: { activePokemonId: 'mamo' }, pokemon: big });
let gb = R.get(5);
ok('thousands of Pokémon (6,002): all kept; the window gets the team (Mamoswine Lv 779, the active one) first, then the 300 highest (Lv 40 first, then Lv 1 by quality)', gb.total === 6002 && gb.pokemon[0].id === 'mamo' && gb.activeId === 'mamo' && gb.pokemon.length === 301 && gb.pokemon[1].id === 'old' && gb.pokemon[2].quality >= gb.pokemon[3].quality && gb.others === 6001, [gb.total, gb.pokemon.length, gb.pokemon.slice(0, 3).map(m => m.id), gb.others]);
gb = R.get(5, { text: 'kadabra', ids: [] });
ok('...a search by nickname: the team, and the one that matches', gb.pokemon.map(m => m.id).join() === 'mamo,old' && gb.others === 1, gb.pokemon.map(m => m.id));
gb = R.get(5, { text: 'zzz', ids: [12], keep: 'x5999' });
ok('...a search by species (the ids whose name matches): those only (120 of species 12), and the one chosen stays in the list', gb.others === 121 && gb.pokemon.filter(m => m.speciesId === 12).length === 120 && gb.pokemon.some(m => m.id === 'x5999'), [gb.others, gb.pokemon.length]);
// kills
ok('a kill is read at most every 5 s per account', R.wantKill(2, 100000) === true && R.wantKill(2, 102000) === false && R.wantKill(4, 102000) === true && R.wantKill(2, 105001) === true);
R.kill(2, { type: 'kill', speciesId: 387, bestiary: 0.1, xp: { pokemon: 4200, trainer: 900 }, xpBonus: { pokemon: { vip: 0.5, boost: 0.5, guild: 0.1, name: 'x' }, trainer: { vip: 0.5 } }, typeDay: true, pokemonLevelUp: false }, 7);
g = R.get(2);
ok('the kill: the Pokémon\u2019s XP, its bonuses (numbers only), the tipo do dia flag, the species killed', g.kill && g.kill.xp === 4200 && JSON.stringify(g.kill.bonus) === '{"vip":0.5,"boost":0.5,"guild":0.1}' && g.kill.typeDay === true && g.kill.at === 7 && g.kill.speciesId === 387, g.kill);
ok('...the Pokédex: the kills of each species from the ready message, one more for each kill read, and the game\u2019s own Pokédex XP bonus of the species killed (bestiary)', g.dex['387'] === 75001 && g.dex['388'] === 12 && g.bestiary['387'] === 0.1, [g.dex, g.bestiary]);
const inf = R.info().find(x => x.n === 2);
ok('the report: counts, and the KINDS of the kill\u2019s XP fields (their values only in the check, lang-82)', inf.pokemon === 6 && inf.team === 3 && inf.withGrowth === 6 && inf.withTms === 1 && inf.active && inf.killsRead === 1 && inf.killShape.xp.pokemon === 'whole(4 digits)' && inf.killShape.xpBonus.pokemon.vip === 'decimal(1 digits)' && inf.killShape.xpBonus.pokemon.name === 'text' && inf.killShape.bestiary === 'decimal(1 digits)' && inf.killShape.speciesId === 'whole(3 digits)' && !JSON.stringify(Object.assign({}, inf, { check: null })).includes('4200'), inf);          // (lang-82, owner: only the check lines carry game numbers)
ok('...and of the Pokédex of the ready message: how many species, the kinds of one entry', inf.dexShape && inf.dexShape.entries === 2 && inf.dexShape.entry.kills === 'whole(5 digits)' && inf.dexShape.entry.stars === 'whole(1 digits)' && !JSON.stringify(inf).includes('75000'), inf.dexShape);
// the window asks
R.init();
const h = electron._handlers['roster:get'];
ok('roster:get answers the app\u2019s own window with that account', h && h({ sender: electron._WINDOW }, 2).pokemon.length === 6);
ok('...nothing for a game panel, nor for an account that is not 1 to 4', h({ sender: { id: 'panel' } }, 2) === null && h({ sender: electron._WINDOW }, 7) === null && h({ sender: electron._WINDOW }, 'x') === null);
// the coins a kill of the session against the game's range of its hunt (words only)
R._setCoinRanges({ turtwig: [359, 407], 'bug-1': [0, 0] });
const sess = (gold, kills, huntId) => ({ session: { huntId: huntId || 'turtwig', gold: gold, kills: kills } });
R.handle(6, 'hunt-session', sess(10, 5)); ok('the coins check: not before 20 kills', R.info().find(x => x.n === 6).coins.state === 'not yet (fewer than 20 kills)');
R.handle(6, 'hunt-session', sess(383 * 100, 100)); ok('...383 a kill on a 359-407 hunt: inside the game\u2019s range', R.info().find(x => x.n === 6).coins.state === 'inside the game\u2019s range' && R.info().find(x => x.n === 6).coins.hunt === 'turtwig');
R.handle(6, 'hunt-session', sess(200 * 100, 100)); ok('...200 a kill: BELOW', /^BELOW/.test(R.info().find(x => x.n === 6).coins.state));
R.handle(6, 'party', { party: { members: [{ name: 'a' }, { name: 'b' }] } }); R.handle(6, 'hunt-session', sess(383 * 100, 200));
ok('...in a party of 2 the session\u2019s kills are the party\u2019s: 383 a kill of its own, inside, and it says it is a party (the tool counts solo play)', R.info().find(x => x.n === 6).coins.state === 'inside the game\u2019s range (in a party of 2: the tool counts solo play)');
ok('...and the account\u2019s party now, for the best-hunt alert (lang-83: an account in a party is not checked)', R.get(6).party === 2, R.get(6).party);
R.handle(6, 'party-leave', {}); ok('...back to 1 when it leaves', R.get(6).party === 1); R.handle(6, 'hunt-session', sess(0, 100, 'bug-1')); ok('...Kanto: no coins, as the game data says', /^none/.test(R.info().find(x => x.n === 6).coins.state));
R.handle(6, 'character', { character: { goldenAmuletUntil: Date.now() + 864e5 } }); R.handle(6, 'hunt-session', sess(383 * 1.2 * 100, 100));
ok('...with the Golden Amulet on: its +20% is expected (460 a kill: inside), and it says so', R.info().find(x => x.n === 6).coins.state === 'inside the game\u2019s range (Golden Amulet on: +20%)', R.info().find(x => x.n === 6).coins);
R.handle(6, 'hunt-session', { session: { huntId: 'turtwig', kills: 100 } }); ok('...a session without coins says so', R.info().find(x => x.n === 6).coins.state === 'the session sends no coins' && !JSON.stringify(R.info()).includes('38300'));
// lang-81, the Leveling tool's walk: the speed boosts of the character (item, event, craft), and the time of the session spent under each set of them
R.handle(8, 'character', { character: { speedBoostUntil: 5, eventSpeedBoostUntil: null, craftSpeedUntil: 1e15 } });
R.handle(8, 'hunt-session', { session: { huntId: 'nuzleaf', kills: 0, elapsedMs: 0, startedAt: 1 } }, 1000);
R.handle(8, 'hunt-session', { session: { huntId: 'nuzleaf', kills: 10, elapsedMs: 3000, startedAt: 1 } }, 4000);
R.handle(8, 'hunt-session', { session: { huntId: 'nuzleaf', kills: 20, elapsedMs: 9000, startedAt: 1 } }, 10000);
let gs = R.get(8);
ok('the session for the walk: its hunt, kills, time and party; the time spent under each set of speed boosts (item until 5 s; craft all along)', gs.session.huntId === 'nuzleaf' && gs.session.kills === 20 && gs.session.elapsedMs === 9000 && gs.session.party === 1 &&
  gs.session.speedTime['craft+item'] === 3000 && gs.session.speedTime.craft === 6000, gs.session);
ok('...the boosts on now (seconds or milliseconds from the game both read as times)', JSON.stringify(gs.speedNow) === '["craft"]', gs.speedNow);
R.handle(8, 'hunt-session', { session: { huntId: 'nuzleaf', kills: 1, elapsedMs: 100, startedAt: 2 } }, 11000);
ok('...a new session starts its times again', JSON.stringify(R.get(8).session.speedTime) === '{}', R.get(8).session);
R.handle(8, 'ready', { type: 'ready', character: { activePokemonId: 'g1' }, pokemon: [mon('g1', 472, 534, 1)] });
ok('...and the Pokémon hunting, whole (the tool works out its fight)', R.get(8).activeMon.id === 'g1' && R.get(8).activeMon.level === 534, R.get(8).activeMon);

// lang-81, the measured fight: only this account's own hits ("active") on wild it alone fought; hits a kill, time between its hits, kill to its next first hit, HP, moves
R.handle(9, 'ready', { type: 'ready', character: { activePokemonId: 'gl' }, pokemon: [mon('gl', 472, 535, 1)] });
R.handle(9, 'hunt-session', { session: { huntId: 'cacturne', kills: 0, elapsedMs: 0, startedAt: 5 } }, 0);
const H = (from, to, amount, hp, t, move) => R.fight(9, 'hit', { type: 'hit', from: from, to: to, moveId: move || 'acrobatics', moveType: 'FLYING', ranged: false, amount: amount, eff: 2.5, crit: false, targetHp: hp }, t);
const K = (slot, t, sp) => R.fight(9, 'kill', { type: 'kill', slot: slot, speciesId: sp || 332 }, t);
H('active', 1, 900, 0, 1000); K(1, 1000);                       // a one-hit kill (HP 900)
H(1, 'active', 50, 4000, 2000);                                   // the wild hits us: not ours
H('active', 2, 600, 300, 4500); H('active', 2, 300, 0, 5800, 'crunch'); K(2, 5800);          // 2 hits, 1.3 s apart; first hit 3.5 s after our kill
H({ ally: 'x' }, 3, 400, 500, 6000); H('active', 3, 500, 0, 7000); K(3, 7000);              // shared with another player: not counted
H({ ally: 'x' }, 4, 900, 0, 7200); K(4, 7200);                   // another player's kill: not counted
H('active', 5, 900, 0, 10800); K(5, 10800, 331);
let fl = R.get(9).fights[0];
ok('the measured fight: 3 kills of its own (not the shared one, not another player\u2019s), 4 hits: on Cacturne with this Pokémon', fl.hunt === 'cacturne' && fl.pokemon === 'gl' && fl.level === 535 && fl.kills === 3 && fl.hits === 4, fl);
ok('...the time between two of its hits on one wild (1.3 s), from its kill to its next first hit (3.5 s; not on a wild someone else hit first, not after a kill that was not ours)', fl.intervalMs === 1300 && fl.engageMs === 3500 && fl.engageN === 1, [fl.intervalMs, fl.engageMs, fl.engageN]);
ok('...each species: kills, hits, the HP it had (damage + HP left after the first hit; lang-82: not from a one-hit kill, whose damage can go past the HP)', fl.species[332].kills === 2 && fl.species[332].hits === 3 && fl.species[332].hp === 900 && fl.species[332].hpN === 1 && fl.species[331].kills === 1 && fl.species[331].hpN === 0, fl.species);
ok('...each move: how often, its average damage (every hit of its own)', fl.moves.acrobatics.n === 4 && Math.round(fl.moves.acrobatics.dmg) === 725 && fl.moves.crunch.n === 1 && fl.moves.crunch.dmg === 300, fl.moves);
const di = R.info().find(x => x.n === 9);
ok('Diagnostics: the fight in counts and averages, the shape of a hit message', di.fights[0].kills === 3 && di.fights[0].hitsPerKill === 1.33 && di.hitShape.from === 'string' && di.hitShape.to === 'number', di);
ok('...(lang-82) each move\u2019s average damage, crit share and type multiplier, and each wild species\u2019 HP (median), for the check of the damage model', di.fights[0].damage.some(x => /^acrobatics 725 \(4 hits, crit 0%/.test(x)) && di.fights[0].hp.some(x => x === '332: 900 HP (1)'), di.fights[0]);

// through the reader
console.log = (() => { const real = console.log; return function () { if (!/^Account \d/.test(String(arguments[0]))) real.apply(console, arguments); }; })();          // (the reader's own log lines)
const W = require('./ws-reader');
let handler; W.attachReader({ debugger: { attach() {}, isAttached: () => true, sendCommand: async () => {}, on(e, f) { if (e === 'message') handler = f; } }, isDestroyed: () => false, once() {}, on() {}, executeJavaScript: async () => '' }, 1, () => {});
const feed = o => handler({}, 'Network.webSocketFrameReceived', { response: { payloadData: typeof o === 'string' ? o : JSON.stringify(o) } });
feed({ type: 'ready', character: { activePokemonId: 'z' }, pokemon: [mon('z', 260, 600, 1), mon('y', 94, 100, null)] });
const parses = []; const orig = JSON.parse; JSON.parse = function (s) { if (/^\{"type":"kill"/.test(String(s))) parses.push(1); return orig.apply(this, arguments); };
for (let i = 0; i < 500; i++) feed('{"type":"kill","xp":{"pokemon":' + (3000 + i) + '},"xpBonus":{"pokemon":{"vip":0.5}}}');
JSON.parse = orig;
const g1 = R.get(1);
ok('the reader: the roster comes from the ready message, the active one too', g1.pokemon.length === 2 && g1.activeId === 'z', g1);
ok('...500 kills in a row: each opened once (lang-81: every kill feeds the measured fight; one parse serves the Diagnostics sample, the XP read and the fight); the XP of the first is kept (one read every 5 s)', parses.length === 500 && g1.kill && g1.kill.xp === 3000 && g1.kill.bonus.vip === 0.5, [parses.length, g1.kill]);
// lang-82: the Leveling check for the Diagnostics report: the session, the Pokémon hunting, the latest kill's XP with its parts (gym too), the tool's numbers
R.handle(2, 'hunt-session', { session: { huntId: 'turtwig', kills: 120, elapsedMs: 600000, gold: 1 } });
R.kill(2, { type: 'kill', speciesId: 387, bestiary: 0.04, gym: 0.01, xp: { pokemon: 5000, trainer: 1 }, xpBonus: { pokemon: { vip: 0.5 }, trainer: {} }, typeDay: false });
const act2 = String(R._state[2].activeId);
electron._handlers['roster:predict']({ sender: electron._WINDOW }, 2, { hunt: 'turtwig', pokemon: act2, level: 100, killsH: 700, hpk: 1.5, xpKill: 5000, xph: 3500000, sim: true, speed: 0 });
electron._handlers['roster:predict']({ sender: { id: 'panel' } }, 2, { hunt: 'nope', pokemon: act2 });
const ck = R.info().find(x => x.n === 2).check;
ok('the check: the session (10 min, 120 kills = 720 kills/h), the Pokémon hunting, the latest kill with its hunt, bestiary and gym, the tool’s numbers (only from the app’s own window)',
  ck.session.minutes === 10 && ck.session.killsH === 720 && ck.pokemon && String(ck.pokemon.id) === act2 && ck.kill.xp === 5000 && ck.kill.gym === 0.01 && ck.kill.bestiary === 0.04 && ck.kill.hunt === 'turtwig' &&
  ck.predict && ck.predict.killsH === 700 && ck.predict.sim === true && ck.predict.hunt === 'turtwig', ck);
R.predict(2, { hunt: 'turtwig', pokemon: 'someone-else', killsH: 1 });
ok('...the tool’s numbers for another Pokémon than the one hunting are not shown', R.info().find(x => x.n === 2).check.predict === null);

// lang-83, step 1: what changes the damage, read only: the attack berry (character / ready), the talent tree and the Prey slots (sent when the user opens them)
{
  const T0 = 1796000000000;
  ok('nothing read yet: talents and Prey null, the berry not known', (() => { const b = R.buffsOf(R._state[2], T0); return b.talents === null && b.prey === null && b.berry === undefined; })(), R.buffsOf(R._state[2], T0));
  R.handle(2, 'character', { character: { activePokemonId: act2, berries: { attack: { pokemonId: act2, itemId: 'bot-atk-2', bonus: 0.15, until: T0 + 7200000 }, defense: { pokemonId: act2, itemId: 'bot-def-1', bonus: 0.1, until: T0 } } } }, T0);
  let b = R.buffsOf(R._state[2], T0);
  ok('the attack berry: its item, bonus and end, on the Pokémon hunting (the defence berry is not kept)', b.berry && b.berry.itemId === 'bot-atk-2' && b.berry.bonus === 0.15 && b.berry.onHunting === true && b.berry.leftSec === 7200, b.berry);
  R.handle(2, 'character', { character: { activePokemonId: act2 } }, T0);
  ok('...a character message without berries keeps it', R.buffsOf(R._state[2], T0).berry && R.buffsOf(R._state[2], T0).berry.bonus === 0.15);
  R.handle(2, 'character', { character: { berries: { attack: { pokemonId: 'other', itemId: 'bot-atk-1', bonus: 0.1, until: (T0 + 60000) / 1000 } } } }, T0);
  b = R.buffsOf(R._state[2], T0);
  ok('...on another Pokémon, an end in seconds read as a time', b.berry.onHunting === false && b.berry.leftSec === 60, b.berry);
  R.handle(2, 'character', { character: { berries: {} } }, T0);
  ok('...berries without an attack one: none', R.buffsOf(R._state[2], T0).berry === null);
  R.handle(2, 'talents', { type: 'talents', points: { GROUND: 150, ROCK: 75, FIRE: 0, 'bad key': 9, WATER: 'x' }, missions: {} }, T0 - 120000);
  b = R.buffsOf(R._state[2], T0);
  ok('the talent tree: the points of each type (only type names and numbers), read 2 min ago', b.talents && b.talents.ageSec === 120 && b.talents.types === 3 && b.talents.sent === 5 && b.talents.keyKind === 'TYPE' && b.talents.points.join(',') === 'GROUND 150,ROCK 75', b.talents);
  R.handle(2, 'prey', { type: 'prey', maxSlots: 3, slots: [
    { options: [1, 2], speciesId: 387, roll: { bonus: 'damage', stars: 5, expiresAt: T0 + 11100000 }, freeAvailable: false, autoRenew: true },
    { options: [], speciesId: 453, roll: { bonus: 'exp', stars: 3, expiresAt: T0 - 60000 }, freeAvailable: true, autoRenew: false },
    { options: [], speciesId: null, roll: null, freeAvailable: true, autoRenew: false }] }, T0);
  b = R.buffsOf(R._state[2], T0);
  ok('the Prey slots: species, bonus kind, stars, time left (an ended one below 0), auto-renew; an empty slot has no bonus', b.prey && b.prey.maxSlots === 3 && b.prey.slots.length === 3 &&
    b.prey.slots[0].bonus === 'damage' && b.prey.slots[0].stars === 5 && b.prey.slots[0].speciesId === 387 && b.prey.slots[0].leftSec === 11100 && b.prey.slots[0].autoRenew === true &&
    b.prey.slots[1].leftSec === -60 && b.prey.slots[2].bonus === null, b.prey);
  const gg = R.get(2);
  ok('...all three go to the window with the roster (for step 2)', gg.talents && gg.talents.points.GROUND === 150 && gg.prey && gg.prey.slots[0].stars === 5 && gg.berry === null, [gg.talents, gg.prey, gg.berry]);
  ok('...and to the report (info().buffs)', R.info().find(x => x.n === 2).buffs.talents.types === 3);
  R.handle(2, 'ready', { type: 'ready', character: { activePokemonId: act2, berries: { attack: { pokemonId: act2, itemId: 'bot-atk-3', bonus: 0.15, until: T0 + 1000 } } }, data: {} }, T0);
  ok('...the berry is read from the login message too', R.buffsOf(R._state[2], T0).berry.itemId === 'bot-atk-3');
  // lang-83: the Prey cards (items and the bound list) and how many Prey messages came, for the report
  R.handle(2, 'inventory', { type: 'inventory', items: { 'prey-card': 4, 'ultra-ball': 9 }, boundItems: { 'prey-card': 1 } }, T0);
  b = R.buffsOf(R._state[2], T0);
  ok('the Prey cards: the items and the bound list added up; the Prey messages counted', b.prey.cards === 5 && b.prey.messages === 1, b.prey);
  // lang-83: the talents are saved by character id (talents.json in the user-data folder) and known again after a restart, before Talentos is opened
  const fs = require('fs'); try { fs.unlinkSync(R._talentFile()); } catch (e) {} R._forgetSaved();
  R.handle(5, 'character', { character: { id: 'char-A', activePokemonId: 'x' } }, T0);
  R.handle(5, 'talents', { type: 'talents', points: { ROCK: 80 }, missions: {} }, T0);
  let saved = null; try { saved = JSON.parse(fs.readFileSync(R._talentFile(), 'utf8')); } catch (e) {}
  ok('talents: saved by the character’s id, only types and points', saved && saved['char-A'] && saved['char-A'].points.ROCK === 80 && Object.keys(saved['char-A']).join() === 'at,points', saved);
  R._reset(); R._forgetSaved();
  R.handle(5, 'character', { character: { id: 'char-A' } }, T0 + 3600000);
  b = R.buffsOf(R._state[5], T0 + 3600000);
  ok('...after a restart the same character has them again, marked as kept, 1 h old', b.talents && b.talents.saved === true && b.talents.points.join() === 'ROCK 80' && b.talents.ageSec === 3600, b.talents);
  R.handle(5, 'character', { character: { id: 'char-B' } }, T0);
  ok('...another character logged in on that screen: not its talents', R.buffsOf(R._state[5], T0).talents === null);
  R.handle(6, 'talents', { type: 'talents', points: { FIRE: 5 } }, T0); R.handle(6, 'character', { character: { id: 'char-C' } }, T0); R._forgetSaved();
  ok('...talents read before the character was known are saved once it is', (() => { try { return JSON.parse(fs.readFileSync(R._talentFile(), 'utf8'))['char-C'].points.FIRE === 5; } catch (e) { return false; } })());
  try { fs.unlinkSync(R._talentFile()); } catch (e) {}
}
// lang-85, step 1: the catch buffs, read only: the catch boost, the craft catch, the toys and the catch mastery (character / ready), Prey Captura, the guild's catch skill
{
  const T0 = 1796000000000;
  R._reset(); R.handle(3, 'party-leave', {});
  let c = R.buffsOf(R._state[3], T0).catch;
  ok('catch buffs: nothing read yet: every one not known, Prey not read', c.boost === undefined && c.craft === undefined && c.toy === undefined && c.mastery === undefined && c.prey === null, c);
  R.handle(3, 'character', { character: { catchBoostUntil: T0 + 4800000, craftCatchUntil: null, fixedBonuses: { catchMastery: 0.02, toyCatch: { GRASS: 0.0125, WATER: 0.005, 'bad key!': 1, FIRE: 'x' }, lootFactor: 1 } } }, T0);
  c = R.buffsOf(R._state[3], T0).catch;
  ok('...the catch boost ends in 80 min, the craft catch off, the catch mastery and the toys per type (only type names and numbers)', c.boost === 4800 && c.craft === null && c.mastery === 0.02 && JSON.stringify(c.toy) === '{"GRASS":0.0125,"WATER":0.005}', c);
  R.handle(3, 'character', { character: { activePokemonId: 'x' } }, T0);
  ok('...a character message without those fields keeps them', R.buffsOf(R._state[3], T0).catch.boost === 4800 && R.buffsOf(R._state[3], T0).catch.mastery === 0.02);
  R.handle(3, 'ready', { type: 'ready', character: { catchBoostUntil: (T0 - 60000) / 1000, fixedBonuses: {} } }, T0);
  c = R.buffsOf(R._state[3], T0).catch;
  ok('...the login message too: an end in seconds, already past; no mastery, no toys', c.boost === -60 && c.mastery === null && JSON.stringify(c.toy) === '{}', c);
  R.handle(3, 'prey', { type: 'prey', maxSlots: 3, slots: [{ speciesId: 374, roll: { bonus: 'catch', stars: 6, expiresAt: T0 + 3600000 }, autoRenew: true }, { speciesId: 387, roll: { bonus: 'damage', stars: 5, expiresAt: T0 } }] }, T0);
  c = R.buffsOf(R._state[3], T0).catch;
  ok('Prey Captura: only the catch slots, with species, stars and time left', c.prey.length === 1 && c.prey[0].speciesId === 374 && c.prey[0].stars === 6 && c.prey[0].leftSec === 3600, c.prey);
  ok('...and in the report (info().buffs.catch)', R.info().find(x => x.n === 3).buffs.catch.prey.length === 1);
  R.handle(3, 'character', { character: { catchBoostUntil: T0 + 600000, fixedBonuses: { catchMastery: 3, toyCatch: { ROCK: 0.015 } } } }, T0);
  const g3 = R.get(3);
  ok('the catch buffs go to the window with the roster (Gold mode): the boost’s end, the guild Catch Mastery level, the toys; Prey with the Prey slots', g3.catchB && g3.catchB.boost === T0 + 600000 && g3.catchB.mastery === 3 && g3.catchB.toy.ROCK === 0.015 && g3.prey.slots[0].bonus === 'catch', [g3.catchB, g3.prey]);
  R.handle(3, 'guild', { type: 'guild', guild: { name: 'Secret', skills: { catch: 8 } } }, T0);
  ok('the guild message is not read (its level comes as catchMastery with the character)', R._state[3].guild === undefined && R.buffsOf(R._state[3], T0).catch.mastery === 3);
  // the measured captures of the session against the tool's captures an hour
  R.handle(3, 'hunt-session', { session: { huntId: 'hippopotas', kills: 600, captures: 12, elapsedMs: 1800000, gold: 1 } }, T0);
  R.handle(3, 'character', { character: { activePokemonId: 'm3' } }, T0); R._state[3].mons.m3 = { id: 'm3', speciesId: 260, level: 600 };
  R.predict(3, { hunt: 'hippopotas', pokemon: 'm3', killsH: 1200, capturesH: 23.6, ball: 'great-ball' });
  const ck = R.info().find(x => x.n === 3).check;
  ok('the check: the session’s captures (12 in 30 min = 24 /h) and the tool’s captures an hour with its ball', ck.session.captures === 12 && ck.session.capturesH === 24 && ck.predict.capturesH === 23.6 && ck.predict.ball === 'great-ball', [ck.session, ck.predict]);
}
// lang-86, the Breeding planner: the breeding box, the lock, the parents leaving, the egg (its result never kept), the child, the breeding items of the mochila
{
  const box = (id, q, ivs, extra) => mon(id, 328, 1, null, Object.assign({ quality: q, breedingBox: true, locked: false, growth: { hp: ivs[0], atk: ivs[1], def: ivs[2], spa: ivs[3], spd: ivs[4], spe: ivs[5] } }, extra || {}));
  const start = () => { delete R._state[4]; R.handle(4, 'ready', { type: 'ready', character: { id: 'c4', activePokemonId: 'm' }, inventory: { adupoke: 14, 'earth-stone': 230, 'shiny-stone': 3, 'sci-strength': 2, 'ultra-ball': 900, 'earth-ball': 7 }, boundItems: { adupoke: 5 },
    pokemon: [mon('m', 328, 50, 1, { quality: 1.724, breedingBox: false, locked: false }), box('p1', 1.724, [31, 30, 30, 30, 30, 30]), box('p2', 1.703, [15, 14, 14, 14, 14, 14]), box('lk', 1.9, [1, 1, 1, 1, 1, 1], { locked: true }), mon('o', 1, 1, null, { breedingBox: true })] }); };
  start();
  let sp = R.species(328); const find = id => sp.pokemon.find(m => m.id === id), mine = () => { sp = R.species(328); sp.pokemon = sp.pokemon.filter(m => m.account === 4); return sp; }; mine();
  ok('species(): every Pokémon of a species with its account, IV total, breeding box and lock; the active one', sp.pokemon.length === 4 && find('p1').iv === 181 && find('p1').box === true && find('m').box === false && find('lk').locked === true && find('p1').locked === false && sp.active[4] === 'm', sp.pokemon);
  ok('...the quality with every decimal the game sends (1.724)', find('p1').quality === 1.724 && R.info().find(x => x.n === 4).breeding.qualityDecimals === 3);
  ok('...the mochila: Adupokes, stones and breeding potions (the "items" list only, like the game\u2019s counters; no balls, no earth-ball)', JSON.stringify(sp.stock[4]) === '{"adupoke":14,"earth-stone":230,"shiny-stone":3,"sci-strength":2}', sp.stock[4]);
  const sl = R.speciesList();
  ok('speciesList(): per species how many, how many in the box, the best quality', sl[328].n >= 4 && sl[328].box === 3 && sl[328].best === 1.9, sl[328]);
  R.handle(4, 'breeding', { type: 'breeding', slots: 4, eggs: [] });
  R.breedStart(4, { type: 'breed-start', parentA: 'p1', parentB: 'p2', doubled: true, useAdupoke: true, genetics: 1, strength: true }, 1000);
  R.handle(4, 'pokemon-removed', { pokemonIds: ['p1', 'p2'] }, 1100);
  const EGG = { id: 'e51', speciesId: 328, shiny: false, doubled: true, usedAdupoke: true, quality: 2.031, breedBonus: 0.142, adupokeBonus: 0.165, ivBoostStat: 'spe', growth: { hp: 31 }, readyAt: 22600000, startedAt: 1000, status: 'INCUBATING' };
  R.handle(4, 'breed-started', { egg: EGG }, 1200); mine();
  const br = sp.breeds[4][0];
  ok('making an egg: both parents leave; the breeding keeps them as they were, the options, the potions and the egg', !find('p1') && !find('p2') && sp.pokemon.length === 2 && br.parents[0].quality === 1.724 && br.parents[0].iv === 181 && br.parents[1].iv === 85 && br.doubled && br.adupoke && br.genetics === 1 && br.strength === true && br.qualityPotion === false && br.eggId === 'e51' && br.readyAt === 22600000, br);
  ok('...the egg: its species, options and time; the incubators: 4, one used', sp.eggs[4].length === 1 && sp.eggs[4][0].adupoke && sp.eggs[4][0].readyAt === 22600000 && sp.incubators[4].slots === 4 && sp.incubators[4].used === 1, [sp.eggs[4], sp.incubators[4]]);
  R.handle(4, 'breeding', { slots: 4, eggs: [Object.assign({}, EGG, { status: 'READY' })] }); mine();
  const hidden = o => !/2\.031|0\.142|0\.165|breedBonus|adupokeBonus|ivBoost/.test(JSON.stringify(o));
  ok('...and NEVER its result, not in the planner\u2019s data, the state or the report (hidden until it hatches)', sp.eggs[4][0].status === 'READY' && hidden(sp) && hidden(R._state[4]) && hidden(R.info()), sp.eggs[4]);
  R.handle(4, 'breed-hatched', { eggId: 'e51', pokemon: box('kid', 2.031, [31, 30, 30, 30, 30, 31]) }, 30000); mine();
  ok('the egg hatches: the child joins in the breeding box with its real quality and IVs; the breeding knows its child', find('kid').quality === 2.031 && find('kid').box && find('kid').iv === 182 && sp.eggs[4].length === 0 && sp.breeds[4][0].childId === 'kid' && sp.breeds[4][0].hatchedAt === 30000, sp.breeds[4]);
  R.handle(4, 'breed-hatched', { eggId: 'old', pokemon: box('kid2', 1.8, [9, 9, 9, 9, 9, 9]) }, 40000); mine();
  ok('...an egg made before 4horizon started: the hatch is kept, without its parents', sp.breeds[4].some(b => b.eggId === 'old' && b.parents === null && b.childId === 'kid2'), sp.breeds[4]);
  R.handle(4, 'inventory', { items: { adupoke: 12 }, boundItems: {} }); R.handle(4, 'breed-slot-bought', { slots: 5 });
  ok('...a new inventory replaces the amounts; a bought slot counts', JSON.stringify(R.species(328).stock[4]) === '{"adupoke":12}' && R.species(328).incubators[4].slots === 5);
  const bi = R.info().find(x => x.n === 4).breeding;
  ok('Diagnostics: counts and yes / no only, no amounts', bi.box === 4 && bi.boxKnown && bi.locked === 1 && bi.removed === 2 && bi.slots === 5 && bi.eggs === 0 && bi.started === 1 && bi.withEgg === 1 && bi.hatched === 2 && bi.stock.adupoke === true && bi.stock.stones === 0 && !/12/.test(JSON.stringify(bi)), bi);
  // no pokemon-removed: the parents are gone anyway
  start(); R.breedStart(4, { parentA: 'p1', parentB: 'p2' }, 1000); R.handle(4, 'breed-started', { egg: EGG }, 1200);
  ok('the egg alone takes both parents out (even if the game sent no pokemon-removed)', !R._state[4].mons.p1 && !R._state[4].mons.p2 && R._state[4].removed === 0);
  // another trainer signs in on the panel
  R.handle(4, 'character', { character: { id: 'c4' } });
  const kept = R._state[4].breeds.length === 1;
  R.handle(4, 'character', { character: { id: 'c5' } });
  ok('the same trainer keeps its breedings; another one on this panel starts with none (no eggs, no items)', kept && R._state[4].breeds.length === 0 && R._state[4].eggs.length === 0 && R._state[4].stock === null, R._state[4].breeds);
  // the window only; and through the reader
  const H = electron._handlers;
  ok('only the app\u2019s own window is answered, never a game panel', H['roster:species']({ sender: electron._WINDOW }, 328).pokemon.length > 0 && H['roster:species']({ sender: { id: 'panel' } }, 328) === null && H['roster:speciesList']({ sender: { id: 'panel' } }) === null);
  feed({ type: 'ready', character: { activePokemonId: 'z' }, pokemon: [mon('z', 260, 600, 1), mon('y', 260, 1, null, { breedingBox: true }), mon('w', 260, 1, null, { breedingBox: true })] });
  handler({}, 'Network.webSocketFrameSent', { response: { payloadData: JSON.stringify({ type: 'chat-send', body: 'look: "type":"breed-start"' }) } });
  handler({}, 'Network.webSocketFrameSent', { response: { payloadData: JSON.stringify({ type: 'breed-start', parentA: 'w', parentB: 'y', doubled: false, useAdupoke: true }) } });
  feed({ type: 'pokemon-removed', pokemonIds: ['w', 'y'] }); feed({ type: 'breed-started', egg: Object.assign({}, EGG, { id: 'e9', speciesId: 260 }) });
  const b1 = R.species(260);
  ok('the reader: the page\u2019s own breed-start is read (a chat line that quotes it is not); the parents leave; the egg is linked', b1.breeds[1].length === 1 && b1.breeds[1][0].adupoke === true && b1.breeds[1][0].parents[1].id === 'y' && b1.breeds[1][0].eggId === 'e9' && !b1.pokemon.some(m => m.account === 1 && m.id !== 'z'), b1.breeds[1]);
  feed({ type: 'breed-hatched', eggId: 'e9', pokemon: mon('n', 260, 1, null, { breedingBox: true, quality: 1.7 }) });
  ok('...and the hatch reaches the roster through the reader', R.species(260).pokemon.some(m => m.account === 1 && m.id === 'n' && m.quality === 1.7));
  // the Safari (owner, 2026-12-28): the roster of the login leaves out a Pokémon that trains there; "safari" brings it whole, with its training
  R._reset(); const g = { hp: 30, atk: 30, def: 30, spa: 30, spd: 30, spe: 30 }, sf = x => mon('sf', 328, 300, null, Object.assign({ quality: 1.9, breedingBox: false, growth: g }, x)), T = Date.now(), H1 = 3600000;
  const saf = (...m) => feed({ type: 'safari', now: Date.now() - 5000, unlocked: 2, runs: m.map((x, i) => ({ slot: i, pokemon: x, huntId: 'h', mode: 'gold', hours: 6, startedAt: Date.now() - 5000 - 2 * H1 })) }), log = l => feed({ type: 'ready', character: { id: 'c1', activePokemonId: 'z' }, pokemon: [mon('z', 260, 600, 1)].concat(l || []) }), n = () => R.info().find(x => x.n === 1).breeding.safari, here = () => R.whereIs('sf');
  log(); const before = here(); saf(sf()); const w = here(), l = R.species(328).pokemon;
  ok('in the Safari at the login: known from the "safari" message (through the reader), with its account, IVs and when its training ends on the PC’s clock', before === null && w.account === 1 && w.iv === 180 && w.quality === 1.9 && Math.abs(w.safari.until - (T + 4 * H1)) < 5000 && w.box === false && l.length === 1 && l[0].id === 'sf' && !!l[0].safari && R.speciesList()[328].n === 1, [before, w, l]);
  ok('...it is not one of the account’s own list meanwhile (the Leveling tool, the team)', !R._state[1].mons.sf);
  saf(); const gap = here(); feed({ type: 'pokemon-update', pokemon: sf({ level: 330 }) });
  ok('it leaves the Safari: on its account at once, then as its own message says', gap && !gap.safari && gap.level === 300 && here().level === 330 && !here().safari && R.species(328).pokemon.length === 1, [gap, here()]);
  saf(sf({ level: 330 })); const both = R.species(328).pokemon; feed({ type: 'pokemon-removed', pokemonIds: ['sf'] });
  ok('put in while the app is open: counted once, before and after the game takes it off the account', both.length === 1 && !!both[0].safari && !!here().safari && R.species(328).pokemon.length === 1, both);
  feed({ type: 'pokemon-update', pokemon: sf({ level: 340 }) }); const own = here(); saf();
  ok('...its own message first, then the list: the same; the report counts which one came first', !own.safari && own.level === 340 && here().level === 340 && JSON.stringify(n()) === '{"now":0,"listed":1,"left":1,"back":1}', [own, n()]);
  saf(sf()); feed({ type: 'pokemon-removed', pokemonIds: ['sf'] }); log([sf({ level: 350 })]); const again = here(); feed({ type: 'pokemon-removed', pokemonIds: ['sf'] }); saf(sf()); log(); const still = here(); saf(); const sold = here();
  ok('a new login: the roster is the truth (back there, or sold meanwhile)', again && !again.safari && again.level === 350 && !!still.safari && sold === null, [again, still, sold]);
  saf(sf()); feed({ type: 'character', character: { id: 'c9' } }); ok('another trainer on this panel: the Safari of the one before is not theirs', here() === null);
  feed({ type: 'safari', now: 'x', unlocked: 1, runs: [{ slot: 0, pokemon: null }, null, { pokemon: sf(), hours: 'x', startedAt: null }] }); ok('odd values: no crash; an end that is not known is said to be unknown', here().safari.until === null, here());
}
console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
