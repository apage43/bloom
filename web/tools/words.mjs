#!/usr/bin/env node
// Every message the page has for somebody who can't play, brought about one after
// another and photographed, and the title with its corner. Look at the photographs.
//
//   node web/tools/words.mjs OUTDIR
import fs from 'node:fs'; import { open } from './page.mjs';
const out = process.argv[2], { call, ask, until, pictures, stop } = await open(out, ['--screen', '1280x800'], 1);
const card = more => `{ const old = GPU.prototype.requestAdapter; GPU.prototype.requestAdapter = async function (...a) { const c = await old.apply(this, a); ${more} }; }`;
const CASES = {
    'no-webgpu': `Object.defineProperty(Navigator.prototype, 'gpu', { value: undefined });`,
    'too-old': `delete WebAssembly.Suspending;`,
    'phone': `{ const old = matchMedia; window.matchMedia = q => /any-pointer/.test(q) ? { matches: /coarse/.test(q) } : old(q); }`,
    'no-card': card('return null;'),
    'no-real-card': card(`Object.defineProperty(c, 'info', { value: { isFallbackAdapter: true } }); return c;`),
    'small-card': card(`c.requestDevice = async () => { throw new DOMException('no', 'OperationError'); }; return c;`),
    'full': card(`c.requestDevice = async () => { throw new Error('VK_ERROR_OUT_OF_DEVICE_MEMORY'); }; return c;`),
    'released': `{ const old = fetch; window.fetch = (u, o) => old(/wasm/.test(u) ? u + '.gone' : u, o); }`,
    'title': '',
};
// Without `report` in the address, or play.mjs would end the run at the first of them.
const address = new URL(await until(() => ask('location.href.startsWith("http") && location.href'))).origin + '/';
await call('Page.enable');
for (const [name, code] of Object.entries(CASES)) {
    const id = code && (await call('Page.addScriptToEvaluateOnNewDocument', { source: code })).identifier;
    await ask('window.before = true');
    await call('Page.navigate', { url: address + (code ? '' : '?weary=0.1') }); // the title's card is called slow, whatever it is
    await until(() => ask('!window.before && document.readyState === "complete"'));
    if (name === 'title') { await until(() => ask(`document.getElementById('note')?.hidden`)); await until(() => ask(`!document.getElementById('hint').hidden`)); await pictures(6); }
    else await until(() => ask(`!/^(Loading|Preparing)/.test(document.getElementById('note')?.textContent ?? 'Loading')`));
    const r = await call('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${out}/${name}.png`, Buffer.from(r.data, 'base64'));
    console.log(`== ${name}\n${await ask(`document.getElementById('note').hidden ? '' : document.getElementById('note').textContent`)}`);
    if (id) await call('Page.removeScriptToEvaluateOnNewDocument', { identifier: id });
}
const shot = async name => { const r = await call('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${out}/${name}.png`, Buffer.from(r.data, 'base64')); };
// Nothing of the page's own may stand in the picture while playing, but for the
// line to somebody whose card is slow; paused, the corner is back.
const press = async (code, key, n) => { for (const type of ['rawKeyDown', 'keyUp']) { await call('Input.dispatchKeyEvent', { type, code, key, windowsVirtualKeyCode: n }); await pictures(6); } };
await press('Enter', 'Enter', 13); await until(() => ask(`document.getElementById('note').hidden && document.getElementById('about').hidden`)); await ask(`document.getElementById('hint').hidden = true`); await pictures(60); await until(() => ask(`document.getElementById('note').hidden`)); await pictures(30); await shot('playing');
await ask('window.dispatchEvent(new Event("blur"))'); await until(() => ask(`!document.getElementById('about').hidden`)); await pictures(36); await shot('paused');
await call('Page.navigate', { url: address + 'credits/' }); await until(() => ask(`document.querySelectorAll('details').length === 2`)); await shot('credits');
await stop(); process.exit(0);
