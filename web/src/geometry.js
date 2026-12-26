// Mirrors native/geometry.h: the shapes, and where each of their instances is.
import * as M from './memory.js';
import { Store } from './card.js';

export const MESHES = 32, LAYERS = 6;
// What moves: animals, tools and sparks in one layer, plants in the other.
export const moves = slot => { const l = slot / MESHES | 0; return l === 2 || l === 5; };
const f3 = (shaderLocation, offset) => ({ shaderLocation, offset, format: 'float32x3' });
export const VERTICES = [
    { arrayStride: M.VERTEX, attributes: [f3(0, 0), f3(1, 12), { shaderLocation: 8, offset: 24, format: 'float32x2' }] },
    { arrayStride: M.INSTANCE, stepMode: 'instance', attributes: [f3(2, 0), f3(3, 12), f3(4, 24), f3(5, 36), f3(6, 48),
        { shaderLocation: 7, offset: 60, format: 'float32x2' }] },
];
export class Geometry {
    constructor(card) {
        this.card = card; this.meshes = []; this.streams = [];
        for (let i = 0; i < LAYERS * MESHES; i++) this.streams.push(new Store(card, GPUBufferUsage.VERTEX, 256));
    }
    mesh(k, vertices, nv, indices, ni) {
        const { device } = this.card, V = GPUBufferUsage;
        const vertex = device.createBuffer({ size: nv * M.VERTEX, usage: V.VERTEX | V.COPY_DST });
        device.queue.writeBuffer(vertex, 0, M.raw(), vertices, nv * M.VERTEX);
        const index = device.createBuffer({ size: (ni * 2 + 3) & ~3, usage: V.INDEX | V.COPY_DST });
        const even = new Uint8Array(index.size); even.set(M.bytes(indices, ni * 2));
        device.queue.writeBuffer(index, 0, even);
        this.meshes[k] = { vertex, index };
    }
    instances(slot, fixed, items, count) { this.streams[slot].write(M.raw(), items, count * M.INSTANCE, fixed ? 1 : 1.5); }
    bind(pass, slot) {
        const { vertex, index } = this.meshes[slot % MESHES];
        pass.setVertexBuffer(0, vertex); pass.setIndexBuffer(index, 'uint16'); pass.setVertexBuffer(1, this.streams[slot].buffer);
    }
}
