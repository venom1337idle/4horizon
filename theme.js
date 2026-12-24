// theme.js: shared colours. (HG_TYPE, the colour of a hunt's type, is no longer used for the headers: they now take the colour of their ACCOUNT, see HG_ACCOUNT at the end.)
// The colour of a hunt's header, by the type of the hunt.
// The game's hunt ids begin with the type ("ground-10", "psychic-10", "rock-60", "water-300-1"), and its hunt cards are
// coloured by that type (the green Planta header on the Bosque dos Bulbasaur card). The panels and the dashboard do the same.
// Each type has: a dark colour (left of the header), a lighter one (right) and a bright edge colour (the line on top, the ring).
(function () {
  var T = {
    grass:    ['#2b5c2b', '#3d863a', '#7ac74c'],
    fire:     ['#7d2f1a', '#b04a22', '#ff9a5a'],
    water:    ['#1f4a86', '#2c6cc0', '#74b8ff'],
    electric: ['#7d6a14', '#b0911c', '#ffe066'],
    psychic:  ['#7a2a62', '#ad3d8a', '#ff8fd6'],
    ghost:    ['#40307a', '#5d45a8', '#b79bff'],
    poison:   ['#582a78', '#7e3ea8', '#d28fff'],
    ground:   ['#6b4f24', '#92702f', '#e0b46a'],
    rock:     ['#5a4e36', '#7d6d49', '#cbb98a'],
    bug:      ['#476a1c', '#6a9026', '#bde85a'],
    flying:   ['#3a5d8c', '#5584bc', '#a5d3ff'],
    ice:      ['#256a78', '#3a92a3', '#8ff0ff'],
    dragon:   ['#2e2e84', '#4242b6', '#9a9aff'],
    dark:     ['#2b2b3a', '#46465c', '#8a8aa8'],
    steel:    ['#46586a', '#677c90', '#b8c8d8'],
    fairy:    ['#85365f', '#b9528f', '#ffb0dc'],
    fighting: ['#7a2a2a', '#a63c3c', '#ff8a8a'],
    normal:   ['#5a5a50', '#7c7c6e', '#d0d0c0']
  };
  var DEFAULT = ['#1a2548', '#28396e', '#e3c06b'];        // a hunt without a known type: navy with a gold edge

  // colours for a hunt id, always an answer (the default when the type is not known)
  window.HG_TYPE = function (huntId) {
    var t = String(huntId || '').split('-')[0].toLowerCase();
    var c = T[t] || DEFAULT;
    return { type: T[t] ? t : null, a: c[0], b: c[1], edge: c[2] };
  };
  window.HG_TYPES = Object.keys(T);

  // ---------------------------------------------------------------------------------------------------------------
  // The game's tiers and their colours, READ FROM THE GAME'S OWN CODE (lang-85, 2026-12-13; before that they were measured on screenshots, and the
  // IV scale was wrong at the top). Its stylesheet: .tier-fraca #c9ced8, comum #d3d3d3, incomum #88e788, rara #0f52ba, epica #8a00c4, lendaria orange,
  // mitica #9b111e (glow), ancia #0ff (glow), divina #ffffc5 (glow). Three of them are too dark on the app's navy, so (owner's choice) they are brightened
  // here: rara, epica and mitica. The glows are the game's.
  var L = { fraca: '#c9ced8', comum: '#d3d3d3', incomum: '#88e788', rara: '#4d8ff5', epica: '#b45cf0', lendaria: '#ffa500', mitica: '#e5484d', ancia: '#00ffff', divina: '#ffffc5', cosmica: '#e56bff' };
  var GLOW = { mitica: 'rgba(155, 17, 30, .6)', ancia: 'rgba(0, 255, 255, .5)', divina: 'rgba(255, 255, 197, .8)', cosmica: 'rgba(229, 107, 255, .6)' };
  window.HG_LADDER = L;
  var KEY = { fraca: 'fraca', weak: 'fraca', comum: 'comum', common: 'comum', incomum: 'incomum', uncommon: 'incomum', rara: 'rara', rare: 'rara', epica: 'epica', epic: 'epica',
    lendaria: 'lendaria', legendary: 'lendaria', mitica: 'mitica', mythic: 'mitica', ancia: 'ancia', ancient: 'ancia', divina: 'divina', divine: 'divina', cosmica: 'cosmica', cosmic: 'cosmica' };
  var key = function (word) { return KEY[String(word || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim()] || null; };
  // a tier word (Fraca ... Divina, Portuguese or English) -> its colour
  window.HG_TIER = function (word) { var k = key(word); return k ? L[k] : null; };
  // ... and its CSS ("color:...;text-shadow:..."), the glow included
  window.HG_TIER_CSS = function (word) { var k = key(word); return k ? 'color:' + L[k] + (GLOW[k] ? ';text-shadow:0 0 6px ' + GLOW[k] : '') : ''; };
  // the quality's tier: the game's limits (its boot code): Comum 1.0, Incomum 1.1, Rara 1.3, \u00c9pica 1.5, Lend\u00e1ria 1.7, M\u00edtica 2.0, Anci\u00e3 3.0, Divina 4.0,
  // C\u00f3smica 5.0 (lang-86: the game update of 2026-12-22, only from breeding; .tier-cosmica #e56bff with a glow)
  var QSTEPS = [['Comum', 1], ['Incomum', 1.1], ['Rara', 1.3], ['\u00c9pica', 1.5], ['Lend\u00e1ria', 1.7], ['M\u00edtica', 2], ['Anci\u00e3', 3], ['Divina', 4], ['C\u00f3smica', 5]];
  // a quality to 2 decimals, CUT and never rounded, as the game shows and uses it since its update of 2026-12-24 (3.999 is 3.99)
  window.HG_QCUT = function (q) { return Math.floor(Number(q) * 100 + 1e-4) / 100; };
  window.HG_QWORD = function (q) { var w = 'Fraca'; q = Number(q) || 0; for (var i = 0; i < QSTEPS.length; i++) if (q >= QSTEPS[i][1]) w = QSTEPS[i][0]; return w; };
  // the IV total's tier: the game's IV badge, by the share of 192: 192 Divina, 187+ Anci\u00e3 (97%), 181+ M\u00edtica (94%), 168+ Lend\u00e1ria (87.5%), 144+ \u00c9pica (75%),
  // 114+ Rara (59%), 85+ Incomum (44%), 48+ Comum (25%), below Fraca
  window.HG_IVWORD = function (iv) {
    var f = (Number(iv) || 0) / 192;
    return f >= 1 ? 'Divina' : f >= .97 ? 'Anci\u00e3' : f >= .94 ? 'M\u00edtica' : f >= .875 ? 'Lend\u00e1ria' : f >= .75 ? '\u00c9pica' : f >= .59 ? 'Rara' : f >= .44 ? 'Incomum' : f >= .25 ? 'Comum' : 'Fraca';
  };
  window.HG_IV = function (iv) { return window.HG_TIER(window.HG_IVWORD(iv)); };
  window.HG_IV_CSS = function (iv) { return window.HG_TIER_CSS(window.HG_IVWORD(iv)); };
  // ---------------------------------------------------------------------------------------------------------------
  // ONE COLOUR PER ACCOUNT, used everywhere: its dot, its button in the top bar, the ring of its emblem, the band of its header (in the
  // panels and in the summary), its tab, its dots in the lists. They were chosen as a family: the same lightness and chroma (in the CIE LCH
  // colour space) with only the hue changing, so they sit well on the navy; away from the app's gold, green and red so that an account is never
  // mistaken for "profit", "loss" or the gold highlight; and far enough from each other to be told apart by colour-blind eyes too.
  //   base = the bright colour (dots, ring, the line on top of a band)   a / b = the dark and the lighter end of the header band
  window.HG_ACCOUNT = [          // lang-71: palette D, easy to tell apart (also for colour-blind eyes): sky, teal, vermilion, orchid
  { name: 'sky', base: '#56b4e9', a: '#214059', b: '#2d5b7a' },
  { name: 'teal', base: '#34c39a', a: '#174542', b: '#1d6256' },
  { name: 'vermilion', base: '#e7694a', a: '#4c2a2a', b: '#703831' },
  { name: 'orchid', base: '#cc79a7', a: '#442f46', b: '#63405c' }
];
})();
