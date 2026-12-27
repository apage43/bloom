// The browser's half of the game: what native/host.c is to the desktop.
// Every BLOOM_... switch of native works in the address: ?BLOOM_REPLAY=live
import * as M from './memory.js';
import { openCard } from './card.js';
import { Geometry } from './geometry.js';
import { Flesh } from './flesh.js';
import { Letters } from './ui.js';
import { Renderer } from './render.js';
import { Input } from './input.js';
import { Sound } from './sound.js';
import { stream } from './packs.js';
import * as shelf from './shelf.js';
import { cannot, there, FULL, SLOW } from './trouble.js';

const options = Object.fromEntries(new URLSearchParams(location.search));
const canvas = document.getElementById('screen'), note = document.getElementById('note');
const progress = document.getElementById('progress'), about = document.getElementById('about');
const report = location.hostname === '127.0.0.1' && options.report; // where tools/play.mjs listens, when it runs us
about.addEventListener('mousedown', e => e.stopPropagation()); // not a shot
let stopped = false, log = [], posts = [];
const post = (path, body) => { const p = fetch(`${report}/${path}`, { method: 'POST', body }).catch(() => {}); posts.push(p); return p; };
function say(line) { console.log(line); if (report) { log.push(line); if (log.length > 400) flushLog(); } }
function flushLog() { if (log.length) post('log', log.join('\n') + '\n'); log = []; }
if (report) setInterval(flushLog, 1000); // so that a page that hangs has still said how far it got
// The line in the middle, or none. Once something went wrong nothing else may
// take its place there.
function tell(text) { if (stopped) return; note.textContent = text ?? ''; note.hidden = !text; }
async function end(why) {
    if (stopped) return;
    stopped = true;
    if (why) { say('FAILED ' + why); note.textContent = /OUT_OF_\w*MEMORY|out of memory/i.test(why) ? FULL : why.replace(/^\w*Error: |\n\s+at [^]*/g, ''); note.hidden = about.hidden = false; }
    if (report) { flushLog(); await Promise.all(posts); post(why ? 'failed' : 'done', why ?? ''); }
}
window.addEventListener('error', e => end(String(e.error?.stack ?? e.message)));
window.addEventListener('unhandledrejection', e => end(String(e.reason?.stack ?? e.reason)));

