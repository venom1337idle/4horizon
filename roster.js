// roster.js (lang-79): every Pokémon of each account, for the Leveling tool (the button beside Analyzer). Kept from the game's own messages, as team.js keeps the team:
//   - "ready" (once at login): the whole roster. Each Pokémon: id, speciesId, level, quality, growth (the IVs), shiny, nickname, teamSlot, tms...
//   - "pokemon-update": one Pokémon changed (its level, its TMs, it joined or left the team, it evolved)
//   - "catch-result": a new Pokémon
//   - "character": which one is the active (leading) Pokémon
//   - "kill": the XP the Pokémon got for the kill and its bonuses, apart (xp.pokemon, xpBonus.pokemon: vip, boost, guild...); the tool reads the account's XP bonus
//     from it. Only one kill every few seconds is read (the others are not even opened).
//   - lang-83, the damage of the Pokémon (step 1: read and reported only): "character" / "ready" character.berries.attack (the attack berry: which Pokémon, bonus, until);
//     "talents" (points per type: the game sends it when the user opens the talent tree); "prey" (the Prey slots: species, bonus kind, stars, end, auto-renew).
//   - lang-85, the catch buffs (Gold mode's captures): "character" / "ready" catchBoostUntil (the catch boost item), craftCatchUntil (the profession's craft),
//     fixedBonuses.catchMastery (the guild's Catch Mastery skill level: +0.5% a level) and fixedBonuses.toyCatch (the toys' share per type).
//   - lang-86, the Breeding planner: "breedingBox" and "locked" of each Pokémon; "pokemon-removed" (the two parents of an egg, a sale, a release); "breeding" (the
//     incubators and their eggs), "breed-started" (the egg), "breed-hatched" (the child), "breed-slot-bought"; the page's own "breed-start" (the two parents and the
//     options the player chose: read from the frame the page sends, 4horizon sends nothing); from the inventory: the Adupokes, the stones and the breeding potions.
//     An egg's own quality, IVs and bonuses are NEVER kept here (owner's rule: hidden until it hatches).
//   - "family-depot": the Depósito família, shared by up to 4 trainers. The game sends it only while its tab is open (the page asks for it every 10 s): what is kept is as old as that.
// Nothing is sent anywhere: the window asks for one account's list when the tool is open ('roster:get', 'roster:species'). Nothing is asked of the game.

'use strict';
let electron = null;
try { electron = require('electron'); } catch (e) { electron = null; }

const KILL_EVERY_MS = 5000;          // a kill message is read at most this often per account
const MAX_POKEMON = 40000;           // per account (an account with thousands of captures: every one is kept; the team and the active one are never left out)
const SHOWN = 300;                   // the Pokémon outside the team that the window gets at a time: the highest levels first (a search finds the others)
const accounts = {};
const FIGHT_KEPT = 12;               // lang-81: the measured fights kept per account (one per hunt and Pokémon), the newest first
const ENGAGE_MAX_MS = 15000, SAMPLES = 400;
const BREEDS_KEPT = 60;              // lang-86: the latest breedings of an account (its parents, options, egg and child), for the Breeding planner
const state = a => accounts[a] || (accounts[a] = { mons: {}, activeId: null, readyAt: 0, kill: null, killAt: 0, killShape: null, kills: 0, dexShape: null, dex: {}, bestiary: {}, gym: {}, session: null, party: 1,
  breeds: [], eggs: [], breedSlots: null, stock: null, removed: 0, qualityDecimals: 0,          // (lang-86: breeding)
  safari: {}, safariSeen: false, safariListed: 0, safariLeft: 0, safariBack: 0,          // (the Pokémon training in the Safari, by id; seen: that list came since the login; the three counts are for the Diagnostics report)
  slots: {}, fights: [], lastOwnKill: 0, lastOwnHit: null, hitShape: null });

// every record that looks like a Pokémon (an id, a speciesId and a teamSlot field) anywhere inside a message
function findPokemon(root) {
  const found = [], stack = [root];
  let budget = 60000;
  while (stack.length && budget-- > 0) {
    const v = stack.pop();
    if (Array.isArray(v)) {
      if (v.length && v[0] && typeof v[0] === 'object' && 'speciesId' in v[0] && 'teamSlot' in v[0]) { v.forEach(x => { if (x && typeof x === 'object') found.push(x); }); continue; }
      for (let i = 0; i < v.length; i++) if (v[i] && typeof v[i] === 'object') stack.push(v[i]);
    } else if (v && typeof v === 'object') {
      for (const k in v) if (v[k] && typeof v[k] === 'object') stack.push(v[k]);
    }
  }
  return found;
}
const num = v => (typeof v === 'number' && isFinite(v) ? v : undefined);
function growthOf(g) {
  if (!g || typeof g !== 'object') return undefined;
  const o = {}; ['hp', 'atk', 'def', 'spa', 'spd', 'spe'].forEach(k => { o[k] = num(g[k]) || 0; }); return o;
}
function tmsOf(t) {
  if (!Array.isArray(t)) return undefined;
  return t.slice(0, 8).map(x => (typeof x === 'string' ? x.slice(0, 40) : (x && typeof x === 'object') ? ['id', 'tm', 'tmId', 'item', 'move', 'moveId'].reduce((o, k) => { if (typeof x[k] === 'string') o[k] = x[k].slice(0, 40); return o; }, {}) : null)).filter(x => x !== null);
}
// the fields of a Pokémon record that the tool uses, taken from whatever came with this message
function take(m, p) {
  if (num(p.speciesId) !== undefined) m.speciesId = p.speciesId;
  ['level', 'quality'].forEach(k => { if (num(p[k]) !== undefined) m[k] = p[k]; });
  if (p.growth !== undefined) { const g = growthOf(p.growth); if (g) m.growth = g; }
  if (p.shiny !== undefined) m.shiny = !!p.shiny;
  if (p.nickname !== undefined) m.nickname = p.nickname ? String(p.nickname).slice(0, 40) : null;
  if (p.teamSlot !== undefined) m.slot = p.teamSlot === null ? null : num(p.teamSlot);
  if (p.tms !== undefined) m.tms = tmsOf(p.tms) || [];
  if (p.breedingBox !== undefined) m.box = !!p.breedingBox;          // lang-86: in the breeding box (only those can breed)
  if (p.baseSpeciesId !== undefined) m.base = num(p.baseSpeciesId) === undefined ? null : p.baseSpeciesId;          // (a transformed Ditto: it cannot breed)
  if (p.gymId !== undefined) m.gym = !!p.gymId;                      // (left at a gym)
  if (p.locked !== undefined) m.locked = !!p.locked;                 // the game's own lock (a locked Pokémon cannot breed)
  return m;
}

