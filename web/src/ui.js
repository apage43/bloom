// Mirrors native/ui.c. STAND-IN: the letters are drawn with whatever fonts the
// browser has. Step 3 bakes them into one picture both versions read.
import * as M from './memory.js';
import { pyramid, shapeOf, moduleFor, Store } from './card.js';

const ATLAS = 2048, EM = 64, PAD = 8, VERTEX = 40;
const FACES = ['bold 64px "Liberation Sans", Arimo, Arial, sans-serif', '300 64px "Noto Sans", "Open Sans", Arial, sans-serif',
    'bold 64px "Nimbus Sans Narrow", "Liberation Sans Narrow", "Arial Narrow", sans-serif'];
export class Letters {
    constructor(card) {
        this.card = card; this.count = 0;
        this.vertices = new Store(card, GPUBufferUsage.VERTEX, VERTEX * 6);
        const sheet = new OffscreenCanvas(ATLAS, ATLAS), pen = sheet.getContext('2d', { willReadFrequently: true });
        this.table = new Float32Array(3 * 128 * 5);
        pen.fillStyle = '#fff'; pen.textBaseline = 'alphabetic';
        FACES.forEach((face, slot) => {
            pen.font = face;
            const line = pen.measureText('Mg'), up = Math.ceil(line.fontBoundingBoxAscent), tall = up + Math.ceil(line.fontBoundingBoxDescent);
            for (let c = 32; c <= 126; c++) {
                const x = (c - 32) % 16 * 128, y = (slot * 6 + ((c - 32) >> 4)) * 112, text = String.fromCharCode(c);
                const advance = pen.measureText(text).width, wide = Math.min(Math.ceil(advance) + 2, 128 - 2 * PAD);
                pen.save(); pen.beginPath(); pen.rect(x, y, 128, 112); pen.clip();
                pen.fillText(text, x + PAD, y + PAD + up); pen.restore();
                this.table.set([x, y, wide + 2 * PAD, Math.min(tall + 2 * PAD, 112), Math.round(advance)], (slot * 128 + c) * 5);
            }
        });
        this.atlas = pyramid(card, new Uint8Array(pen.getImageData(0, 0, ATLAS, ATLAS).data.buffer), ATLAS, ATLAS);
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