class Host {
    constructor(card, renderer, geometry, flesh, letters, sound) {
        Object.assign(this, { card, renderer, geometry, flesh, letters, sound, input: new Input(canvas), mode: 0, beat: 0, waits: [] });
        const size = /^(\d+)x(\d+)$/.exec(options.BLOOM_SIZE ?? '');
        this.fixed = size && [+size[1], +size[2]];
        [this.width, this.height] = this.fixed ?? [1440, 810];
        this.screen = canvas.getContext('webgpu');
        this.screen.configure({ device: card.device, format: card.format, alphaMode: 'opaque', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
        if (!this.fixed) new ResizeObserver(([e]) => {
            const s = e.devicePixelContentBoxSize?.[0];
            const w = s?.inlineSize ?? Math.round(e.contentRect.width * devicePixelRatio), h = s?.blockSize ?? Math.round(e.contentRect.height * devicePixelRatio);
            const part = Math.min(1, Math.sqrt(card.most / Math.max(1, w * h)));
            this.width = Math.max(1, Math.floor(w * part)); this.height = Math.max(1, Math.floor(h * part));
        }).observe(canvas);
        this.breath = performance.now();
    }
    get replay() { return this.mode !== 0; }
    get timing() { return this.mode === 4 || this.mode === 5; }
    // The page's next picture. A replay that only takes photographs does not
    // wait for the screen, but lets the page breathe now and then. Nor does the
    // part of a timed replay that is skipped and never drawn.
    async next() {
        if (!this.replay || (this.mode === 5 && this.shown && !options.BLOOM_UNCAPPED)) {
            this.shown = false; this.then_ = await new Promise(requestAnimationFrame); return;
        }
        if (performance.now() - this.breath > 40) { await new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); }); this.breath = performance.now(); }
    }
    async poll(at) {
        if (stopped) await new Promise(() => {});
        await this.next();
        if (!this.replay && this.input.waiting) {
            while (this.input.waiting) await this.next();
            this.input.reset(); this.input.hand.edges = 0; this.then = performance.now();
        }
        const now = performance.now(), v = M.view(), got = this.input.take();
        const elapsed = this.replay ? 1 / 60 : Math.max(0, now - (this.then ?? now)) * 1e-3;
        this.then = now; this.sampled = now;
        at >>>= 0;
        const h = got.hand;
        [elapsed, got.dx, got.dy, this.width / this.height].forEach((x, i) => v.setFloat64(at + i * 8, x, true));
        v.setBigInt64(at + 32, BigInt(this.replay ? 0 : got.bits), true);
        v.setInt32(at + 40, this.width, true); v.setInt32(at + 44, this.height, true);
        [h.x, h.y, h.wheel].forEach((x, i) => v.setFloat64(at + 48 + i * 8, x, true));
        [h.held, h.edges, h.moved].forEach((x, i) => v.setBigInt64(at + 72 + i * 8, BigInt(x), true));
    }
    async present(snap) {
        const { device } = this.card, [w, h] = [this.renderer.wide, this.renderer.high];
        let texture; this.shown = true;
        if (this.replay && (!this.timing || options.BLOOM_UNCAPPED)) {
            // Nobody is watching: draw to a picture of our own, not to the page.
            if (!this.own || this.own.width !== w || this.own.height !== h) this.own = device.createTexture({ size: [w, h], format: this.card.format, usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
            texture = this.own;
        } else {
            if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
            texture = this.screen.getCurrentTexture();
        }
        const card = this.renderer.present(texture.createView());
        if (options.BLOOM_PROFILE === 'tally' && this.flesh.present()) this.waits.push(this.flesh.tally(say));
        const sent = performance.now(), beat = this.beat;
        if (this.replay && this.renderer.pacing && !this.timing) say(`rows ${this.renderer.h}`); // for films under BLOOM_HOLD=1
        if (!this.first) { this.first = sent; say(`first picture after ${sent.toFixed(0)} ms`); }
        if (!ready) device.queue.onSubmittedWorkDone().then(() => { if (!stopped && this.renderer.done === this.renderer.all) { ready = true; delete sessionStorage.again; delete sessionStorage.refused; } });
        if (snap > 0 && !options.BLOOM_NOSAVE) this.waits.push(this.photograph(texture, w, h, snap));
        // BLOOM_REPLAY=video: `every=15` keeps one picture in fifteen, two a second.
        if (snap < 0) { this.film = (this.film ?? -1) + 1; if (this.film % (options.every ?? 1) === 0) await this.photograph(texture, w, h, String(this.film).padStart(4, '0')); }
        if (this.timing) {
            const { sampled, built } = this, tally = this.renderer.tally, rows = this.renderer.h;
            const told = async () => {
                const c = await card, whole = performance.now() - sampled;
                say(`frame ${beat} ${whole.toFixed(4)} build ${(built - sampled).toFixed(2)} submit ${(sent - built).toFixed(2)} card ${(c?.card ?? 0).toFixed(2)} rows ${rows} pace ${(c?.pace ?? 0).toFixed(2)}`);
                if (c && options.BLOOM_PROFILE === 'pass') say('laps ' + Object.entries(c.laps).map(([n, t]) => `${n} ${t.toFixed(2)}`).join(' ') + ` batches ${tally.batches} draws ${tally.draws}`);
            };
            // Uncapped, one frame at a time, as native's glFinish has it.
            if (options.BLOOM_UNCAPPED) { await device.queue.onSubmittedWorkDone(); await told(); }
            else { this.waits.push(told()); if (this.waits.length > 200) this.waits.splice(0, 100); }
            if (this.last_) (this.gaps ??= []).push(this.then_ - this.last_);
            this.last_ = this.then_;
        }
    }
    async photograph(texture, w, h, snap) {
        const { device } = this.card, row = Math.ceil(w * 4 / 256) * 256;
        const back = device.createBuffer({ size: row * h, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }), e = device.createCommandEncoder();
        e.copyTextureToBuffer({ texture }, { buffer: back, bytesPerRow: row }, [w, h]);
        device.queue.submit([e.finish()]);
        await back.mapAsync(GPUMapMode.READ);
        if (report) await post(`photo?n=${snap}&w=${w}&h=${h}&row=${row}&format=${this.card.format}`, back.getMappedRange().slice(0));
        back.unmap(); back.destroy();
    }
    async close() {
        await Promise.all(this.waits); await this.closing; await shelf.settled();
        if (this.gaps) say('gaps ' + this.gaps.map(g => g.toFixed(1)).join(' '));
        document.exitPointerLock?.();
        await end();
        note.textContent = 'Thank you for playing.\nReload the page to play again.'; note.hidden = false;
    }
    // Something is to be drawn whose pipelines are still being built.
    async hold(keys) {
        const { renderer } = this, told = () => tell(`Preparing ${renderer.done} of ${renderer.all}`), again = setInterval(told, 100), from = performance.now();
        told();
        try { await renderer.until(keys); } finally { clearInterval(again); tell(); }
        this.input.reset(); this.input.hand.edges = 0; // whatever the hand did meanwhile was not meant for the game, but for Esc
        this.then = performance.now(); say(`held for ${(this.then - from).toFixed(0)} ms: ${keys.join(' ')}`);
    }
    imports() {
        const { card, renderer, geometry, flesh, letters, input, sound } = this;
        return {
            bl_web_options: (at, n) => {
                const text = new TextEncoder().encode(Object.entries({ BLOOM_SETTINGS: '/kept/settings.txt', BLOOM_STAYS: '1', ...options }).filter(([k]) => k.startsWith('BLOOM_')).map(([k, v]) => `${k}=${v}`).join('\n'));
                M.bytes(at, n).set(text.subarray(0, n)); return BigInt(Math.min(n, text.length));
            },
            // The settings are native's own text, kept by the browser. A page that may
            // not keep anything still plays.
            bl_web_kept: (at, n) => { let text; try { text = localStorage[KEPT]; } catch {} const b = new TextEncoder().encode(this.kept = text ?? ''); M.bytes(at, n).set(b.subarray(0, n)); return BigInt(Math.min(n, b.length)); },
            bl_web_keep: (at, n) => { const text = new TextDecoder().decode(M.bytes(at, n)); if (text !== this.kept) { this.kept = text; try { localStorage[KEPT] = text; } catch {} } },
            bl_web_run_length: () => BigInt(shelf.run.length), bl_web_take_run: (at, n) => { M.bytes(at, n).set(shelf.run.subarray(0, Number(n))); },
            bl_web_put_run: (at, n) => shelf.put(M.bytes(at, n)),
            bl_open: mode => {
                this.mode = Number(mode); this.then = performance.now();
                if (!this.replay) renderer.watched = () => { const hint = document.getElementById('hint'); hint.textContent = SLOW; hint.hidden = false; renderer.watched = null; say('told the player that the card is slow'); setTimeout(() => { hint.hidden = true; }, 12000); };
            },
            bl_poll: new WebAssembly.Suspending(at => this.poll(at)),
            bl_present: new WebAssembly.Suspending(snap => this.present(Number(snap))),
            bl_close: new WebAssembly.Suspending(() => this.close()),
            bl_capture_mouse: grab => { if (!this.replay) { input.capture(grab !== 0n); about.hidden = grab !== 0n; } },
            bl_reset_input: () => { input.reset(); this.then = performance.now(); },
            bl_beat: id => { this.beat = Number(id); },
            bl_materials: (pixels, _n, data) => renderer.materials(pixels, data),
            bl_mesh: (id, v, nv, i, ni) => geometry.mesh(Number(id), v, nv, i, ni),
            bl_instances: (slot, fixed, items, count) => geometry.instances(Number(slot), fixed !== 0n, items, count),
            // The rule in ui/hold.blood. A card or a browser that has no clock of its own
            // to read never brings news, and then all of the picture is drawn: how long
            // things take in the page says more about the rest of the computer.
            bl_ready: (at, words) => { [renderer.wide, renderer.high] = [this.width, this.height]; const s = M.ints(at, words); renderer.ready(Array.from({ length: words >> 1 }, (_, i) => [s[2 * i], s[2 * i + 1]])); },
            bl_pace: at => {
                if (!renderer.pacing) { renderer.pacing = true; if (!card.clock) say('This card does not say how long its work takes: always the whole picture.'); }
                const v = M.view(), { card: ms, high, turn } = renderer.pace; at >>>= 0;
                v.setFloat64(at, ms, true); v.setFloat64(at + 8, 0, true); v.setBigInt64(at + 16, BigInt(high), true); v.setBigInt64(at + 24, BigInt(turn), true);
            },
            bl_flesh: (...all) => flesh.upload(...all),
            bl_render: new WebAssembly.Suspending((...all) => {
                const draw = () => { this.built = performance.now(); renderer.wide = this.width; renderer.high = this.height; renderer.render(...all); };
                const missing = renderer.missing(all[0], all[5], all[6]);
                return missing.length ? this.hold(missing).then(draw) : draw();
            }),
            bl_ui_glyphs: at => letters.glyphs(at), bl_ui_batch: (at, n) => letters.batch(at, n),
            bl_audio_open: (mode, audible) => sound.open(mode, audible), bl_audio_decode: new WebAssembly.Suspending((at, n) => sound.decode(at, n)),
            bl_audio_start: (...all) => sound.start(...all), bl_audio_listen: at => sound.listen(at), bl_audio_play: at => sound.play(at),
            bl_audio_mix: dt => sound.mix(dt), bl_audio_close: () => { this.closing = sound.close(); }, bl_web_room: at => { sound.room = at; },
        };
    }
}
const KEPT = 'bloom-high-water/settings.txt';
// The little of an operating system the game's own library asks for. It has no
// files here: whatever it tries to open is not there.
function system() {
    let line = '';
    return {
        fd_read: () => 8, proc_exit: code => { throw new Error('exit ' + code); },
        fd_write: (_fd, list, n, wrote) => {
            const v = M.view(); let all = 0;
            for (let i = 0; i < n; i++) {
                const at = v.getUint32((list >>> 0) + 8 * i, true), size = v.getUint32((list >>> 0) + 8 * i + 4, true);
                line += new TextDecoder().decode(M.bytes(at, size)); all += size;
            }
            v.setUint32(wrote >>> 0, all, true);
            const lines = line.split('\n'); line = lines.pop(); lines.forEach(say);
            return 0;
        },
    };
}
async function start() {
    const why = cannot(); if (why) throw new Error(why);
    const t0 = performance.now(), took = {}, files = JSON.parse(document.getElementById('files').textContent);
    // A worker counts names from its own folder, so they are made whole here.
    for (const f of files.packs) f.url = new URL(f.url, location).href;
    files.decoder = new URL(files.decoder, location).href;
    const module = WebAssembly.compileStreaming(fetch(files.bloom).then(there)), first = files.packs[0], have = new Map(), text = name => new TextDecoder().decode(have.get(name));
    module.catch(e => e.gone && end(String(e.stack ?? e)));
    const opening = openCard(options, new Promise(yes => { files.shaders = yes; }));
    const kept = shelf.open();
    opening.catch(() => {}); // told below, once there is room for it
    for await (const { got, name, bytes } of stream(first)) {
        if (name) { have.set(name, bytes); if (name === 'shaders.json') files.shaders(JSON.parse(text(name))); }
        else tell(`Loading ${Math.floor(100 * got / first.bytes)}%`);
    }
    took.pack = performance.now() - t0;
    const sound = new Sound({ options, files, say, post: report && post,
        sounds: new Map(text('sounds.txt').trim().split('\n').map(l => l.split(' ')).map(([name, frames, channels]) => [name, { frames: +frames, channels: +channels }])),
        progress: (part, failed) => { progress.hidden = part >= 1; progress.textContent = failed ? 'Some sounds could not be loaded.' : `Loading sound ${Math.floor(100 * part)}%`; } });
    if (!options.BLOOM_REPLAY || options.BLOOM_AUDIO_OUT) sound.fetch();
    const card = await opening;
    const i = card.adapter.info; say(`BLOOM ${about.dataset.version} | ${i.vendor} ${i.architecture} ${i.description}${i.isFallbackAdapter ? ' (software)' : ''}`);
    took.card = performance.now() - t0 - took.pack;
    const geometry = new Geometry(card), flesh = new Flesh(card), letters = await new Letters(card).load(have.get('letters/letters.png'), text('letters/letters.txt')), renderer = new Renderer(card, geometry, flesh, letters);
    await renderer.prepare((n, all) => tell(`Preparing ${n} of ${all}`));
    took.shaders = performance.now() - t0 - took.pack - took.card;
    have.clear();
    const host = new Host(card, renderer, geometry, flesh, letters, sound), imports = host.imports();
    const env = new Proxy(imports, { get: (o, k) => k in o ? o[k] : k === 'getentropy' ? (at, n) => { crypto.getRandomValues(M.bytes(at, n)); return 0; } : () => -1 });
    const game = await WebAssembly.instantiate(await module, { env, wasi_snapshot_preview1: system() });
    M.hold(game.exports.memory); sound.game = game.exports; sound.module = await module;
    took.all = performance.now() - t0;
    say('ready ' + Object.entries(took).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(' ') + ' ms');
    const told = what => () => say(`${what} ready after ${(performance.now() - t0).toFixed(0)} ms`);
    renderer.until(renderer.flesh.keys).then(told('animals')).catch(() => {});
    const whole = renderer.everything.then(told('everything')).catch(e => stopped || options.fail(String(e.stack ?? e)));
    // A replay waits for all of it, unless it is asked to go as a player would (eager=1).
    if (options.BLOOM_REPLAY && !options.eager || options.only === 'prepare') await whole;
    if (options.only === 'prepare') return end();
    if (options.only === 'built') whole.then(() => stopped || end());
    if (stopped) return;
    await Promise.race([kept, new Promise(r => setTimeout(r, 3000))]);
    tell();
    canvas.focus();
    await WebAssembly.promising(game.exports._start)();
}
// A graphics driver can fall over while it builds a shader or first uses one
// (NVIDIA's did, see `apart` in web/build.py). What it finished is kept, so
// until the first picture has been drawn another try is worth it, up to three.
let ready = false;
options.fail = why => {
    if (ready || sessionStorage.again >= 3) return end(why);
    sessionStorage.again = +(sessionStorage.again ?? 0) + 1; options.restart(why);
};
options.restart = why => {
    say('starting over: ' + why); flushLog(); stopped = true;
    Promise.all(posts).then(() => location.reload());
};
start().catch(e => stopped || (e.name === 'OperationError' ? options.fail : end)(String(e.stack ?? e)));
