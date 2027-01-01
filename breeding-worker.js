'use strict';
// breeding-worker.js: runs the breeding calculations on a thread of their own, so that a long plan never holds up the game screens or the window.
//   const job = run({ kind: 'plan' | 'goals' | 'missing' | 'exact-bands', pos, opt, rules }, share => ...);  job.promise -> the result (null when cancelled);  job.cancel()
// rest: Light mode: the thread sleeps as long as it works (about half a core instead of a whole one): the same result in about twice the time.
// rules: the game's breeding settings (hunt-data.js cfg.breeding). The same file is both the thread and what starts it.
const W = require('worker_threads');

// work for a moment, then sleep for as long
function resting() {
  const lock = new Int32Array(new SharedArrayBuffer(4)); let t = Date.now();
  return () => { const busy = Date.now() - t; if (busy < 25) return; Atomics.wait(lock, 0, 0, busy); t = Date.now(); };
}

function work(d, tell) {
  const E = require('./breeding-engine'); if (d.rules) E.setRules(d.rules);
  const opt = Object.assign({}, d.opt, { onProgress: tell });
  if (d.kind === 'plan') return E.plan(d.pos, opt);
  if (d.kind === 'goals') return E.goals(d.pos, opt);
  if (d.kind === 'missing') return E.missing(d.pos, opt);
  if (d.kind === 'exact-bands') return E.bands(d.pos, d.opt.move);
  throw new Error('unknown kind of calculation');
}

if (!W.isMainThread && W.workerData && W.workerData.breeding) {
  let last = 0; if (W.workerData.job.rest) require('./breeding-engine').setBreathe(resting());
  const r = work(W.workerData.job, share => { const t = Date.now(); if (t - last > 100 || share >= 1) { last = t; W.parentPort.postMessage({ share }); } });
  W.parentPort.postMessage({ result: r });
}

function run(job, onShare) {
  let w = null, done = null, cancelled = false;
  const promise = new Promise((resolve, reject) => {
    done = resolve;
    w = new W.Worker(__filename, { workerData: { breeding: true, job } });
    w.on('message', m => { if (cancelled) return; if (m.result !== undefined) resolve(m.result); else if (onShare) { try { onShare(m.share); } catch (e) {} } });
    w.on('error', e => { if (!cancelled) reject(e); });
    w.on('exit', c => { if (!cancelled && c) reject(new Error('the calculation stopped (' + c + ')')); });
  });
  return { promise, cancel: () => { if (cancelled) return; cancelled = true; try { w.terminate(); } catch (e) {} done(null); } };
}
module.exports = { run, work };