// ---------- lang-86: breeding (read only) ----------
// how many decimals the game gives a quality (for the report: the number of decimals only)
function decimalsOf(v) { if (typeof v !== 'number' || !isFinite(v)) return 0; const t = String(v), i = t.indexOf('.'); return i < 0 ? 0 : Math.min(12, t.length - i - 1); }
const ivOf = m => (m && m.growth ? ['hp', 'atk', 'def', 'spa', 'spd', 'spe'].reduce((a, k) => a + (m.growth[k] || 0), 0) : undefined);
// an egg as the planner may see it: never its quality, IVs or bonuses (the result stays hidden until it hatches)
function eggOf(e) {
  if (!e || typeof e !== 'object' || e.id == null) return null;
  return { id: String(e.id).slice(0, 40), speciesId: num(e.speciesId), shiny: !!e.shiny, doubled: !!e.doubled, adupoke: !!e.usedAdupoke, readyAt: num(e.readyAt), startedAt: num(e.startedAt),
    status: typeof e.status === 'string' ? e.status.slice(0, 20) : null, from: eggFrom(e) };
}
// what the egg starts from, for the game's own projection: the quality without every bonus that was rolled, and the IV without the +1s. The rolls themselves are not kept.
function eggFrom(e) {
  if (num(e.quality) === undefined || num(e.breedBonus) === undefined || !e.growth || typeof e.growth !== 'object') return null;
  const g = growthOf(e.growth), iv = Object.keys(g).reduce((a, k) => a + g[k], 0) - (e.ivBoostStat ? 1 : 0) - (e.strengthStat ? 1 : 0);
  return { start: Math.round((e.quality - e.breedBonus - (num(e.adupokeBonus) || 0) - (num(e.qualityPotionBonus) || 0)) * 1000), ivs: iv };
}
const snapOf = m => (m ? { id: m.id, speciesId: m.speciesId, quality: m.quality, growth: m.growth ? Object.assign({}, m.growth) : undefined, iv: ivOf(m), shiny: !!m.shiny, level: m.level } : null);
const trimBreeds = st => { if (st.breeds.length > BREEDS_KEPT) st.breeds.splice(0, st.breeds.length - BREEDS_KEPT); };
// the page's own "breed-start" frame (the two parents and the options the player chose): a snapshot of both parents is kept before the game removes them
function breedStart(account, msg, now) {
  if (!msg || typeof msg !== 'object') return;
  const st = state(account), t = now === undefined ? Date.now() : now;
  const a = msg.parentA != null ? String(msg.parentA) : null, b = msg.parentB != null ? String(msg.parentB) : null;
  if (!a || !b) return;
  const pa = snapOf(st.mons[a]) || { id: a.slice(0, 40) }, pb = snapOf(st.mons[b]) || { id: b.slice(0, 40) };
  st.breeds.push({ at: t, speciesId: pa.speciesId !== undefined ? pa.speciesId : pb.speciesId, parents: [pa, pb], doubled: !!msg.doubled, adupoke: !!msg.useAdupoke,
    genetics: num(msg.genetics) || 0, strength: !!msg.strength, qualityPotion: !!msg.quality, eggId: null, readyAt: null, childId: null, hatchedAt: null });
  trimBreeds(st);
}
// what the account has for breeding: the Adupokes, every evolution stone (Shiny Stone too) and the breeding potions. Only the "items" list counts, as in the game's own
// counters (supplies.js explains why not "boundItems").
const BREED_ITEM = /^(adupoke|shiny-stone|(fire|water|leaf|thunder|venom|feather|cocoon|heart|fairy|rock|earth|punch|enigma|ice|darkness|crystal|metal)-stone|sci-(genetics|genetics-additive|strength|quality))$/;
function stockOf(items) {
  if (!items || typeof items !== 'object') return undefined;
  const o = {}; Object.keys(items).forEach(id => { const n = Number(items[id]); if (BREED_ITEM.test(id) && isFinite(n) && n > 0) o[id] = Math.floor(n); }); return o;
}
// the Pokémon that are in the Safari (owner, 2026-12-28: the main line of a Breeding project may train there). The game leaves them out of the roster of the login, and sends them whole in
// "safari" (at the login and when the Safari is used): the list of that message is the whole truth. One of them is back on the account when its "pokemon-update" comes
function safariMessage(st, msg, t) {
  const now = msOf(msg.now), shift = now && Math.abs(now - t) < 6 * 3600000 ? now - t : 0, was = st.safari; st.safari = {};          // (the game's clock minus the PC's, as in safari.js)
  (Array.isArray(msg.runs) ? msg.runs : []).slice(0, 12).forEach(r => {
    const p = r && r.pokemon; if (!p || p.id == null || num(p.speciesId) === undefined) return;
    const id = String(p.id), from = msOf(r.startedAt), h = num(r.hours); if (!was[id] && st.mons[id]) st.safariListed++;
    st.safari[id] = Object.assign(take({ id: id }, p), { slot: null, box: false, safari: { until: from && h > 0 ? from - shift + h * 3600000 : null } }); });
  // one that left the list went back to its account: known there as it was until its own "pokemon-update" comes. Not for a list from before this login: the new roster is the truth then
  if (st.safariSeen) Object.keys(was).forEach(id => { if (!st.safari[id] && !st.mons[id]) { const m = Object.assign({}, was[id]); delete m.safari; st.mons[id] = m; st.safariLeft++; } });
  st.safariSeen = true;
}
// the shared deposit: its Pokémon and its items (the "items" list only: the "usableItems" are for the professions and the talents). Kept in memory, never on disk; no names are kept.
const DEPOT = 9;                     // the number it has as an "account" for the planner (the panels are 1 to 4); a second one, of other accounts, is 10...
const depots = {};
function depotMessage(st, msg, t) {
  const d = msg.depot; st.depotSeen = t;
  if (!d || typeof d !== 'object' || d.id == null) { st.depotId = null; return; }
  const id = String(d.id).slice(0, 40), mons = {}; st.depotId = id;
  if (!d.blocked) (Array.isArray(d.pokemon) ? d.pokemon : []).slice(0, MAX_POKEMON).forEach(e => { const p = e && e.pokemon; if (p && p.id != null && num(p.speciesId) !== undefined) mons[String(p.id)] = Object.assign(take({ id: String(p.id) }, p), { slot: null, box: false }); });
  depots[id] = { at: t, blocked: !!d.blocked, mons, stock: d.blocked ? {} : stockOf(d.items) || {}, members: (Array.isArray(d.members) ? d.members : []).slice(0, 20).map(m => (m && m.id != null ? String(m.id).slice(0, 40) : null)).filter(Boolean) };
}
// the deposits of the accounts here (nearly always one), and which of them can take from it
function depotsNow() {
  return Object.keys(depots).map((id, i) => ({ id, account: DEPOT + i, d: depots[id], reach: Object.keys(accounts).filter(n => (accounts[n].depotId !== undefined ? accounts[n].depotId === id : accounts[n].charId !== undefined && depots[id].members.includes(accounts[n].charId))).map(Number) })).filter(x => x.reach.length);
}
const inDepot = () => { const seen = new Set(), out = []; depotsNow().sort((a, b) => b.d.at - a.d.at).forEach(x => Object.keys(x.d.mons).forEach(k => { if (seen.has(k) || Object.keys(accounts).some(n => accounts[n].mons[k])) return; seen.add(k); out.push(Object.assign({ account: x.account }, x.d.mons[k])); })); return out; };          // (one that an account has now was taken out since)
// what the screen says about it: null = no account's tab was opened yet
function depotInfo() { const L = depotsNow(), none = Object.keys(accounts).some(n => accounts[n].depotSeen); return L.length ? { has: true, at: Math.min(...L.map(x => x.d.at)), blocked: L.every(x => x.d.blocked) } : none ? { has: false } : null; }
// which start of the last minute an egg belongs to: two started almost at once are told apart by the options, and by the parent whose quality and IV the egg starts from. As good: the latest one
function startOf(st, e, t) {
  const fit = x => { const [a, c] = x.parents, known = m => num(m.iv) !== undefined && num(m.quality) !== undefined; let n = (x.doubled === e.doubled ? 1 : 0) + (x.adupoke === e.adupoke ? 1 : 0);
    if (e.from && known(a) && known(c)) { const d = a.iv > c.iv || (a.iv === c.iv && a.quality >= c.quality) ? a : c; if (d.iv === e.from.ivs && Math.abs(d.quality - e.from.start / 1000) < 0.0101) n += 4; }
    return n; };
  let best = null, top = -1; st.breeds.forEach(x => { if (!x.parents || x.eggId || t - x.at >= 60000) return; const n = fit(x); if (n >= top) { top = n; best = x; } }); return best;
}
// true: the message was one of breeding's own
function breedMessage(st, type, msg, t) {
  if (type === 'family-depot') { depotMessage(st, msg, t); return true; }
  if (type === 'safari') { safariMessage(st, msg, t); return true; }
  if (type === 'pokemon-removed') { (Array.isArray(msg.pokemonIds) ? msg.pokemonIds : []).slice(0, 5000).forEach(id => { if (st.mons[String(id)]) { delete st.mons[String(id)]; st.removed++; } }); return true; }
  if (type === 'breeding') { if (num(msg.slots) !== undefined) st.breedSlots = msg.slots; st.eggs = (Array.isArray(msg.eggs) ? msg.eggs : []).slice(0, 12).map(eggOf).filter(Boolean); return true; }
  if (type === 'breed-slot-bought') { if (num(msg.slots) !== undefined) st.breedSlots = msg.slots; return true; }
  if (type === 'breed-started') {
    const e = eggOf(msg.egg); if (!e) return true;
    if (!st.eggs.some(x => x.id === e.id)) st.eggs.push(e);
    const b = startOf(st, e, t);          // the page's breed-start of a moment ago
    if (b) { b.eggId = e.id; b.readyAt = e.readyAt; if (!b.speciesId) b.speciesId = e.speciesId; b.parents.forEach(p => { delete st.mons[p.id]; }); }          // (both parents are consumed: gone even if no pokemon-removed came)
    return true;
  }
  if (type === 'breed-hatched') {
    const p = msg.pokemon, eggId = msg.eggId != null ? String(msg.eggId).slice(0, 40) : null;
    const child = p && p.id != null && num(p.speciesId) !== undefined ? String(p.id) : null;
    if (child) { st.mons[child] = take(st.mons[child] || { id: child }, p); st.qualityDecimals = Math.max(st.qualityDecimals, decimalsOf(p.quality)); }
    st.eggs = st.eggs.filter(x => x.id !== eggId);
    const b = eggId ? st.breeds.find(x => x.eggId === eggId) : null;
    if (b) { b.childId = child; b.hatchedAt = t; }
    else { st.breeds.push({ at: t, parents: null, doubled: null, adupoke: null, eggId: eggId, readyAt: null, childId: child, hatchedAt: t, speciesId: p ? num(p.speciesId) : undefined }); trimBreeds(st); }          // (an egg made before 4horizon started)
    return true;
  }
  return false;
}
// for the planner: every Pokémon of one species on every account (with the account), the account's active one, its latest breedings, the eggs in its incubators (never an
// egg's result), how many incubators it has and its breeding items. A child that hatched has the id of its breeding, so the planner can follow its main line.
function species(sid) {
  sid = Number(sid);
  const out = { pokemon: [], active: {}, breeds: {}, eggs: {}, incubators: {}, stock: {}, readyAt: {}, depot: null };
  if (!Number.isInteger(sid) || sid <= 0) return out;
  Object.keys(accounts).forEach(n => {
    const st = accounts[n];
    const add = m => { if (m.speciesId === sid) out.pokemon.push(Object.assign({ account: Number(n), iv: ivOf(m) }, m, { growth: m.growth ? Object.assign({}, m.growth) : undefined })); };
    Object.keys(st.mons).forEach(k => { if (!st.safari[k]) add(st.mons[k]); }); Object.keys(st.safari).forEach(k => add(st.safari[k]));
    out.active[n] = st.activeId; out.readyAt[n] = st.readyAt;
    out.breeds[n] = st.breeds.filter(b => b.speciesId === sid || (b.parents && b.parents.some(p => p && p.speciesId === sid))).map(b => JSON.parse(JSON.stringify(b)));
    out.eggs[n] = st.eggs.filter(e => e.speciesId === sid).map(e => Object.assign({}, e));
    out.incubators[n] = { slots: st.breedSlots, used: st.eggs.length };          // (used: the eggs of every species)
    out.stock[n] = st.stock ? Object.assign({}, st.stock) : null;                // (null: no inventory seen yet)
  });
  const L = depotsNow().filter(x => !x.d.blocked);
  if (L.length) {          // (stock, reach: of all of them; list: each one)
    const stock = {}; L.forEach(x => Object.keys(x.d.stock).forEach(k => { stock[k] = (stock[k] || 0) + x.d.stock[k]; }));
    out.depot = { reach: [...new Set(L.flatMap(x => x.reach))], stock, list: L.map(x => ({ account: x.account, reach: x.reach, stock: Object.assign({}, x.d.stock) })) };
    inDepot().forEach(m => { if (m.speciesId === sid) out.pokemon.push(Object.assign({ iv: ivOf(m) }, m, { growth: m.growth ? Object.assign({}, m.growth) : undefined })); });
  }
  return out;
}
// every species the accounts have: how many, how many in the breeding box, the best quality, the shinies (the New project list)
function speciesList() {
  const r = {};
  Object.keys(accounts).flatMap(n => { const st = accounts[n]; return [st.mons, Object.keys(st.safari).filter(k => !st.mons[k]).map(k => st.safari[k])]; }).concat([inDepot()]).forEach(L => {
    Object.keys(L).forEach(k => { const m = L[k]; if (m.speciesId === undefined) return; const e = r[m.speciesId] || (r[m.speciesId] = { n: 0, box: 0, best: 0, shiny: 0 });
      e.n++; if (m.box) e.box++; if (m.shiny) e.shiny++; if ((m.quality || 0) > e.best) e.best = m.quality; });
  });
  return r;
}
// for breeding-planner.js: where a Pokémon is now, every breeding seen (with its child, once hatched), and a call when an egg is made or hatches
function whereIs(id) { for (const n of Object.keys(accounts)) { const m = accounts[n].safari[String(id)] || accounts[n].mons[String(id)]; if (m) return Object.assign({ account: Number(n), iv: ivOf(m) }, m); } const d = inDepot().find(m => m.id === String(id)); return d ? Object.assign({ iv: ivOf(d) }, d) : null; }
// the eggs in the incubators now, and the trainer on each panel (known: the game has sent that account's incubators)
function eggsNow() { const r = {}; Object.keys(accounts).forEach(n => { const st = accounts[n]; r[n] = { known: st.breedSlots !== null, char: st.charId === undefined ? null : st.charId, ids: st.eggs.map(e => e.id) }; }); return r; }
function breeds() { const out = []; Object.keys(accounts).forEach(n => accounts[n].breeds.forEach(b => { const c = b.childId ? accounts[n].mons[b.childId] : null; out.push({ account: Number(n), b, child: c ? Object.assign({ iv: ivOf(c) }, c) : null }); })); return out; }
let breedCall = null;
// for the Diagnostics report: counts and yes / no only, never an amount of an item
function breedInfo(st, list) {
  const S = st.stock;
  return { box: list.filter(m => m.box).length, boxKnown: list.some(m => m.box !== undefined), locked: list.filter(m => m.locked).length, qualityDecimals: st.qualityDecimals, removed: st.removed,
    slots: st.breedSlots, eggs: st.eggs.length, started: st.breeds.filter(b => b.parents).length, withEgg: st.breeds.filter(b => b.parents && b.eggId).length, hatched: st.breeds.filter(b => b.childId).length, safari: { now: Object.keys(st.safari).length, listed: st.safariListed, left: st.safariLeft, back: st.safariBack },
    stock: S ? { adupoke: !!S.adupoke, shiny: !!S['shiny-stone'], stones: Object.keys(S).filter(k => /-stone$/.test(k) && k !== 'shiny-stone').length, potions: Object.keys(S).filter(k => /^sci-/.test(k)).length } : null };
}

