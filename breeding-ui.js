// breeding-ui.js: the Breeding screen of the dashboard (the "Breeding" button beside Overview's gear). It only draws: the projects, the plan and the history live in the
// main process (breeding-planner.js), asked through the window ('breed-ask'). Nothing is asked of the game and no button of the game is pressed.
// Uses the dashboard's own helpers: t, esc, accounts, accName, COLORS, monPic, qCss, ivCss, star, eggState, eggInfo, eggTile, dur.
(function () {
  'use strict';
  const $ = id => document.getElementById(id), view = $('view-breed');
  const ui = { open: false, list: null, v: null, pick: null, picks: null, find: '', all: false, hist: 0, del: null, timer: null, seq: 0, none: false, opts: null, short: (() => { try { return localStorage.getItem('4h.incList') === '1'; } catch (e) { return false; } })() };          // (opts: the id of the project whose options are open; short: the incubators as a list, kept on this PC)

  function ask(what, arg) {
    return new Promise(res => {
      const id = 'br' + Math.random().toString(36).slice(2); let tm = null;
      const on = e => { const m = e.data; if (!m || m.type !== 'breed-data' || m.id !== id) return; window.removeEventListener('message', on); clearTimeout(tm); if (m.none) ui.none = true; res(m.data); };
      window.addEventListener('message', on); tm = setTimeout(() => { window.removeEventListener('message', on); res(null); }, 15000);
      try { window.parent.postMessage({ type: 'breed-ask', id: id, what: what, arg: arg }, '*'); } catch (e) { res(null); }
    });
  }

  // ---------- small pieces ----------
  // a quality: 2 decimals, cut and never rounded, like the game (2026-12-24); qT: in the colour of its tier
  const q2 = q => (Math.floor(q / 10 + 1e-6) / 100).toFixed(2), qT = q => '<span class="nw" style="' + qCss(Number(q2(q))) + '">' + q2(q) + '</span>', n0 = x => (x >= 1e6 ? I18N.num(x / 1e6, 1) + 'M' : I18N.int(x));
  const ivT = v => '<b class="nw" style="' + ivCss(v) + '">IV ' + v + '</b>';
  const DEPOT = 9;          // the shared deposit (Dep\u00f3sito fam\u00edlia), as the "account" of what is in it (roster.js)
  const dot = n => n >= DEPOT ? '<span class="dot dep"></span>' : !n ? '<span class="dot made"></span>' : '<span class="dot" style="background:' + COLORS[(n - 1) % COLORS.length] + '"></span>';
  const who = n => n >= DEPOT ? t('Family deposit') : !n ? t('created') : (accounts[n - 1] ? accName(accounts[n - 1]) : esc(t('Account {n}', { n: n })));
  const dotN = n => '<span class="dotn" title="' + who(n).replace(/"/g, '&quot;') + '">' + dot(n) + '</span>';          // a dot with no name beside it: the account's name when the mouse is over it
  const opt = o => ({ N: () => t('Normal'), D: () => t('Doubled'), NA: () => t('Normal') + ' + Adupoke', DA: () => t('Doubled') + ' + Adupoke' }[o] || (() => '?'))();
  const POTION = { strength: () => t('Strength Potion'), quality: () => t('Quality Potion') }, POTION_TIP = { strength: () => t('10% chance of +1 IV'), quality: () => t('10% chance of +0.10 quality') };
  const potionT = x => ' + <span class="nw" title="' + esc(POTION_TIP[x.id]()) + '">' + POTION[x.id]() + (x.from ? ' <span class="brw">(' + t('in {name}', { name: who(x.from) }) + ')</span>' : '') + '</span>';
  // a stone's whole name: the game's own in Portuguese ("Pedra de Metal"), from its id in English ("Metal Stone"); stone: the short one, for a row with three of them ("Metal")
  const stoneFull = id => { const s = I18N.getLang() !== 'en' && ui.v && ui.v.stones && ui.v.stones[id]; return s || id.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' '); };
  const stone = id => stoneFull(id).replace(/^Pedra (d[aeo]s? )?/, '').replace(/ Stone$/, '');
  const TYPE = () => ({ NORMAL: t('Normal'), FIRE: t('Fire'), WATER: t('Water'), ELECTRIC: t('Electric'), GRASS: t('Grass'), ICE: t('Ice'), FIGHTING: t('Fighting'), POISON: t('Poison'), GROUND: t('Ground'), FLYING: t('Flying'), PSYCHIC: t('Psychic'), BUG: t('Bug'), ROCK: t('Rock'), GHOST: t('Ghost'), DRAGON: t('Dragon'), DARK: t('Dark'), STEEL: t('Steel'), FAIRY: t('Fairy') });
  // the types of the main line (the Leveling tool's icons), each with the stone it needs under it
  const types = v => { const T = TYPE(), L = (v.types || []).filter(x => T[x.type]); return L.length ? '<div class="brty">' + L.map(x => '<div><img src="type-icons/' + x.type.toLowerCase() + '.png" alt="' + esc(T[x.type]) + '" title="' + esc(T[x.type]) + '"><small>' + (x.stone ? esc(stoneFull(x.stone)) : '') + '</small></div>').join('') + '</div>' : ''; };
  const goldT = g => '$' + (g >= 1e9 ? I18N.num(g / 1e9, 1) + 'B' : I18N.num(g / 1e6, g < 1e7 && g % 1e6 ? 1 : 0) + 'M');
  const rangeT = r => '<span class="nw">' + qT(r[0]) + '\u2013' + qT(r[1]) + '</span>';          // an egg: its projection, as on the tiles of Incubators
  const stuff = c => Object.keys(c.stones).filter(k => c.stones[k]).map(k => n0(c.stones[k]) + ' ' + esc(stone(k))).concat(c.adupokes ? [n0(c.adupokes) + ' Adupoke'] : []).join(' \u00b7 ');
  // estimates: rounded, so that they do not look surer than they are
  const pct = p => (p >= 0.995 ? '100%' : p > 0.95 ? '&gt;95%' : p === 0 ? '0%' : p < 0.05 ? '&lt;5%' : '~' + Math.round(p * 20) * 5 + '%');
  const nT = n => (n >= 20 ? '~' : '') + n0(n), daysT = d => (d < 1 ? Math.round(d * 24) + ' h' : d >= 10 ? '~' + n0(Math.round(d)) : I18N.num(d, 1));
  const btn = (on, act, text, tip) => '<button type="button" class="brb' + (on ? ' on' : '') + '" data-br="' + act + '"' + (tip ? ' title="' + esc(tip) + '"' : '') + ' aria-pressed="' + !!on + '">' + text + '</button>';
  const title = (text, right, beside) => '<div class="brt"><span>' + text + '</span>' + (beside ? '<span class="brd">' + beside + '</span>' : '') + '<span class="grow"></span>' + (right ? '<span class="brd">' + right + '</span>' : '') + '</div>';

  // the highest goal with a good chance with the food there is now (the table's own numbers: nothing else is worked out)
  const best = v => { const r = v.recommended, on = !!r && v.project.tq === r, tip = r ? t('The highest goal with a chance of 80% or more with the food you have now: {q}', { q: q2(r) }) : v.busy ? t('Working it out\u2026') : t('No goal reaches a chance of 80% with the food you have now.');
    return '<button type="button" class="brb' + (on ? ' on' : '') + '" data-br="best"' + (r ? '' : ' disabled') + ' title="' + esc(tip) + '" aria-pressed="' + on + '">' + t('Best for my food') + '</button>'; };

  // the evolution stages whose Pok\u00e9mon are food: one or more, with how many there are of each
  const foodRow = (L, act) => '<span class="brd">' + t('Food') + '</span> <span class="brfo">' + L.map(f => btn(f.on, act + f.sid, esc(f.name) + ' (' + n0(f.n) + ')', t('Use the Pok\u00e9mon of this stage as food: one or more can be on'))).join(' ') + '</span>';

  const named = n => '<span class="brat">' + dot(n) + who(n) + '</span> ';
  // the eggs of a project that are ready to hatch (owner, 2026-12-29): of its species, normal or shiny like its main line, on its accounts. Two projects of one species and kind share them: such an egg can serve either
  const readyEggs = p => accounts.filter(a => !p.acc || a.idx + 1 === p.acc).flatMap(a => (Array.isArray(a.eggs) ? a.eggs : []).filter(e => p.kin.includes(Number(e.speciesId)) && (e.shiny === true) === !!p.shiny).map(e => Object.assign({ n: a.idx + 1 }, eggState(e)))).filter(x => !x.gone && x.left !== null && x.left <= 0);
  const eggAccs = R => [...new Set(R.map(x => x.n))];
  function eggMark(p) { const R = readyEggs(p); return R.length ? '<div class="bregg" title="' + eggAccs(R).map(who).join(', ').replace(/"/g, '&quot;') + '">' + (R.length === 1 ? t('Egg ready') : t('{n} eggs ready', { n: R.length })) + '</div>' : ''; }
  // ---------- the cards ----------
  function projects() {
    const L = (ui.list && ui.list.projects) || [];
    return '<div class="card brp">' + title(t('Projects'), '') + L.map(p => '<div class="brj' + (ui.list.cur === p.id && !ui.pick ? ' on' : '') + '" data-br="open:' + esc(p.id) + '" role="button" tabindex="0">' + monPic(p.msid || p.sid, p.shiny, p.name) + '<div class="nm"><div class="n1"><b>' + esc(p.name) + (p.shiny ? ' ' + star : '') + '</b>' + (p.iv ? ivT(p.iv) : '') + '</div><small>' +
      (p.q === null ? '?' : qT(p.q)) + ' \u2192 ' + qT(p.tq) + '</small>' + eggMark(p) + '</div>' +
      (ui.del === p.id ? '<button type="button" class="brb del" data-br="delyes:' + esc(p.id) + '">' + t('Delete?') + '</button>' : '<button type="button" class="brx" data-br="del:' + esc(p.id) + '" title="' + t('Delete this project') + '" aria-label="' + t('Delete this project') + '">\u00d7</button>') + '</div>').join('') +
      '<button type="button" class="brb new' + (ui.pick ? ' on' : '') + '" data-br="new">+ ' + t('New project') + '</button></div>';
  }
  const left = until => (until && until > Date.now() ? until - Date.now() : 0);          // (of a training in the Safari; 0: it ended, or its end is not known)
  // the options of the project in one line (owner, 2026-12-29): closed at first (open for a project just made: that is when they are chosen), "Edit" opens the buttons under it. In gold what is not the normal choice; "locked" and "level 100+" are said only when they are on
  const MIN_FOOD = 1500;          // (the minimum of a new project: breeding-planner.js)
  function optsLine(v, mine) {
    const p = v.project, open = ui.opts === p.id, L = [], add = (x, own, wraps) => L.push('<span class="' + (wraps ? '' : 'nw') + (own ? ' own' : '') + '">' + x + '</span>');
    if (v.foods) add(t('food: {list}', { list: v.foods.filter(f => f.on).map(f => esc(f.name)).join(' + ') }), false, true);
    add(p.all ? t('all accounts') : mine ? t('only {name}', { name: mine }) : t('one account'), !p.all, true);
    add(p.limit ? t('food + mochila') : t('food only'), p.limit);
    add(p.avoid ? t('avoid leftovers') : t('allow leftovers'), !p.avoid);
    if (p.locked) add(t('use locked'), true);
    if (p.trained) add(t('use level 100+'), true);
    add(p.min ? t('min {q}', { q: qT(p.min) }) : t('no minimum'), p.min !== MIN_FOOD);
    return '<div class="brfold"><span class="brd">' + t('Options') + '</span><div class="sum">' + L.join(' <i>\u00b7</i> ') + '</div><button type="button" class="brb" data-br="fold" title="' + t('Show or hide the options of this project') + '" aria-expanded="' + open + '">' + (open ? t('Close') + ' \u25b4' : t('Edit') + ' \u25be') + '</button></div>';
  }
  // the chance of the goal, beside it (owner, 2026-12-29): the number, the colour and the rule of the box "Chance of"; faded when it is from before something changed, nothing while it is not known
  const chanceT = v => (!v.outlook && !v.busy ? '' : ' <span class="brcg' + (old(v) ? ' was' : '') + '"' + (old(v) ? ' title="' + t('From the last calculation') + '"' : '') + '>' + t('{p} chance', { p: v.outlook ? '<b style="color:' + chanceCol(v.outlook.p) + '">' + pct(v.outlook.p) + '</b>' : '\u2026' }) + '</span>');
  // under the goal, while its chance is below 80%: how many more foods to catch (owner, 2027-01-01). From the last calculation, like the chance: faded when something changed since
  function moreRow(v) {
    const m = v.more; if (!m || v.busy) return ''; const n = '<b>' + (m.n === 1 ? t('1 more food') : t('~{n} more foods', { n: n0(m.n) })) + '</b>';
    return '<span></span><div class="brmr' + (old(v) ? ' was' : '') + '">' + (m.far ? '<span class="brw">' + t('Not even {n} more foods would give 80%. A lower goal is closer.', { n: n0(m.n) }) + '</span>'
      : '<span title="' + t('An estimate: what you catch is luck, the same in every hunt.') + (m.share > 0.95 ? '' : ' ' + t('About {s} in 100 catches are good enough here.', { s: m.share >= 0.1 ? Math.round(m.share * 100) : I18N.num(m.share * 100, 1) })) + '">' + (m.min ? t('For 80%: catch {n} of {q} or better', { n, q: qT(m.min) }) : t('For 80%: catch {n}', { n })) + ' <span class="brd">' + t('(~{n} catches)', { n: n0(m.catches) }) + '</span></span>') + '</div>';
  }
  // above that: a lower minimum food quality with a clearly better chance, never below 1.50 (owner, 2027-01-01). The button only changes the option: the plan waits for Calculate, as always
  function lowerRow(v) {
    const m = v.lower; if (!m || v.busy) return '';
    return '<span></span><div class="brlo' + (old(v) ? ' was' : '') + '"><span>' + t('With a minimum of {q}: {p} chance.', { q: '<b>' + qT(m.min) + '</b>', p: '<b style="color:' + chanceCol(m.p) + '">' + pct(m.p) + '</b>' }) + '</span> ' + btn(false, 'set:min:' + m.min, t('Use {q}', { q: q2(m.min) }), t('Changes the minimum food quality of this project. Then press Calculate.')) + '</div>';
  }
  function head(v) {
    const p = v.project, m = v.main, mine = m ? who(m.account) : '';
    return '<div class="card">' + '<div class="brh">' + monPic(p.msid || p.sid, m && m.shiny, v.name) + '<div><b class="big">' + esc(v.name) + (m && m.shiny ? ' ' + star : '') + '</b>' +
      (m ? '<div><span class="brd">' + t('Main line') + '</span> <b>' + (m.egg ? rangeT([m.egg.lo, m.egg.hi]) : qT(m.q)) + '</b> \u00b7 ' + ivT(m.iv) + ' \u00b7 ' + dot(m.account) + ' ' + mine + '</div>' + (m.egg ? '<div class="brw">' + t('In an egg now: the plan uses the average of its projection.') + '</div>' : m.safari ? '<div class="brd">' + (left(m.safari.until) ? t('in Safari, ends in {time}', { time: dur(left(m.safari.until)) }) : t('in Safari')) + '</div>' : '') : '') + '</div><span class="grow"></span>' + (m && m.made ? btn(false, 'edit', t('Edit'), t('Type its new IV or quality')) : '') + btn(false, 'change', t('Change'), t('Choose another main line')) + types(v) + '</div>' +
      '<div class="bro"><span class="brd">' + t('Goal') + '</span><div class="nw brgl">' + best(v) + ' <input type="number" data-bri="tq" min="1" max="5" step="0.05" value="' + q2(p.tq) + '" style="' + qCss(p.tq / 1000) + '" title="' + t('Quality wanted') + '" aria-label="' + t('Quality wanted') + '">' + chanceT(v) + '</div>' +
      lowerRow(v) + moreRow(v) + optsLine(v, mine) + (ui.opts !== p.id ? '' : '<span class="brd">' + t('Leftovers') + '</span><div>' + btn(p.avoid, 'set:avoid:1', t('Avoid'), t('Prefer plans that do not leave a bred Pok\u00e9mon unused')) + ' ' + btn(!p.avoid, 'set:avoid:0', t('Allow')) + '</div>' +
      '<span class="brd">' + t('Food from') + '</span><div>' + btn(p.all, 'set:all:1', t('All accounts')) + (p.made ? '' : ' ' + btn(!p.all, 'set:all:0', mine ? t('Only {name}', { name: mine }) : t('One account'))) + '</div>' +
      '<span class="brd">' + t('Limit by') + '</span><div>' + btn(!p.limit, 'set:limit:0', t('Food only'), t('Only your Pok\u00e9mon limit the plan: what is missing of the rest is shown to buy')) + ' ' + btn(p.limit, 'set:limit:1', t('Food + mochila'), t('The plan never uses more Adupokes or stones than the accounts have')) + '</div>' +
      '<span class="brd">' + t('Locked') + '</span><div>' + btn(!p.locked, 'set:locked:0', t('Don\u2019t use')) + ' ' + btn(p.locked, 'set:locked:1', t('Use'), t('Locked Pok\u00e9mon count as food too: the plan says which one to unlock')) + '</div>' +
      '<span class="brd">' + t('Level 100+') + '</span><div>' + btn(!p.trained, 'set:trained:0', t('Don\u2019t use')) + ' ' + btn(p.trained, 'set:trained:1', t('Use'), t('Pok\u00e9mon of level 100 and up count as food too')) + '</div>' +
      (v.foods ? '<div class="brmin">' + foodRow(v.foods, 'food:') + '</div>' : '') +
      '<div class="brmin"><span class="brd">' + t('Minimum food quality') + '</span> <input type="number" data-bri="min" min="0" max="5" step="0.05" value="' + (p.min ? q2(p.min) : '') + '"' + (p.min ? ' style="' + qCss(p.min / 1000) + '"' : '') + ' placeholder="\u2014" title="' + t('Food below this quality is ignored. Empty: every food counts.') + '" aria-label="' + t('Minimum food quality') + '">' + (p.min && v.low ? '<span class="brd">' + t('{n} below {q} left out', { n: n0(v.low), q: qT(p.min) }) + '</span>' : '') + '</div>') + '</div></div>';
  }
  const nm = n => qT(n.q) + (n.twin ? ' ' + ivT(n.iv) : '');          // (two of the same quality in one step: the IV tells them apart)
  const need = n => ({ 'to-breeding-box': () => (n.team ? t('Move {q} from the team to the breeding box', { q: nm(n) }) : t('Move {q} to the breeding box', { q: nm(n) })),
    safari: () => (left(n.until) ? t('Take {q} out of Safari (ends in {time})', { q: nm(n), time: dur(left(n.until)) }) : t('Take {q} out of Safari', { q: nm(n) })), unlock: () => t('Unlock {q}', { q: nm(n) }), 'not-active': () => t('{q} is the active one: change it', { q: nm(n) }), 'leave-team': () => t('Take {q} out of the team', { q: nm(n) }),
    evolve: () => t('Evolve {q} to {name} first: both parents must be the same species', { q: nm(n), name: esc(n.name || '') }),
    depot: () => t('Take {q} out of the family deposit in {name}', { q: nm(n), name: who(n.to) }),
    trade: () => t('Move {q} from {from} to {name}', { q: nm(n), from: who(n.from), name: who(n.to) }), 'level-lost': () => t('{q} is level {n}', { q: nm(n), n: n.level }) }[n.what] || (() => ''))();
  // one step: only the next thing to do, then "ready", then "started" (the planner follows the two Pok\u00e9mon live). With more than one account, the name of the one to do it on comes first (owner, 2026-12-29); a trade, the deposit and what is missing say theirs already
  function needs(s) {
    if (s.state === 'done') return '<span class="brk">\u2713 ' + t('Breeding started') + '</span>';
    const gone = (s.gone || []).map(qn => qT(qn.q)).join(' + ');
    if (s.state === 'lost') return '<span class="brw">' + t('{q} was used in another breeding: calculate again', { q: gone }) + '</span>';
    if (s.state === 'missing') return '<span class="brw">' + t('{q} is on no account now. If it was sold or released, calculate again.', { q: gone }) + (ui.v && ui.v.depot && ui.v.depot.age !== undefined && !ui.v.depot.blocked ? ' ' + t('If it is in the family deposit, open it in the game.') : '') + '</span>';
    s.needs.forEach(n => { n.twin = s.a.q === s.b.q; });
    const v = ui.v, many = !!v && v.project.all && !!v.mochila && v.mochila.accounts.length > 1, at = n => (many && n > 0 && n < DEPOT ? n : 0), of = n => (n.what === 'trade' || n.what === 'depot' ? 0 : at(Number(String(n.id).split(':')[0])));
    const box = s.needs.filter(n => n.what === 'to-breeding-box'), dep2 = s.needs.filter(n => n.what === 'depot'), both = dep2.length === 2 && dep2[0].to === dep2[1].to, L = both ? [[0, t('Take both out of the family deposit in {name}', { name: who(dep2[0].to) })]] : [];
    s.needs.filter(n => n.what !== 'to-breeding-box' && !(both && n.what === 'depot')).forEach(n => L.push([of(n), need(n)])); if (box.length === 2 && !box.some(n => n.team)) L.push([of(box[0]), t('Move both to the breeding box')]); else box.forEach(n => L.push([of(n), need(n)]));
    if (s.lack) { const items = f => s.lack.items.map(x => [f(x), x.id]).filter(x => x[0] > 0).map(x => n0(x[0]) + ' ' + (x[1] === 'adupoke' ? 'Adupoke' : esc(stone(x[1])))).join(', '), dep = items(x => x.depot || 0), miss = items(x => x.n - (x.depot || 0));
      if (dep) L.push([0, t('Take from the family deposit in {name}: {list}', { name: who(s.lack.account), list: dep })]); if (miss) L.push([0, t('Missing in {name}: {list}', { name: who(s.lack.account), list: miss })]); }
    if (L.length) return '<span class="brw">' + L.map(([n, x], i) => (i ? ' \u00b7 ' : '') + (n && (!i || n !== L[i - 1][0]) ? named(n) : '') + x).join('') + '</span>';
    const here = at(s.to || s.a.account); return (here ? named(here) : '') + (s.ready ? '<span class="brk">\u2713 ' + t('Ready: start the breeding') + '</span>' : '<span class="brk">\u2713 ' + t('both in the breeding box') + '</span>');
  }
  const WHY = { reached: () => t('The goal is reached. Choose a higher one to go on.'), 'no-food': () => t('No food for this main line. Catch more of this species, or change the options above.'), 'no-stones': () => t('Not enough stones for one breeding. Choose \u201cFood only\u201d to plan anyway.'),
    'out-of-reach': () => t('This goal is out of reach with the Pok\u00e9mon you have.'), 'no-pair': () => t('No two Pok\u00e9mon are close enough in quality to breed (0.20 at most).') };
  // a step that may waste a good food (s.note, owner 2026-12-29). When the main line hatched after the plan it stands in place of the to-do: the thing to do then is Calculate
  const instead = s => !!s.note && s.note.kind === 'hatched';
  function noteT(v, s) {
    const n = s.note, at = v.main && v.main.egg && v.main.egg.readyAt; if (!n || (n.kind === 'egg' && !at)) return ''; const q = qT(n.q), pc = Math.round(n.chance * 100);
    return '<div class="note">' + (n.kind === 'hatched' ? t('The main line hatched at {main} and can eat this {q} now. Press Calculate before breeding these two.', { main: qT(n.main), q }) : n.kind === 'now' ? t('The main line can already eat this {q}.', { q }) :
      left(at) ? t('When the main line\u2019s egg hatches ({time}), {q} may be enough as it is: {n}% chance. Not in a hurry? Wait for it.', { time: dur(left(at)), q, n: pc }) : t('The main line\u2019s egg is ready. Hatch it first: {q} may be enough as it is ({n}% chance).', { q, n: pc })) + '</div>';
  }
  // why a new calculation is worth it (v.changed), as said beside the button
  const CHANGED = { options: () => t('The goal or an option changed: calculate again.'), lost: () => t('A step cannot be done any more: calculate again.'), hatched: () => t('An egg hatched since this plan: calculate again.'), free: () => t('An incubator is free: calculate the next steps.'),
    food: () => t('Your food changed since this plan: calculate again.'), items: () => t('Your items changed since this plan: calculate again.') };
  // the eggs of the accounts of this project: is one ready, and when does the next one end
  function eggsOf(v) {
    const L = accounts.filter(a => v.project.all || (v.main && a.idx + 1 === v.main.account)).flatMap(a => (Array.isArray(a.eggs) ? a.eggs : []).map(eggState)).filter(x => !x.gone && x.left !== null);
    return { ready: L.some(x => x.left <= 0), next: L.length ? Math.min.apply(null, L.map(x => x.left)) : null };
  }
  const isOpen = s => s.state === 'open' || s.state === 'missing';
  function now(v) {
    const S = v.steps; let h = '', lit = !!v.changed;
    if (!S) h = '<div class="brd">' + (v.failed && !v.busy ? t('The plan could not be worked out.') : t('Working the plan out\u2026') + ' ' + Math.round((v.share || 0) * 100) + '%') + '</div>';
    else {
      const open = S.filter(isOpen).length, E = eggsOf(v), line = (x, c) => '<div class="' + (c || 'brd') + ' ln">' + x + '</div>', deep = v.changed === 'options' || v.changed === 'lost';
      h = S.map((s, i) => '<div class="brs ' + s.state + '"><span class="no">' + (s.state === 'done' ? '\u2713' : i + 1) + '</span><div class="pr">' + dotN(s.a.account) + ' <b>' + qT(s.a.q) + '</b> ' + ivT(s.a.iv) + '<span class="plus">+</span>' + dotN(s.b.account) + ' <b>' + qT(s.b.q) + '</b> ' + ivT(s.b.iv) + '</div><div class="r"><b>' + t('{lo} to {hi}', { lo: qT(s.lo), hi: qT(s.hi) }) + '</b> <small>' + t('avg {q}', { q: qT(s.avg) }) + ' \u00b7 IV ' + s.iv + '</small></div>' +
        '<div class="co"><span class="op">' + opt(s.o) + (s.potions || []).map(potionT).join('') + '</span></div><div class="r nd">' + (instead(s) ? '' : needs(s)) + '</div>' + noteT(v, s) + '</div>').join('');
      // an egg of this project is ready while there are steps to do: said on top, it is the first thing to do (owner, 2026-12-29). The Calculate button turns gold after it hatched, as before
      const mine = open ? ((ui.list && ui.list.projects) || []).find(p => p.id === v.project.id) : null, R = mine ? readyEggs(mine) : [], on = eggAccs(R).map(n => named(n).trim()).join(', ');
      if (R.length) h = '<div class="brrd">' + (R.length === 1 ? t('An egg is ready in {name}: hatch it, then press Calculate.', { name: on }) : t('{n} eggs are ready in {names}: hatch them, then press Calculate.', { n: R.length, names: on })) + '</div>' + h;
      if (v.failed && !v.busy) h += line(t('The plan could not be worked out.'), 'brw');
      if (v.busy) { /* the button shows how far it is */ }
      else if (!open && v.reached) { h += line(WHY.reached()); lit = false; }
      else if (!v.free && !deep && (v.later || (!S.length && v.waiting))) {          // (every incubator busy: nothing to do until an egg hatches)
        h += line((v.incubators === 1 ? t('The incubator is busy.') : t('All incubators are busy.')) + (E.ready ? ' ' + t('Hatch the ready egg, then press Calculate.') : E.next === null ? '' : ' ' + t('Next egg ready in {time}: press Calculate after it hatches.', { time: dur(E.next) })), E.ready ? 'gold' : ''); lit = false; }
      else if (!open && S.length && !deep && E.ready) { h += line(t('All steps are done. Hatch the ready egg first, then calculate.'), 'gold'); lit = false; }
      else if (!open && S.length && !deep && !v.free) { h += line(t('All steps are done.') + (E.next === null ? '' : ' ' + t('Next egg ready in {time}.', { time: dur(E.next) }))); lit = false; }
      else {
        const under = !S.length && !deep && v.main && v.project.min && v.main.q < v.project.min && v.low;          // (the food it could breed with is what the minimum leaves out)
        if (under) h += line(t('The main line is below the minimum food quality, so the food close to it is left out. Lower that minimum or empty it, then calculate.'), 'brw');
        else if (!S.length && !deep) h += line(WHY[v.why] ? WHY[v.why]() : v.waiting ? t('Wait for the eggs: every pair ready now would lower the chance or be wasted.') : WHY['no-pair']());
        if (v.changed) h += line((!open && S.length && !deep ? t('All steps are done.') + ' ' : '') + CHANGED[v.changed](), 'gold');
        else if (!open && S.length) h += line(t('All steps are done.'));
        const rest = Math.min(v.free - open, v.leave || 0); if (S.length && !v.changed && rest > 0) h += line(rest === 1 ? t('Leave the other incubator empty for now: waiting for these results saves breedings.') : t('Leave the other {n} incubators empty for now: waiting for these results saves breedings.', { n: rest }));
      }
      const O = v.outlook; if (O && O.outOfStones > 0.2) h += '<div class="brw ln">\u26a0 ' + t('Stones are the limit: {n} in 100 runs use them all first.', { n: Math.round(O.outOfStones * 100) }) + '</div>';
      if (v.notes && v.notes.indexOf('stock-unknown') >= 0) h += '<div class="brd ln">' + t('The mochila was not read yet.') + '</div>';
    }
    if (v.failed) lit = true;
    const calc = v.busy ? '<button type="button" class="brb calc" disabled>' + t('Calculating\u2026 {n}%', { n: Math.round((v.share || 0) * 100) }) + '</button>' : '<button type="button" class="brb calc' + (lit ? ' lit' : '') + '" data-br="calc" title="' + t('Work out the next steps with what you have now') + '">' + t('Calculate') + '</button>';
    return '<div class="card">' + title(t('Breed now'), (v.free === 1 ? t('1 incubator free') : t('{n} incubators free', { n: v.free || 0 })) + ' ' + calc) + h + '</div>';
  }
  // an egg as a line of the list (owner, 2026-12-30): account, name, bar, time left, quality range (average), IV. The average is the one of its projection, never its result
  function eggLine(x, many) {
    const I = eggInfo(x, x.i), P = I.P, q = z => qT(Math.round(HG_QCUT(z) * 1000)), tip = who(x.n).replace(/"/g, '&quot;') + ' \u00b7 ' + esc(I.tip);
    return '<div class="eggl' + (I.ready ? ' done' : '') + '" title="' + tip + '" role="img" aria-label="' + tip + '">' + (many ? '<span class="who">' + dot(x.n) + '<span class="an">' + who(x.n) + '</span></span>' : '') + '<span class="nm">' + esc(I.name) + (x.e.shiny ? ' ' + star : '') + '</span><span class="sbar"><i style="width:' + (I.ready ? 100 : Math.floor(I.pct)) + '%"></i></span><span class="tl">' +
      esc(I.time || (x.pct === null ? '?' : Math.floor(I.pct) + '%')) + '</span><span class="q">' + (P.lo === null ? '' : q(P.lo) + '\u2013' + q(P.hi) + ' (' + q(P.avg) + ')') + '</span><span class="iv">' + (P.iv === null ? '' : ivT(P.iv)) + '</span></div>';
  }
  function incubators(v) {
    const steps = {}; ((v && v.steps) || []).forEach((s, i) => { if (s.to && isOpen(s)) (steps[s.to] = steps[s.to] || []).push(i + 1); });
    let used = 0, all = 0, own = 0; const E = [], end = x => (x.left === null ? Infinity : x.left), fold = v && !v.free ? {} : steps;
    const cols = accounts.map(a => {
      const eggs = (Array.isArray(a.eggs) ? a.eggs : []).map(e => Object.assign({ e: e }, eggState(e))).filter(x => !x.gone), n = Number(a.breedSlots) || 0; if (!n && !eggs.length) return '';
      used += eggs.length; all += Math.max(n, eggs.length); own++; eggs.forEach((x, i) => E.push(Object.assign({ n: a.idx + 1, i: i }, x))); let fr = ''; const mine = (fold[a.idx + 1] || []).slice();
      for (let i = eggs.length; i < n; i++) { const s = mine.shift(); fr += '<div class="brf">' + (s ? '<b>' + t('step {n}', { n: s }) + '</b>' : '') + t('free') + '</div>'; }
      return '<div class="eggcol"><div class="top">' + dot(a.idx + 1) + accName(a) + '<span class="cnt">' + eggs.length + (n ? ' / ' + n : '') + '</span></div><div class="safs">' + eggs.map(eggTile).join('') + fr + '</div></div>'; }).join('');
    const kind = all ? t('{a} of {b} busy', { a: used, b: all }) + ' <button type="button" class="brb inc" data-br="inc" title="' + t('Show the eggs as a list or as tiles') + '" aria-expanded="' + !ui.short + '">' + (ui.short ? t('Expand') + ' \u25be' : t('Collapse') + ' \u25b4') + '</button>' : '';
    if (ui.short && all) return '<div class="card">' + title(t('Incubators'), kind) + (E.length ? '<div class="eggls' + (own > 1 ? '' : ' one') + '">' + E.sort((x, y) => (end(x) === end(y) ? 0 : end(x) - end(y))).map(x => eggLine(x, own > 1)).join('') + '</div>' : '<div class="brd">' + t('No egg in the incubators.') + '</div>') + '</div>';          // (the next one to hatch first)
    return '<div class="card">' + title(t('Incubators'), kind) + '<div class="safgrid brg">' + (cols || '<span class="brd">' + t('No account has sent its incubators yet.') + '</span>') + '</div></div>';
  }
  // the mochila of each account for this species: a column per account (its dot), a row per item; orange: not enough for one breeding (Doubled + Adupoke)
  function mochila(v) {
    const M = v && v.mochila; if (!M || !M.accounts.length) return '';
    const many = M.accounts.length > 3 && M.depotBreeds !== null && M.depotBreeds !== undefined;          // (five columns: 1,234 is 1.2K too)
    const NAME = { adupoke: () => 'Adupoke', 'shiny-stone': () => 'Shiny Stone', 'sci-strength': () => t('Strength'), 'sci-quality': () => t('Quality') }, sh = n => (n === null ? '?' : n >= 1e6 ? I18N.num(Math.floor(n / 1e5) / 10, 1) + 'M' : n >= 1e4 ? Math.floor(n / 1e3) + 'K' : n >= 1e3 && many ? I18N.num(Math.floor(n / 100) / 10, 1) + 'K' : n0(n));
    const FULL = { 'sci-strength': POTION.strength, 'sci-quality': POTION.quality }, cell = (n, need) => '<td' + (n !== null && need && n < need ? ' class="brw"' : '') + (n === null ? ' title="' + t('The mochila was not read yet.') + '"' : n >= (many ? 1e3 : 1e4) ? ' title="' + n0(n) + '"' : '') + '>' + sh(n) + '</td>';
    const P = v.depot, dep = M.depotBreeds !== null && M.depotBreeds !== undefined;          // (the shared deposit: its own column once it was seen, and how long ago that was)
    const age = !P ? '' : '<div class="' + ((P.ask && P.sure) || P.blocked ? 'brw' : 'brd') + ' ln brda">' + (P.ask ? (P.sure ? t('Open the family deposit in the game to count what is in it.') : t('Do you have a family deposit? Open it in the game to count what is in it.')) : P.blocked ? t('The family deposit is blocked: the VIP of its owner ended.') : P.age < 60000 ? t('Family deposit: seen just now') : t('Family deposit: seen {time} ago', { time: dur(P.age) })) + '</div>';
    return '<div class="card brmo">' + title('Mochila') + '<table><tr><th></th>' + M.accounts.map(a => '<th>' + dotN(a) + '</th>').join('') + (dep ? '<th title="' + t('Family deposit') + '">' + t('Dep.') + '</th>' : '') + '</tr>' +
      M.rows.map(r => '<tr><td title="' + esc(FULL[r.id] ? FULL[r.id]() : r.id === 'adupoke' ? 'Adupoke' : stoneFull(r.id)) + '">' + (NAME[r.id] ? NAME[r.id]() : esc(stone(r.id))) + '</td>' + r.n.map(n => cell(n, r.need)).join('') + (dep ? cell(r.depot, 0) : '') + '</tr>').join('') +
      '<tr class="sum" title="' + t('How many breedings each account can pay for with its own items (Doubled + Adupoke)') + '"><td>' + t('Breedings') + '</td>' + M.breeds.map(n => cell(n, 1)).join('') + (dep ? cell(M.depotBreeds, 0) : '') + '</tr></table>' + age + '</div>';
  }
  const tile = (l, val, x, c) => '<div><div class="l">' + l + '</div><div class="v"' + (c ? ' style="color:' + c + '"' : '') + '>' + val + '</div><div class="x">' + x + '</div></div>';
  function buyT(b) { const L = Object.keys(b || {}).map(k => n0(b[k]) + ' ' + (k === 'adupoke' ? 'Adupoke' : esc(stone(k)))); return L.length ? '<div class="brw">' + t('buy {list}', { list: L.join(', ') }) + '</div>' : ''; }
  const old = v => !!v.changed && v.changed !== 'free' && !v.busy;          // the chances and the costs are of before something changed
  const chanceCol = x => (x >= 0.6 ? 'var(--green)' : x >= 0.3 ? 'var(--gold)' : 'var(--red)');
  function boxes(v) {
    const p = v.project, wait = v.busy ? '\u2026' : '\u2014';
    const inc = v.incubators === 1 ? t('typical, at best, 1 incubator') : t('typical, at best, {n} incubators', { n: v.incubators });
    const src = p.limit ? t('with your food and mochila') : t('with your food, buying the rest');
    const O = v.outlook, half = O && O.p >= 0.5, few = t('fewer than half of the runs get there');
    return '<div class="brn' + (old(v) ? ' old' : '') + '"' + (old(v) ? ' title="' + t('From the last calculation') + '"' : '') + '>' + tile(t('Chance of {q}', { q: qT(p.tq) }), O ? pct(O.p) : wait, src, O ? chanceCol(O.p) : '') + tile(t('Breedings'), O ? (half ? nT(O.n50) : '\u2014') : wait, O ? (half ? (O.p >= 0.9 ? t('typical \u00b7 unlucky {n}', { n: nT(O.n90) }) : t('typical \u00b7 {n} in 100 runs fall short', { n: Math.round((1 - O.p) * 20) * 5 })) : few) : '') +
      tile(t('Time'), O ? (half ? (O.days < 1 ? daysT(O.days) : O.days === 1 ? t('1 day') : t('{n} days', { n: daysT(O.days) })) : '\u2014') : wait, inc) + tile(t('Cost, typical'), O ? (half ? goldT(O.cost.gold) : '\u2014') : wait, O && half ? stuff(O.cost) + buyT(O.cost.buy) : O ? few : '') + '</div>';
  }
  function far(v) {
    const R = v.goals; let h;
    if (!R) h = '<div class="brd">' + (v.busy ? t('Working it out\u2026') : '\u2014') + '</div>';
    else h = '<table><tr><th>' + t('Target') + '</th><th>' + t('Chance') + '</th><th>' + t('Typical') + '</th><th>' + t('Unlucky') + '</th><th>' + t('Days') + '</th><th></th></tr>' + R.map(g => '<tr class="' + (g.goal ? 'sel' : g.p < 0.2 ? 'off' : 'pick') + '"' + (g.goal ? '' : ' data-br="set:tq:' + g.target + '" title="' + t('Make this the goal') + '"') + '><td><b>' + qT(g.target) + '</b></td><td><span class="brbar"><i style="width:' + Math.round(g.p * 100) + '%"></i></span>' + pct(g.p) + '</td><td>' + (g.p >= 0.5 ? nT(g.n50) : '\u2014') + '</td><td>' + (g.p >= 0.9 ? nT(g.n90) : '\u2014') + '</td><td>' + (g.p >= 0.5 ? daysT(g.days) : '\u2014') + '</td><td class="brd why">' +
      (g.goal ? '<span class="gold">' + t('your goal') + '</span>' : g.target === v.recommended ? t('best for your food') : g.p < 0.2 ? (g.stones ? t('not enough stones') : t('not enough food')) : '') + '</td></tr>').join('') + '</table>';
    return '<div class="card' + (old(v) ? ' old' : '') + '">' + title(t('How far can it go?'), old(v) ? '<span class="gold">' + t('From the last calculation') + '</span>' : '') + h + '</div>';
  }
  // every breeding there was, the newest first, in a box of the size of eight rows that scrolls (owner, 2026-12-28). The rows come MORE at a time, as the player scrolls down: a thousand at once are slow to draw
  const MORE = 200, bredRow = h => '<tr><td>' + (h.parents ? h.parents.map(p => (p && p.q !== null ? '<b>' + qT(p.q) + '</b>' : '?')).join(' + ') : '<span class="brd">' + t('not seen') + '</span>') + '</td><td>' + (h.o ? opt(h.o) + (h.potions || []).map(k => potionT({ id: k })).join('') : '\u2014') + '</td><td>' +
      (h.range ? t('{lo} to {hi}', { lo: qT(h.range[0]), hi: qT(h.range[1]) }) : '\u2014') + '</td><td>' + (h.child ? (h.child.q === null ? '?' : '<b>' + qT(h.child.q) + '</b> ' + ivT(h.child.iv)) : '<span class="brd">' + (h.gone ? t('hatched while 4horizon was closed') : t('in the incubator')) + '</span>') + '</td></tr>';
  function history(v) {
    const H = v.history || [];
    return '<div class="card">' + title(t('History')) + (H.length ? '<div class="brhi"><table><tr><th>' + t('Parents') + '</th><th>' + t('Option') + '</th><th>' + t('Expected') + '</th><th>' + t('Result') + '</th></tr>' + H.slice(0, ui.hist || MORE).map(bredRow).join('') + '</table></div>' : '<div class="brd">' + t('The breedings of this species appear here, from now on.') + '</div>') + '</div>';
  }
  const USE = { active: () => t('not used: the active one'), safari: () => t('not used: in Safari'), team: () => t('not used: in the team'), locked: () => t('not used: locked'), gym: () => t('not used: at a gym'), trained: () => t('not used: level 100+'), iv: () => t('not used: higher IV than the main line'), ditto: () => t('not used: Ditto'), project: () => t('not used: main line of another project'), off: () => t('ignored') };
  function pool(v) {
    const rows = (v.list || []).map(m => '<tr class="' + (m.use === 'main' ? 'sel' : USE[m.use] ? 'off' : '') + '"><td><b>' + (m.range ? rangeT(m.range) : qT(m.q)) + '</b>' + (m.shiny ? ' ' + star : '') + (m.name ? ' <small class="brd">' + esc(m.name) + '</small>' : '') + '</td><td>' + ivT(m.iv) + '</td><td>' + dot(m.account) + ' ' + who(m.account) + '</td><td>' + (m.box ? '<span class="brk" title="' + t('In the breeding box') + '">\u2713 ' + t('in box') + '</span>' : m.safari ? '<span class="brd">' + t('in Safari') + '</span>' : '') + '</td><td' + (USE[m.use] ? ' class="brd why"' : '') + '>' +
      (m.use === 'main' ? '<span class="gold">' + t('main line') + '</span>' : USE[m.use] ? USE[m.use]() : m.use === 'egg' ? '<span class="brd">' + t('in an egg') + '</span>' : '\u2713') + (m.step ? ' ' + t('step {n}', { n: m.step }) : '') + (m.locked && !USE[m.use] && m.use !== 'main' ? ' <span class="brw">' + t('locked') + '</span>' : '') + '</td><td>' + (m.id && (m.use === 'food' || m.use === 'off') ? '<label class="brig"><input type="checkbox" data-brig="' + esc(m.id) + '"' + (m.use === 'off' ? ' checked' : '') + ' title="' + t('Ignore: never use this one as food in this project') + '" aria-label="' + t('Ignore') + ' ' + q2(m.q) + '"></label>' : '') + '</td></tr>').join('');
    return '<div class="card">' + title(t('Pok\u00e9mon of this species'), (v.food === 1 ? t('1 can be food') : t('{n} can be food', { n: n0(v.food || 0) })) + (v.inBox ? ' \u00b7 ' + t('{n} in the box', { n: n0(v.inBox) }) : '') + (v.ignored ? ' \u00b7 ' + (v.ignored === 1 ? t('1 ignored') : t('{n} ignored', { n: n0(v.ignored) })) : '')) + '<div class="brl' + (v.all ? ' all' : '') + '"><table><tr><th>' + t('Quality') + '</th><th>IV</th><th>' + t('Account') + '</th><th>' + t('Box') + '</th><th>' + t('Usage') + '</th><th>' + t('Ignore') + '</th></tr>' + rows + '</table></div><div class="brd ln">' +
      (v.raw ? t('{n} caught, never bred ({lo} to {hi})', { n: n0(v.raw.n), lo: qT(v.raw.lo), hi: qT(v.raw.hi) }) + ' ' : '') + btn(ui.all, 'all', ui.all ? t('Show fewer') : t('Show all')) + '</div></div>';
  }
  // ---------- choosing a species, then its main line ----------
  // a main line typed in (owner, 2026-12-25): one the player does not have here. IV 6 to 192, quality 0.80 to 5.00
  const madeOf = k => { const iv = Number(k.iv), q = parseFloat(String(k.q).replace(',', '.')), a = String(k.iv).trim() !== '' && Number.isInteger(iv) && iv >= 6 && iv <= 192, b = isFinite(q) && q >= 0.8 && q <= 5; return { iv: a, q: b, made: a && b ? { sid: k.sid, iv: iv, q: Math.floor(q * 100 + 1e-6) * 10, shiny: !!k.shiny } : null }; };
  // the stages offered as food: up to the main line's; before one is chosen, up to every one that is in the list
  function foods() {
    const K = ui.pick, F = K.fam || [], get = s => F.find(x => x.sid === s), sh = K.make ? K.make.shiny : K.shiny, tops = K.make ? [K.make.sid] : [K.sid].concat((ui.picks || []).filter(m => !!m.shiny === !!sh).map(m => m.sid)), see = new Set();
    tops.forEach(s => { for (let x = get(s); x && !see.has(x.sid); x = get(x.from)) see.add(x.sid); });
    const L = F.filter(x => see.has(x.sid)), on = K.food.filter(s => see.has(s)), use = on.length ? on : [K.make ? K.make.sid : K.sid]; return L.map(x => ({ sid: x.sid, name: x.name, n: sh ? x.shiny : x.n, on: use.includes(x.sid) }));
  }
  const flip = (L, s) => { const on = L.filter(f => (f.sid === s ? !f.on : f.on)).map(f => f.sid); return on.length ? on : null; };          // (one stage always stays on)
  function maker() {
    const K = ui.pick, k = K.make, F = K.fam || [], good = madeOf(k), hint = (ok, x) => '<span class="' + (K.bad && !ok ? 'brw' : 'brd') + '">' + x + '</span>';
    return '<div class="brd">' + t('For a main line that is on none of your accounts. The food is still your own Pok\u00e9mon.') + '</div><div class="brmk">' +
      (F.length > 1 ? '<span class="brd">Pok\u00e9mon</span><div>' + F.map(x => btn(x.sid === k.sid, 'mk:sid:' + x.sid, esc(x.name))).join(' ') + '</div>' : '') +
      '<span class="brd">IV</span><div><input type="number" data-bri="miv" min="6" max="192" step="1" value="' + esc(String(k.iv)) + '" aria-label="IV"> ' + hint(good.iv, t('{lo} to {hi}', { lo: 6, hi: 192 })) + '</div>' +
      '<span class="brd">' + t('Quality') + '</span><div><input type="number" data-bri="mq" min="0.8" max="5" step="0.01" value="' + esc(String(k.q)) + '" aria-label="' + t('Quality') + '"> ' + hint(good.q, t('{lo} to {hi}', { lo: '0.80', hi: '5.00' })) + '</div>' +
      '<span class="brd">' + t('Kind') + '</span><div>' + btn(!k.shiny, 'mk:shiny:0', t('Normal')) + ' ' + btn(!!k.shiny, 'mk:shiny:1', t('Shiny')) + '</div></div>' +
      '<div class="ln"><button type="button" class="brb calc lit" data-br="mkok">' + (K.edit ? t('Save') : t('Use as main line')) + '</button></div>';
  }
  function picker() {
    const P = ui.picks; let h;
    if (!P) h = '<div class="brd">' + t('Reading the Pok\u00e9mon of every account\u2026') + '</div>';
    else if (ui.pick.step === 'species') {
      const f = ui.find.trim().toLowerCase(), L = P.filter(s => !f || s.name.toLowerCase().indexOf(f) >= 0);
      h = !P.length ? '<div class="brd">' + t('No Pok\u00e9mon yet. The game sends them when an account logs in.') + '</div>' : '<input type="text" data-bri="find" value="' + esc(ui.find) + '" placeholder="' + t('Search a species') + '" aria-label="' + t('Search a species') + '"><div class="brc">' +
        L.slice(0, 120).map(s => '<button type="button" class="brm" data-br="species:' + s.sid + '">' + monPic(s.sid, false, s.name) + '<span><b>' + esc(s.name) + '</b><small>' + n0(s.n) + '</small></span></button>').join('') + (L.length ? '' : '<span class="brd">' + t('No species matches.') + '</span>') + '</div>';
    } else if (ui.pick.make) h = maker();
    else { const sh = !!ui.pick.shiny, evo = P.some(m => m.sid !== ui.pick.sid), L = P.filter(m => !!m.shiny === sh);          // normal and shiny ones never in one list (owner 2026-12-24)
      h = '<div class="brd" style="margin-bottom:8px">' + t('The child always takes the IVs of the parent with the higher IV: choose the one whose IVs you want to keep.') + '</div>' + (!L.length ? '<div class="brd">' + (sh ? t('No shiny one of this species in your accounts.') : t('No normal one of this species in your accounts.')) + '</div>' : '<div class="brl all"><table><tr>' + (evo ? '<th>Pok\u00e9mon</th>' : '') + '<th>IV</th><th>' + t('Quality') + '</th><th>' + t('Level') + '</th><th>' + t('Account') + '</th><th></th></tr>' +
      L.map(m => '<tr class="pick" data-br="main:' + esc(m.id) + '">' + (evo ? '<td>' + esc(m.name) + '</td>' : '') + '<td>' + ivT(m.iv) + '</td><td><b>' + qT(m.q) + '</b>' + (m.shiny ? ' ' + star : '') + (m.safari ? ' <small class="brd">' + t('in Safari') + '</small>' : '') + '</td><td>' + m.level + '</td><td>' + dot(m.account) + ' ' + who(m.account) + '</td><td>' + btn(false, 'main:' + esc(m.id), t('Choose')) + '</td></tr>').join('') + '</table></div>'); }
    const K = ui.pick, base = (K.fam || []).find(x => x.sid === K.sid), kind = K.step === 'species' ? '' : btn(!K.make && !K.shiny, 'kind:0', t('Normal')) + ' ' + btn(!K.make && !!K.shiny, 'kind:1', t('Shiny')) + ' ' + btn(!!K.make, 'make', t('Create'), t('Type in one that is on none of your accounts')) + ' ';
    if (base && K.step !== 'species') { const f = K.make ? K.fam.find(x => x.sid === K.make.sid) || base : base; h = '<div class="brh brwho">' + monPic(f.sid, K.make ? K.make.shiny : K.shiny, f.name) + '<b class="big">' + esc(f.name) + ((K.make ? K.make.shiny : K.shiny) ? ' ' + star : '') + '</b></div>' + (L => (L.length > 1 ? '<div class="brmin brfl">' + foodRow(L, 'pf:') + '</div><div class="brd ln brfl">' + t('The plan says when a food has to evolve before it meets the main line.') + '</div>' : ''))(foods()) + h; }
    return '<div class="card">' + title(ui.pick.step === 'species' ? t('New project: choose a species') : t('Choose the main line'), btn(false, 'cancel', t('Cancel')), kind) + h + '</div>';
  }

  // the main line's egg hatched while 4horizon was closed: the player says which one is its child, and the project goes on
  const child = v => (v.guess.length ? t('The egg of the main line hatched while 4horizon was closed. Which one is its child?') + '<table class="brch">' + v.guess.map(m => '<tr><td><b>' + qT(m.q) + '</b></td><td>' + ivT(m.iv) + '</td><td>' + esc(m.name) + '</td><td>' + dot(m.account) + ' ' + who(m.account) + '</td><td>' + btn(false, 'child:' + esc(m.id), t('This one')) + '</td></tr>').join('') + '</table>'
    : t('The egg of the main line hatched while 4horizon was closed, and its child was not found on these accounts. Press Change and choose it.'));

  // ---------- drawing ----------
  function html() {
    const v = ui.v, side = projects(); let main;
    if (ui.none) main = '<div class="card brd">' + t('The Breeding screen needs a newer 4horizon.') + '</div>';
    else if (ui.pick) main = picker();
    else if (!ui.list) main = '<div class="card brd">' + t('Reading the Pok\u00e9mon of every account\u2026') + '</div>';
    else if (ui.list.held) main = '<div class="card brw">' + t('Your projects could not be read now: Windows or an antivirus is holding the file. Nothing is lost, 4horizon keeps trying.') + '</div>';
    else if (!ui.list.projects.length) main = '<div class="brtop"><div class="card">' + title(t('Breeding')) + '<div class="brd">' + t('A project raises one Pok\u00e9mon to the quality you want. Start one with \u201cNew project\u201d.') + '</div></div>' + incubators(null) + '</div>';
    else if (!v) main = '<div class="card brd">' + t('Reading the Pok\u00e9mon of every account\u2026') + '</div>';
    else if (v.error) main = '<div class="brtop"><div class="brcol">' + head(v) + '<div class="card brd">' + (v.lostEgg ? () => child(v) : { 'main-gone': () => t('The main line is on no account now. In the middle of a trade, just wait: the plan goes on when it arrives. If it was sold, released or bred while 4horizon was closed, press Change and choose another.'), 'no-login': () => t('Waiting for the accounts to log in: the game sends the Pok\u00e9mon then.') }[v.error] || (() => t('The game data of 4horizon could not be read.')))() + '</div>' + history(v) + '</div>' + incubators(null) + '</div>';
    else main = '<div class="brtop"><div class="brcol">' + head(v) + now(v) + history(v) + far(v) + '</div><div class="brcol">' + incubators(v) + pool(v) + boxes(v) + '</div></div>';
    return '<div class="brw0"><div class="brside">' + side + (ui.pick ? '' : mochila(v)) + '</div><div class="brmain">' + main + '</div></div>';
  }
  function draw(force) {
    if (!ui.open) return;
    if (ui.down && !force) { ui.late = true; return; }          // (never between the press and the release of the mouse: the button under it would be another one, and the click lost)
    const f = document.activeElement, typing = f && view.contains(f) && f.tagName === 'INPUT' && f.type !== 'checkbox'; if (typing && !force) return;          // (never while the player is typing)
    const top = view.querySelector('.brhi'); if (top && !top.scrollTop) ui.hist = 0;          // (the History is at its top: its first rows are enough again)
    let h; try { h = html(); } catch (e) { if (typeof diagNote === 'function') diagNote('breeding: ' + e.message); return; }
    if (view.dataset.html === h) return; view.dataset.html = h;
    const key = typing ? f.dataset.bri : null, at = typing && key === 'find' ? f.selectionStart : null, LISTS = ['.brl', '.brhi'], sc = LISTS.map(s => Array.from(view.querySelectorAll(s)).map(x => x.scrollTop));
    view.innerHTML = h; LISTS.forEach((s, k) => view.querySelectorAll(s).forEach((x, i) => { x.scrollTop = sc[k][i] || 0; }));
    if (key) { const n = view.querySelector('[data-bri="' + key + '"]'); if (n) { n.focus(); if (at !== null) n.setSelectionRange(at, at); } }
    const m = view.querySelector('.brmo'); if (m && m.firstElementChild && m.querySelector('table').offsetWidth > m.clientWidth - 23) { m.classList.add('tight'); m.parentElement.classList.add('wide'); }          // (large numbers of four accounts, or a wide font: smaller, the item's name is what gets cut)
    fitLists(); const g = view.querySelector('.brg'); if (g && typeof fitEggLines === 'function') fitEggLines(g);
  }
  const fitLists = () => view.querySelectorAll('.brl').forEach(l => { l.classList.remove('tight'); if (l.scrollWidth > l.clientWidth + 1) l.classList.add('tight'); });          // (a narrow window with a wide font: the headings in small letters)
  window.addEventListener('resize', () => { if (ui.open) fitLists(); });
  async function refresh() {
    const seq = ++ui.seq; clearTimeout(ui.timer);
    if (!ui.open) return;
    if (!document.hidden && view.offsetParent !== null) {
      const L = await ask('list'); if (seq !== ui.seq) return; if (L) ui.list = L;
      if (ui.list && ui.list.projects.length && !ui.list.projects.some(p => p.id === ui.list.cur)) ui.list.cur = ui.list.projects[0].id;
      if (!ui.pick && ui.list && ui.list.projects.length) { const v = await ask('view', { id: ui.list.cur, all: ui.all }); if (seq !== ui.seq) return; if (v) ui.v = v; }
      draw();
    }
    ui.timer = setTimeout(refresh, ui.v && ui.v.busy && !ui.pick ? 700 : 5000);
  }
  async function pick(step, sid, pid, shiny, make, food) { ui.pick = { step: step, sid: sid, pid: pid || null, shiny: !!shiny, make: make || null, edit: !!make, fam: null, bad: false, food: food || [sid] }; ui.picks = null; draw(true); const me = ui.pick, r = await Promise.all([ask(step === 'species' ? 'species' : 'mons', sid), step === 'species' ? null : ask('family', sid)]); if (ui.pick !== me) return; ui.picks = r[0] || []; me.fam = r[1]; draw(true); }
  async function choose(c) { const P = ui.pick; if (P && P.fam) c = Object.assign({ food: foods().filter(f => f.on).map(f => f.sid) }, c); const f = document.activeElement; if (f && view.contains(f)) f.blur(); ui.pick = null; ui.v = null; draw(true); if (P && P.pid) await ask('set', { id: P.pid, change: c }); else { const id = await ask('add', Object.assign({ sid: P && P.sid }, c)); if (id) ui.opts = id; } return refresh(); }          // (a new project starts with its options open)
  async function change(c) { if (!ui.list) return; await ask('set', { id: ui.list.cur, change: c }); refresh(); }
  const onOf = v => (v.foods ? v.foods.filter(f => f.on).map(f => f.sid) : null);
  async function act(a) {
    const i = a.indexOf(':'), k = i < 0 ? a : a.slice(0, i), x = i < 0 ? '' : a.slice(i + 1);
    if (k === 'delyes' && ui.hold) return;          // (the second click of a double-click on the delete button: "Delete?" is under the mouse by then)
    if (k !== 'del' && ui.del) ui.del = null;
    if (k === 'new') { ui.find = ''; return pick('species'); }
    if (k === 'fold') { const id = ui.v && ui.v.project && ui.v.project.id; ui.opts = ui.opts === id ? null : id; draw(true); const b = view.querySelector('[data-br="fold"]'); if (b) b.focus({ preventScroll: true }); return; }          // (the button is a new one after the drawing: the keyboard stays on it)
    if (k === 'inc') { ui.short = !ui.short; try { localStorage.setItem('4h.incList', ui.short ? '1' : '0'); } catch (e) {} draw(true); const b = view.querySelector('[data-br="inc"]'); if (b) b.focus({ preventScroll: true }); return; }
    if (k === 'cancel') { ui.pick = null; draw(true); return refresh(); }
    if (k === 'species') return pick('main', Number(x));
    if (k === 'change') return ui.v && pick('main', ui.v.project.msid, ui.v.project.id, ui.v.main && ui.v.main.shiny, null, onOf(ui.v));
    if (k === 'edit') { const p = ui.v && ui.v.project; return p && p.made && pick('main', p.msid, p.id, p.made.shiny, { sid: p.made.sid, iv: p.made.iv, q: q2(p.made.q), shiny: p.made.shiny }, onOf(ui.v)); }
    if (k === 'food') { const f = ui.v && ui.v.foods && flip(ui.v.foods, Number(x)); return f ? change({ food: f }) : null; }
    if (k === 'pf') { const f = ui.pick && flip(foods(), Number(x)); if (f) ui.pick.food = f; return draw(true); }
    if (k === 'kind') { if (ui.pick) { ui.pick.shiny = x === '1'; ui.pick.make = null; } return draw(true); }
    if (k === 'make') { const K = ui.pick; if (K && !K.make) { K.make = { sid: K.sid, iv: '', q: '', shiny: K.shiny }; K.bad = false; } draw(true); const i = view.querySelector('[data-bri="miv"]'); if (i) i.focus(); return; }
    if (k === 'mk') { const m = ui.pick && ui.pick.make, j = x.split(':'); if (m) { if (j[0] === 'sid') m.sid = Number(j[1]); else m.shiny = j[1] === '1'; } return draw(true); }
    if (k === 'mkok') { const K = ui.pick; if (!K || !K.make) return; const g = madeOf(K.make); if (!g.made) { K.bad = true; return draw(true); } return choose({ made: g.made }); }
    if (k === 'main') return choose({ main: x });
    if (k === 'child') return change({ child: x });
    if (k === 'open') { ui.pick = null; if (ui.list && ui.list.cur !== x) { ui.list.cur = x; ui.v = null; ui.all = false; ui.hist = 0; ui.opts = null; draw(true); await ask('view', { id: x }); } return refresh(); }
    if (k === 'del') { ui.del = x; clearTimeout(ui.hold); ui.hold = setTimeout(() => { ui.hold = 0; }, 500); return draw(true); }
    if (k === 'delyes') { await ask('del', x); ui.v = null; return refresh(); }
    if (k === 'best') return ui.v && ui.v.recommended && change({ tq: ui.v.recommended });
    if (k === 'calc') { if (!ui.list) return; await ask('view', { id: ui.list.cur, calc: true }); return refresh(); }
    if (k === 'all') { ui.all = !ui.all; return refresh(); }
    if (k === 'set') { const j = x.indexOf(':'), f = x.slice(0, j), val = x.slice(j + 1), o = {}; o[f] = f === 'tq' || f === 'min' ? Number(val) : val === '1'; return change(o); }
  }
  view.addEventListener('scroll', e => { const x = e.target, H = (ui.v && ui.v.history) || []; if (!x.classList || !x.classList.contains('brhi')) return;          // (near the end of the History's rows: the next ones)
    const n = ui.hist = x.querySelectorAll('tr').length - 1; if (n >= H.length || x.scrollTop + x.clientHeight < x.scrollHeight - 400) return;
    ui.hist = n + MORE; x.querySelector('tbody').insertAdjacentHTML('beforeend', H.slice(n, ui.hist).map(bredRow).join('')); }, true);
  view.addEventListener('click', e => { const b = e.target.closest && e.target.closest('[data-br]'); if (b) act(b.dataset.br); });
  view.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches && e.target.matches('.brj')) act(e.target.dataset.br); if (e.key === 'Enter' && e.target.dataset && /^(miv|mq)$/.test(e.target.dataset.bri || '')) act('mkok'); if (e.key === 'Enter' && e.target.dataset && /^(tq|min)$/.test(e.target.dataset.bri || '')) e.target.blur(); });
  view.addEventListener('input', e => { if (e.target.dataset && e.target.dataset.bri === 'find') { ui.find = e.target.value; draw(true); } const m = ui.pick && ui.pick.make, k = e.target.dataset && e.target.dataset.bri; if (m && k === 'miv') m.iv = e.target.value; if (m && k === 'mq') m.q = e.target.value; });
  view.addEventListener('change', e => { const i = e.target.dataset && e.target.dataset.brig; if (!i) return; e.target.blur(); change({ ignore: { id: i, on: e.target.checked } }); });
  view.addEventListener('change', e => { const k = e.target.dataset && e.target.dataset.bri, n = parseFloat(String(e.target.value).replace(',', '.')); 
    if (k === 'min') { if (e.target.validity.badInput) return; const min = isFinite(n) && n > 0 ? Math.floor(Math.min(5, n) * 100 + 1e-6) * 10 : 0; e.target.value = min ? q2(min) : ''; return change({ min: min }); }          // (emptied: every food counts again)
    if (k !== 'tq' || !isFinite(n)) return;
    const tq = Math.floor(Math.max(1, Math.min(5, n)) * 100 + 1e-6) * 10; e.target.value = q2(tq); change({ tq: tq }); });
  view.addEventListener('pointerdown', () => { ui.down = true; }); ['pointerup', 'pointercancel', 'blur'].forEach(k => window.addEventListener(k, () => { if (!ui.down) return; ui.down = false; if (ui.late) { ui.late = false; setTimeout(draw, 0); } }));
  document.addEventListener('visibilitychange', () => { if (ui.open && !document.hidden) refresh(); });

  function show(on) {
    if (ui.open === !!on) return; ui.open = !!on;
    document.body.classList.toggle('breed', ui.open); const b = $('btnBreed'); b.classList.toggle('on', ui.open); b.setAttribute('aria-pressed', String(ui.open));
    if (ui.open) { ui.opts = null; $('mainScroll').scrollTop = 0; draw(true); refresh(); } else { clearTimeout(ui.timer); ui.seq++; ask('close'); }
  }
  $('btnBreed').addEventListener('click', () => { if (typeof setOvOpen === 'function') setOvOpen(false); show(true); });
  // the Overview button: from here it only goes back to the Overview (in the capture phase: its own click, which folds the Overview, must not run too)
  document.addEventListener('click', e => { if (ui.open && e.target.closest && e.target.closest('#topTabs [data-view="overview"]')) { e.stopPropagation(); show(false); renderAll(); } }, true);
  I18N.onChange(() => { view.dataset.html = ''; draw(true); });
  // the "i" beside the Breeding button: how it works and how to use it (owner, 2026-12-24)
  const infoBtn = $('btnBreedInfo'), info = $('breedInfo'), infoOpen = () => !info.classList.contains('hidden');
  const infoHtml = () => '<h3>' + t('How Breeding works') + '</h3><p>' + t('It plans how to raise one Pok\u00e9mon (the main line) to the quality you want, by breeding it with others of the same species you already have (the food). It only reads the game: you start every breeding yourself.') + '</p><h3>' + t('How to use it') + '</h3><ol>' +
      '<li>' + t('Press \u201cNew project\u201d, then choose the species and the main line. The child keeps the IVs of the parent with the higher IV, so choose one with a high IV.') + ' ' + t('\u201cCreate\u201d is for one that is on none of your accounts.') + '</li>' +
      '<li>' + t('Choose the goal. \u201cBest for my food\u201d picks the highest quality with a chance of 80% or more.') + ' ' + t('Below 80%, the line under the goal says about how many more foods you need, and how many catches that takes.') + ' ' + t('If your minimum food quality is above 1.50 and a lower one gives a clearly better chance, it says that too, with a button to use it.') + '</li>' +
      '<li>' + t('The \u201cOptions\u201d line under the goal says how the project is set. Press \u201cEdit\u201d to change it; what is in gold is not the normal choice.') + '</li>' +
      '<li>' + t('Follow the steps in \u201cBreed now\u201d. Each one says what to do next: unlock, move to another account, put in the breeding box, start the breeding.') + '</li>' +
      '<li>' + t('When the eggs hatch, press \u201cCalculate\u201d for the next steps. The button turns gold when a new calculation is worth it.') + '</li>' +
      '</ol><h3>' + t('Good to know') + '</h3><ul>' +
      '<li>' + t('Both parents are used up in every breeding. Two Pok\u00e9mon can only breed when their qualities are 0.20 apart or less, so the plan often breeds food together first to bring it closer to the main line.') + '</li>' +
      '<li>' + t('The food is every Pok\u00e9mon of the species on your accounts, not only the ones in the breeding box. The active one and those in the team, in Safari or at a gym are never used; locked ones and level 100+ only if you allow it. The main line can stay in the team or in Safari until its turn.') + '</li>' +
      '<li>' + t('To keep a Pok\u00e9mon, tick \u201cIgnore\u201d in the list. \u201cMinimum food quality\u201d leaves out everything below it; empty it to use all your food.') + '</li>' +
      '<li>' + t('\u201cFood only\u201d plans as if you buy the items that are missing. \u201cFood + mochila\u201d never uses more than your accounts have.') + '</li>' +
      '<li>' + t('What is in your family deposit counts too, once you open its tab in the game (on any account). Open it again after a change: the game only sends it then.') + '</li>' +
      '<li>' + t('The chances, days and costs are estimates from many simulated runs: with good or bad luck, yours will be different.') + '</li>' +
      '</ul>';
  function showInfo(on) { if (on) { if (typeof setOvOpen === 'function') setOvOpen(false); info.innerHTML = infoHtml(); info.setAttribute('aria-label', t('How Breeding works')); info.scrollTop = 0; } info.classList.toggle('hidden', !on); infoBtn.classList.toggle('on', !!on); infoBtn.setAttribute('aria-expanded', String(!!on)); }
  infoBtn.addEventListener('click', () => showInfo(!infoOpen()));
  document.addEventListener('click', e => { if (infoOpen() && !info.contains(e.target) && !infoBtn.contains(e.target)) showInfo(false); }, true);
  // Esc closes one thing at a time: the "i", then the question "Delete?", then the screens to choose in (like Cancel). The keyboard goes back to the button it came from
  document.addEventListener('keydown', e => { if (e.key !== 'Escape') return; if (infoOpen()) return showInfo(false); if (!ui.open) return; let back = null;
    if (ui.del) { back = 'del:' + ui.del; ui.del = null; draw(true); } else if (ui.pick) { back = ui.pick.pid ? 'change' : 'new'; act('cancel'); }
    const b = back && Array.from(view.querySelectorAll('[data-br]')).find(x => x.dataset.br === back); if (b) b.focus({ preventScroll: true }); });
  I18N.onChange(() => { if (infoOpen()) showInfo(true); });
  window.BREED = { isOpen: () => ui.open, show: show, refresh: refresh };
})();
