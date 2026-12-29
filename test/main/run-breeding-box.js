// run-breeding-box.js: breeding-box.js (what the accounts have -> what the engine needs, the costs) and breeding-worker.js (the calculation on its own thread).
let pass = 0, fail = 0; const ok = (l, c, x) => { console.log((c ? '  PASS  ' : '  FAIL  ') + l + (c ? '' : '   ' + String(JSON.stringify(x)).slice(0, 600))); c ? pass++ : fail++; };
const B = require('./breeding-box'), W = require('./breeding-worker'), R = require('./roster'), fs = require('fs');
// the game's settings as tools/build-hunts.mjs writes them (hunt-data.js cfg.breeding)
const G = { goldCost: 1e6, stonesPerType: 10, incubateMs: 216e5, adupokeItemId: 'adupoke', adupokeQty: 2, shinyStoneItemId: 'shiny-stone', shinyStonesPerBreed: 5, qualityCap: 5, normalDelta: { min: .05, max: .1 }, doubledDelta: { min: .1, max: .2 }, adupokeDelta: { min: .05, max: .2 }, maxQualityDiff: .2,
  typeStones: { STEEL: 'metal-stone', ROCK: 'rock-stone', PSYCHIC: 'enigma-stone', GHOST: 'darkness-stone', DARK: 'darkness-stone' }, ditto: 132 };
const mon = (id, q, iv, x) => Object.assign({ id, speciesId: 374, level: 1, quality: q, shiny: false, teamSlot: null, locked: false, breedingBox: false, gymId: null, baseSpeciesId: null, growth: { hp: Math.min(32, iv), atk: Math.min(32, Math.max(0, iv - 32)), def: Math.min(32, Math.max(0, iv - 64)), spa: Math.min(32, Math.max(0, iv - 96)), spd: Math.min(32, Math.max(0, iv - 128)), spe: Math.max(0, iv - 160) } }, x);
R._reset();
R.handle(1, 'ready', { character: { id: 'c1', activePokemonId: 'act' }, inventory: { adupoke: 5, 'metal-stone': 95, 'enigma-stone': 300, 'shiny-stone': 12 }, pokemon: [
  mon('main', 3.843, 190, { locked: true, level: 40 }), mon('act', 3.1, 150, { teamSlot: 0 }), mon('team', 2.9, 120, { teamSlot: 1 }), mon('lock', 2.8, 110, { locked: true }), mon('shiny', 2.42, 100, { shiny: true }), mon('gym', 2.5, 99, { gymId: 'x' }),
  mon('ditto', 1.7, 90, { baseSpeciesId: 132 }), mon('old', 3.2, 140, { level: 700 }), mon('food', 1.724, 101), mon('built', 2.081, 86), mon('boxed', 1.61, 80, { breedingBox: true }), mon('other', 1.7, 99, { speciesId: 1 })].concat(Array.from({ length: 900 }, (_, i) => mon('f' + i, 1.7 + (i % 100) / 1000, 60 + i % 90))) });
R.handle(1, 'breeding', { slots: 2, eggs: [{ id: 'e', speciesId: 374, readyAt: 1, startedAt: 1, status: 'INCUBATING' }] });
R.handle(2, 'ready', { character: { id: 'c2' }, inventory: { adupoke: 4, 'metal-stone': 25 }, pokemon: [mon('same', 2.0, 191), mon('b1', 1.75, 70), mon('b2', 1.76, 71)] });
R.handle(2, 'breeding', { slots: 1, eggs: [] });
R.handle(2, 'breed-hatched', { eggId: 'z', pokemon: mon('kid', 1.79, 75, { breedingBox: true }) });
const box = R.species(374), T = ['STEEL', 'PSYCHIC'];
let b = B.build(box, T, G, { main: '1:main', target: 4 });
const why = id => (b.excluded.find(x => x.id === id) || {}).why, has = id => b.pos.lines.find(x => x.id === id);
ok('EVERY Pokémon of the species in the accounts is food, not only the breeding box: 900 and more, though one alone is in the box', b.pos.lines.length === 906 && has('1:food') && has('1:f899') && has('1:boxed') && has('2:b1'), b.pos.lines.length);
ok('...with the quality in thousandths, cut to 2 decimals like the game (1.724 is 1.72), the IV total and the account', has('1:food').q === 1720 && has('1:food').iv === 101 && has('2:b1').account === 2 && b.pos.main.q === 3840 && b.pos.main.iv === 190, has('1:food'));
ok('not food, each with its reason: the active one, the team, locked, at a gym, a transformed Ditto, a shiny, a trained one (level 100 and up), a higher IV; other species are not there at all',
  why('1:act') === 'active' && why('1:team') === 'team' && why('1:lock') === 'locked' && why('1:gym') === 'gym' && why('1:ditto') === 'ditto' && why('1:shiny') === 'shiny' && why('1:old') === 'trained' && why('2:same') === 'iv' && !has('1:other') && !why('1:other'), b.excluded);
