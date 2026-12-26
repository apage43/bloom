#!/usr/bin/env node
// Plays the browser version by hand, with nobody's hand: real key presses, mouse
// movement and window sizes, sent the way Chrome's own inspector sends them, and
// a photograph after each. Look at the photographs.
//
//   node web/tools/hands.mjs OUTDIR [HOW_MANY_TIMES_SLOWER]
//
// It goes by pictures drawn, never by the clock, so a slow computer shows the same.
import fs from 'node:fs'; import { open } from './page.mjs';
const [dir, slower = '1'] = process.argv.slice(2);
const { call, ask, until, pictures, stop } = await open(dir, ['--screen', '1280x800'], +slower), out = dir;
const shown = () => until(async () => await ask(`document.getElementById('note')?.hidden && document.querySelector('canvas').width > 300`));
const KEYS = { KeyW: ['w', 87], KeyM: ['m', 77], Enter: ['Enter', 13], Escape: ['Escape', 27], ArrowDown: ['ArrowDown', 40], ArrowLeft: ['ArrowLeft', 37], ArrowUp: ['ArrowUp', 38], Space: [' ', 32] };
const key = (type, code) => call('Input.dispatchKeyEvent', { type, code, key: KEYS[code][0], windowsVirtualKeyCode: KEYS[code][1] });
const tap = async code => { await key('rawKeyDown', code); await pictures(4); await key('keyUp', code); await pictures(12); };
const mouse = (type, x, y, button = 'none') => call('Input.dispatchMouseEvent', { type, x, y, button, buttons: button === 'left' ? 1 : 0, clickCount: button === 'none' ? 0 : 1 });
let n = 0;
const shot = async what => {
    const r = await call('Page.captureScreenshot', { format: 'png' }); if (!r.data) throw new Error(what + ': ' + JSON.stringify(r)); const name = `${String(++n).padStart(2, '0')}-${what}.png`;
    fs.writeFileSync(`${out}/${name}`, Buffer.from(r.data, 'base64'));
    console.log(name, await ask(`(c => c.width + 'x' + c.height + ' in ' + innerWidth + 'x' + innerHeight + (document.pointerLockElement ? ', mouse held' : ', mouse free'))(document.querySelector('canvas'))`));
};
await shown();
await pictures(90); await shot('title');
await tap('ArrowDown'); await shot('one-down'); await tap('ArrowUp');
await tap('Enter'); await shown(); await pictures(150); await shot('begun');
await key('rawKeyDown', 'KeyW'); await pictures(54); await key('keyUp', 'KeyW'); await shot('walked');
await ask(`window.dispatchEvent(new MouseEvent('mousemove', { movementX: 500, movementY: 0 }))`); await pictures(18); await shot('turned');
await mouse('mousePressed', 900, 700, 'left'); await pictures(7); await shot('fired'); await mouse('mouseReleased', 900, 700, 'left');
await call('Emulation.setDeviceMetricsOverride', { width: 1100, height: 900, deviceScaleFactor: 1, mobile: false }); await pictures(42); await shot('narrow');
await call('Emulation.clearDeviceMetricsOverride'); await pictures(30);
await ask('window.dispatchEvent(new Event("blur"))'); await pictures(36); await shot('paused');
// Settings, down to the resolution, and to its lowest; then the page anew.
await tap('ArrowDown'); await tap('Enter'); for (let i = 0; i < 5; i++) await tap('ArrowDown');
for (let i = 0; i < 10; i++) await tap('ArrowLeft'); await shot('coarse');
await tap('ArrowDown'); await tap('ArrowLeft'); await shot('hold-off');
await tap('Escape'); await pictures(18); console.log('kept: ' + JSON.stringify(await ask(`localStorage['bloom-high-water/settings.txt']`)));
await tap('Escape'); await pictures(90); await shot('went-on-coarse');
await ask('window.before = true'); await call('Page.reload'); await until(() => ask('!window.before'));
await shown();
await pictures(90); await tap('ArrowDown'); await tap('Enter'); await shown(); await pictures(24); await shot('after-reload');
console.log('kept: ' + JSON.stringify(await ask(`localStorage['bloom-high-water/settings.txt']`)));
await stop(); process.exit(0);
