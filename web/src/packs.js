// Reads the packs of tools/pack.py while they arrive.
import { there } from './trouble.js';
const HEAD = 16, ROW = 80, NAME = 56;
export async function unpack(bytes) {
    return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
}
// Gives { got } as bytes come in, and { name, bytes } for each file as soon as
// it is whole. A connection that breaks is taken up where it stopped.
export async function* stream(pack, wanted = () => true) {
    const all = new Uint8Array(pack.bytes), view = new DataView(all.buffer);
    let got = 0, rows, next = 0;
    for (let tries = 0; got < all.length;) {
        try {
            const r = there(await fetch(pack.url, got ? { headers: { Range: `bytes=${got}-` } } : {}));
            if (!r.ok) throw new Error(`${pack.name}: the server answered ${r.status}`);
            if (got && r.status !== 206) got = 0; // it sends the whole thing again
            for (const reader = r.body.getReader(); ;) {
                const { done, value } = await reader.read();
                if (done) break;
                if (got + value.length > all.length) throw new Error(pack.name + ': longer than it should be');
                all.set(value, got); got += value.length; tries = 0;
                yield { got };
                if (!rows && got >= HEAD) {
                    if (new TextDecoder().decode(all.subarray(0, 8)) !== 'BLOOMPK1') throw new Error(pack.name + ': not a pack');
                    const count = view.getUint32(8, true);
                    if (got >= HEAD + count * ROW) rows = Array.from({ length: count }, (_, i) => {
                        const at = HEAD + i * ROW, n = k => Number(view.getBigUint64(at + NAME + k * 8, true));
                        return { name: new TextDecoder().decode(all.subarray(at, at + NAME)).replace(/\0.*$/s, ''), at: n(0), size: n(1), full: n(2) };
                    });
                }
                for (; rows && next < rows.length && rows[next].at + rows[next].size <= got; next++) {
                    const { name, at, size, full } = rows[next];
                    if (wanted(name)) yield { name, bytes: size === full ? all.slice(at, at + size) : await unpack(all.subarray(at, at + size)) };
                }
            }
            if (got < all.length) throw new Error(pack.name + ': cut short');
        } catch (e) {
            if (e.gone || ++tries > 4) throw e;
            await new Promise(r => setTimeout(r, 500 * 2 ** tries));
        }
    }
}