// lang-81: the speed boosts on at a moment ('item', 'event', 'craft')
// lang-83: a time from the game, in ms (it may come in seconds); null when not set
const msOf = v => (typeof v === 'number' && isFinite(v) ? (v > 1e12 ? v : v * 1000) : null);
// lang-83: the attack berry of a character message: undefined = not in this message (keep), null = none
function berryOf(c) {
  if (!c || typeof c !== 'object' || c.berries === undefined) return undefined;
  const a = c.berries && typeof c.berries === 'object' ? c.berries.attack : null;
  if (!a || typeof a !== 'object') return null;
  return { pokemonId: a.pokemonId != null ? String(a.pokemonId).slice(0, 40) : null, itemId: typeof a.itemId === 'string' ? a.itemId.slice(0, 40) : null, bonus: num(a.bonus) || 0, until: msOf(a.until) };
}
// lang-85: the catch buffs of a character message (Gold mode and the report). A field not in this message is kept; null = off / none.
function catchOf(st, c) {
  if (!c || typeof c !== 'object') return;
  const C = st.catchB || (st.catchB = {});
  [['boost', 'catchBoostUntil'], ['craft', 'craftCatchUntil']].forEach(([k, f]) => { if (c[f] !== undefined) C[k] = c[f] === null ? null : msOf(c[f]); });
  const fb = c.fixedBonuses;
  if (fb === undefined) return;
  const o = fb && typeof fb === 'object' ? fb : {};
  C.mastery = num(o.catchMastery) === undefined ? null : o.catchMastery;
  const toy = {}, tc = o.toyCatch && typeof o.toyCatch === 'object' ? o.toyCatch : {};
  Object.keys(tc).slice(0, 30).forEach(k => { const v = num(tc[k]); if (/^[A-Za-z-]{2,16}$/.test(k) && v !== undefined) toy[k] = v; });
  C.toy = toy;
}
const TALENT_TYPE = /^[A-Z]{3,10}$/;
// lang-83: the talents are kept in talents.json (the user-data folder) by character id: the game sends them only when Talentos is opened, so they are known again
// after a restart. Only type names and point counts are kept. The Prey cards: item 'prey-card', in the items and in the game's bound list (for the report).
let talentFileCache = null, savedT = null;
const talentFile = () => talentFileCache || (talentFileCache = (() => { try { return require('./datadir').file('talents.json'); } catch (e) { return require('path').join(__dirname, 'talents.json'); } })());
function savedTalents() {
  if (savedT) return savedT;
  try { savedT = JSON.parse(require('fs').readFileSync(talentFile(), 'utf8')); } catch (e) { savedT = null; }
  if (!savedT || typeof savedT !== 'object' || Array.isArray(savedT)) savedT = {};
  return savedT;
}
function saveTalents(id, T) {
  const all = savedTalents(); all[id] = { at: T.at, points: T.points };
  const keys = Object.keys(all); if (keys.length > 40) keys.sort((a, b) => (all[a].at || 0) - (all[b].at || 0)).slice(0, keys.length - 40).forEach(k => delete all[k]);
  try { require('fs').writeFileSync(talentFile(), JSON.stringify(all)); } catch (e) {}
}
function charSeen(st, c) {
  if (!c || c.id === undefined || c.id === null) return;
  const id = String(c.id).slice(0, 40); if (id === st.charId) return;
  if (st.charId !== undefined) { st.breeds = []; st.eggs = []; st.breedSlots = null; st.stock = null; st.safari = {}; st.safariSeen = false; st.depotId = undefined; st.depotSeen = undefined; }          // (lang-86: another trainer on this panel: the breeding of the one before is not theirs)
  st.charId = id;
  if (st.talents && !st.talents.saved && st.talents.forChar === undefined) { st.talents.forChar = id; saveTalents(id, st.talents); return; }          // (read before the character was known)
  const s = savedTalents()[id];
  st.talents = s && s.points && typeof s.points === 'object' ? { at: Number(s.at) || 0, points: Object.assign({}, s.points), sent: Object.keys(s.points).length, keyKind: 'TYPE', saved: true, forChar: id } : null;
}
const cardsIn = o => (o && typeof o === 'object' && typeof o['prey-card'] === 'number' ? o['prey-card'] : 0);
const speedNames = (st, t) => Object.keys(st.speedUntil || {}).filter(k => st.speedUntil[k] > t).sort();
function handle(account, type, msg, now) {
  if (!msg || typeof msg !== 'object') return;
  const st = state(account), t = now === undefined ? Date.now() : now;
  if (breedMessage(st, type, msg, t)) { if (breedCall && (type === 'breed-started' || type === 'breed-hatched')) { try { breedCall(); } catch (e) { console.log('[breeding] ' + e.message); } } return; }          // lang-86: the Breeding planner
  // lang-79: the session of the hunt (its coins and kills: the Diagnostics check of the coins a kill) and the size of the party (the session's kills are the party's)
  if (type === 'hunt-session') {
    const s = msg.session || {}, prev = st.session;
    // lang-81: the time spent under each set of speed boosts during this session (the Leveling tool takes them out of the measured walk)
    const same = prev && prev.startedAt !== undefined && prev.startedAt === num(s.startedAt) && prev.huntId === s.huntId;
    const speedTime = same ? prev.speedTime : {}, key = speedNames(st, t).join('+');
    if (same && prev.at) { const dt = Math.min(120000, Math.max(0, t - prev.at)); speedTime[key] = (speedTime[key] || 0) + dt; }
    st.session = { huntId: typeof s.huntId === 'string' ? s.huntId.slice(0, 60) : null, gold: num(s.gold), kills: num(s.kills), captures: num(s.captures), party: st.party, elapsedMs: num(s.elapsedMs), startedAt: num(s.startedAt), speedTime: speedTime, at: t };          // (lang-85: captures, for the catch check)
    return;
  }
  // lang-83: the talent tree (points per type) and the Prey slots, as the game sends them when the user opens those windows
  if (type === 'talents') {
    const p = msg.points && typeof msg.points === 'object' ? msg.points : null; if (!p) return;
    const points = {}; Object.keys(p).slice(0, 30).forEach(k => { const v = num(p[k]); if (TALENT_TYPE.test(k) && v !== undefined && v >= 0) points[k] = Math.min(10000, Math.round(v)); });
    st.talents = { forChar: st.charId, at: t, points: points, sent: Object.keys(p).length, keyKind: Object.keys(p).length ? (/^[A-Z]+$/.test(Object.keys(p)[0]) ? 'TYPE' : /^[a-z]+$/.test(Object.keys(p)[0]) ? 'type' : 'other') : null };          // (sent / keyKind: for the report, in case the game's keys are not what we expect)
    if (st.charId) saveTalents(st.charId, st.talents);
    return;
  }
  if (type === 'prey') {
    if (!Array.isArray(msg.slots)) return;
    st.preyN = (st.preyN || 0) + 1;
    st.prey = { at: t, maxSlots: num(msg.maxSlots) === undefined ? null : msg.maxSlots, slots: msg.slots.slice(0, 10).map(s => { const r = s && s.roll && typeof s.roll === 'object' ? s.roll : null;
      return { speciesId: s && num(s.speciesId) !== undefined ? s.speciesId : null, bonus: r && typeof r.bonus === 'string' ? r.bonus.slice(0, 20) : null, stars: r ? (num(r.stars) || 0) : 0, until: r ? msOf(r.expiresAt) : null, autoRenew: !!(s && s.autoRenew) }; }) };
    return;
  }
  if (type === 'character' || type === 'ready') { charSeen(st, msg.character); const b = berryOf(msg.character); if (b !== undefined) st.berry = b; catchOf(st, msg.character); }          // (lang-83: the character's id (its saved talents) and the attack berry; lang-85: the catch buffs)
  if (type === 'inventory' || type === 'ready') { const s = stockOf(type === 'ready' ? msg.inventory : msg.items); if (s) st.stock = s; }          // lang-86: the Adupokes, stones and breeding potions
  if (type === 'inventory') { st.preyCards = cardsIn(msg.items) + cardsIn(msg.boundItems); return; }
  if (type === 'ready' && (msg.inventory || msg.boundItems)) st.preyCards = cardsIn(msg.inventory) + cardsIn(msg.boundItems);
  if (type === 'party' || type === 'party-leave') { const p = type === 'party' ? msg.party : null, mem = p && Array.isArray(p.members) ? p.members.filter(m => m && m.withParty !== false) : []; st.party = Math.max(1, mem.length); return; }
  if (type === 'character') { const c = msg.character; if (c && c.activePokemonId != null) st.activeId = String(c.activePokemonId); if (c && typeof c.goldenAmuletUntil === 'number') st.amuletUntil = c.goldenAmuletUntil > 1e12 ? c.goldenAmuletUntil : c.goldenAmuletUntil * 1000;
    // lang-81: the speed boosts (walking only): the item, the event, the profession's craft
    if (c) { const ms = v => (typeof v === 'number' ? (v > 1e12 ? v : v * 1000) : (v === null ? 0 : undefined)); st.speedUntil = st.speedUntil || {};
      [['item', 'speedBoostUntil'], ['event', 'eventSpeedBoostUntil'], ['craft', 'craftSpeedUntil']].forEach(([k, f]) => { const v = ms(c[f]); if (v !== undefined) st.speedUntil[k] = v; }); }
    return; }
  if (type === 'ready') {
    const all = findPokemon(msg);
    if (!all.length) return;                                   // no roster in this message: keep what we have
    st.mons = {}; st.readyAt = Date.now();
    const c = msg.character; if (c && c.activePokemonId != null) st.activeId = String(c.activePokemonId);
    const inTeam = p => p && (p.teamSlot !== null && p.teamSlot !== undefined || (st.activeId && String(p.id) === st.activeId));
    const keep = all.length > MAX_POKEMON ? all.filter(inTeam).concat(all.filter(p => !inTeam(p)).slice(0, MAX_POKEMON)) : all;          // (over the cap: the team and the active one first)
    for (const p of keep) if (p && p.id != null && num(p.speciesId) !== undefined) { st.mons[String(p.id)] = take({ id: String(p.id) }, p); if (st.qualityDecimals < 3) st.qualityDecimals = Math.max(st.qualityDecimals, decimalsOf(p.quality)); }
    st.safariSeen = false; Object.keys(st.safari).forEach(k => { if (st.mons[k]) delete st.safari[k]; });          // (in the roster again: it left the Safari meanwhile)
    // the Pokédex of the account (a map of species): how many, and the KINDS of the fields of one entry, for the report (its stars give +2% XP a star on that species)
    if (msg.dex && typeof msg.dex === 'object') {
      const ks = Object.keys(msg.dex); st.dexShape = { entries: ks.length, entry: ks.length ? shapeOf(msg.dex[ks[0]], 0) : null };
      // lang-79: the kills of each species (a Pokédex star every 15,000 of them, +2% XP a star on that species)
      st.dex = {}; ks.slice(0, 2000).forEach(k => { const e = msg.dex[k], kills = e && typeof e === 'object' ? num(e.kills) : undefined; if (/^\d+$/.test(k) && kills !== undefined) st.dex[k] = kills; });
    }
    return;
  }
  if (type === 'pokemon-update' || (type === 'catch-result' && msg.success)) {
    const p = msg.pokemon;
    if (!p || p.id == null) return;
    const id = String(p.id), m = st.mons[id];
    if (!m) Object.keys(depots).forEach(k => { delete depots[k].mons[id]; });          // (taken out of the shared deposit)
    if (st.safari[id]) { delete st.safari[id]; st.safariBack++; }          // (out of the Safari)
    if (m) take(m, p);
    else if (num(p.speciesId) !== undefined && (Object.keys(st.mons).length < MAX_POKEMON || (p.teamSlot !== null && p.teamSlot !== undefined))) st.mons[id] = take({ id: id }, p);
  }
}

