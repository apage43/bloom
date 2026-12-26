#!/usr/bin/env node
// Plays the browser version by hand, with nobody's hand: real key presses, mouse
// movement and window sizes, sent the way Chrome's own inspector sends them, and
// a photograph after each. Look at the photographs.
//
//   node web/tools/hands.mjs OUTDIR
import fs from 'node:fs'; import path from 'node:path'; import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const out = path.resolve(process.argv[2]), port = 9300 + process.pid % 500, wait = ms => new Promise(r => setTimeout(r, ms));
const game = spawn('node', [fileURLToPath(new URL('./play.mjs', import.meta.url)), out, '--time', '100'], { env: { ...process.env, CHROME_FLAGS: `--remote-debugging-port=${port}` }, stdio: 'inherit' });
let page;
for (let i = 0; i < 80 && !page; i++) { await wait(250); try { page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(p => p.type === 'page'); } catch { /* not up yet */ } }
const line = new WebSocket(page.webSocketDebuggerUrl), waits = new Map(); let id = 0;
await new Promise(r => { line.onopen = r; });
line.onmessage = m => { const d = JSON.parse(m.data); if (d.id) { waits.get(d.id)(d.result ?? d.error); waits.delete(d.id); } };
const call = (method, params = {}) => new Promise(r => { waits.set(++id, r); line.send(JSON.stringify({ id, method, params })); });
const ask = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.value;
const KEYS = { KeyW: ['w', 87], KeyM: ['m', 77], Enter: ['Enter', 13], Escape: ['Escape', 27], ArrowDown: ['ArrowDown', 40], ArrowLeft: ['ArrowLeft', 37], ArrowUp: ['ArrowUp', 38], Space: [' ', 32] };
const key = (type, code) => call('Input.dispatchKeyEvent', { type, code, key: KEYS[code][0], windowsVirtualKeyCode: KEYS[code][1] });
const tap = async code => { await key('rawKeyDown', code); await wait(60); await key('keyUp', code); await wait(200); };
const mouse = (type, x, y, button = 'none') => call('Input.dispatchMouseEvent', { type, x, y, button, buttons: button === 'left' ? 1 : 0, clickCount: button === 'none' ? 0 : 1 });
let n = 0;
const shot = async what => {
    const r = await call('Page.captureScreenshot', { format: 'png' }), name = `${String(++n).padStart(2, '0')}-${what}.png`;
    fs.writeFileSync(`${out}/${name}`, Buffer.from(r.data, 'base64'));
    console.log(name, await ask(`(c => c.width + 'x' + c.height + ' in ' + innerWidth + 'x' + innerHeight + (document.pointerLockElement ? ', mouse held' : ', mouse free'))(document.querySelector('canvas'))`));
};
for (let i = 0; i < 100 && !await ask(`document.getElementById('note').hidden`); i++) await wait(200);
await wait(1500); await shot('title');
await tap('ArrowDown'); await shot('one-down'); await tap('ArrowUp');
await tap('Enter'); await wait(2500); await shot('begun');
await key('rawKeyDown', 'KeyW'); await wait(900); await key('keyUp', 'KeyW'); await shot('walked');
await ask(`window.dispatchEvent(new MouseEvent('mousemove', { movementX: 500, movementY: 0 }))`); await wait(300); await shot('turned');
await mouse('mousePressed', 900, 700, 'left'); await wait(120); await shot('fired'); await mouse('mouseReleased', 900, 700, 'left');
await call('Emulation.setDeviceMetricsOverride', { width: 1100, height: 900, deviceScaleFactor: 1, mobile: false }); await wait(700); await shot('narrow');
await call('Emulation.clearDeviceMetricsOverride'); await wait(500);
await ask('window.dispatchEvent(new Event("blur"))'); await wait(600); await shot('paused');
// Settings, down to the resolution, and to its lowest; then the page anew.
await tap('ArrowDown'); await tap('Enter'); for (let i = 0; i < 5; i++) await tap('ArrowDown');
for (let i = 0; i < 10; i++) await tap('ArrowLeft'); await shot('coarse');
await tap('Escape'); await wait(300); console.log('kept: ' + JSON.stringify(await ask(`localStorage['bloom-high-water/settings.txt']`)));
await tap('Escape'); await wait(1500); await shot('went-on-coarse');
await call('Page.reload'); await wait(3000);
for (let i = 0; i < 100 && !await ask(`document.getElementById('note').hidden`); i++) await wait(200);
await wait(1500); await tap('ArrowDown'); await tap('Enter'); await wait(400); await shot('after-reload');
line.close(); game.kill(); game.on('exit', () => process.exit(0));
