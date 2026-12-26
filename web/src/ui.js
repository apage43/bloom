// Mirrors native/ui.c. The letters come ready drawn (tools/letters.c), so the
// page needs no fonts.
import * as M from './memory.js';
import { pyramid, shapeOf, moduleFor, Store } from './card.js';

const ATLAS = 2048, VERTEX = 40;
// A PNG as SDL writes it: 8 bits, red green blue alpha, not interlaced. Read
// here because a canvas may bend the numbers a little to keep out trackers.
async function pixels(png) {
    const v = new DataView(png.buffer, png.byteOffset, png.byteLength), parts = [];
    for (let at = 8; at < png.length; at += 12 + v.getUint32(at)) if (v.getUint32(at + 4) === 0x49444154) parts.push(png.subarray(at + 8, at + 8 + v.getUint32(at)));
    const [w, h] = [v.getUint32(16), v.getUint32(20)], row = w * 4, out = new Uint8Array(row * h);
    if (v.getUint32(24) !== 0x08060000) throw new Error('letters.png: not the kind of PNG expected');
    const lines = new Uint8Array(await new Response(new Blob(parts).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
    for (let y = 0; y < h; y++) {
        const from = y * (row + 1) + 1, way = lines[from - 1], to = y * row;
        for (let x = 0; x < row; x++) {
            const a = x > 3 ? out[to + x - 4] : 0, b = y ? out[to + x - row] : 0, c = x > 3 && y ? out[to + x - row - 4] : 0;
            let guess = 0;
            if (way === 1) guess = a; else if (way === 2) guess = b; else if (way === 3) guess = (a + b) >> 1;
            else if (way === 4) { const p = Math.abs(b - c), q = Math.abs(a - c), r = Math.abs(a + b - 2 * c); guess = p <= q && p <= r ? a : q <= r ? b : c; }
            out[to + x] = lines[from + x] + guess;
        }
    }
    return out;
}
export class Letters {
    constructor(card) {
        this.card = card; this.count = 0;
        this.vertices = new Store(card, GPUBufferUsage.VERTEX, VERTEX * 6);
        this.table = new Float32Array(3 * 128 * 5);
    }
    async load(png, text) {
        for (const line of text.split('\n')) if (/^\d/.test(line)) { const [face, c, ...is] = line.split(' ').map(Number); this.table.set(is, (face * 128 + c) * 5); }
        this.atlas = pyramid(this.card, await pixels(png), ATLAS, ATLAS);
        return this;
    }
    // What to build, for the renderer to hand over with the rest.
    wanted(group) {
        const { card } = this, shape = shapeOf(card, 'ui'), four = (shaderLocation, offset) => ({ shaderLocation, offset, format: 'float32x4' });
        this.group = group(shape, { atlas: [this.atlas, 'smooth'] });
        return { label: 'ui', layout: shape.layout,
            vertex: { module: moduleFor(card, card.programs.ui.vert.code), buffers: [{ arrayStride: VERTEX,
                attributes: [four(0, 0), four(1, 16), { shaderLocation: 2, offset: 32, format: 'float32x2' }] }] },
            fragment: { module: moduleFor(card, card.programs.ui.frag.code), targets: [{ format: card.format, blend: OVER }] } };
    }
    glyphs(table) { M.floats(table, this.table.length).set(this.table); }
    batch(vertices, length) { this.count = length; if (length) this.vertices.write(M.raw(), vertices, length * VERTEX, 2); }
    flush(pass, numbers, pipe) {
        if (!this.count) return;
        pass.setPipeline(pipe); pass.setBindGroup(0, numbers, [0, 0]); pass.setBindGroup(1, this.group);
        pass.setVertexBuffer(0, this.vertices.buffer); pass.draw(this.count); this.count = 0;
    }
}
// Both mist and HUD composite RGB while retaining destination alpha.
export const OVER = { color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'zero', dstFactor: 'one' } };