// the KINDS of the values of the kill's XP fields (for the Diagnostics report: is a bonus a share, 0.5, or an amount of XP), never the values themselves
function shapeOf(o, depth) {
  if (o === null) return 'null';
  if (typeof o === 'number') return (Number.isInteger(o) ? 'whole' : 'decimal') + '(' + String(Math.abs(Math.trunc(o))).length + ' digits)';
  if (typeof o === 'boolean') return 'bool';
  if (typeof o === 'string') return 'text';
  if (Array.isArray(o)) return 'list(' + o.length + ')';
  if (typeof o === 'object') { if (depth > 1) return 'object'; const r = {}; Object.keys(o).slice(0, 16).forEach(k => { r[k] = shapeOf(o[k], depth + 1); }); return r; }
  return typeof o;
}
// is the next kill message of this account worth opening?
function wantKill(account, now) { const st = state(account), t = now === undefined ? Date.now() : now; if (t - st.killAt < KILL_EVERY_MS) return false; st.killAt = t; return true; }
function kill(account, msg, now) {
  if (!msg || typeof msg !== 'object') return;
  const st = state(account), xp = msg.xp && typeof msg.xp === 'object' ? msg.xp : null, xb = msg.xpBonus && typeof msg.xpBonus === 'object' ? msg.xpBonus : null;
  const pb = xb ? xb.pokemon : undefined;
  const bonus = {};
  if (pb && typeof pb === 'object') Object.keys(pb).slice(0, 20).forEach(k => { if (num(pb[k]) !== undefined) bonus[k] = pb[k]; });
  st.kills++;
  // every kill read counts for its species' Pokédex, and the kill says the game's own Pokédex XP bonus of that species (bestiary: 0.1 = +10%)
  const sid = num(msg.speciesId);
  if (sid !== undefined) { const k = String(sid); if (st.dex[k] !== undefined) st.dex[k]++; if (num(msg.bestiary) !== undefined && msg.bestiary >= 0 && msg.bestiary < 5) st.bestiary[k] = msg.bestiary;
    if (num(msg.gym) !== undefined && msg.gym >= 0 && msg.gym < 5) st.gym[k] = msg.gym; }          // lang-82: the gym badges' XP bonus on that species (gym: 0.16 = +16%)
  st.kill = { at: now === undefined ? Date.now() : now, xp: xp ? num(xp.pokemon) : undefined, bonus: (pb && typeof pb === 'object') ? bonus : null, total: num(pb), typeDay: msg.typeDay === undefined ? undefined : !!msg.typeDay,
    speciesId: num(msg.speciesId), bestiary: num(msg.bestiary), gym: num(msg.gym), huntId: st.session ? st.session.huntId : null };          // (the species killed: a Prey bonus counts only on it)
  if (!st.killShape) st.killShape = { xp: xp ? shapeOf(xp, 0) : null, xpBonus: xb ? shapeOf(xb, 0) : null, typeDay: msg.typeDay === undefined ? null : shapeOf(msg.typeDay, 0), speciesId: msg.speciesId === undefined ? null : shapeOf(msg.speciesId, 0), gym: msg.gym === undefined ? null : shapeOf(msg.gym, 0), bestiary: msg.bestiary === undefined ? null : shapeOf(msg.bestiary, 0) };
}