ok('...the trained one is food when the player says so', !!B.build(box, T, G, { main: '1:main', target: 4, trained: true }).pos.lines.find(x => x.id === '1:old'));
ok('bred before: above 1.80, or hatched here even below it; the player can correct both', has('1:built').built && !has('1:food').built && has('2:kid').built && (x => !x.pos.lines.find(y => y.id === '1:built').built && x.pos.lines.find(y => y.id === '1:food').built)(B.build(box, T, G, { main: '1:main', target: 4, built: { '1:built': false, '1:food': true } })));
ok('the main line may be locked or trained: allowed, and said', b.notes.includes('main-locked') && b.notes.includes('main-level') && !b.notes.includes('main-active'), b.notes);
ok('no main line chosen: the highest IV', B.build(box, T, G, { target: 4 }).pos.main.id === '2:same');
ok('a main line that is gone is said, never replaced by another one', B.build(box, T, G, { main: '1:gone', target: 4 }).error === 'main-gone');
ok('on hand, accounts together: 9 Adupokes = 4 breedings; the stone there is least of decides (120 Metal = 12 sets)', b.pos.stock.ad === 4 && b.pos.stock.units === 12, b.pos.stock);
ok('...one account only: its own food, stones and incubators', (x => x.pos.stock.ad === 2 && x.pos.stock.units === 9 && x.slots === 1 && x.pos.lines.every(y => y.account === 1))(B.build(box, T, G, { main: '1:main', target: 4, sameAccount: true })));
ok('free incubators: 3 in all, 1 busy with an egg', b.slots === 2 && b.incubators === 3, [b.slots, b.incubators]);
const sh = B.build(box, T, G, { main: '1:shiny', target: 3 });
ok('a shiny main line eats only shinies, and its sets need Shiny Stones too (12 = 2 sets)', sh.pos.lines.length === 0 && sh.pos.stock.units === 2, sh.pos);
ok('no inventory seen yet: no limit, and said', (x => x.notes.includes('stock-unknown') && x.pos.stock.ad === undefined)(B.build(Object.assign({}, box, { stock: { 1: null, 2: null } }), T, G, { main: '1:main', target: 4 })));
ok('the target stops at the game\u2019s cap', B.build(box, T, G, { main: '1:main', target: 9 }).pos.target === 5000);
const c1 = B.cost('DA', T, true, G), c2 = B.cost('N', ['ROCK'], false, G);
ok('costs: Doubled + Adupoke of a shiny Steel/Psychic: $2M, 20 + 20 stones, 10 Shiny Stones, 2 Adupokes; a Normal of one type: $1M, 10 stones', c1.gold === 2e6 && c1.adupokes === 2 && JSON.stringify(c1.stones) === '{"metal-stone":20,"enigma-stone":20,"shiny-stone":10}' && c2.gold === 1e6 && c2.adupokes === 0 && JSON.stringify(c2.stones) === '{"rock-stone":10}', [c1, c2]);
ok('...two types with the same stone (Ghost and Dark) need twice as many of it', B.setOf(['GHOST', 'DARK'], false, G)['darkness-stone'] === 20);
const n = B.needs({ a: '1:main', b: '2:b1', option: 'DA' }, b, box).map(x => x.id + ' ' + x.what);
ok('before a step: only its two parents have to be moved to the breeding box; unlock, levels lost, another account', n.includes('1:main unlock') && n.includes('1:main to-breeding-box') && n.includes('1:main level-lost') && n.includes('2:b1 to-breeding-box') && n.includes('2:b1 other-account') && B.needs({ a: '1:boxed', b: '1:boxed' }, b, box).length === 0, n);
{ const put = (id, x) => { const y = R.species(374), m = y.pokemon.find(p => p.id === id); Object.assign(m, x); return y; }, until = Date.now() + 5e6, food = put('food', { safari: { until }, slot: null }), main = put('main', { safari: { until }, locked: false }), bf = B.build(food, T, G, { main: '1:main', target: 4 }), bm = B.build(main, T, G, { main: '1:main', target: 4 }), as = x => JSON.stringify([x.pos.main, x.pos.lines]);
  ok('a food in the Safari is not used, and says so', (bf.excluded.find(x => x.id === '1:food') || {}).why === 'safari' && !bf.pos.lines.some(x => x.id === '1:food'), bf.excluded.slice(0, 5));
  ok('the main line in the Safari: exactly the same plan data as in the box; its step says to take it out, and until when', as(bm) === as(b) && B.needs({ a: '1:main', b: '1:boxed' }, bm, main).map(x => x.what + (x.until === until ? '!' : '')).join() === 'safari!,to-breeding-box,level-lost', B.needs({ a: '1:main', b: '1:boxed' }, bm, main)); }
