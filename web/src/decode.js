// The loader, on a thread of its own: fetches the packs the game does not wait
// for, turns every .ogg into samples, and hands them to whoever mixes. The
// other end answers each slice, so that never more than a few are under way and
// the sound thread is not kept from its work.
import { stream } from './packs.js';

let decoder, places, port, owed = 0, wake;
const queue = [];
const say = (kind, value) => postMessage({ [kind]: value });
async function send(at, samples) {
    while (owed > 5) await new Promise(r => { wake = r; });
    owed++; port.postMessage({ at, samples }, [samples.buffer]);
}
async function sound(name, bytes) {
    const place = places[name];
    if (!place) return; // the game never asked for it
    const at = decoder.room(bytes.length);
    if (at) new Uint8Array(decoder.memory.buffer).set(bytes, at);
    const channels = at && decoder.begin(bytes.length);
    if (channels !== place.channels) throw new Error(name + ': not sound this game can use');
    let done = 0;
    for (let n; (n = decoder.more()); done += n) {
        const take = Math.min(n, place.frames - done), from = decoder.sound();
        await send(place.offset + done * channels, new Float32Array(decoder.memory.buffer.slice(from, from + take * channels * 4)));
    }
    if (done < place.frames) throw new Error(name + ': incomplete');
}
async function begin({ code, packs }) {
    const compiled = WebAssembly.compileStreaming(fetch(code));
    const all = packs.reduce((n, one) => n + one.bytes, 0);
    let before = 0;
    // Until the game has said where each sound goes they wait in a row.
    const drain = async () => {
        if (!places) return;
        decoder ??= new WebAssembly.Instance(await compiled, { env: Math }).exports;
        while (queue.length) await sound(...queue.shift());
    };
    for (const pack of packs) {
        for await (const step of stream(pack, name => !places || name in places)) {
            if (step.bytes) queue.push([step.name, step.bytes]); else say('got', (before + step.got) / all);
            await drain();
        }
        before += pack.bytes;
    }
    await placed;
    await drain();
    say('finished', true);
}
let there;
const placed = new Promise(yes => { there = yes; });
onmessage = ({ data }) => {
    if (data.begin) begin(data.begin).catch(e => say('failed', String(e.message ?? e)));
    else { ({ places, port } = data); port.onmessage = () => { owed--; wake?.(); }; there(); }
};
