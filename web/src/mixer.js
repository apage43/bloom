// The mixer of audio_mixer.blood in a copy of the game that does nothing else.
// speaker.js runs it on the browser's sound thread; sound.js runs one on the
// page's own thread to write a replay's sound to a file.
export const EAR = 256, TRIGGER = 24, EVENTS = 64, MOST = 4096; // bytes, bytes, events a packet, samples a call
const PAGE = 65536;
export class Mixer {
    // `initial`: the bytes of the AudioStream the game set up. `size`: how many
    // samples all sounds take together. What has not arrived yet is silence.
    constructor(module, initial, size, write) {
        const env = new Proxy({}, { get: (_, k) => k === 'bl_audio_write' && write ? (at, n) => write(new Float32Array(this.memory.buffer, at >>> 0, n)) : () => 0 });
        const { exports } = new WebAssembly.Instance(module, { env, wasi_snapshot_preview1: env });
        this.game = exports; this.memory = exports.memory; this.size = size;
        const round = n => Math.ceil(n / 64) * 64, room = round(initial.length) + round(EAR + EVENTS * TRIGGER) + round(MOST * 4) + round(128);
        this.stream = exports.memory.grow(Math.ceil((room + size * 4) / PAGE)) * PAGE;
        this.packet = this.stream + round(initial.length);
        this.out = this.packet + round(EAR + EVENTS * TRIGGER);
        this.note = this.out + round(MOST * 4);
        this.pool = this.stream + room;
        this.bytes = new Uint8Array(exports.memory.buffer); this.bytes.set(initial, this.stream);
        this.heard = new Float32Array(exports.memory.buffer, this.out, MOST);
        this.samples = new Float32Array(exports.memory.buffer, this.pool, size);
    }
    fill(at, samples) { this.samples.set(samples, at); }
    // One packet: an Ear, then the events that belong to it.
    accept(packet) {
        this.bytes.set(packet, this.packet);
        this.game.bl_audio_accept(this.stream, this.packet, this.packet + EAR, (packet.length - EAR) / TRIGGER);
    }
    mix(count, channels, rate) { this.game.bl_audio_output(this.stream, this.pool, this.size, this.out, count, BigInt(channels), BigInt(rate)); return this.heard; }
    capture(dt) { this.game.bl_audio_capture(this.stream, this.pool, this.size, dt); }
    stats() {
        this.game.bl_audio_stats(this.stream, this.note);
        const v = new DataView(this.memory.buffer, this.note, 80), n = i => Number(v.getBigUint64(i * 8, true));
        return { samples: n(0), peak: n(1), stolen: n(2), missed: n(3), limited1: n(4), limited3: n(5), floor: v.getFloat32(48, true), scored: n(7), full: n(8), ducked: n(9) };
    }
    notes() {
        const out = [];
        for (let i = 0; this.game.bl_audio_note(this.stream, BigInt(i), this.note); i++) out.push([...new BigInt64Array(this.memory.buffer, this.note, 6)].map(Number));
        return out;
    }
}
