'use strict';
// breeding-box.js: from what the accounts have (roster.js species(): every Pokémon of a species on every account, not only the breeding box) to what
// breeding-engine.js needs, and the costs. Pure logic. The rules are the game's own: G = window.HUNT_DATA.cfg.breeding (hunt-data.js).
//
// The food is EVERY Pokémon of the species the account holds (owner's rule, 2026-12-23): the player never has to move them into the breeding box first. The game only
// breeds two that are in it, so each step says which of its two parents still has to be moved there (needs()).

const WILD_TOP = 1800;                 // a wild one that is not shiny stops at 1.80: above it, it came from a breeding (a profession upgrade can pass it too: the player can correct it)
const TRAINED = 100;                   // a Pokémon from this level on was trained by the player: not food unless they say so
const keyOf = m => m.account + ':' + m.id;
const POTION = { chance: 0.1, add: 100 };          // the Poção da Qualidade: 10% chance of +0.10. The top of a range counts it (owner, 2026-12-24), the average only its 10%
const T = q => Math.floor(q * 100 + 1e-6) * 10;          // in thousandths, CUT to 2 decimals as the game does since 2026-12-24: 3.848 counts as 3.84

// the stones of one set (one Normal breeding) for a species: 10 of the stone of each of its types; 5 Shiny Stones more for a shiny pair
function setOf(types, shiny, G) {
  const s = {}; (types || []).forEach(t => { const id = (G.typeStones || {})[String(t).toUpperCase()]; if (id) s[id] = (s[id] || 0) + (G.stonesPerType || 10); });
  if (shiny) s[G.shinyStoneItemId || 'shiny-stone'] = G.shinyStonesPerBreed || 5;
  return s;
}
const DOUBLE = o => o === 'D' || o === 'DA', ADU = o => o === 'NA' || o === 'DA';
// what one breeding costs
function cost(option, types, shiny, G) {
  const k = DOUBLE(option) ? 2 : 1, s = setOf(types, shiny, G), stones = {}; Object.keys(s).forEach(id => { stones[id] = s[id] * k; });
  return { gold: (G.goldCost || 1e6) * k, stones, adupokes: ADU(option) ? (G.adupokeQty || 2) : 0 };
}
// what a plan is expected to cost, from an outlook's averages (units: sets of stones; ad: breedings with Adupoke)
function costOf(units, ad, types, shiny, G) {
  const s = setOf(types, shiny, G), stones = {}; Object.keys(s).forEach(id => { stones[id] = Math.round(s[id] * units); });
  return { gold: Math.round((G.goldCost || 1e6) * units), stones, adupokes: Math.round((G.adupokeQty || 2) * ad) };
}

// lang-86: an egg as the plan sees it: a Pokémon of the average quality of its projection (never its own result), that cannot be used before it hatches
function eggMon(e, account, G) {
  if (!e || !e.from || typeof e.from.start !== 'number') return null;
  const D = [e.doubled ? G.doubledDelta : G.normalDelta, e.adupoke ? G.adupokeDelta : null].filter(Boolean).map(d => (Array.isArray(d) ? d : [d.min, d.max])), base = T(e.from.start / 1000) / 1000;
  const at = i => T(Math.min(G.qualityCap || 5, base + D.reduce((s, d) => s + (i === 2 ? (d[0] + d[1]) / 2 : d[i]), 0) + (e.qualityPotion ? POTION.add / 1000 * [0, 1, POTION.chance][i] : 0)));          // (0: the least, 1: the most, 2: the average)
  return { id: 'egg:' + e.id, egg: true, account: Number(account), speciesId: e.speciesId, quality: at(2) / 1000, lo: at(0), hi: at(1), iv: e.from.ivs, shiny: !!e.shiny, level: 1, slot: null, box: true, locked: false };
}

