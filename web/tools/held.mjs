#!/usr/bin/env node
// Does the game hold the mouse whenever it is being played? A real mouse on a
// desktop nobody sees, and Esc as the browser itself gets it. It needs grim,
// wtype and niri. (Other keys go in by the inspector: wtype's have no place on
// a keyboard, which is what the game reads.)
//
//   node web/tools/held.mjs OUTDIR        DIST=folder to try another build
//   node web/tools/held.mjs OUTDIR hasty  a hand in a hurry: Esc and a click while
//                                         the game prepares, W held while it resumes
//   node web/tools/held.mjs OUTDIR away   a second window beside it, and one that comes
//                                         up over the pointer. Chrome says that it holds
//                                         the mouse even when the desktop has let it go,
//                                         so here the movements that arrive are counted.
//                                         Needs alacritty.
//
// Leaves with 1 if any line says WRONG. The photographs show the arrow too.
import { spawn, spawnSync } from 'node:child_process'; import fs from 'node:fs'; import { open } from './page.mjs'; import { mouse } from './mouse.mjs';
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
    // The page itself lets go, as at a death, far from where the mouse was taken; then a key and no movement.
    await turn(); await ask('document.exitPointerLock(); 1'); await pictures(40); await say('let go by the page', false, true);
    await key('Enter', 'Enter', 13); await pictures(40); await say('Enter without touching the mouse', true, false);
    m.close(); await stop(); console.log(wrong ? `${wrong} WRONG` : 'all right'); process.exit(wrong ? 1 : 0);
}
if (process.argv[3] === 'away') {
    const room = env.XDG_RUNTIME_DIR, wait = ms => new Promise(r => setTimeout(r, ms)); delete env.DISPLAY;
    env.NIRI_SOCKET = room + '/' + fs.readdirSync(room).find(f => /^niri.*sock$/.test(f));
    const niri = (...a) => { const r = spawnSync('niri', ['msg', ...a], { env }); if (r.status) throw new Error(`niri ${a.join(' ')}: ${r.stderr}`); return String(r.stdout); };
    await ask(`window.far = 0; document.addEventListener('mousemove', e => { far += e.movementX; }, true); 1`);
    const drift = async (dx, times) => { for (let i = 0; i < times; i++) { m.by(dx, 0); await wait(12); } };
    // 2000 to the right, more than any window here is wide.
    const push = async (what, held) => {
        await ask('far = 0; 1'); await drift(50, 40); await wait(300);
        const is = await ask(`({ far, held: !!document.pointerLockElement, word: !document.getElementById('free').hidden })`), good = is.held === held && (!held || is.far === 2000) && is.word === !held; if (!good) wrong++;
        console.log(good ? 'right' : 'WRONG', what + ':', is.held ? `held, ${is.far} of 2000 arrived` : 'free', is.word ? 'and a word about it' : ''); shot(what.replace(/\W+/g, '-'));
    };
    // The first line of the pause menu, however wide the window is. (outerHeight is wrong for a while after a change.)
    const resume = async () => { const h = await ask('innerHeight'); m.to(120, Math.round(800 - h + h * .291), 1280, 800); await wait(120); await click(); };
    await pictures(60); await to(-324, 146); await click(); await until(() => ask(`document.getElementById('note').hidden && !!document.pointerLockElement`)); await wait(1500);
    await push('played', true);
    fs.appendFileSync(room + '/niri.kdl', 'window-rule { match app-id="Over"; open-floating true; open-focused false; }\n'); await wait(800);
    const over = spawn('alacritty', ['--class', 'Over', '-o', 'window.dimensions={columns=130,lines=36}'], { env, stdio: 'ignore' }); await wait(1300);
    await drift(50, 30); await wait(1200); // the leap that gives it away, and the mouse taken again
    await push('something came up over the pointer', true);
    over.kill(); await wait(700); await push('and went', true);
    const id = niri('windows').match(/Window ID (\d+)/)[1], beside = spawn('alacritty', [], { env, stdio: 'ignore' }); await wait(1000);
    niri('action', 'set-column-width', '30%'); niri('action', 'focus-window', '--id', id); niri('action', 'set-column-width', '70%'); await wait(800);
    await resume(); await wait(1800); await push('beside another window', true);
    here('wtype', '-k', 'Escape'); await wait(250); await resume(); await drift(30, 40); await wait(1800); await push('Resume and at once over to the other window', false);
    await key('KeyW', 'w', 87); await wait(600); await push('a key pressed there', false);
    await drift(-30, 60); await wait(200); await key('KeyW', 'w', 87); await wait(700); await push('back, and a key', true);
    beside.kill(); m.close(); await stop(); console.log(wrong ? `${wrong} WRONG` : 'all right'); process.exit(wrong ? 1 : 0);
}
await pictures(60); await say('title', false, true);
await to(-324, 146); await click(); await until(() => ask(`!document.getElementById('note').hidden && !!document.pointerLockElement`)); await say('Play clicked, still preparing', true, false);
here('wtype', '-k', 'Escape'); await until(() => ask('!document.pointerLockElement')); await played(); await pictures(20); await say('Esc while it prepared pauses', false, true);
await to(-611, -188); await click(); await pictures(100); await say('Resume clicked', true, false);
await turn(); await say('turned', true, false);
here('wtype', '-k', 'Escape'); await pictures(40); await say('paused with Esc', false, true);
await until(() => ask('!navigator.userActivation.isActive')); // the last click no longer counts
await key('Escape', 'Escape', 27); await pictures(60); await say('Esc again: it waits for the mouse', false, true, true);
await turn(); await say('no click, no play', false, true, true);
await key('KeyW', 'w', 87); await pictures(20); await say('a key pressed', true, false);
here('wtype', '-k', 'Escape'); await pictures(12); await to(-611, -188); await click(); await pictures(150); await say('Resume clicked soon after Esc', true, false);
here('wtype', '-k', 'Escape'); await pictures(120); await key('Escape', 'Escape', 27); await pictures(10); await click(); await pictures(20); await say('Esc twice then a shot', true, false);
m.close(); await stop(); console.log(wrong ? `${wrong} WRONG` : 'all right'); process.exit(wrong ? 1 : 0);
