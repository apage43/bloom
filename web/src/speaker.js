// The sound thread: what `feed` in native/sound.c is to the desktop. No files,
// no decoding and no waiting here. The game's packets and the decoded sounds
// arrive as messages between two calls.
import { Mixer } from './mixer.js';

class Speaker extends AudioWorkletProcessor {
    constructor({ processorOptions: { module, initial, size } }) {
        super();
        this.mixer = new Mixer(module, initial, size); this.calls = 0; this.spent = 0; this.slow = 0; this.late = 0; this.worst = 0; this.kept = true;
        this.clock = globalThis.performance ?? Date;
        this.port.onmessage = ({ data }) => {
            if (data.packet) this.mixer.accept(data.packet);
            else if (data.sounds) data.sounds.onmessage = e => { this.mixer.fill(e.data.at, e.data.samples); data.sounds.postMessage(0); };
            else if (data.tell) {
                this.port.postMessage({ ...this.mixer.stats(), notes: this.mixer.notes(), calls: this.calls, spent: this.spent, slow: this.slow, late: this.late, worst: this.worst, exact: this.clock !== Date });
                this.calls = this.spent = this.slow = this.late = this.worst = 0; this.first = undefined;
            } else this.kept = false;
        };
    }
    process(_, [out]) {
        const n = out[0].length, two = out.length > 1 ? 2 : 1, began = this.clock.now();
        // Whether this thread falls behind the clock on the wall: how far what it
        // has made lags behind where it was at its earliest.
        const ahead = currentFrame / sampleRate * 1e3 - began;
        if (this.first === undefined || ahead > this.first) this.first = ahead;
        this.late = Math.max(this.late, this.first - ahead);
        const heard = this.mixer.mix(n * two, two, sampleRate);
        if (two === 2) for (let i = 0, l = out[0], r = out[1]; i < n; i++) { l[i] = heard[2 * i]; r[i] = heard[2 * i + 1]; }
        else out[0].set(heard.subarray(0, n));
        const took = this.clock.now() - began;
        this.calls++; this.spent += took; if (took > n / sampleRate * 1e3) this.slow++; if (took > this.worst) this.worst = took;
        return this.kept;
    }
}
registerProcessor('bloom', Speaker);