if (fs.existsSync('./hunt-data.js')) { const t = fs.readFileSync('./hunt-data.js', 'utf8'), d = JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)), g = d.cfg && d.cfg.breeding;
  if (g) ok('the real hunt-data.js has the breeding rules: cap, gap, bonuses, a stone for each of the 18 types with its name', g.qualityCap >= 5 && g.maxQualityDiff > 0 && g.normalDelta && g.adupokeDelta && Object.keys(g.typeStones).length === 18 && Object.values(g.typeStones).every(s => g.stoneNames[s] && g.stoneNames[s] !== s), g); }

(async () => {
  const shares = []; const job = { kind: 'plan', pos: Object.assign({}, b.pos, { stock: { ad: 200, units: 400 } }), opt: { slots: 2, runs: 200, finalRuns: 400 }, rules: G };
  let ticks = 0; const iv = setInterval(() => ticks++, 10), r = await W.run(job, s => shares.push(s)).promise; clearInterval(iv);
  ok('on its own thread: the plan of the 906 comes back, with its progress, while the app keeps running', r.method === 'simulation' && r.batch.length > 0 && shares.length > 0 && ticks > 5, [r.batch, shares.length, ticks]);
  ok('...the same answer as without the thread', JSON.stringify(r) === JSON.stringify(W.work(job)));
  const t0 = Date.now(), c = W.run(Object.assign({}, job, { opt: { slots: 4, finalRuns: 60000 } })); setTimeout(() => c.cancel(), 150); const cr = await c.promise;
  ok('a plan can be cancelled: it stops at once and gives nothing', cr === null && Date.now() - t0 < 3000, Date.now() - t0);
  { const J = { kind: 'goals', pos: b.pos, opt: { runs: 20000 }, rules: G }, go = async x => { const t = Date.now(), v = await W.run(Object.assign({}, J, x)).promise; return [JSON.stringify(v), Date.now() - t]; }, full = await go({}), rest = await go({ rest: true });
      ok('Light mode (rest): the same result to the last digit, in more time (the thread sleeps as long as it works)', full[0] === rest[0] && rest[1] > full[1] * 1.3, [full[1], rest[1]]); }
    let err = null; try { await W.run({ kind: 'nonsense', pos: b.pos, opt: {}, rules: G }).promise; } catch (e) { err = e; }
  ok('...a failed calculation is an error, not a silent nothing', !!err && /unknown kind/.test(err.message), err && err.message);
  console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})();
