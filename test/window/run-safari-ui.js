// run-safari-ui.js (lang-85): the Safari card of the Overview, beside the Incubators (half the width each; owner 2026-12-13). One column per account that has a run,
// its runs side by side, each a small row (owner's sketch): the name and the Pokémon's sprite, a bar that fills, the time LEFT and the % done; done: a full blue bar, "Done"
const { chromium } = require('./pw');
const { open, feedAll } = require('./scen');
let pass = 0, fail = 0; const ok = (l, c, x) => { console.log((c ? '  PASS  ' : '  FAIL  ') + l + (c ? '' : '   ' + String(JSON.stringify(x)).slice(0, 700))); c ? pass++ : fail++; };
const H = 3600e3;
const look = p => p.dash().evaluate(() => {
  const card = document.getElementById('safariCard'), R = e => e.getBoundingClientRect();
  return { shown: !card.classList.contains('hidden') && getComputedStyle(card).display !== 'none', w: Math.round(R(card).width), left: Math.round(R(card).left), top: Math.round(R(card).top),
    cols: Array.from(document.querySelectorAll('#safariGrid .eggcol')).map(c => ({ name: c.querySelector('.top').textContent.replace(/\s+/g, ' ').trim(),
      tiles: Array.from(c.querySelectorAll('.saf')).map(r => ({ pct: r.querySelector('.sb b').textContent, time: r.querySelector('.tl').textContent, bar: r.querySelector('.sbar > i').style.width, nm: r.querySelector('.nm').textContent, hn: r.querySelector('.hn').textContent,
        img: (r.querySelector('.pic img') || {}).src || '', ini: r.querySelector('.pic').classList.contains('nospr'), done: r.classList.contains('done'), title: r.title, top: Math.round(R(r).top), w: Math.round(R(r).width),
        barBg: getComputedStyle(r.querySelector('.sbar > i')).backgroundColor })) })) };
});
const eggCard = p => p.dash().evaluate(() => { const e = document.getElementById('eggCard'), r = e.getBoundingClientRect(); return { shown: getComputedStyle(e).display !== 'none' && !e.classList.contains('hidden'), w: Math.round(r.width), left: Math.round(r.left), top: Math.round(r.top) }; });
(async () => {
  const b = await chromium.launch();
  let p = await open(b, { w: 1700, h: 1000 }); await feedAll(p);
  await p.evaluate(() => { if (!ui.simple) document.getElementById('btnSimple').click(); }); await p.waitForTimeout(300);
  let v = await look(p);
  ok('no account has a Pokémon in the Safari: no card', !v.shown && v.cols.length === 0, v);
  const now = await p.evaluate(() => Date.now());
  const r = (slot, sp, name, hunt, hours, done, extra) => Object.assign({ slot: slot, speciesId: sp, name: name, shiny: false, huntId: 'x', hunt: hunt, mode: 'gold', hours: hours, startAt: now - done * hours * H, endAt: now + (1 - done) * hours * H }, extra || {});
  await p.s(2, { safariSlots: 3, safari: [r(2, 207, 'Gligar', 'Caverna', 2, 1.1), r(0, 257, 'Blaziken', 'Bosque dos Treecko', 6, 0.37), r(1, 388, 'Turtwig', 'Rochas', 6, 0, { shiny: true })] });
  await p.s(3, { safariSlots: 1, safari: [] });
  await p.waitForTimeout(1400);
  v = await look(p);
  ok('only the accounts with a run: trainer2, "3 / 3"', v.shown && v.cols.length === 1 && v.cols[0].name === 'trainer23 / 3', v.cols.map(c => c.name));
  const e0 = await eggCard(p);
  ok('the card is half the width, beside the Incubators (same row, Incubators on the left)', e0.shown && v.top === e0.top && v.left > e0.left && Math.abs(v.w - e0.w) <= 2, [v.w, v.left, v.top, e0]);
  const T = v.cols[0].tiles;
  ok('three runs side by side, in slot order; the shiny one has its star after its name', T.length === 3 && T[0].top === T[1].top && T[1].top === T[2].top && T.map(x => x.nm).join('|') === 'Blaziken|Turtwig ✦|Gligar', T.map(x => [x.nm, x.top]));
  ok('each run has the Pokémon’s sprite (the team’s pixel set by dex number; the shiny one for a shiny)', /black-white\/257\.png$/.test(T[0].img) && /black-white\/shiny\/388\.png$/.test(T[1].img), T.map(x => x.img));
  ok('the time LEFT and the % done: 3h 47m with 37%, a new run 6h 0m with 0%; the bar as wide as the %', T[0].pct === '37%' && T[0].time === '3h 47m' && T[0].bar === '37%' && T[1].pct === '0%' && T[1].time === '6h 0m' && T[1].bar === '0%', T.map(x => [x.pct, x.time, x.bar]));
  ok('the hunt under it; the tooltip says it all', T[0].hn === 'Bosque dos Treecko' && T[0].title === 'Blaziken · Bosque dos Treecko · 6h · 37% · ends in 3h 47m', T[0].title);
  ok('a run that trains: an amber bar (owner 2026-12-13; an egg incubates in green)', T[0].barBg === 'rgb(240, 160, 75)' && T[1].barBg === 'rgb(240, 160, 75)', T.map(x => x.barBg));
  ok('a run that is done: 100%, "Done", a full blue bar', T[2].pct === '100%' && T[2].time === 'Done' && T[2].bar === '100%' && T[2].done && T[2].barBg === 'rgb(90, 180, 240)' && !T[0].done, T[2]);
  await p.dash().evaluate(() => { const i = document.querySelector('#safariGrid .pic img'); i.dispatchEvent(new Event('error')); });
  ok('a sprite that cannot load: the first letter instead', (await p.dash().evaluate(() => { const s = document.querySelector('#safariGrid .pic'); return s.classList.contains('nospr') && getComputedStyle(s.querySelector('.ini')).display !== 'none' && s.querySelector('.ini').textContent; })) === 'B');
  await p.clock.setFixedTime(new Date(now + 3 * H)); await p.dash().evaluate(() => { document.getElementById('safariGrid').dataset.html = ''; renderAll(); }); await p.waitForTimeout(200);
  v = await look(p);
  ok('three hours later the rows move on by themselves (37% → 87%, 3h 47m → 47m)', v.cols[0].tiles[0].pct === '87%' && v.cols[0].tiles[0].time === '47m', v.cols[0].tiles[0]);
  await p.s(2, { safari: [] }); await p.waitForTimeout(1400);
  v = await look(p);
  ok('no run left (Pegar on all): the card goes', !v.shown && v.cols.length === 0, v);
  ok('no JavaScript errors', p.errors.length === 0, p.errors);
  await p.context().close();
  // Portuguese
  p = await open(b, { w: 1700, h: 1000, lang: 'pt-BR' }); await feedAll(p);
  await p.evaluate(() => { if (!ui.simple) document.getElementById('btnSimple').click(); }); await p.waitForTimeout(300);
  const n2 = await p.evaluate(() => Date.now());
  await p.s(1, { safariSlots: 2, safari: [{ slot: 0, speciesId: 257, name: 'Blaziken', hunt: 'Bosque', hours: 1, startAt: n2 - 2 * H, endAt: n2 - H }, { slot: 1, speciesId: 133, name: 'Eevee', hunt: 'Bosque', hours: 6, startAt: n2 - H, endAt: n2 + 5 * H }] }); await p.waitForTimeout(1400);
  v = await look(p);
  const head = await p.dash().evaluate(() => document.querySelector('#safariCard .h').textContent.trim());
  const headTip = await p.dash().evaluate(() => document.querySelector('#safariCard .h .tipTitle').title);
  ok('in Portuguese: the title "Safari" with its tooltip, "Pronto", "termina em" in the tooltip', head === 'Safari' && /^Os Pokémon treinando no Safari/.test(headTip) && v.cols[0].tiles[0].time === 'Pronto' && /termina em 5h 0m$/.test(v.cols[0].tiles[1].title), [head, v.cols]);
  ok('no JavaScript errors (Portuguese)', p.errors.length === 0, p.errors);
  await b.close(); console.log('\n' + pass + ' passed, ' + fail + ' failed'); process.exit(fail ? 1 : 0);
})().catch(e => { console.log('FAILED ' + e.message + '\n' + e.stack); process.exit(1); });