// lang-81: the fight as it really happens, from EVERY hit and kill message. A hit says who hit whom: "active" (this account's Pokémon), a number (a wild
// Pokémon's slot) or { ally } (another player). Only this account's own hits on a wild it alone fought count. Kept per hunt and active Pokémon:
// its hits a kill, the time between two of its hits, the time from its kill to its next first hit (the walk, as the game plays it), the damage and crits
// of each move, and the HP of each wild species (its damage + the HP left after the first hit on it). The Leveling tool checks its model with these.
const med = a => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y), m = s.length; return m % 2 ? s[(m - 1) / 2] : (s[m / 2 - 1] + s[m / 2]) / 2; };
const push = (a, v) => { a.push(v); if (a.length > SAMPLES) a.shift(); };
function fightOf(st) {
  const hunt = st.session && st.session.huntId, pid = st.activeId; if (!hunt || !pid) return null;
  let f = st.fights.find(x => x.hunt === hunt && x.pokemon === pid);
  if (!f) { const m = st.mons[pid] || {}; f = { hunt: hunt, pokemon: pid, speciesId: m.speciesId, level: m.level, kills: 0, hits: 0, engage: [], interval: [], species: {}, moves: {}, since: Date.now(), last: 0 }; st.fights.unshift(f); if (st.fights.length > FIGHT_KEPT) st.fights.pop(); }
  const m = st.mons[pid]; if (m && m.level) f.level = m.level;
  return f;
}
function fight(account, type, msg, now) {
  if (!msg || typeof msg !== 'object') return;
  const st = state(account), t = now === undefined ? Date.now() : now;
  if (type === 'hit') {
    if (!st.hitShape) st.hitShape = { from: Array.isArray(msg.from) ? 'list' : msg.from === null ? 'null' : typeof msg.from, to: msg.to === null ? 'null' : typeof msg.to, amount: typeof msg.amount, targetHp: typeof msg.targetHp };
    if (typeof msg.to === 'number') {
      const s = st.slots[msg.to] || (st.slots[msg.to] = { own: 0, other: 0, hp: null, first: null });
      if (msg.from !== 'active') { s.other++; return; }
      const f = fightOf(st); if (!f) return;
      if (s.own === 0 && s.other === 0 && typeof msg.amount === 'number' && typeof msg.targetHp === 'number' && msg.targetHp > 0) s.hp = msg.amount + msg.targetHp;          // (its full HP: nobody hit it before; lang-82: not from a one-hit kill, whose damage goes past the HP)
      if (s.own === 0) { s.first = t; if (s.other === 0 && st.lastOwnKill && t - st.lastOwnKill <= ENGAGE_MAX_MS && (!st.lastOwnHit || st.lastOwnHit.t <= st.lastOwnKill)) push(f.engage, t - st.lastOwnKill); }
      else if (st.lastOwnHit && st.lastOwnHit.slot === msg.to) push(f.interval, t - st.lastOwnHit.t);
      s.own++; st.lastOwnHit = { t: t, slot: msg.to };
      const id = typeof msg.moveId === 'string' ? msg.moveId.slice(0, 40) : '?', mv = f.moves[id] || (f.moves[id] = { n: 0, dmg: 0, crit: 0, eff: 0 });
      mv.n++; if (typeof msg.amount === 'number') mv.dmg += msg.amount; if (msg.crit) mv.crit++; if (typeof msg.eff === 'number') mv.eff += msg.eff;
    }
    return;
  }
  if (type === 'kill') {
    const s = st.slots[msg.slot]; delete st.slots[msg.slot];
    if (!s || s.own === 0 || s.other > 0) return;          // (another player's kill, or a shared one: not counted)
    const f = fightOf(st); if (!f) return;
    f.kills++; f.hits += s.own; f.last = t; st.lastOwnKill = t;
    const sid = num(msg.speciesId); if (sid !== undefined) { const sp = f.species[sid] || (f.species[sid] = { kills: 0, hits: 0, hp: [] }); sp.kills++; sp.hits += s.own; if (s.hp !== null) push(sp.hp, s.hp); }
    if (Object.keys(st.slots).length > 200) st.slots = {};          // (slots of wild that were never killed by us: forgotten now and then)
  }
}
function fightsOut(st) {
  return st.fights.map(f => ({ hunt: f.hunt, pokemon: f.pokemon, speciesId: f.speciesId, level: f.level, kills: f.kills, hits: f.hits, since: f.since, last: f.last,
    engageMs: med(f.engage), engageN: f.engage.length, intervalMs: med(f.interval), intervalN: f.interval.length,
    species: Object.keys(f.species).reduce((o, k) => { const x = f.species[k]; o[k] = { kills: x.kills, hits: x.hits, hp: med(x.hp), hpN: x.hp.length }; return o; }, {}),
    moves: Object.keys(f.moves).reduce((o, k) => { const x = f.moves[k]; o[k] = { n: x.n, dmg: x.n ? x.dmg / x.n : 0, crit: x.n ? x.crit / x.n : 0, eff: x.n ? x.eff / x.n : 0 }; return o; }, {}) }));
}

