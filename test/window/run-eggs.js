// run-eggs.js: the incubators of the Overview. lang-85 (owner 2026-12-13): each egg is a bar like a Safari run (it was a ring since lang-44): the name and the sprite,
// a bar that fills (blue when ready), the time LEFT (6h ... 0h) and the %, then the projected quality and IV; only the eggs in an incubator, only the accounts that have one,
// no card when none has; the card and the Safari card are the same height
const { chromium } = require('./pw');
const { open, feedAll } = require('./scen');
let pass = 0, fail = 0; const ok = (l, c, x) => { console.log((c ? '  PASS  ' : '  FAIL  ') + l + (c ? '' : '   ' + String(JSON.stringify(x)).slice(0, 600))); c ? pass++ : fail++; };
const H = 3600e3;
const look = p => p.dash().evaluate(() => {
  const card = document.getElementById('eggCard');
  return { shown: !card.classList.contains('hidden'), cols: Array.from(document.querySelectorAll('#eggGrid .eggcol')).map(c => ({ name: c.querySelector('.top').textContent.replace(/\s+/g, ' ').trim(),
    tiles: Array.from(c.querySelectorAll('.saf')).map(r => ({ pct: r.querySelector('.sb b').textContent, time: r.querySelector('.tl').textContent, nm: r.querySelector('.nm').textContent, ready: r.classList.contains('done'), title: r.title,
      bar: r.querySelector('.sbar > i').style.width, barBg: getComputedStyle(r.querySelector('.sbar > i')).backgroundColor, eq: r.querySelector('.eq').textContent, img: (r.querySelector('.pic img') || {}).src || '',
      w: Math.round(r.getBoundingClientRect().width), h: Math.round(r.getBoundingClientRect().height), top: Math.round(r.getBoundingClientRect().top) })) })), rings: document.querySelectorAll('#eggGrid .ring').length };
});
(async () => {
  const b = await chromium.launch();
  let p = await open(b, { w: 1700, h: 1000 }); await feedAll(p);
  await p.evaluate(() => { if (!ui.simple) document.getElementById('btnSimple').click(); }); await p.waitForTimeout(300);
  const now = await p.evaluate(() => Date.now());
  const egg = (id, sp, done, extra) => Object.assign({ id: String(id), speciesName: sp, status: 'incubating', startedAt: now - done * 6 * H, readyAt: now + (1 - done) * 6 * H }, extra || {});
  await p.s(1, { breedSlots: 6, eggs: [egg(1, 'Charmander', 0.25, { speciesId: 4 }), egg(2, 'Growlithe', 0), egg(3, 'Eevee', 0.5, { shiny: true, speciesId: 133 }), egg(4, 'Magnemite', 0.8), egg(5, 'Igglybuff', 0.97), egg(6, 'Torchic', 1.2, { status: 'ready' })] });
  await p.s(2, { breedSlots: 2, eggs: [egg(7, 'Rhyhorn', 0.6)] });
  await p.s(3, { breedSlots: 1, eggs: [egg(9, 'Gengar', 1, { status: 'hatched' })] });
  await p.s(4, { breedSlots: 2, eggs: [] });
  await p.waitForTimeout(1400);
  let v = await look(p);
  ok('only the accounts with an egg in an incubator: trainer1 (6/6) and trainer2 (1/2); trainer3 (its egg hatched) and trainer4 (none) are not shown', v.shown && v.cols.map(c => c.name).join('|') === 'trainer16 / 6|trainer21 / 2', v.cols.map(c => c.name));
  const r = v.cols[0].tiles;
  ok('each egg is a bar tile the size of a Safari run (104 px, owner 2026-12-13), no rings any more', r.length === 6 && r.every(x => x.w === 104) && v.rings === 0, r.map(x => [x.w, x.h]));
  ok('the time counts DOWN from 6h: just started "0%, 6h 0m", a quarter "25%, 4h 30m", half "50%, 3h 0m", 97% "11m"', r[1].pct === '0%' && r[1].time === '6h 0m' && r[0].pct === '25%' && r[0].time === '4h 30m' && r[2].pct === '50%' && r[2].time === '3h 0m' && r[4].pct === '97%' && r[4].time === '11m', r.map(x => x.pct + ' ' + x.time));
  ok('the bar fills with it, green', r[0].bar === '25%' && r[3].bar === '80%' && r[0].barBg !== 'rgb(90, 180, 240)', [r[0].bar, r[3].bar, r[0].barBg]);
  ok('a ready egg: "100%", "ready", a full blue bar', r[5].pct === '100%' && r[5].time === 'ready' && r[5].ready && r[5].bar === '100%' && r[5].barBg === 'rgb(90, 180, 240)' && r.filter(x => x.ready).length === 1, r[5]);
  ok('the name and the sprite (the shiny one for a shiny, with its star after the name); the tooltip says it all', r[0].nm === 'Charmander' && /black-white\/4\.png$/.test(r[0].img) && r[2].nm === 'Eevee ✦' && /black-white\/shiny\/133\.png$/.test(r[2].img) &&
    r[0].title === 'Charmander · 25% · ready in 4h 30m' && r[2].title === '✦ Eevee · 50% · ready in 3h 0m', [r[0], r[2]]);
  await p.clock.setFixedTime(new Date(now + 90 * 60e3)); await p.dash().evaluate(() => renderAll()); await p.waitForTimeout(200);
  v = await look(p);
  ok('an hour and a half later the bars move on by themselves (25% → 50%, 4h 30m → 3h 0m)', v.cols[0].tiles[0].pct === '50%' && v.cols[0].tiles[0].time === '3h 0m', v.cols[0].tiles[0]);
  // lang-76+: the egg's projection, the same as the game's before the egg is made; the exact roll is never shown before it hatches (owner's rule)
  const st = (a, b, c, d, e, f) => ({ 'growth.hp': a, 'growth.atk': b, 'growth.def': c, 'growth.spa': d, 'growth.spd': e, 'growth.spe': f });
  await p.s(1, { eggs: [
    egg(21, 'Trapinch', 0.3, Object.assign({ quality: 1.668, breedBonus: 0.054, adupokeBonus: 0.166, qualityPotionBonus: 0, doubled: false, usedAdupoke: true, ivBoostStat: null }, st(32, 28, 31, 32, 31, 27))),          // the owner's real egg
    egg(22, 'Aron', 0.3, Object.assign({ quality: 1.38, breedBonus: 0.15, adupokeBonus: 0.1, qualityPotionBonus: 0, doubled: true, usedAdupoke: true, ivBoostStat: 'atk' }, st(10, 11, 10, 10, 10, 10))),          // doubled + Adupoke, and the +1 IV was rolled
    egg(23, 'Larvitar', 0.3, Object.assign({ quality: 1.5 }, st(20, 20, 20, 20, 20, 20))),          // no breeding bonus sent: the base is unknown
    egg(24, 'Gengar', 0.3, Object.assign({ quality: 2.882, breedBonus: 0, adupokeBonus: 0, qualityPotionBonus: 0.1, doubled: false, usedAdupoke: false, ivBoostStat: null, strengthStat: 'spe' }, st(29, 29, 29, 29, 29, 28)))] });          // the owner's Gengar shape: base 2.782; the Força's +1 IV and the potion's +0.10 both hit
  await p.waitForTimeout(1400);
  await p.s(2, { eggs: [egg(7, 'Rhyhorn', 0.6), egg(25, 'Potioned', 0.3, Object.assign({ quality: 3.02, breedBonus: 0.15, adupokeBonus: 0.1, qualityPotionBonus: 0, qualityPotion: true, doubled: true, usedAdupoke: true, ivBoostStat: null }, st(20, 20, 20, 20, 20, 20)))] });          // the owner's example: 2.92-3.17, made with a Poção da Qualidade
  await p.waitForTimeout(1400);
  const eq = await p.dash().evaluate(() => Array.from(document.querySelectorAll('#eggGrid .saf')).map(r => ({ nm: r.querySelector('.nm').textContent.trim(), eq: r.querySelector('.eq').textContent, tip: r.title })));
  await p.s(2, { eggs: [egg(7, 'Rhyhorn', 0.6)] }); await p.waitForTimeout(1200);          // (account 2's own egg back, for the checks below)
  const tr = eq.find(x => x.nm === 'Trapinch'), ar = eq.find(x => x.nm === 'Aron'), lv = eq.find(x => x.nm === 'Larvitar');
  ok('the owner’s Trapinch: "1.54–1.74 · IV 181" under the bar, the game’s own projection (base 1.448 = 1.668 − 0.054 − 0.166, cut to 1.44 since the game update of 2026-12-24, + 0.05–0.10 + Adupoke 0.05–0.20)', tr && tr.eq === '1.54–1.74 · IV 181', tr);          // lang-85: no × any more (owner 2026-12-13)
  ok('...its tooltip: "Quality 1.54 – 1.74 · IV 181/192 (Adupoke: 10% chance of +1 IV)", and the exact 1.668 is nowhere', tr && /Quality 1\.54 – 1\.74 · IV 181\/192 \(Adupoke: 10% chance of \+1 IV\)/.test(tr.tip) && !/1\.668|1\.67\b/.test(tr.tip + tr.eq), tr && tr.tip);
  ok('doubled cost + Adupoke: "×1.28–1.53"; the +1 IV that was already rolled is not given away (IV 60, not 61)', ar && ar.eq === '1.28–1.53 · IV 60' && !/\b61\b/.test(ar.tip), ar);
  ok('an egg without the breeding bonus (its base is unknown): the IV only, no quality', lv && lv.eq === 'IV 120' && !/Quality/.test(lv.tip), lv);
  { const q = eq.find(x => x.nm === 'Potioned'); ok('made with a Poção da Qualidade: the top is 0.10 higher (2.92–3.17 becomes 2.92–3.27), whether it hit or not', q && q.eq === '2.92–3.27 · IV 120', q); }
  const gg = eq.find(x => x.nm === 'Gengar');
  ok('a Poção da Força that hit (strengthStat) is not given away either (IV 172, not 173), and a Poção da Qualidade that hit is taken out of the base (2.832…, not 2.932…)', gg && gg.eq === '2.83–2.88 · IV 172' && !/\b173\b/.test(gg.tip), gg);
  // lang-85: the quality and IV line never cut. GitHub's Linux machine has no Segoe UI (a wider font): there the line gets smaller to fit (down to 10 px).
  const fit = () => p.dash().evaluate(() => { const e = Array.from(document.querySelectorAll('#eggGrid .saf .hn.eq')).filter(n => n.textContent);
    const seg = (() => { const c = document.createElement('canvas').getContext('2d'); c.font = '40px monospace'; const m = c.measureText('IV 190 · 2.83–2.88 mmmWw').width; c.font = '40px "Segoe UI", monospace'; return c.measureText('IV 190 · 2.83–2.88 mmmWw').width !== m; })();
    return { seg: seg, rows: e.map(n => { const g = document.createRange(); g.selectNodeContents(n); return { px: parseFloat(getComputedStyle(n).fontSize), w: g.getBoundingClientRect().width, room: n.clientWidth, cut: n.scrollWidth > n.clientWidth, bold: getComputedStyle(n.querySelector('.ivv')).fontWeight === '700' }; }) }; });
  let F = await fit();
  ok('the quality and IV: 11.5 px at most (10 px at least), the IV bold, and the line is never cut, whatever the font', F.rows.length === 4 && F.rows.every(r => r.px <= 11.5 && r.px >= 10 && !r.cut && r.bold), F);
  if (F.seg) ok('...with Segoe UI (Windows): it stays at 11.5 px, with room to spare (8 px or more: displays draw text a little wider, owner 2026-12-13)', F.rows.every(r => r.px === 11.5 && r.w <= r.room - 8), F);
  else console.log('  (no Segoe UI on this machine: the 11.5 px with 8 px to spare is checked on Windows only)');
  await p.dash().evaluate(() => { const s = document.createElement('style'); s.id = 'wide'; s.textContent = '#eggGrid .saf .hn.eq { letter-spacing: .9px; }'; document.head.appendChild(s); document.getElementById('eggGrid').dataset.fit = ''; renderAll(); });          // (in the app live.js redraws every second)
  await p.waitForTimeout(1300);
  F = await fit();
  ok('a much wider font: the line gets smaller to fit, and is still not cut', F.rows.some(r => r.px < 11.5) && F.rows.every(r => !r.cut || r.px === 10), F);
  await p.dash().evaluate(() => { document.getElementById('wide').remove(); document.getElementById('eggGrid').dataset.fit = ''; renderAll(); });
  await p.waitForTimeout(1300);
  F = await fit();
  ok('...and back to the normal font: back to its size as before', F.rows.every(r => !r.cut) && (!F.seg || F.rows.every(r => r.px === 11.5)), F);
  ok('...an egg without those numbers (an older shape): an empty last line', !eq.some(x => ['Trapinch', 'Aron', 'Larvitar', 'Gengar', 'Potioned'].indexOf(x.nm) < 0 && x.eq), eq);
  // the Incubators and the Safari: one row, the same height
  await p.s(1, { safariSlots: 1, safari: [{ slot: 0, speciesId: 388, name: 'Turtwig', hunt: 'Rochas', hours: 6, startAt: now - H, endAt: now + 5 * H }] }); await p.waitForTimeout(1400);
  const hh = await p.dash().evaluate(() => ['eggCard', 'safariCard'].map(id => { const r = document.getElementById(id).getBoundingClientRect(); return [Math.round(r.top), Math.round(r.height)]; }));
  ok('the Incubators (two accounts) and the Safari (one) side by side, the same height', hh[0][0] === hh[1][0] && hh[0][1] === hh[1][1], hh);
  await p.s(1, { eggs: [], safari: [] }); await p.s(2, { eggs: [egg(7, 'Rhyhorn', 1, { status: 'claimed' })] }); await p.waitForTimeout(1400);
  v = await look(p);
  ok('no egg in any incubator: the whole card is not shown', !v.shown && v.cols.length === 0, v);
  ok('no JavaScript errors', p.errors.length === 0, p.errors);
  await p.context().close();
  // the older shape of an egg (progress / target, as in the test data): the % only
  p = await open(b, { w: 1700, h: 1000 }); await feedAll(p);
  await p.evaluate(() => { if (!ui.simple) document.getElementById('btnSimple').click(); }); await p.waitForTimeout(300);
  v = await look(p);
  ok('an egg in the older shape (60 of 100) still shows: "60%", no time, its name', v.shown && v.cols.length === 1 && v.cols[0].tiles[0].pct === '60%' && v.cols[0].tiles[0].time === '' && v.cols[0].tiles[0].nm === 'Exeggcute', v.cols);
  ok('no JavaScript errors (older shape)', p.errors.length === 0, p.errors);
  await p.context().close();
  // Portuguese
  p = await open(b, { w: 1700, h: 1000, lang: 'pt-BR' }); await feedAll(p);
  await p.evaluate(() => { if (!ui.simple) document.getElementById('btnSimple').click(); }); await p.waitForTimeout(300);
  const n2 = await p.evaluate(() => Date.now());
  await p.s(1, { breedSlots: 2, eggs: [{ id: '1', speciesName: 'Torchic', status: 'ready', startedAt: n2 - 7 * H, readyAt: n2 - H }, { id: '2', speciesName: 'Eevee', status: 'incubating', startedAt: n2 - H, readyAt: n2 + 5 * H }] }); await p.waitForTimeout(1400);
  v = await look(p);
  const c1 = v.cols.find(c => c.tiles.some(x => x.nm === 'Torchic'));
  ok('in Portuguese: "pronto" on a ready egg, "pronto em" in the tooltip', c1 && c1.tiles[0].time === 'pronto' && /pronto em 5h 0m$/.test(c1.tiles[1].title), c1);
  ok('no JavaScript errors (Portuguese)', p.errors.length === 0, p.errors);
  await b.close(); console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch(e => { console.log('FAILED ' + e.message + '\n' + e.stack); process.exit(1); });
