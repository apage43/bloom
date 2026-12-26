// The graphics card: the device, the shaders from shaders.json, and the small
// things every drawing file needs. Nothing here knows about the game.
import { NO_CARD, NO_REAL_CARD, SMALL_CARD, LOST } from './trouble.js';
export async function openCard(options, shaders) {
    let adapter;
    // Now and then the browser needs a moment before it has a card to give.
    for (let i = 3; i && !adapter; i--) {
        adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
        if (!adapter && i > 1) await new Promise(r => setTimeout(r, 700));
    }
    // Chrome may refuse a page that has brought the driver down more than once.
    // The page tries one new start by itself; when that is refused as well (it was
    // after three crashes in a row, and waiting 40 s did not help) only a reload
    // by the person brings the card back, and does.
    if (!adapter && sessionStorage.again && !sessionStorage.refused) { sessionStorage.refused = 1; options.restart('no card after a lost one'); await new Promise(() => {}); }
    if (!adapter && sessionStorage.again) { delete sessionStorage.again; delete sessionStorage.refused; throw new Error(LOST); }
    if (!adapter) throw new Error(NO_CARD);
    if (adapter.info.isFallbackAdapter && !options.soft) throw new Error(NO_REAL_CARD);
    const features = ['timestamp-query'].filter(f => adapter.features.has(f));
    // Everything keeps to what WebGPU promises on every card, up to a picture of
    // 3840x2160. Only for a larger one the page wants larger buffers, and where
    // the card has none it draws a smaller picture: see `most` below.
    const requiredLimits = Object.fromEntries(['maxStorageBufferBindingSize', 'maxBufferSize'].map(n => [n, adapter.limits[n]]));
    const device = await adapter.requestDevice({ requiredFeatures: features, requiredLimits }).catch(e => { console.error(e); throw /memory/i.test(e.message) ? e : new Error(SMALL_CARD); });
    const { blocks, tissues, programs, code } = await shaders;
    const card = { adapter, device, blocks, tissues, programs, code, format: navigator.gpu.getPreferredCanvasFormat(),
        clock: device.features.has('timestamp-query') && options.clock !== 'no', timed: !!options.BLOOM_PROFILE && device.features.has('timestamp-query') && options.clock !== 'no', corner: !!options.corner, weary: +(options.weary ?? 1000 / 30), shapes: new Map(),
        most: Math.floor(Math.min(device.limits.maxStorageBufferBindingSize, device.limits.maxBufferSize) / 16) }; // pixels, 16 bytes each on the animals' page
    // How many pipelines may be built side by side. NVIDIA's driver on Linux
    // (620.85) damages its own records when there is more than one: of 20 first
    // visits 7 lost the card, and none when they were built one after another.
    const linux = /Linux/.test(navigator.userAgentData?.platform ?? navigator.platform);
    card.wide = +(options.wide ?? (linux && adapter.info.vendor === 'nvidia' ? 1 : Math.max(2, Math.min(8, navigator.hardwareConcurrency >> 1))));
    device.addEventListener('uncapturederror', e => { console.error('WebGPU: ' + e.error.message); options.fail?.(e.error.message); });
    device.lost.then(why => { if (why.reason !== 'destroyed') options.fail?.('The graphics card was lost: ' + why.message); });
    // One layout for the two blocks of numbers every shader has.
    card.numbers = device.createBindGroupLayout({ entries: ['Frame', 'Draw'].map((name, binding) => ({ binding, visibility: 7,
        buffer: { type: 'uniform', hasDynamicOffset: true, minBindingSize: blocks[name].size } })) });
    card.modules = new Map();
    return card;
}
export function moduleFor(card, name) {
    if (!card.modules.has(name)) card.modules.set(name, card.device.createShaderModule({ label: name, code: card.code[name] }));
    return card.modules.get(name);
}
// No two pipelines may be built from the very same vertex stage: see `apart`
// in web/build.py. A vertex number no mesh reaches tells them from each other.
let given = 0;
export const nextNumber = () => 0xffff0000 + given++;
export const ownNumber = (card, name) => card.code[name].includes('override own:') ? { own: nextNumber() } : {};
// What a program reads, as WebGPU wants it told. Pictures sit in group 1 and
// buffers in group 2, under the numbers they have in the GLSL.
const UNFILTERED = new Set(['depth', 'fore', 'laid', 'ground']); // 32-bit depth, read as it is
export function shapeOf(card, name) {
    const program = card.programs[name], textures = {}, buffers = {};
    for (const [stage, bit] of [['vert', 1], ['frag', 2], ['comp', 4]]) {
        if (!program[stage]) continue;
        for (const [n, t] of Object.entries(program[stage].textures)) (textures[n] ??= { ...t, visibility: 0 }).visibility |= bit;
        for (const [n, b] of Object.entries(program[stage].buffers)) (buffers[n] ??= { ...b, visibility: 0 }).visibility |= bit;
    }
    const pictures = Object.entries(textures).sort((a, b) => a[1].binding - b[1].binding);
    const entries = pictures.flatMap(([n, t]) => {
        const shadow = t.kind.endsWith('Shadow'), whole = t.kind.startsWith('u'), plain = UNFILTERED.has(n) || whole;
        return [{ binding: t.binding, visibility: t.visibility, texture: { viewDimension: t.kind.includes('3D') ? '3d' : '2d',
            sampleType: shadow ? 'depth' : whole ? 'uint' : plain ? 'unfilterable-float' : 'float' } },
        { binding: t.binding + 32, visibility: t.visibility, sampler: { type: shadow ? 'comparison' : plain ? 'non-filtering' : 'filtering' } }];
    });
    const stores = Object.entries(buffers).map(([, b]) => ({ binding: b.binding, visibility: b.visibility,
        buffer: { type: b.readonly ? 'read-only-storage' : 'storage' } }));
    const same = (kind, e) => {
        const key = kind + JSON.stringify(e);
        if (!card.shapes.has(key)) card.shapes.set(key, card.device.createBindGroupLayout({ entries: e }));
        return card.shapes.get(key);
    };
    const layouts = [card.numbers, same('t', entries)];
    if (stores.length) layouts.push(same('b', stores));
    return { pictures: pictures.map(([n, t]) => [n, t.binding]), layouts, layout: card.device.createPipelineLayout({ bindGroupLayouts: layouts }) };
}
// The smaller copies of a picture that never changes, each a quarter of the
// one before. `deep` is 1 for a flat picture.
export function pyramid(card, pixels, w, h, deep = 1, usage = 0) {
    const levels = 1 + Math.floor(Math.log2(Math.max(w, h, deep)));
    const texture = card.device.createTexture({ size: [w, h, deep], dimension: deep > 1 ? '3d' : '2d', format: 'rgba8unorm', mipLevelCount: levels,
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | usage });
    let from = pixels;
    for (let level = 0; ; level++) {
        card.device.queue.writeTexture({ texture, mipLevel: level }, from, { bytesPerRow: w * 4, rowsPerImage: h }, [w, h, deep]);
        if (level === levels - 1) return texture;
        const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1), D = Math.max(1, deep >> 1), to = new Uint8Array(W * H * D * 4);
        const sx = w > 1 ? 1 : 0, sy = h > 1 ? 1 : 0, sz = deep > 1 ? 1 : 0;
        for (let z = 0, o = 0; z < D; z++) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 4; c++) {
            let sum = 0;
            for (let k = 0; k < 8; k++) {
                const X = (x << sx) + (k & 1 & sx), Y = (y << sy) + (k >> 1 & sy), Z = (z << sz) + (k >> 2 & sz);
                sum += from[((Z * h + Y) * w + X) * 4 + c];
            }
            to[o++] = (sum + 4) >> 3;
        }
        from = to; w = W; h = H; deep = D;
    }
}
// A buffer that grows when it must and is otherwise written over.
export class Store {
    constructor(card, usage, size = 0) { this.card = card; this.usage = usage | GPUBufferUsage.COPY_DST; this.buffer = null; if (size) this.room(size); }
    room(size) {
        if (this.buffer && this.buffer.size >= size) return false;
        this.buffer?.destroy();
        this.buffer = this.card.device.createBuffer({ size: Math.ceil(size / 256) * 256, usage: this.usage });
        return true;
    }
    write(data, at, size, spare = 1) {
        const grew = this.room(this.buffer && this.buffer.size >= size ? 0 : size * spare);
        if (size) this.card.device.queue.writeBuffer(this.buffer, 0, data, at, size);
        return grew;
    }
}