// one account, for the window: its team (by slot) and its active Pokémon, always; then the others, highest level first (then the best quality), at most 300 of them.
// q (the search box): { text: a piece of a nickname, ids: the species whose name matches, keep: the id of the one chosen } narrows the others down. total / others: how many there are in all / that match.
function get(account, q) {
  const st = accounts[account];
  if (!st) return { pokemon: [], activeId: null, readyAt: 0, kill: null, total: 0, others: 0, dex: {}, bestiary: {}, gym: {} };
  const isTeam = m => m.slot !== null && m.slot !== undefined;
  const text = q && typeof q.text === 'string' ? q.text.trim().toLowerCase().slice(0, 40) : '', ids = q && Array.isArray(q.ids) ? new Set(q.ids.slice(0, 2000).map(Number)) : null;
  const match = m => (!text && !ids) || (ids && ids.has(m.speciesId)) || (text && m.nickname && String(m.nickname).toLowerCase().indexOf(text) >= 0);
  const all = Object.keys(st.mons).map(k => st.mons[k]);
  const team = all.filter(isTeam).sort((a, b) => a.slot - b.slot), active = st.activeId && st.mons[st.activeId] && !isTeam(st.mons[st.activeId]) ? [st.mons[st.activeId]] : [];
  const keep = q && q.keep != null ? String(q.keep) : null;          // (the Pokémon chosen in the list stays in it while searching)
  const rest = all.filter(m => !isTeam(m) && String(m.id) !== st.activeId && (match(m) || String(m.id) === keep)).sort((a, b) => ((b.level || 0) - (a.level || 0)) || ((b.quality || 0) - (a.quality || 0)));
  const shown = rest.slice(0, SHOWN), kept = keep && st.mons[keep] && shown.indexOf(st.mons[keep]) < 0 && rest.indexOf(st.mons[keep]) >= 0 ? [st.mons[keep]] : [];
  const list = team.concat(active, shown, kept);
  const activeMon = st.activeId && st.mons[st.activeId] ? Object.assign({}, st.mons[st.activeId]) : null;          // (lang-81: the one hunting, for the measured walk)
  return { pokemon: list.map(m => Object.assign({}, m)), activeId: st.activeId, readyAt: st.readyAt, kill: st.kill ? Object.assign({}, st.kill) : null, total: all.length, others: rest.length,
    dex: Object.assign({}, st.dex), bestiary: Object.assign({}, st.bestiary), gym: Object.assign({}, st.gym), activeMon: activeMon,
    fights: fightsOut(st),          // lang-81: the measured fights (the Leveling tool)
    session: st.session ? { huntId: st.session.huntId, kills: st.session.kills, elapsedMs: st.session.elapsedMs, party: st.session.party, speedTime: Object.assign({}, st.session.speedTime) } : null, speedNow: speedNames(st, Date.now()), party: st.party || 1,
    talents: st.talents ? { at: st.talents.at, points: Object.assign({}, st.talents.points) } : null, prey: st.prey ? { at: st.prey.at, maxSlots: st.prey.maxSlots, slots: st.prey.slots.map(s => Object.assign({}, s)) } : null,
    berry: st.berry ? Object.assign({}, st.berry) : null,
    catchB: st.catchB ? { boost: st.catchB.boost, craft: st.catchB.craft, mastery: st.catchB.mastery, toy: st.catchB.toy ? Object.assign({}, st.catchB.toy) : undefined } : null };          // (lang-85: the catch buffs, for Gold mode's captures) (lang-83: what changes the damage: the talents, the Prey, the attack berry)          // (lang-83: the party now: the best-hunt alert skips an account in a party)
}

