// run-iv-colors.js: the colour of the IV and of the quality, in every place of the app that writes one. lang-85 (2026-12-13): the game's own rules and colours,
// read from its code (the IV badge: the tier of the share of 192; the stylesheet's .tier-* colours, rara / epica / mitica brightened for the navy)
const { chromium } = require('./pw');
const { open, feedAll } = require('./scen');
let pass = 0, fail = 0; const ok = (l, c, x) => { console.log((c ? '  PASS  ' : '  FAIL  ') + l + (c ? '' : '   ' + JSON.stringify(x))); c ? pass++ : fail++; };
const rgb = h => { const n = parseInt(h.slice(1), 16); return 'rgb(' + [(n >> 16) & 255, (n >> 8) & 255, n & 255].join(', ') + ')'; };
const HEX = { Fraca: '#c9ced8', Comum: '#d3d3d3', Incomum: '#88e788', Rara: '#4d8ff5', Epica: '#b45cf0', Lendaria: '#ffa500', Mitica: '#e5484d', Ancia: '#00ffff', Divina: '#ffffc5', Cosmica: '#e56bff' };
const L = {}; Object.keys(HEX).forEach(k => { L[k] = rgb(HEX[k]); });
const word = iv => { const f = iv / 192; return f >= 1 ? 'Divina' : f >= .97 ? 'Ancia' : f >= .94 ? 'Mitica' : f >= .875 ? 'Lendaria' : f >= .75 ? 'Epica' : f >= .59 ? 'Rara' : f >= .44 ? 'Incomum' : f >= .25 ? 'Comum' : 'Fraca'; };
const expect = iv => L[word(iv)];
const IVS = [40, 47, 48, 84, 85, 113, 114, 143, 144, 167, 168, 180, 181, 186, 187, 190, 191, 192];
const cat = (iv, i) => ({ catchEvent: { name: 'Mon' + iv, iv: iv, max: 192, quality: 1.2, rarity: 'Incomum ×1.2', shiny: false }, catchSeq: 500 + i });
(async () => {
  const b = await chromium.launch();
  const p = await open(b, { w: 1700, h: 1000 }); await feedAll(p);
  const fr = p.dash();
  // ---- the functions
  const f = await fr.evaluate(([ivs]) => ivs.map(iv => [iv, window.HG_IV(iv)]), [IVS.concat([0, 100, 150, 175, 183])]);
  const bad = f.filter(([iv, c]) => c !== HEX[word(iv)]);
  ok('the IV, as the game’s badge: Comum from 48, Incomum 85, Rara 114, Épica 144, Lendária 168, Mítica 181, Anciã 187, Divina 192, at every limit', bad.length === 0, bad);
  ok('190 is Anciã (cyan) and 192 Divina (pale yellow), the colour of a quality of 4.0 (the owner’s game)', (await fr.evaluate(() => [window.HG_IV(190), window.HG_IV(192), window.HG_TIER(window.HG_QWORD(4.0))].join())) === '#00ffff,#ffffc5,#ffffc5');
  ok('the quality’s tier: the game’s limits (0.99 Fraca, 1.0 Comum, 1.1 Incomum, 1.3 Rara, 1.5 Épica, 1.7 Lendária, 2.0 Mítica, 3.0 Anciã, 4.0 Divina, 5.0 Cósmica)',
    (await fr.evaluate(() => [0.99, 1, 1.1, 1.29, 1.3, 1.5, 1.7, 2, 2.99, 3, 4, 4.99, 5, 5.2].map(window.HG_QWORD).join())) === 'Fraca,Comum,Incomum,Incomum,Rara,Épica,Lendária,Mítica,Mítica,Anciã,Divina,Divina,Cósmica,Cósmica');
  ok('the glow of the game on Mítica, Anciã, Divina and Cósmica, none below', (await fr.evaluate(() => ['Mítica', 'Anciã', 'Divina', 'Cósmica', 'Lendária', 'rare'].map(w => /text-shadow/.test(window.HG_TIER_CSS(w))).join())) === 'true,true,true,true,false,false');
  // ---- the catches (two batches, so that every tier is in the list of the latest captures)
  const readCaps = async () => (await fr.evaluate(() => Array.from(document.querySelectorAll('#view-overview .cap .iv')).map(e => [e.textContent.trim(), getComputedStyle(e).color]))).filter(c => /^\d+\/192$/.test(c[0]));
  const feed = async ivs => { for (let i = 0; i < ivs.length; i++) await p.s(3, cat(ivs[i], i)); await p.waitForTimeout(300); await fr.evaluate(() => renderAll()); await p.waitForTimeout(200); };
  await feed([167, 168, 180, 181, 186, 187, 190, 192]);
  let seen = await readCaps(), wrong = seen.filter(c => c[1] !== expect(parseInt(c[0])));
  ok('Latest captures (167 to 192): ' + seen.length + ' rows, each IV in the colour of its tier; 192 Divina, 187 and 190 Anciã, 181 and 186 Mítica, 168 and 180 Lendária', seen.length >= 8 && wrong.length === 0 && seen.some(c => c[0] === '192/192' && c[1] === L.Divina) && seen.some(c => c[0] === '190/192' && c[1] === L.Ancia) && seen.some(c => c[0] === '181/192' && c[1] === L.Mitica), [seen.length, wrong]);
  await feed([40, 48, 84, 85, 113, 114, 143, 144]);
  seen = await readCaps(); wrong = seen.filter(c => c[1] !== expect(parseInt(c[0])));
  ok('Latest captures (40 to 144): Fraca, Comum from 48, Incomum from 85, Rara from 114, Épica from 144', seen.length >= 8 && wrong.length === 0 && seen.some(c => c[0] === '84/192' && c[1] === L.Comum) && seen.some(c => c[0] === '113/192' && c[1] === L.Incomum) && seen.some(c => c[0] === '114/192' && c[1] === L.Rara) && seen.some(c => c[0] === '144/192' && c[1] === L.Epica), [seen, wrong]);
  const mult = await fr.evaluate(() => { const e = document.querySelector('#view-overview .cap .mult'); return e ? [e.textContent, getComputedStyle(e).color] : null; });
  ok('...the quality of a capture in the colour of its tier (×1.2: Incomum)', mult && mult[0] === '×1.2' && mult[1] === L.Incomum, mult);
  // the table of the accounts: the best catch and the last catch
  await p.s(2, { bestIV: { name: 'Exeggcute', iv: 181, max: 192, rarity: 'Rara ×1.5', quality: 1.5, shiny: false }, lastCaught: { name: 'Magikarp', iv: 174, max: 192, rarity: 'Lendária ×1.8', quality: 1.8, shiny: false, time: '11:59' } });
  await p.s(4, { bestIV: { name: 'Gengar', iv: 192, max: 192, rarity: 'Mítica ×2.4', quality: 2.4, shiny: false }, lastCaught: { name: 'Seel', iv: 166, max: 192, rarity: 'Rara ×1.4', quality: 1.4, shiny: false, time: '11:58' } });
  await p.waitForTimeout(300); await fr.evaluate(() => renderAll()); await p.waitForTimeout(200);
  const cells = await fr.evaluate(() => { const out = []; document.querySelectorAll('#view-overview table td span').forEach(e => { const t = e.textContent.trim(); if (e.children.length === 0 && /^\d+\/192$/.test(t)) out.push([t, getComputedStyle(e).color]); }); return out; });
  ok('Best catch and Last catch in the table of the accounts: 192/192 Divina, 181/192 Mítica, 174/192 Lendária, 166/192 Épica', cells.some(c => c[0] === '192/192' && c[1] === L.Divina) && cells.some(c => c[0] === '181/192' && c[1] === L.Mitica) && cells.some(c => c[0] === '174/192' && c[1] === L.Lendaria) && cells.some(c => c[0] === '166/192' && c[1] === L.Epica) && cells.every(c => c[1] === expect(parseInt(c[0]))), cells);
  // the quality is coloured by its NUMBER (the game's badge does so): "Rara ×1.5" is Épica (1.5)
  const q15 = await fr.evaluate(() => Array.from(document.querySelectorAll('#view-overview table td .tw')).map(e => [e.textContent.trim(), getComputedStyle(e).color]));
  ok('the quality in the table, by its number: ×1.5 Épica, ×1.8 Lendária, ×2.4 Mítica', q15.some(c => c[0] === '×1.5' && c[1] === L.Epica) && q15.some(c => c[0] === '×1.8' && c[1] === L.Lendaria) && q15.some(c => c[0] === '×2.4' && c[1] === L.Mitica), q15);
  // the Summary of one account: Best catch, with its tier and IV in colour
  await fr.evaluate(() => { selected = 1; renderAll(); }); await p.waitForTimeout(250);
  const side = await fr.evaluate(() => { const row = Array.from(document.querySelectorAll('#sideBody .row')).find(r => /Best catch/.test(r.textContent)); return row ? { text: row.querySelector('.v').innerText.replace(/\s+/g, ' ').trim(), ivs: Array.from(row.querySelectorAll('span')).filter(e => e.children.length === 0 && /^\d+\/192$/.test(e.textContent.trim())).map(e => [e.textContent.trim(), getComputedStyle(e).color]) } : null; });
  ok('the Summary of an account, row Best catch: the name, the tier and the IV (181/192, Mítica), as in the table', side && /^Exeggcute .*181\/192$/.test(side.text) && side.ivs.length === 1 && side.ivs[0][0] === '181/192' && side.ivs[0][1] === L.Mitica, side);
  await fr.evaluate(() => { selected = 3; renderAll(); }); await p.waitForTimeout(250);
  const side4 = await fr.evaluate(() => { const row = Array.from(document.querySelectorAll('#sideBody .row')).find(r => /Best catch/.test(r.textContent)); return row ? Array.from(row.querySelectorAll('span')).filter(e => e.children.length === 0 && /^\d+\/192$/.test(e.textContent.trim())).map(e => [e.textContent.trim(), getComputedStyle(e).color, getComputedStyle(e).textShadow]) : null; });
  ok('...another account (best catch Gengar 192/192): Divina, with its glow', side4 && side4.length === 1 && side4[0][0] === '192/192' && side4[0][1] === L.Divina && side4[0][2] !== 'none', side4);
  const all = await fr.evaluate(() => { const out = []; document.querySelectorAll('span').forEach(e => { if (e.children.length === 0 && /^\d{1,3}\/192$/.test(e.textContent.trim()) && !e.closest('#view-history')) out.push([e.textContent.trim(), getComputedStyle(e).color]); }); return out; });
  ok('anywhere in the dashboard: all ' + all.length + ' IV numbers written as N/192 have the colour of their tier', all.length >= 20 && all.every(c => c[1] === expect(parseInt(c[0]))), all.filter(c => c[1] !== expect(parseInt(c[0]))));
  // the eggs: the IV and each quality of the range in its colour, the dash white
  const now = await p.evaluate(() => Date.now());
  const g = v => ({ 'growth.hp': v[0], 'growth.atk': v[1], 'growth.def': v[2], 'growth.spa': v[3], 'growth.spd': v[4], 'growth.spe': v[5] });
  await p.s(1, { breedSlots: 4, eggs: [Object.assign({ id: '1', speciesName: 'Gible', status: 'incubating', startedAt: now - 3600e3, readyAt: now + 3600e3, quality: 1.68, breedBonus: 0.05 }, g([32, 32, 31, 32, 31, 32])),
    Object.assign({ id: '2', speciesName: 'Beldum', status: 'incubating', startedAt: now - 3600e3, readyAt: now + 3600e3, quality: 4.02, breedBonus: 0.05 }, g([32, 32, 32, 32, 32, 32])),
    Object.assign({ id: '3', speciesName: 'Ralts', status: 'incubating', startedAt: now - 3600e3, readyAt: now + 3600e3, quality: 4.98, breedBonus: 0.05 }, g([32, 32, 31, 32, 31, 32])),
    Object.assign({ id: '4', speciesName: 'Bagon', status: 'incubating', startedAt: now - 3600e3, readyAt: now + 3600e3, quality: 5, breedBonus: 0.02 }, g([32, 32, 31, 32, 31, 32]))] });
  await p.waitForTimeout(1400);
  const eg = await fr.evaluate(() => Array.from(document.querySelectorAll('#eggGrid .saf')).map(r => ({ nm: r.querySelector('.nm').textContent, parts: Array.from(r.querySelectorAll('.eq span')).map(e => [e.textContent, getComputedStyle(e).color]) })));
  const gi = eg.find(x => x.nm === 'Gible'), be = eg.find(x => x.nm === 'Beldum');
  ok('an egg ×1.68–1.73 · IV 190: 1.68 Épica, the dash white, 1.73 Lendária, IV 190 Anciã', gi && JSON.stringify(gi.parts) === JSON.stringify([['1.68', L.Epica], ['–', 'rgb(233, 237, 246)'], ['1.73', L.Lendaria], ['IV 190', L.Ancia]]), gi);
  ok('an egg 4.02–4.07 · IV 192 (no longer stopped at 4.00): all Divina', be && JSON.stringify(be.parts) === JSON.stringify([['4.02', L.Divina], ['–', 'rgb(233, 237, 246)'], ['4.07', L.Divina], ['IV 192', L.Divina]]), be);
  const ra = eg.find(x => x.nm === 'Ralts'), ba = eg.find(x => x.nm === 'Bagon');
  ok('lang-86: an egg that can reach 5.0: 4.98 Divina, 5.00 Cósmica (stopped at the game’s cap of 5)', ra && ra.parts[0][0] === '4.98' && ra.parts[0][1] === L.Divina && ra.parts[2][0] === '5.00' && ra.parts[2][1] === L.Cosmica, ra);
  ok('...an egg surely at the cap: one 5.00, Cósmica', ba && ba.parts.length === 2 && ba.parts[0][0] === '5.00' && ba.parts[0][1] === L.Cosmica, ba);
  ok('no JavaScript errors', p.errors.length === 0, p.errors);
  await b.close(); console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch(e => { console.log('FAILED ' + e.message + '\n' + e.stack); process.exit(1); });
