// Mirrors native/sound.c. The game works out who hears what; this carries it to
// the browser's sound thread (speaker.js) and has the sounds read behind the
// game's back (decode.js). No memory is shared between threads, so the page
// needs nothing special from the server it lies on.
import * as M from './memory.js';
import { Mixer, EAR, TRIGGER, EVENTS } from './mixer.js';

const FILE = 64, PATH = 32, RATE = 48000;
const DID = ['?', 'door in-a', 'door in-b', 'way out', 'way out b', 'stayed', 'quiet', 'silence', 'fight returns', 'turn', 'turn low', 'death', 'lead rests', 'lead back'];
const WHY = ['?', 'bout', 'pack', 'duel', 'flood', 'dam', 'all fallen', 'left behind', 'lull'];
export class Sound {
    // page: { options, module, files, sounds, say, progress, post }, and
    // once the game stands: { game: its exports, room: a little of its memory }
    constructor(page) {
        Object.assign(this, page, { packet: new Uint8Array(EAR + EVENTS * TRIGGER), count: 0, on: false, lost: 0, dropped: 0, pool: 0, places: {}, asked: new Map(), spent: 0, frames: 0 });
    }
    // The sounds may set out before the game has started.
    fetch() {
        if (this.loader) return;
        this.loader = new Worker(new URL('./decode.js', import.meta.url), { type: 'module' });
        this.loaded = new Promise((yes, no) => {
            const failed = why => { this.say('BLOOM | sound: ' + why); this.progress(0, true); this.loader.terminate(); no(new Error(why)); };
            this.loader.onmessage = ({ data }) => {
                if (data.failed) return failed(data.failed);
                this.progress(data.finished ? 1 : data.got);
                if (!data.finished) return;
                this.loader.terminate(); yes();
                this.say(`BLOOM | sound: ${Object.keys(this.places).length} files, ${(this.pool * 4 / 2 ** 20).toFixed(0)} MB, all there after ${(performance.now() / 1e3).toFixed(1)} s`);
            };
            this.loader.onerror = e => failed(e.message ?? 'the loader did not start');
        });
        this.loaded.catch(() => {});
        this.loader.postMessage({ begin: { code: this.files.decoder, packs: this.files.packs.slice(1) } });
    }
    open(mode, audible) {
        this.taping = mode !== 0n;
        if (this.taping) { this.pcm = []; return this.options.BLOOM_AUDIO_OUT && this.post ? 1n : 0n; }
        return audible && globalThis.AudioWorkletNode ? 1n : 0n;
    }
    // The packs' own list says how long every sound is, so each has its place at
    // once and the game can begin; the samples come when they come.
    decode(at, count) {
        const v = M.view(); at >>>= 0;
        for (let i = 0; i < count; i++) {
            const row = at + i * FILE, path = M.bytes(row + PATH, 32), end = path.indexOf(0);
            if (!path[0]) continue;
            const name = new TextDecoder().decode(path.slice(0, end < 0 ? 32 : end)), known = this.sounds.get(name);
            if (!known) { if (!v.getBigInt64(row + 24, true)) this.say(`BLOOM | ${name}: not in the packs`); continue; }
            v.setBigUint64(row, BigInt(this.pool), true); v.setBigInt64(row + 8, BigInt(known.frames), true); v.setBigUint64(row + 16, BigInt(known.channels), true);
            this.places[name] = { offset: this.pool, ...known }; this.pool += known.frames * known.channels;
        }
        const { port1, port2 } = new MessageChannel(); this.port = port2;
        this.fetch(); this.loader.postMessage({ places: this.places, port: port1 }, [port1]);
        // Only a replay that writes its sound to a file waits for all of it.
        if (this.taping) {
            const held = []; this.tape = held;
            this.port.onmessage = ({ data }) => { held.push(data); this.port.postMessage(0); };
            return this.loaded;
        }
    }
    start(initial, bytes, ...masks) {
        this.wanted = i => i < 256 && masks[i >> 6] >> BigInt(i & 63) & 1n;
        const stream = M.bytes(initial, Number(bytes)).slice();
        if (this.taping) {
            this.mixer = new Mixer(this.module, stream, this.pool, heard => this.write(heard));
            for (const { at, samples } of this.tape) this.mixer.fill(at, samples);
            this.tape = []; this.on = true;
        } else this.begin(stream).catch(e => { this.say('BLOOM | audio disabled: ' + (e.message ?? e)); this.progress(1); });
    }
    async begin(initial) {
        const context = this.context = new AudioContext({ sampleRate: RATE, latencyHint: 'interactive' });
        await context.audioWorklet.addModule(new URL('./speaker.js', import.meta.url));
        const node = this.node = new AudioWorkletNode(context, 'bloom', { numberOfInputs: 0, outputChannelCount: [2],
            processorOptions: { module: this.module, initial, size: this.pool } });
        node.port.postMessage({ sounds: this.port }, [this.port]);
        node.onprocessorerror = e => { this.on = false; this.say('BLOOM | audio stopped: ' + (e.message ?? 'the mixer failed')); };
        node.connect(context.destination);
        // A browser keeps a page silent until its visitor has clicked or typed.
        const wake = () => { if (context.state !== 'running' && !document.hidden) context.resume().catch(() => {}); };
        for (const name of ['pointerdown', 'pointerup', 'keydown']) window.addEventListener(name, wake, { capture: true });
        // A page nobody sees gets no more pictures, so no more word of the game.
        document.addEventListener('visibilitychange', () => { if (document.hidden) context.suspend(); else if (this.ran) wake(); });
        const changed = () => { this.on = context.state === 'running'; if (this.on && !this.ran) { this.ran = true; this.say(`BLOOM | sound at ${context.sampleRate} Hz, ${(context.baseLatency * 1e3).toFixed(1)} ms ahead`); } };
        context.onstatechange = changed; changed();
        if (this.options.sound === 'at-once') wake(); // for tools/play.mjs, where nobody can click
        if (this.options.BLOOM_PROFILE) setInterval(() => this.tell(), 10000);
    }
    listen(at) { this.packet.set(M.bytes(at, EAR)); }
    play(at) {
        const id = Number(M.view().getBigUint64((at >>> 0) + 16, true));
        if (!this.on || !this.wanted(id)) return;
        if (this.options.BLOOM_PROFILE) this.asked.set(id, (this.asked.get(id) ?? 0) + 1);
        let slot = this.count;
        if (slot === EVENTS) {
            this.lost++;
            M.bytes(this.room, EVENTS * TRIGGER).set(this.packet.subarray(EAR));
            slot = Number(this.game.bl_audio_victim(this.room, EVENTS, BigInt(id)));
            if (slot === EVENTS) return;
        } else this.count++;
        this.packet.set(M.bytes(at, TRIGGER), EAR + slot * TRIGGER);
    }
    mix(dt) {
        const packet = this.packet.slice(0, EAR + this.count * TRIGGER);
        this.count = 0;
        if (!this.on) return;
        if (this.mixer) { const t = performance.now(); this.mixer.accept(packet); this.mixer.capture(dt); this.spent += performance.now() - t; }
        else this.node.port.postMessage({ packet }, [packet.buffer]);
    }
    // 16 bits, as native writes them: the nearest whole number, halves to even.
    write(heard) {
        const out = new Int16Array(heard.length);
        for (let i = 0; i < out.length; i++) { const x = Math.fround(heard[i] * 32767), f = Math.floor(x), d = x - f; out[i] = d > .5 || (d === .5 && f & 1) ? f + 1 : f; }
        this.pcm.push(out); this.frames += out.length / 2;
        if (this.pcm.length >= 4000) this.send();
    }
    send() { const all = new Blob(this.pcm); this.pcm = []; this.sent = (this.sent ?? Promise.resolve()).then(() => this.post('sound', all)); }
    summary(s) {
        const db = 20 * Math.log10(s.floor), part = n => (s.samples ? 100 * n / s.samples : 0).toFixed(2) + '%';
        return `${s.samples} frames, peak ${s.peak} voices, ${s.stolen} steals, ${s.missed + this.lost} dropped; limiter max ${(-db).toFixed(1)} dB, over 1 dB ${part(s.limited1)}, over 3 dB ${part(s.limited3)}; ` +
            `score ${(s.scored / RATE).toFixed(1)} s, fight ${(s.full / RATE).toFixed(1)} s, ducked ${(s.ducked / RATE).toFixed(1)} s`;
    }
    tell() {
        const { node, context } = this;
        if (!this.on) return;
        return new Promise(yes => {
            node.port.onmessage = ({ data: d }) => {
                const p = context.playbackStats ?? context.playoutStats;
                this.say(`sound ${this.summary(d)}; ${d.calls} calls, mean ${(d.spent / d.calls).toFixed(3)} ms, max ${d.worst.toFixed(2)} ms, ${d.slow} over budget, ${d.late.toFixed(1)} ms behind at worst` +
                    (p ? `; ${p.underrunEvents ?? p.fallbackFramesEvents} gaps, ${((p.underrunDuration ?? p.fallbackFramesDuration) * 1e3).toFixed(1)} ms of ${(p.totalDuration ?? p.totalFramesDuration).toFixed(1)} s, latency ${((p.averageLatency) * 1e3).toFixed(0)} ms` : ''));
                yes(d);
            };
            node.port.postMessage({ tell: true });
        });
    }
    async close() {
        if (this.options.BLOOM_PROFILE) {
            let notes = [];
            if (this.mixer) { this.say(`BLOOM | audio: ${this.summary(this.mixer.stats())}; ${(this.spent / (this.frames / RATE)).toFixed(2)} ms for each second`); notes = this.mixer.notes(); }
            else if (this.on) notes = (await this.tell()).notes;
            for (const [at, wait, kind, why, bar, cue] of notes) this.say(`BLOOM | score ${(at / RATE).toFixed(2)} s  ${DID[kind]} ${kind < 6 ? WHY[why] : ''} wait ${(wait / RATE).toFixed(3)} s  bar ${bar}  slot ${cue}`);
            if (this.asked.size) this.say('asked ' + [...this.asked].map(([i, n]) => `${i}:${n}`).join(' '));
        }
        this.on = false; this.node?.port.postMessage({}); this.context?.close(); this.loader?.terminate();
        if (this.pcm?.length) this.send();
        await this.sent;
    }
}