// lang-82: the Leveling tool's own numbers for the hunt an account is on and the Pokémon hunting (the window sends them), for the Diagnostics check
function predict(account, p) {
  if (!p || typeof p !== 'object' || !Number.isInteger(account) || account < 1 || account > 4) return;
  const n = v => (typeof v === 'number' && isFinite(v) ? v : null);
  state(account).predict = { at: Date.now(), hunt: typeof p.hunt === 'string' ? p.hunt.slice(0, 60) : null, pokemon: typeof p.pokemon === 'string' ? p.pokemon.slice(0, 40) : null, level: n(p.level),
    killsH: n(p.killsH), hpk: n(p.hpk), xpKill: n(p.xpKill), xph: n(p.xph), sim: !!p.sim, speed: n(p.speed),
    capturesH: n(p.capturesH), ball: typeof p.ball === 'string' ? p.ball.slice(0, 30) : null };          // (lang-85: the tool's captures an hour on that hunt, no catch buffs, with this ball (null: auto-catch off))
}
// lang-82: what the Diagnostics report needs to check the Leveling tool against the game: the session, the Pokémon hunting (as the model sees it),
// the latest kill's XP with every part, and the tool's prediction. Game numbers only (no names).
function checkOf(st) {
  const s = st.session, m = st.activeId ? st.mons[st.activeId] : null, k = st.kill, P = st.predict;
  return { session: s ? { hunt: s.huntId, minutes: s.elapsedMs ? Math.round(s.elapsedMs / 6000) / 10 : null, kills: s.kills === undefined ? null : s.kills, party: s.party || 1,
      killsH: s.kills && s.elapsedMs ? Math.round(s.kills / s.elapsedMs * 3.6e6) : null,
      captures: s.captures === undefined ? null : s.captures, capturesH: s.captures !== undefined && s.elapsedMs ? Math.round(s.captures / s.elapsedMs * 3.6e7) / 10 : null,          // (lang-85)
      speed: Object.keys(s.speedTime || {}).map(key => (key || 'none') + ' ' + Math.round(s.speedTime[key] / 6000) / 10 + ' min') } : null,
    pokemon: m ? { id: m.id, speciesId: m.speciesId, level: m.level, quality: m.quality, growth: m.growth || null, shiny: !!m.shiny, tms: m.tms || [] } : null,
    kill: k ? { xp: k.xp, bonus: k.bonus, typeDay: k.typeDay, bestiary: k.bestiary, gym: k.gym, speciesId: k.speciesId, hunt: k.huntId || null, ageSec: Math.round((Date.now() - k.at) / 1000) } : null,
    predict: P && m && P.pokemon === String(m.id) ? Object.assign({ ageSec: Math.round((Date.now() - P.at) / 1000) }, P) : null };
}
// lang-83: the damage buffs as read (for the Diagnostics check): the talents (types with points), the Prey slots (kind, stars, time left, auto-renew), the attack berry
function buffsOf(st, now) {
  const t = now === undefined ? Date.now() : now, left = u => (typeof u === 'number' ? Math.round((u - t) / 1000) : null), T = st.talents, PR = st.prey, B = st.berry;
  return { talents: T ? { saved: !!T.saved, ageSec: Math.round((t - T.at) / 1000), types: Object.keys(T.points).length, sent: T.sent, keyKind: T.keyKind, points: Object.keys(T.points).filter(k => T.points[k] > 0).sort((a, b) => T.points[b] - T.points[a]).map(k => k + ' ' + T.points[k]) } : null,
    prey: PR ? { messages: st.preyN || 0, cards: st.preyCards === undefined ? null : st.preyCards, ageSec: Math.round((t - PR.at) / 1000), maxSlots: PR.maxSlots, slots: PR.slots.map(s => ({ speciesId: s.speciesId, bonus: s.bonus, stars: s.stars, leftSec: left(s.until), autoRenew: s.autoRenew })) } : null,
    berry: B === undefined ? undefined : B ? { onHunting: !!(st.activeId && B.pokemonId === st.activeId), itemId: B.itemId, bonus: B.bonus, leftSec: left(B.until) } : null,
    catch: catchBuffsOf(st, t, left) };
}
// lang-85: the catch buffs as read: undefined = not known yet (no character message with that field), null = off / none; the Prey slots whose bonus is catch
function catchBuffsOf(st, t, left) {
  const C = st.catchB || {}, at = v => (v === undefined ? undefined : v === null ? null : left(v));
  return { boost: at(C.boost), craft: at(C.craft), mastery: C.mastery, toy: C.toy ? Object.assign({}, C.toy) : undefined,
    prey: st.prey ? st.prey.slots.filter(s => s.bonus === 'catch').map(s => ({ speciesId: s.speciesId, stars: s.stars, leftSec: left(s.until) })) : null };
}
function info() {
  return Object.keys(accounts).map(n => { const st = accounts[n], list = Object.keys(st.mons).map(k => st.mons[k]);
    return { n: Number(n), pokemon: list.length, team: list.filter(m => m.slot !== null && m.slot !== undefined).length, withGrowth: list.filter(m => m.growth).length, withQuality: list.filter(m => m.quality !== undefined).length,
      withTms: list.filter(m => m.tms && m.tms.length).length, active: !!(st.activeId && st.mons[st.activeId]), readyAgeSec: st.readyAt ? Math.round((Date.now() - st.readyAt) / 1000) : null,
      killsRead: st.kills, killShape: st.killShape, dexShape: st.dexShape, coins: coinsCheck(st.session, st.amuletUntil > Date.now() ? 0.2 : 0),
      // lang-81, the Leveling tool: the measured fights (counts only)
      fights: st.fights.slice(0, 3).map(f => ({ hunt: f.hunt, kills: f.kills, hitsPerKill: f.kills ? Math.round(f.hits / f.kills * 100) / 100 : null, engageMs: med(f.engage), intervalMs: med(f.interval),
        species: Object.keys(f.species).length, hpKnown: Object.keys(f.species).filter(k => f.species[k].hp.length).length, moves: Object.keys(f.moves).map(k => k + ' ' + Math.round(f.moves[k].n / Math.max(1, f.hits) * 100) + '%').slice(0, 6),
        // lang-82: each move's average damage, crit share and type multiplier, and each wild species' HP (median), for the check of the damage model
        damage: Object.keys(f.moves).slice(0, 10).map(k => { const x = f.moves[k]; return k + ' ' + Math.round(x.dmg / Math.max(1, x.n)) + ' (' + x.n + ' hits, crit ' + Math.round(x.crit / Math.max(1, x.n) * 100) + '%, ×' + (Math.round(x.eff / Math.max(1, x.n) * 100) / 100) + ')'; }),
        hp: Object.keys(f.species).slice(0, 6).map(k => k + ': ' + (f.species[k].hp.length ? Math.round(med(f.species[k].hp)) + ' HP (' + f.species[k].hp.length + ')' : '?')) })),
      hitShape: st.hitShape, check: checkOf(st), buffs: buffsOf(st), breeding: breedInfo(st, list) };          // (lang-86: breeding)
  });
}