// opt: { main (key "account:id"), target (3.9 or thousandths), accounts ([1, 3]; none = all), built { key: true / false }, off { key: true }, theirs { key: true } (main lines of other projects: never food), trained (true: trained ones may be food), locked (true: locked ones may be food: they are unlocked first),
//        min (thousandths: a food of a lower quality is left out, 0 or none = all),
//        eggs (true: the eggs of the species count, with their average),
//        sameAccount (true: only the main line's account), noLimit (true: do not limit by what is on hand), budget (breedings at most; none = as many as there is food) }
function build(box, types, G, opt) {
  opt = opt || {};
  const eggs = []; if (opt.eggs) Object.keys((box && box.eggs) || {}).forEach(n => (box.eggs[n] || []).forEach(e => { const m = eggMon(e, n, G); if (m) eggs.push(m); }));
  const all = ((box && box.pokemon) || []).concat(eggs), hatched = new Set(), excluded = [], notes = [], meta = {};
  Object.keys((box && box.breeds) || {}).forEach(n => (box.breeds[n] || []).forEach(b => { if (b.childId) hatched.add(n + ':' + b.childId); }));
  const isDitto = m => !!G.ditto && (m.speciesId === G.ditto || m.base === G.ditto), known = m => typeof m.quality === 'number' && typeof m.iv === 'number';
  const active = m => !!(box.active && box.active[m.account] != null && String(box.active[m.account]) === String(m.id));
  const beats = (a, b) => a.iv > b.iv || (a.iv === b.iv && T(a.quality) >= T(b.quality));
  // the main line: the one asked for, else the highest IV (then quality)
  const could = all.filter(m => known(m) && !isDitto(m));
  let main = opt.main ? could.find(m => keyOf(m) === opt.main) : null;
  if (opt.main && !main) return { error: 'main-gone', pos: null, excluded, notes, meta };
  if (!main) main = could.filter(m => !m.egg).sort((a, b) => b.iv - a.iv || b.quality - a.quality)[0];
  if (!main) return { error: 'no-pokemon', pos: null, excluded, notes, meta };
  // (every breeding uses one Pokémon up: the food is the real end, so the budget is never what stops a plan)
  const inAccounts = m => (opt.sameAccount ? m.account === main.account : !opt.accounts || opt.accounts.includes(m.account) || m === main);
  const builtOf = m => { const k = keyOf(m); if (m.egg) return true; if (opt.built && opt.built[k] !== undefined) return !!opt.built[k]; return hatched.has(k) || (!m.shiny && T(m.quality) > WILD_TOP); };
  const line = m => ({ id: keyOf(m), q: T(m.quality), iv: m.iv, built: builtOf(m), account: m.account, box: !!m.box, sid: m.speciesId });
  const lines = [];
  all.forEach(m => {
    if (m === main) return;
    const why = !known(m) ? 'unknown' : isDitto(m) ? 'ditto' : !inAccounts(m) ? 'account' : !!m.shiny !== !!main.shiny ? 'shiny' : active(m) ? 'active' : m.safari ? 'safari' : m.locked && !opt.locked ? 'locked' : m.gym ? 'gym' :
      m.slot !== null && m.slot !== undefined ? 'team' : opt.theirs && opt.theirs[keyOf(m)] ? 'project' : opt.off && opt.off[keyOf(m)] ? 'off' : opt.min && T(m.quality) < opt.min ? 'min' : (m.level || 1) >= TRAINED && !opt.trained ? 'trained' : !beats(main, m) ? 'iv' : null;
    if (why) { excluded.push({ id: keyOf(m), why }); return; }
    lines.push(line(m)); meta[keyOf(m)] = m;
  });
  meta[keyOf(main)] = main;
  if (main.locked) notes.push('main-locked'); if (active(main)) notes.push('main-active'); if (main.slot !== null && main.slot !== undefined && !active(main)) notes.push('main-team');
  if ((main.level || 1) > 1) notes.push('main-level');
  // on hand: the accounts in use, added up (stones and Adupokes can be traded between them)
  const used = [...new Set([main.account].concat(lines.map(x => x.account)))], have = {}; let seen = false;
  const inUse = opt.sameAccount ? [main.account] : opt.accounts ? [...new Set(opt.accounts.concat(main.account))] : Object.keys((box && box.stock) || {}).map(Number);
  inUse.forEach(n => { const s = box.stock && box.stock[n]; if (!s) return; seen = true; Object.keys(s).forEach(id => { have[id] = (have[id] || 0) + s[id]; }); });
  if (box.depot && !opt.sameAccount) { seen = true; Object.keys(box.depot.stock).forEach(id => { have[id] = (have[id] || 0) + box.depot.stock[id]; }); }          // (the shared deposit: any of them can take from it)
  const set = setOf(types, main.shiny, G), ids = Object.keys(set);
  const stock = seen && !opt.noLimit ? { ad: Math.floor((have[G.adupokeItemId || 'adupoke'] || 0) / (G.adupokeQty || 2)), units: ids.length ? Math.min(...ids.map(id => Math.floor((have[id] || 0) / set[id]))) : null } : {};
  if (!seen) notes.push('stock-unknown');
  // free incubators of those accounts
  let slots = 0, slotsKnown = false; inUse.forEach(n => { const i = box.incubators && box.incubators[n]; if (i && typeof i.slots === 'number') { slotsKnown = true; slots += Math.max(0, i.slots - (i.used || 0)); } });
  const total = inUse.reduce((a, n) => a + (((box.incubators || {})[n] || {}).slots || 0), 0);
  const tq = typeof opt.target === 'number' ? (opt.target < 100 ? T(opt.target) : Math.round(opt.target)) : null;
  return { error: null, pos: { main: line(main), lines, gap: Math.round((G.maxQualityDiff || 0.2) * 1000), target: tq === null ? null : Math.min(tq, Math.round((G.qualityCap || 5) * 1000)), budget: opt.budget || Math.max(300, lines.length), stock },
    slots: slotsKnown ? slots : 1, incubators: total || 1, excluded, notes, meta, have, accounts: used, shiny: !!main.shiny };
}
// what the account of each step has too little of for it (owner, 2026-12-24): [{ account, items: [{ id, n, depot }] }] or null (depot: how many of those are in the shared deposit). steps: [{ option, at, types (its own, else types) }]. Two steps on one account share its mochila.
function short(steps, types, shiny, G, stock, depot) {
  const left = {}, deps = depot ? (depot.list || [depot]).map(d => ({ reach: d.reach, stock: Object.assign({}, d.stock) })) : [];
  return steps.map(s => {
    if (!stock || !stock[s.at]) return null;          // (its mochila was not read yet: nothing can be said)
    const h = left[s.at] = left[s.at] || Object.assign({}, stock[s.at]), c = cost(s.option, s.types || types, shiny, G), use = Object.assign({}, c.stones), items = [];
    if (c.adupokes) use[G.adupokeItemId || 'adupoke'] = c.adupokes;
    Object.keys(use).forEach(id => { const n = use[id] - (h[id] || 0); if (n > 0) { let d = 0; deps.forEach(y => { if (!y.reach.includes(s.at)) return; const k = Math.min(n - d, y.stock[id] || 0); if (k > 0) { y.stock[id] -= k; d += k; } }); items.push({ id, n, depot: d }); } h[id] = Math.max(0, -n); });
    return items.length ? { account: s.at, items } : null; });
}
// before a step can be done in the game: which parent is not in the breeding box, is locked, active, in the team, in the Safari (until: when its training ends), or on another account
function needs(step, b, box) {
  const out = [], A = b.meta[step.a], B = b.meta[step.b];
  [A, B].forEach(m => { if (!m) return; if (m.egg) { out.push({ id: keyOf(m), what: 'wait-egg' }); return; }
    const act = box && box.active && box.active[m.account] != null && String(box.active[m.account]) === String(m.id);
    if (m.safari) out.push({ id: keyOf(m), what: 'safari', until: m.safari.until }); if (m.locked) out.push({ id: keyOf(m), what: 'unlock' }); if (act) out.push({ id: keyOf(m), what: 'not-active' }); else if (m.slot !== null && m.slot !== undefined) out.push({ id: keyOf(m), what: 'leave-team' });
    if (!m.box) out.push({ id: keyOf(m), what: 'to-breeding-box', team: m.slot !== null && m.slot !== undefined }); if ((m.level || 1) > 1) out.push({ id: keyOf(m), what: 'level-lost', level: m.level }); });
  if (A && B && A.account !== B.account) out.push({ id: keyOf(B), what: 'other-account', from: B.account, to: A.account });
  return out;
}
module.exports = { build, needs, short, eggMon, cost, costOf, setOf, keyOf, cut: T, POTION, WILD_TOP, TRAINED };
