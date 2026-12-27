#!/usr/bin/env node
// Somebody leaves the page in the middle of a run and comes back: the title offers
// Continue, and it goes on from the last checkpoint, garden and all. Also from the
// pause page, and never after New game or a run that was won. It plays the whole
// game once in its own time: allow it ten minutes.
//
//   [DIST=releases/VERSION/site] node web/tools/back.mjs OUTDIR
import fs from 'node:fs'; import { open } from './page.mjs';
const out = process.argv[2], { call, ask, until, pictures, stop } = await open(out, ['--screen', '1280x800'], 1);
const address = new URL(await until(() => ask('location.href.startsWith("http") && location.href'))).origin + '/';
let wrong = 0; const check = (ok, what) => { console.log((ok ? 'right ' : 'WRONG ') + what); if (!ok) wrong++; };
await call('Page.enable');
// What the game says, and how long the page takes to put a run away.
await call('Page.addScriptToEvaluateOnNewDocument', { source: `window.told = []; { const old = console.log; console.log = (...a) => { told.push(a.join(' ')); old(...a); }; }
window.puts = []; { let made = 0; const old = IDBObjectStore.prototype.put, B = Blob; window.Blob = class extends B { constructor(...a) { const t = performance.now(); super(...a); made = performance.now() - t; } };
IDBObjectStore.prototype.put = function (...a) { const t = performance.now(), r = old.apply(this, a); puts.push([a[0].size, made + performance.now() - t]); return r; }; }` });
const go = async query => { await ask('window.before = true'); await call('Page.navigate', { url: address + '?' + query }); await until(() => ask('!window.before && document.readyState === "complete"')); };
const title = async () => { await go('weary=0.1&BLOOM_TRACE=1'); await until(() => ask(`document.getElementById('note')?.hidden`)); await call('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1100, y: 90 }); await pictures(20); }; // the game waits for the mouse to be over the page
const press = async (code, key, n) => { for (const type of ['rawKeyDown', 'keyUp']) { await call('Input.dispatchKeyEvent', { type, code, key, windowsVirtualKeyCode: n }); await pictures(6); } };
const enter = () => press('Enter', 'Enter', 13);
const shot = async name => { const r = await call('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${out}/${name}.png`, Buffer.from(r.data, 'base64')); };
// Where the game says it is, from now on.
const place = async () => { await ask('told.length = 0'); const line = await until(() => ask(`told.find(l => l.startsWith('t='))`)); return { t: +/^t=([\d.]+)/.exec(line)[1], next: +/next=(\d+)/.exec(line)[1], petals: +/petals=(\d+)/.exec(line)[1], line }; };
const replay = async (until_, more = '') => { await go(`BLOOM_REPLAY=1&BLOOM_KEEP=here&BLOOM_NOSAVE=1${until_ ? '&BLOOM_RANGE=0:' + until_ : ''}${more}`); await until(() => ask(`/Thank you/.test(document.getElementById('note').textContent)`)); return ask('puts'); };

await title(); await shot('1-first-visit'); await enter(); let at = await place();
check(at.t < 5 && at.next === 1, 'a first visit begins at the beginning');
const puts = await replay(110); console.log('put away: ' + puts.map(([n, ms]) => `${(n / 1e6).toFixed(1)} MB in ${ms.toFixed(1)} ms`).join(', '));
check(puts.length > 2, 'every checkpoint is put away');
await title(); await shot('2-title'); await enter(); const kept = await place(); await pictures(30); await shot('3-continued');
check(kept.t > 60 && kept.next > 8 && kept.petals > 1000, 'Continue goes on from the checkpoint: ' + kept.line);
await ask('window.dispatchEvent(new Event("blur"))'); await until(() => ask(`!document.getElementById('about').hidden`)); await pictures(10); await press('KeyQ', 'q', 81); await pictures(20); await shot('4-back-at-the-title');
check(await ask(`document.getElementById('note').hidden`), 'Q on the pause page leads to the title'); await enter(); at = await place();
check(at.next === kept.next && at.t < kept.t + 3 && at.t > kept.t - 3, 'and Continue there leads back');
await title(); await press('ArrowDown', 'ArrowDown', 40); await enter(); at = await place();
check(at.t < 5 && at.next === 1, 'New game begins at the beginning');
await title(); await enter(); at = await place();
check(at.t < 5 && at.next === 1, 'and the old run is gone, as it should be');
await replay(0); await title(); await shot('5-after-winning'); await enter(); at = await place();
check(at.t < 5 && at.next === 1, 'after a run that was won there is nothing to go on with');
console.log(wrong ? wrong + ' WRONG' : 'all right');
await stop(); process.exit(wrong ? 1 : 0);