// lang-79: are the coins a kill of the current hunt (the session's coins / its own kills) inside the game's range for that hunt (hunt-data.js coinR)? Words only, no amounts.
let coinRanges = null;
function coinRangeOf(huntId) {
  if (coinRanges === null) { coinRanges = {}; try { const t = require('fs').readFileSync(require('path').join(__dirname, 'hunt-data.js'), 'utf8').replace(/^\s*window\.HUNT_DATA\s*=\s*/, '').replace(/;\s*$/, ''); (JSON.parse(t).hunts || []).forEach(h => { if (Array.isArray(h.coinR)) coinRanges[h.id] = h.coinR; }); } catch (e) {} }
  return coinRanges[huntId] || null;
}
function coinsCheck(s, amulet) {
  const k = 1 + (amulet || 0), am = amulet ? ' (Golden Amulet on: +' + Math.round(amulet * 100) + '%)' : '', party = s && s.party > 1 ? ' (in a party of ' + s.party + ': the tool counts solo play)' : '';
  if (!s || !s.huntId) return null;
  const r = coinRangeOf(s.huntId), own = s.kills !== undefined ? s.kills / (s.party || 1) : undefined;
  if (!r) return { hunt: s.huntId, state: 'hunt not in the data' };
  if (s.gold === undefined) return { hunt: s.huntId, state: 'the session sends no coins' };
  if (!(own >= 20)) return { hunt: s.huntId, state: 'not yet (fewer than 20 kills)' };
  const per = s.gold / own;
  if (r[1] === 0) return { hunt: s.huntId, state: per === 0 ? 'none, as the game data says (no coins in this region)' : 'coins, but the game data says none here' };
  return { hunt: s.huntId, state: (per < r[0] * k * 0.95 ? 'BELOW the game\u2019s range' : per > r[1] * k * 1.05 ? 'ABOVE the game\u2019s range' : 'inside the game\u2019s range') + am + party };
}

let started = false;
function init() {
  if (started || !electron || !electron.ipcMain || !electron.ipcMain.handle) return;
  started = true;
  let S = null; try { S = require('./settings'); } catch (e) { S = null; }
  const ours = e => !!(S && S.fromOurWindow && S.fromOurWindow(e));          // only the app's own window, never a game panel
  electron.ipcMain.handle('roster:get', (e, n, q) => { n = Number(n); return (ours(e) && Number.isInteger(n) && n >= 1 && n <= 4) ? get(n, q && typeof q === 'object' ? q : null) : null; });
  electron.ipcMain.handle('roster:species', (e, sid) => (ours(e) ? species(sid) : null));          // lang-86: the Breeding planner
  electron.ipcMain.handle('roster:speciesList', e => (ours(e) ? speciesList() : null));
  electron.ipcMain.handle('roster:predict', (e, n, p) => { if (ours(e)) predict(Number(n), p); return null; });          // lang-82: the Leveling tool's numbers, for Diagnostics
}

module.exports = { init, handle, kill, wantKill, get, info, breedStart, species, speciesList, whereIs, eggsNow, depotInfo, DEPOT, breeds, onBreed: f => { breedCall = f; }, fight, predict, findPokemon, coinsCheck, buffsOf, KILL_EVERY_MS, SHOWN, _setCoinRanges: m => { coinRanges = m; }, _state: accounts, _reset: () => { Object.keys(accounts).forEach(k => delete accounts[k]); Object.keys(depots).forEach(k => delete depots[k]); }, _talentFile: talentFile, _forgetSaved: () => { savedT = null; } };
