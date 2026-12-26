#!/usr/bin/env node
// Does the game hold the mouse whenever it is being played? A real mouse on a
// desktop nobody sees, and Esc as the browser itself gets it. It needs grim,
// wtype and niri. (Other keys go in by the inspector: wtype's have no place on
// a keyboard, which is what the game reads.)
//
//   node web/tools/held.mjs OUTDIR        DIST=folder to try another build
//   node web/tools/held.mjs OUTDIR hasty  a hand in a hurry: Esc and a click while
//                                         the game prepares, W held while it resumes
//
// Leaves with 1 if any line says WRONG. The photographs show the arrow too.
import { spawnSync } from 'node:child_process'; import { open } from './page.mjs'; import { mouse } from './mouse.mjs';
const out = process.argv[2], { call, ask, until, pictures, desktop, stop } = await open(out, ['--niri', '--screen', '1280x800']);
const at = desktop.lastIndexOf('/'), env = { ...process.env, XDG_RUNTIME_DIR: desktop.slice(0, at), WAYLAND_DISPLAY: desktop.slice(at + 1) };
const m = await mouse(desktop), here = (name, ...a) => { const r = spawnSync(name, a, { env }); if (r.status) throw new Error(`${name}: ${r.stderr}`); };
await until(() => ask(`document.getElementById('note')?.hidden && document.querySelector('canvas').width > 300`));
await ask(`window.asked = []; for (const n of ['pointerlockchange', 'pointerlockerror']) document.addEventListener(n, () => asked.push(n.slice(11) + (document.pointerLockElement ? ' held' : ' free'))); 1`);
let n = 0, wrong = 0;
const shot = what => here('grim', '-c', `${out}/${String(++n).padStart(2, '0')}-${what}.png`);
// x and y as the game's own pages have them: 900 high, from the middle.
const to = async (x, y) => { const [w, h, top] = await ask('[innerWidth, innerHeight, outerHeight - innerHeight]'); m.to(Math.round(w / 2 + x * h / 900), Math.round(top + h / 2 + y * h / 900), w, h + top); await pictures(6); };
const click = async () => { m.press(true); await pictures(4); m.press(false); };
const key = async (code, k, windowsVirtualKeyCode) => { const e = { code, key: k, windowsVirtualKeyCode }; await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...e }); await pictures(4); await call('Input.dispatchKeyEvent', { type: 'keyUp', ...e }); };
const turn = async () => { for (let i = 0; i < 10; i++) { m.by(20, 0); await pictures(1); } };
const played = () => until(() => ask(`document.getElementById('note').hidden`));
const say = async (what, held, arrow, word = false) => {
    const is = await ask(`({ held: !!document.pointerLockElement, arrow: document.querySelector('canvas').style.cursor !== 'none', word: !(document.getElementById('free')?.hidden ?? true), asked: asked.splice(0).join(', ') })`);
    const good = is.held === held && is.arrow === arrow && is.word === word; if (!good) wrong++;
    console.log(good ? 'right' : 'WRONG', what + ':', is.held ? 'held' : 'free', is.arrow ? 'with the arrow' : 'no arrow', is.word ? 'and a word about it' : '', `[${is.asked}]`); shot(what.replace(/\W+/g, '-'));
};
if (process.argv[3] === 'hasty') {
    // Every request is counted: Chrome turns away a page that makes more than ten in two seconds.
    await ask(`{ const C = HTMLCanvasElement.prototype, was = C.requestPointerLock; window.asks = []; window.noes = [];
        C.requestPointerLock = function (...a) { asks.push(performance.now()); const p = was.apply(this, a); p?.catch(e => noes.push(e.name + ': ' + e.message)); return p; }; 1 }`);
    const wait = ms => new Promise(r => setTimeout(r, ms));
    await pictures(60); await to(-324, 146); await click(); await until(() => ask(`!document.getElementById('note').hidden && !!document.pointerLockElement`));
    here('wtype', '-k', 'Escape'); await until(() => ask('!document.pointerLockElement')); await click(); await until(() => ask('!!document.pointerLockElement'));
    if (await ask(`document.getElementById('note').hidden`)) throw new Error('the game was ready too soon to try this');
    await say('Esc and a click while it prepares', true, false); await played(); await pictures(60); await say('and it plays on', true, false);
    const w = { code: 'KeyW', key: 'w', windowsVirtualKeyCode: 87 };
    for (const ms of [0, 300, 700, 1100, 1400]) {
        await ask('asks.length = noes.length = 0; 1');
        here('wtype', '-k', 'Escape'); await until(() => ask(`document.querySelector('canvas').style.cursor !== 'none'`)); await pictures(6); await wait(ms); await to(-611, -188); await click();
        for (let i = 0; i < 75; i++) { await call('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...w, autoRepeat: i > 0 }); await wait(33); }
        await call('Input.dispatchKeyEvent', { type: 'keyUp', ...w });
        const { asks, noes } = await ask('({ asks, noes })'), most = Math.max(0, ...asks.map(a => asks.filter(b => b >= a && b < a + 2000).length)), many = noes.some(x => /Too many/.test(x));
        if (many || most > 6) wrong++;
        console.log(many || most > 6 ? 'WRONG' : 'right', `asked ${asks.length} times, at most ${most} in two seconds; refused: ${[...new Set(noes)].join('; ') || 'never'}`);
        await say(`Resume ${ms} ms after Esc with W held`, true, false);
    }
    m.close(); await stop(); console.log(wrong ? `${wrong} WRONG` : 'all right'); process.exit(wrong ? 1 : 0);
}
await pictures(60); await say('title', false, true);
await to(-324, 146); await click(); await until(() => ask(`!document.getElementById('note').hidden && !!document.pointerLockElement`)); await say('Play clicked, still preparing', true, false);
here('wtype', '-k', 'Escape'); await until(() => ask('!document.pointerLockElement')); await played(); await pictures(20); await say('Esc while it prepared pauses', false, true);
await to(-611, -188); await click(); await pictures(100); await say('Resume clicked', true, false);
await turn(); await say('turned', true, false);
here('wtype', '-k', 'Escape'); await pictures(40); await say('paused with Esc', false, true);
await until(() => ask('!navigator.userActivation.isActive')); // the last click no longer counts
await key('Escape', 'Escape', 27); await pictures(4); await say('resumed with Esc', false, false);
await turn(); await say('turned all the same', false, false); await pictures(90); await say('still no click', false, false, true);
await key('KeyW', 'w', 87); await pictures(20); await say('a key pressed', true, false);
here('wtype', '-k', 'Escape'); await pictures(12); await to(-611, -188); await click(); await pictures(150); await say('Resume clicked soon after Esc', true, false);
here('wtype', '-k', 'Escape'); await pictures(120); await key('Escape', 'Escape', 27); await pictures(10); await click(); await pictures(20); await say('Esc twice then a shot', true, false);
m.close(); await stop(); console.log(wrong ? `${wrong} WRONG` : 'all right'); process.exit(wrong ? 1 : 0);
