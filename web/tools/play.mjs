#!/usr/bin/env node
// Runs the browser version with nobody watching, and keeps what it says.
//
//   node web/tools/play.mjs OUTDIR [--soft] [--keep] [--time SECONDS] [--slow MBIT] [NAME=VALUE ...]
//
// Leaves with 0 when the page came to its end, 1 when something went wrong, and
// 124 when nothing had come of it after --time seconds (default 1800). That is
// only a guard against hangs: other people's work can slow this machine to any
// degree, so 124 means "not known", never that the page failed.
//
// NAME=VALUE goes into the page's address: BLOOM_REPLAY=1, BLOOM_SIZE=1920x1080.
// Photographs land in OUTDIR as 01.png and so on, the log in OUTDIR/log.txt.
// Chrome runs in a desktop of its own that has no screen (sway, headless), with
// a profile of its own, on the real card, and plays into a sound system of its
// own that has no speaker (PipeWire); if that is not there, or ends, the run stops,
// so nothing is ever heard on the desktop. sound=at-once lets sound begin without a
// click; with BLOOM_PROFILE=1 the log then counts its gaps. --soft draws on the processor
// instead. --keep leaves the profile, to time a second visit. --slow serves the
// files no faster than that many megabits a second, packed as a real server would.
// --screen 1280x720 makes the desktop smaller, to need less of the card's memory.
// --niri puts the niri desktop between, and Chrome in an ordinary window of it.
// --blank opens an empty page first: see page.mjs.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib';
import { spawn as start, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2), out = path.resolve(args.shift());
const flag = n => { const i = args.indexOf(n); if (i < 0) return false; args.splice(i, 1); return true; };
const soft = flag('--soft'), blank = flag('--blank'), niri = flag('--niri'), keep = flag('--keep'), t = args.indexOf('--time'), limit = t < 0 ? 1800 : +args.splice(t, 2)[1];
const u = args.indexOf('--slow'), slow = u < 0 ? 0 : +args.splice(u, 2)[1] * 125000; let free = 0;
const r = args.indexOf('--screen'), screen = r < 0 ? '3440x1440' : args.splice(r, 2)[1];
const dist = process.env.DIST ? path.resolve(process.env.DIST) + '/' : fileURLToPath(new URL('../dist/', import.meta.url));
fs.mkdirSync(out, { recursive: true }); fs.rmSync(out + '/sound.pcm', { force: true });
const log = fs.createWriteStream(out + '/log.txt'), profile = out + '/profile';
const TYPES = { html: 'text/html', js: 'text/javascript', wasm: 'application/wasm', json: 'application/json' };

function png(file, w, h, rgba) {
    const table = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ n >>> 1 : n >>> 1; return n; });
    const crc = b => { let c = ~0; for (const x of b) c = table[(c ^ x) & 255] ^ c >>> 8; return ~c >>> 0; };
    const chunk = (type, data) => { const b = Buffer.concat([Buffer.from(type), data]), o = Buffer.alloc(8 + b.length); o.writeUInt32BE(data.length); b.copy(o, 4); o.writeUInt32BE(crc(b), 4 + b.length); return o; };
    const head = Buffer.alloc(13); head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
    const rows = Buffer.alloc((w * 3 + 1) * h);
    for (let y = 0, o = 0; y < h; y++) { o++; for (let x = 0; x < w; x++) for (let c = 0; c < 3; c++) rows[o++] = rgba[(y * w + x) * 4 + c]; }
    fs.writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(rows, { level: 1 })), chunk('IEND', Buffer.alloc(0))]));
}
let chrome, sway, others = [], over = false;
// However this program ends, even killed, what it started ends with it.
const spawn = (name, more, how) => start('setpriv', ['--pdeathsig', 'KILL', name, ...more], how);
function stop(code, why) {
    if (over) return; over = true;
    if (why) console.log(why);
    // Each part has gone before the next is told to, and before its files go.
    const gone = async (o, guard = 60000) => {
        if (!o?.pid || o.exitCode !== null || o.signalCode !== null) return;
        const left = new Promise(r => o.once('exit', r)), late = setTimeout(() => o.kill('SIGKILL'), guard);
        o.kill(); await left; clearTimeout(late);
    };
    (async () => {
        await gone(chrome); await gone(sway); await Promise.all(others.map(o => gone(o)));
        const away = d => { try { fs.rmSync(d, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 }); } catch (e) { console.log('left behind: ' + e.message); } };
        if (!keep) away(profile);
        if (room) away(room);
        log.end(() => process.exit(code));
    })();
}
// Waits for the thing itself. Only a hang ever gets as far as the guard.
async function until(there, what, guard = 600) {
    for (const from = Date.now(); !over; await new Promise(r => setTimeout(r, 100))) {
        const it = there(); if (it) return it;
        if (Date.now() - from > guard * 1000) stop(124, `not known: ${what} was not there after ${guard} s`);
    }
}
for (const s of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(s, () => stop(0, 'asked to stop'));
process.stdout.on('error', () => stop(1)); // nobody reads any more
const server = http.createServer((q, r) => {
    const url = new URL(q.url, 'http://x');
    if (q.method === 'POST') {
        const parts = []; q.on('data', d => parts.push(d));
        q.on('end', () => {
            const body = Buffer.concat(parts), p = url.searchParams; r.end();
            if (url.pathname === '/log') { log.write(body); process.stdout.write(body.toString().split('\n').filter(l => /^(BLOOM|FAILED|ready|starting over|WebGPU|cloth)/.test(l)).map(l => l + '\n').join('')); }
            if (url.pathname === '/sound') fs.appendFileSync(out + '/sound.pcm', body); // 16 bits, two channels, 48 kHz
            if (url.pathname === '/photo') {
                const [w, h, row] = ['w', 'h', 'row'].map(k => +p.get(k)), rgba = Buffer.alloc(w * h * 4), turn = p.get('format').startsWith('bgra');
                for (let y = 0; y < h; y++) body.copy(rgba, y * w * 4, y * row, y * row + w * 4);
                if (turn) rgba.swap32(), rgba.forEach((_, i) => { if (i % 4 === 0) { const [a, b, c, d] = rgba.subarray(i, i + 4); rgba[i] = b; rgba[i + 1] = c; rgba[i + 2] = d; rgba[i + 3] = a; } });
                png(`${out}/${String(p.get('n')).padStart(2, '0')}.png`, w, h, rgba);
            }
            if (url.pathname === '/done') stop(0, 'done');
            if (url.pathname === '/failed') stop(1, 'FAILED ' + body);
        });
        return;
    }
    const file = path.join(dist, path.normalize(url.pathname.replace(/\/$/, '/index.html')));
    if (!file.startsWith(dist) || !fs.existsSync(file)) { r.statusCode = 404; r.end(); return; }
    r.setHeader('content-type', TYPES[file.split('.').pop()] ?? 'application/octet-stream');
    if (!slow) { fs.createReadStream(file).pipe(r); return; }
    let body = fs.readFileSync(file);
    if (/\.(wasm|js|html)$/.test(file)) { body = zlib.brotliCompressSync(body, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } }); r.setHeader('content-encoding', 'br'); }
    // One line for all: whoever asks waits for what is already on it.
    (async () => {
        for (let at = 0; at < body.length; at += 16384) {
            free = Math.max(free, performance.now()) + 16384 / slow * 1000;
            await new Promise(r => setTimeout(r, free - performance.now())); r.write(body.subarray(at, at + 16384));
        }
        r.end();
    })();
});
let room;
server.listen(0, '127.0.0.1', async () => {
    const at = `http://127.0.0.1:${server.address().port}`, address = `${at}/?` + new URLSearchParams([...args.map(a => [a.slice(0, a.indexOf('=')), a.slice(a.indexOf('=') + 1)]), ['report', at]]);
    // The driver's own store of built shaders starts empty with the profile, so a
    // first visit here is a first visit, and nobody else's store fills up.
    fs.mkdirSync(profile + '/driver', { recursive: true });
    const env = { ...process.env, __GL_SHADER_DISK_CACHE_PATH: profile + '/driver' }; delete env.DISPLAY; delete env.WAYLAND_DISPLAY;
    const flags = [`--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
        '--disable-backgrounding-occluded-windows'];
    // The name of a socket may be no longer than 108 letters, so not in OUTDIR.
    room = fs.mkdtempSync(`${process.env.XDG_RUNTIME_DIR}/bw-`);
    for (const n of ['DBUS_SESSION_BUS_ADDRESS', 'PIPEWIRE_REMOTE', 'PULSE_SINK', 'PULSE_COOKIE']) delete env[n];
    Object.assign(env, { XDG_RUNTIME_DIR: room, PIPEWIRE_RUNTIME_DIR: room, PULSE_RUNTIME_PATH: room + '/pulse', PULSE_SERVER: `unix:${room}/pulse/native`, ALSA_CONFIG_PATH: '/dev/null' });
    const module = (name, more = '') => `{ name = libpipewire-module-${name} ${more} }`;
    fs.writeFileSync(room + '/quiet.conf', `context.properties = { support.dbus = false core.daemon = true core.name = pipewire-0 default.clock.rate = 48000 default.clock.quantum = 256 default.clock.min-quantum = 128 }
context.spa-libs = { audio.convert.* = audioconvert/libspa-audioconvert support.* = support/libspa-support }
context.modules = [ ${module('rt', 'args = { nice.level = -11 } flags = [ ifexists nofail ]')} ${['protocol-native', 'metadata', 'spa-node-factory', 'client-node', 'client-device', 'access', 'adapter', 'link-factory', 'session-manager'].map(m => module(m)).join(' ')} ]
context.objects = [ { factory = adapter args = { factory.name = support.null-audio-sink node.name = nowhere media.class = Audio/Sink audio.position = [ FL FR ] object.linger = true } } ]
`);
    const quiet = { env: { ...env, XDG_STATE_HOME: room, XDG_CONFIG_HOME: room }, stdio: 'ignore' };
    // Chrome may start only when this sound system answers and has the one outlet
    // that leads nowhere. Should any part of it end later, Chrome is killed at once.
    const part = (name, ...more) => {
        const o = spawn(name, more, quiet); others.push(o);
        for (const e of ['exit', 'error']) o.on(e, () => { if (!over) { chrome?.kill('SIGKILL'); stop(1, 'the silent sound system ended: ' + name); } });
    };
    part('pipewire', '-c', room + '/quiet.conf'); await until(() => fs.existsSync(room + '/pipewire-0'), 'the silent sound system');
    if (over) return;
    part('wireplumber', '-p', 'policy'); part('pipewire', '-c', 'pipewire-pulse.conf');
    const outlets = () => (spawnSync('pactl', ['list', 'short', 'sinks'], { env, timeout: 60000 }).stdout ?? '').toString().trim().split('\n').map(l => l.split('\t')[1]).join();
    let heard = '';
    await until(() => fs.existsSync(room + '/pulse/native') && (heard = outlets()) && heard !== 'auto_null', 'the silent sound system');
    if (over) return;
    if (heard !== 'nowhere') return stop(1, `not a silent sound system (outlets: ${heard}), so Chrome was not started`);
    if (args.includes('sound=at-once')) flags.push('--autoplay-policy=no-user-gesture-required');
    if (soft) flags.push('--headless=new', '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-unsafe-swiftshader');
    else {
        fs.writeFileSync(room + '/config', `output HEADLESS-1 resolution ${screen}@60Hz position 0 0\ndefault_border none\nxwayland disable\n`);
        Object.assign(env, { WLR_BACKENDS: 'headless', WLR_LIBINPUT_NO_DEVICES: '1' });
        sway = spawn('sway', ['--unsupported-gpu', '-c', room + '/config'], { env, stdio: ['ignore', 'ignore', fs.openSync(out + '/sway.log', 'w')] });
        sway.on('exit', () => stop(1, 'no desktop, see sway.log'));
        env.WAYLAND_DISPLAY = await until(() => fs.readdirSync(room).find(n => /^wayland-\d+$/.test(n)), 'the desktop without a screen');
        if (over) return;
        if (niri) {
            fs.writeFileSync(room + '/niri.kdl', 'hotkey-overlay { skip-at-startup; }\nprefer-no-csd\nlayout { gaps 0; focus-ring { off; }; default-column-width { proportion 1.0; }; }\n');
            const outer = env.WAYLAND_DISPLAY, inner = spawn('niri', ['-c', room + '/niri.kdl'], { env, stdio: ['ignore', 'ignore', fs.openSync(out + '/niri.log', 'w')] });
            others.push(inner); inner.on('exit', () => stop(1, 'no niri, see niri.log'));
            env.WAYLAND_DISPLAY = await until(() => fs.readdirSync(room).find(n => /^wayland-\d+$/.test(n) && n !== outer), 'niri');
            if (over) return;
        }
        flags.push('--ozone-platform=wayland', niri ? '--start-maximized' : '--kiosk', '--enable-webgpu-developer-features');
    }
    if (process.env.CHROME_FLAGS) flags.push(...process.env.CHROME_FLAGS.split(' '));
    if (over) return;
    if (blank) { console.log('address ' + address); if (!soft) console.log(`desktop ${room}/${env.WAYLAND_DISPLAY}`); } // for page.mjs, which opens it
    chrome = spawn('/opt/google/chrome/chrome', [...flags, blank ? 'about:blank' : address], { env, stdio: ['ignore', 'ignore', fs.openSync(out + '/chrome.log', 'w')] });
    chrome.on('exit', c => stop(1, 'Chrome left with ' + c));
    setTimeout(() => stop(124, `not known: still going after ${limit} s`), limit * 1000);
});
