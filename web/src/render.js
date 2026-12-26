// Mirrors native/render.c, pass for pass. Pictures lie in memory as they do
// there, first row at the bottom (see `convert` in web/build.py), so the
// shaders' own sums hold; only `post`, which draws to the page, is upright.
import * as M from './memory.js';
import { shapeOf, moduleFor, ownNumber, nextNumber, pyramid, Store } from './card.js';
import { MESHES, LAYERS, VERTICES, moves } from './geometry.js';
import { OVER } from './ui.js';

const KINDS = 6, ATLAS = 4096, CASCADES = 4, GLOW = 4096, GLOW_PASS = 6, GLOWS = 4, FAR = ATLAS * 3 / 8;
const LAYING = CASCADES + 1; // beside the cascades, in the table of draws
const HDR = 'rgba16float', DEPTH = 'depth32float', T = GPUTextureUsage;
// Three small steps OpenGL has calls for and WebGPU has not.
const HELPERS = `
@group(0) @binding(0) var large: texture_2d<f32>;
@group(0) @binding(1) var smooth_: sampler;
@group(0) @binding(0) var kept: texture_depth_2d;
struct Out { @builtin(position) at: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) corner: u32 }
override own: u32;
@vertex fn whole(@builtin(vertex_index) i: u32, @builtin(instance_index) corner: u32) -> Out {
    let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
    return Out(vec4f(p * 2. - 1., 1., select(1., 0., i == own)), vec2f(p.x, 1. - p.y), corner);
}
// Half the size, every pixel counting for what it covers. Where a side is odd
// that is three pixels, not two: the glow and the exposure meter read the
// smallest of these, and OpenGL's come out the same.
fn over(m: i32, i: i32) -> vec3f {
    if (m < 2) { return vec3f(1., 0., 0.); }
    if (m % 2 == 0) { return vec3f(.5, .5, 0.); }
    let n = m / 2; return vec3f(f32(n - i), f32(n), f32(i + 1)) / f32(m);
}
@fragment fn smaller(v: Out) -> @location(0) vec4f {
    // The corner number says how much of the larger one is drawn.
    let m = vec2i(i32(v.corner & 0xffffu), i32(v.corner >> 16u)); let at = vec2i(v.at.xy);
    if (all(m % 2 == vec2i(0))) { return textureSampleLevel(large, smooth_, v.uv * (vec2f(m) / vec2f(textureDimensions(large))), 0.); }
    let x = over(m.x, at.x); let y = over(m.y, at.y); var sum = vec4f(0.);
    for (var j = 0; j < 3; j++) { for (var i = 0; i < 3; i++) {
        sum += textureLoad(large, min(2 * at + vec2i(i, j), m - 1), 0) * x[i] * y[j];
    } }
    return sum;
}
@fragment fn again(v: Out) -> @builtin(frag_depth) f32 {
    return textureLoad(kept, vec2i(v.at.xy) - vec2i(i32(v.corner & 0xffffu), i32(v.corner >> 16u)), 0);
}`;

export class Renderer {
    constructor(card, geometry, flesh, letters) {
        Object.assign(this, { card, geometry, flesh, letters, w: 0, h: 0, sizes: [], encoder: null });
        const { device, blocks } = card;
        const align = device.limits.minUniformBufferOffsetAlignment, up = n => Math.ceil(n / align) * align;
        // Frame: as the eye sees it, then as each shadow and each glow does.
        this.frameStep = up(blocks.Frame.size); this.drawStep = up(blocks.Draw.size);
        this.frame = new ArrayBuffer(this.frameStep * (1 + CASCADES + GLOWS));
        const U = GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST;
        this.frames = device.createBuffer({ size: this.frame.byteLength, usage: U });
        // Every draw there can be, written once: which layer, which mesh, for which picture.
        const all = new Int32Array((LAYING + 1) * LAYERS * MESHES * this.drawStep / 4);
        for (let v = 0; v <= LAYING; v++) for (let l = 0; l < LAYERS; l++) for (let m = 0; m < MESHES; m++)
            all.set([l, m, v === LAYING ? -1 : v - 1, v === LAYING ? 1 : 0], this.drawAt(v, l, m) / 4);
        this.draws = device.createBuffer({ size: all.byteLength, usage: U });
        device.queue.writeBuffer(this.draws, 0, all);
        this.numbers = device.createBindGroup({ layout: card.numbers, entries: [{ binding: 0, resource: { buffer: this.frames, size: blocks.Frame.size } },
            { binding: 1, resource: { buffer: this.draws, size: blocks.Draw.size } }] });
        const s = d => device.createSampler(d), linear = { magFilter: 'linear', minFilter: 'linear' }, r = 'repeat';
        this.samplers = { smooth: s({ ...linear, mipmapFilter: 'linear' }), tiled: s({ ...linear, mipmapFilter: 'linear', addressModeU: r, addressModeV: r, addressModeW: r }),
            sharp: s({}), shade: s({ ...linear, compare: 'less-equal' }) };
        const shade = n => device.createTexture({ size: n, format: DEPTH, usage: T.RENDER_ATTACHMENT | T.TEXTURE_BINDING });
        this.shadowtex = shade([ATLAS, ATLAS]);
        // What never moves in the wide crop round the player, kept between frames.
        this.farkeep = shade([FAR, FAR]);
        // The afterglow, the shaft of light in the pump hall, and the low sun.
        this.glowtex = shade([GLOW, GLOW]); this.lowtex = shade([GLOW, GLOW / 2]);
        this.shadowview = this.shadowtex.createView();
        // When the card began and ended a step. Under BLOOM_PROFILE of every step
        // (`every`), else only what `heard` needs, and that only once asked for.
        this.laps = null; this.pacing = false;
        if (card.clock) this.laps = { set: device.createQuerySet({ type: 'timestamp', count: 128 }), names: [], n: 0, every: card.timed, out: 0,
            sum: device.createBuffer({ size: 1024, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC }), spare: [] };
        this.pace = { card: 0, high: 0, turn: 0, ended: 0 };
    }
    drawAt(variant, layer, mesh) { return ((variant * LAYERS + layer) * MESHES + mesh) * this.drawStep; }

    // ---- Programs ---------------------------------------------------------
    // Each shader is read by the browser (`moduleFor`) and then built with the
    // driver, both in the order they are needed. Reading is half the work and
    // keeps ahead of building.
    async prepare(progress) {
        const { card } = this, { device } = card, jobs = [], letters = this.letters.wanted((shape, what) => this.group(shape, what));
        this.shapes = {}; this.pipes = {};
        const make = (key, name, more) => {
            const p = card.programs[name], shape = this.shapes[name] ??= shapeOf(card, name);
            const { buffers = [], targets = [], ...rest } = more;
            jobs.push([key, () => ({ label: key, layout: shape.layout, ...rest, vertex: { module: moduleFor(card, p.vert.code), buffers, constants: ownNumber(card, p.vert.code) },
                ...(p.frag && { fragment: { module: moduleFor(card, p.frag.code), targets } }) })]);
        };
        const mesh = { buffers: VERTICES };
        const cast = { ...mesh, depthStencil: { format: DEPTH, depthWriteEnabled: true, depthCompare: 'less', depthBias: 2, depthBiasSlopeScale: 1.25 } };
        make('solid', 'solid', cast);
        // Floating reverse Z preserves millimetre offsets along the entire basin.
        make('laying', 'solid', { ...mesh, depthStencil: { format: DEPTH, depthWriteEnabled: true, depthCompare: 'greater' } });
        const seen = { ...mesh, targets: [{ format: HDR }], depthStencil: { format: DEPTH, depthWriteEnabled: true, depthCompare: 'greater-equal' } };
        for (let i = 0; i < 3; i++) for (let k = 0; k < KINDS; k++) make(`room${i}-${k}`, `room${i}-${k}`, seen);
        make('sky', 'sky', { targets: [{ format: HDR }], depthStencil: { format: DEPTH, depthWriteEnabled: false, depthCompare: 'greater-equal' } });
        make('steam', 'steam', { ...mesh, targets: [{ format: HDR, blend: OVER }] });
        make('indirect', 'indirect', { targets: [{ format: HDR }] });
        make('post', 'post', { targets: [{ format: card.format }] }); make('enlarge', 'enlarge', { targets: [{ format: card.format }] });
        const module = device.createShaderModule({ label: 'helpers', code: HELPERS });
        const helper = (key, entry, depthStencil, targets) => {
            const d = { label: key, layout: 'auto', vertex: { module, entryPoint: 'whole', constants: { own: nextNumber() } }, depthStencil };
            if (entry) d.fragment = { module, entryPoint: entry, targets };
            jobs.push([key, () => d]);
        };
        const over = { format: DEPTH, depthWriteEnabled: true, depthCompare: 'always' };
        helper('wipe', null, over); helper('again', 'again', over, []); helper('smaller', 'smaller', undefined, [{ format: HDR }]);
        jobs.push(['ui', () => letters]);
        this.flesh.wanted(make, (key, name, d) => {
            const shape = name && (this.shapes[name] ??= shapeOf(card, name));
            jobs.push([key, () => ({ label: key, ...(d ?? { layout: shape.layout, compute: { module: moduleFor(card, card.programs[name].comp.code) } }) })]);
        });
        // In turns, by when they are needed: what every picture uses, which this
        // waits for; the first stretch; the animals; the middle; the end. Whatever
        // a picture asks for before its turn goes first: see `missing`.
        const turn = key => /^room1-|^flesh-skin[23]/.test(key) ? 4 : key.startsWith('room0-') ? 3 : key.startsWith('flesh') ? 2 : key.startsWith('room2-') ? 1 : 0;
        const line = this.line = [0, 1, 2, 3, 4].flatMap(n => jobs.filter(([key]) => turn(key) === n));
        const keys = line.map(([key]) => key), first = keys.filter(key => turn(key) === 0);
        this.done = 0; this.all = line.length; this.building = new Map();
        for (const key of keys) { let yes, no; const there = new Promise((y, n) => { yes = y; no = n; }); there.catch(() => {}); this.building.set(key, { there, yes, no }); }
        const read = new Map();
        const reading = async () => {
            for (let job; (job = line.find(([key]) => !read.has(key)));) {
                const d = job[1](); read.set(job[0], d);
                await Promise.all([d.vertex, d.fragment, d.compute].map(s => s?.module.getCompilationInfo()));
            }
        };
        const one = async () => {
            while (line.length) {
                const [key, describe] = line.shift(), d = read.get(key) ?? describe(); read.set(key, d);
                try { this.pipes[key] = await (d.compute ? device.createComputePipelineAsync(d) : device.createRenderPipelineAsync(d)); }
                catch (e) { this.building.forEach(b => b.no(e)); return; }
                this.building.get(key).yes(); this.done++;
                progress?.(this.done, this.all);
            }
        };
        reading();
        for (let i = 0; i < Math.min(card.wide, this.all); i++) one();
        this.flesh.keys = keys.filter(key => turn(key) === 2);
        this.everything = this.until(keys); this.everything.catch(() => {});
        await this.until(first); progress = null; // the title is there: from now on `hold` in main.js tells
        this.keptGroup = device.createBindGroup({ layout: this.pipes.again.getBindGroupLayout(0), entries: [{ binding: 0, resource: this.farkeep.createView() }] });
    }
    // Those move to the head of the line.
    until(keys) {
        this.line.sort(([a], [b]) => keys.includes(b) - keys.includes(a));
        return Promise.all(keys.map(key => this.building.get(key).there));
    }
    // What this picture will ask for and is not built yet.
    missing(frameAt, runsAt, nruns) {
        if (this.done === this.all) return [];
        const f = M.floats(frameAt, 235), d = M.words(runsAt, nruns * M.DISPATCH), keys = new Set(), room = this.room(f);
        for (let i = 0; i < d.length; i += M.DISPATCH) if (d[i] === 4) keys.add(`room${room}-${d[i + 5]}`);
        if (this.flesh.present()) {
            for (const key of this.flesh.keys) if (!key.startsWith('flesh-skin')) keys.add(key);
            for (const k of this.flesh.sorts(f.subarray(M.AT.camera + 9))) keys.add(`flesh-skin${k}`);
        }
        return [...keys].filter(key => !this.pipes[key]);
    }
    // Which copy of the room's shader the place needs: see native/render.c.
    room(f) {
        const x = f[M.AT.camera + 9], z = f[M.AT.camera + 11];
        return z > -150 && x > -340 ? 2 : z < -590 && ((x < -40 && z > -850) || x > 60) ? 1 : 0;
    }
    group(shape, what) {
        return this.card.device.createBindGroup({ layout: shape.layouts[1], entries: shape.pictures.flatMap(([name, binding]) => {
            const [texture, sampler] = what[name];
            return [{ binding, resource: texture.createView() }, { binding: binding + 32, resource: this.samplers[sampler] }];
        }) });
    }
    // Every picture by the name the shaders give it.
    gather() {
        const what = { mineral: [this.stone, 'tiled'], noiseMap: [this.noise, 'tiled'], dither: [this.noise, 'tiled'], field: [this.field, 'tiled'],
            depthMap: [this.shadowtex, 'shade'], solarDepth: [this.shadowtex, 'shade'], glowMap: [this.glowtex, 'shade'], lowMap: [this.lowtex, 'shade'],
            hdr: [this.hdr, 'smooth'], depth: [this.depth, 'sharp'], lighting: [this.lighting, 'smooth'] };
        this.what = what; this.groups = { enlarge: this.groups?.enlarge };
        const same = new Map();
        for (const [name, shape] of Object.entries(this.shapes)) {
            if (name === 'enlarge' || name.startsWith('flesh')) continue; // `present` makes its picture when it needs one
            const key = shape.pictures.join(), known = same.get(shape.layouts[1])?.[key];
            this.groups[name] = known ?? this.group(shape, what);
            if (!known) same.set(shape.layouts[1], { ...same.get(shape.layouts[1]), [key]: this.groups[name] });
        }
    }
    materials(pixels, data) {
        const N = 512;
        this.stone = pyramid(this.card, M.bytes(pixels, N * N * 4).slice(), N, N);
        this.noise = pyramid(this.card, M.bytes(data, N * N * 4).slice(), N, N);
        // Four independent periodic fields for skin, formations, smoke and spray.
        this.field = pyramid(this.card, M.bytes(data, 64 ** 3 * 4).slice(), 64, 64, 64);
    }
    // The sizes a frame may ask for from now on, the largest first. There is one
    // set of pictures, as large as that, and a smaller one is drawn into a corner
    // of it (`cornered` in web/build.py): so all the sizes cost what one does, and
    // going from one to another is a matter of a few numbers. Natively each size
    // has its own.
    ready(sizes) {
        const [[w, h]] = sizes, { device } = this.card;
        this.sizes = sizes;
        this.room_for(w, h);
        // Where the picture is finished before it is enlarged.
        const part = sizes.find(([a, b]) => a !== this.wide || b !== this.high);
        if (part && this.part?.width === part[0] && this.part.height === part[1]) return;
        this.part?.destroy(); this.part = this.partview = this.groups.enlarge = null;
        if (!part) return;
        this.part = device.createTexture({ size: part, format: this.card.format, usage: T.RENDER_ATTACHMENT | T.TEXTURE_BINDING });
        this.partview = this.part.createView(); this.groups.enlarge = this.group(this.shapes.enlarge, { picture: [this.part, 'smooth'] });
    }
    resize(w, h) {
        if (w === this.w && h === this.h) return;
        if (!this.sizes.some(([a, b]) => a === w && b === h)) this.ready(this.card.corner ? [[this.wide, this.high], [w, h]] : [[w, h]]);
        this.w = w; this.h = h; this.flesh.size(w, h);
    }
    room_for(w, h) {
        if (this.hdr?.width === w && this.hdr.height === h) return;
        this.w = this.h = 0;
        const { device } = this.card, target = (size, format, mipLevelCount = 1) =>
            device.createTexture({ size, format, mipLevelCount, usage: T.RENDER_ATTACHMENT | T.TEXTURE_BINDING | T.COPY_SRC });
        for (const t of [this.hdr, this.depth, this.lighting]) t?.destroy();
        const levels = 1 + Math.floor(Math.log2(Math.max(w, h)));
        this.hdr = target([w, h], HDR, levels); this.depth = target([w, h], DEPTH);
        this.lighting = target([(w + 1) >> 1, (h + 1) >> 1], HDR);
        this.flesh.resize(w, h, this.depth);
        this.steps = [];
        for (let i = 0; i < levels; i++) this.steps.push(this.hdr.createView({ baseMipLevel: i, mipLevelCount: 1 }));
        this.smaller = this.steps.slice(0, -1).map(v => device.createBindGroup({ layout: this.pipes.smaller.getBindGroupLayout(0),
            entries: [{ binding: 0, resource: v }, { binding: 1, resource: this.samplers.smooth }] }));
        this.depthview = this.depth.createView(); this.lightview = this.lighting.createView();
        this.gather();
    }

    // ---- Numbers ----------------------------------------------------------
    put(slot, name, from, count) {
        const [at, type] = this.card.blocks.Frame.members[name], to = this.frameFloats, o = (slot * this.frameStep + at) / 4;
        if (type === 'mat3') { for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) to[o + c * 4 + r] = from[c * 3 + r]; }
        else if (type === 'int' || type === 'bool') this.frameInts[o] = from;
        else if (type === 'ivec2') this.frameInts.set(from, o);
        else if (typeof from === 'number') to[o] = from;
        else for (let i = 0; i < (count ?? from.length); i++) to[o + i] = from[i];
    }
    uniforms(f, fi, clips, lamps, nlamps) {
        this.frameFloats = new Float32Array(this.frame); this.frameInts = new Int32Array(this.frame);
        const A = M.AT, set = (name, v, n) => this.put(0, name, v, n), basis = at => f.subarray(at, at + 9);
        set('time', f[A.time]); set('garden', f[A.garden]); set('front', f[A.front]); set('nursery', [f[A.sheltered], f[A.unfurl]]);
        set('lift', f[A.lift]); set('stirred', fi[A.stirred]); set('stirs', f.subarray(A.stirs, A.stirs + 192), 8 * fi[A.stirred]);
        set('macroView', fi[A.title]); set('drawn', [this.w, this.h]); set('reduced', Math.log2(this.h / this.high)); set('aspect', this.wide / this.high); set('focal', f[A.focal]);
        set('eye', f.subarray(A.camera + 9, A.camera + 12)); set('epicenter', f.subarray(A.center, A.center + 3));
        set('cam', basis(A.camera)); set('solar', basis(A.sun)); set('lightCenter', f.subarray(A.sun + 9, A.sun + 12));
        const windows = [], tiles = [], glow = [];
        for (let i = 0; i < CASCADES; i++) {
            const c = clips[i];
            windows.push(c.u, c.v, 1 / c.width, 1 / c.height); tiles.push(c.x / ATLAS, c.y / ATLAS, c.w / ATLAS, c.h / ATLAS);
        }
        for (let i = 0; i < GLOWS; i++) { const c = clips[CASCADES + i]; glow.push(c.u, c.v, 1 / c.width, 1 / c.height); }
        set('windowUV', windows); set('tileUV', tiles); set('glowUV', glow);
        set('afterglow', clips[CASCADES].light); set('skylight', clips[CASCADES + 2].light); set('lowsun', clips[CASCADES + 3].light);
        set('numLights', nlamps); set('lights', lamps, nlamps * 8);
        set('victory', f[A.age]); set('impulse', [f[A.hit], f[A.flash], f[A.burst]]); set('indirectLight', 1); set('zeroToOne', 1);
        const whole = new Uint8Array(this.frame), first = whole.subarray(0, this.frameStep);
        for (let i = 1; i <= CASCADES + GLOWS; i++) {
            whole.set(first, i * this.frameStep);
            this.put(i, 'solar', clips[i - 1].light);
            // A glow borrows the third crop's place while it is taken.
            if (i > CASCADES) this.put(i, 'windowUV', [...windows.slice(0, 8), ...glow.slice((i - 1 - CASCADES) * 4, (i - CASCADES) * 4), ...windows.slice(12)]);
        }
        this.card.device.queue.writeBuffer(this.frames, 0, this.frame);
    }

    // ---- Steps ------------------------------------------------------------
    // One render pass. Under BLOOM_PROFILE its beginning and end are noted.
    pass(name, color, depth) {
        const d = { label: name, colorAttachments: color ? [color].flat() : [] };
        if (depth) d.depthStencilAttachment = depth;
        this.timed(d);
        const pass = this.encoder.beginRenderPass(d);
        this.pipe = null; this.slot = -1;
        return pass;
    }
    timed(d) {
        const L = this.laps;
        if (L && !L.every) {
            // Of the whole frame: its first step, the last before the page, the page.
            const at = {};
            if (this.measured && L.n === 0) { at.beginningOfPassWriteIndex = 0; L.n = 1; }
            if (this.measured && d.label === (this.w === this.wide && this.h === this.high ? 'indirect' : 'part')) { at.endOfPassWriteIndex = 1; L.n = 2; }
            if (this.measured && d.label === 'post') { at.endOfPassWriteIndex = 2; L.n = 3; }
            if (Object.keys(at).length) d.timestampWrites = { querySet: L.set, ...at };
        } else if (L && L.n < 126) { d.timestampWrites = { querySet: L.set, beginningOfPassWriteIndex: L.n, endOfPassWriteIndex: L.n + 1 }; L.names.push(d.label); L.n += 2; }
        return d;
    }
    // The same for steps that draw nothing.
    sum(name) { return this.encoder.beginComputePass(this.timed({ label: name })); }
    use(pass, key, name) {
        if (this.pipe === key) return;
        this.pipe = key;
        pass.setPipeline(this.pipes[key]); pass.setBindGroup(1, this.groups[name]);
    }
    // Everything of one batch. `variant` is the cascade plus one, 0 for the eye.
    batch(pass, d, i, frame, variant) {
        const b = d.batches, o = i * M.DISPATCH, slot = b[o + 1], first = b[o + 3], count = b[o + 4], w = d.work;
        let layer = slot / MESHES | 0;
        if (layer === 5) layer = 2; // to the shader it is all one
        if (this.slot !== slot) { this.geometry.bind(pass, slot); this.slot = slot; }
        pass.setBindGroup(0, this.numbers, [frame * this.frameStep, this.drawAt(variant, layer, b[o + 2])]);
        for (let q = first * M.COMMAND, end = q + count * M.COMMAND; q < end; q += M.COMMAND) pass.drawIndexed(w[q], w[q + 1], w[q + 2], w[q + 3], w[q + 4]);
        this.tally.batches++; this.tally.draws += count;
        return layer;
    }
    seen(pass) { pass.setViewport(0, 0, this.w, this.h, 0, 1); return pass; }
    whole(pass, name, frame = 0) { this.use(pass, name, name); pass.setBindGroup(0, this.numbers, [frame * this.frameStep, 0]); pass.draw(3); }

    render(frameAt, clipsAt, ncrops, lampsAt, nlamps, runsAt, nruns, workAt, ncommands) {
        const { device } = this.card, A = M.AT, f = M.floats(frameAt, 235), fi = M.ints(frameAt, 235);
        this.resize(fi[A.width], fi[A.height]);
        const cf = M.floats(clipsAt, ncrops * M.CROP), ci = M.ints(clipsAt, ncrops * M.CROP), clips = [];
        for (let o = 0; o < cf.length; o += M.CROP) clips.push({ x: ci[o], y: ci[o + 1], w: ci[o + 2], h: ci[o + 3], u: cf[o + 4], v: cf[o + 5],
            width: cf[o + 6], height: cf[o + 7], light: cf.subarray(o + 8, o + 17) });
        this.uniforms(f, fi, clips, M.floats(lampsAt, nlamps * 8), nlamps);
        this.encoder = device.createCommandEncoder();
        this.tally = { batches: 0, draws: 0 };
        this.measured = (this.pacing || this.watched) && this.laps?.out < 8; // never more than that many unanswered
        const d = { batches: M.words(runsAt, nruns * M.DISPATCH), work: M.words(workAt, ncommands * M.COMMAND), length: nruns };
        const passOf = i => i < d.length ? d.batches[i * M.DISPATCH] : -1, slotOf = i => d.batches[i * M.DISPATCH + 1];
        let cursor = 0;
        const room = this.room(f);
        this.flesh.shown = this.flesh.sorts(f.subarray(A.camera + 9));

        if (this.flesh.present()) this.flesh.solve(this); else this.flesh.rehearse(this);
        // ---- Glows, once
        if (passOf(0) === GLOW_PASS) for (const [texture, from, to] of [[this.glowtex, 0, 3], [this.lowtex, 3, 4]]) {
            const pass = this.pass('glow', null, { view: texture.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' });
            for (let i = from; i < to; i++) {
                const c = clips[CASCADES + i];
                pass.setViewport(c.x, c.y, c.w, c.h, 0, 1);
                for (; passOf(cursor) === GLOW_PASS + i; cursor++) { this.use(pass, 'solid', 'solid'); this.batch(pass, d, cursor, 1 + CASCADES + i, 3); }
            }
            pass.end();
        }
        // ---- Shadows. OpenGL copies the kept picture in and out of the atlas;
        // here it is drawn by itself first, and laid into the atlas after.
        const shadows = fi[A.shadows], fresh = [];
        for (let i = cursor; passOf(i) >= 0 && passOf(i) < CASCADES; i++) if (passOf(i) === 1 && !moves(slotOf(i))) fresh.push(i);
        if (fresh.length) {
            const c = clips[1], pass = this.pass('shade1', null, { view: this.farkeep.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' });
            pass.setViewport(0, 0, c.w, c.h, 0, 1);
            for (const i of fresh) { this.use(pass, 'solid', 'solid'); this.batch(pass, d, i, 2, 2); }
            pass.end();
        }
        if (shadows) {
            const pass = this.pass('shades', null, { view: this.shadowview, depthLoadOp: 'load', depthStoreOp: 'store' });
            for (let i = 0; i < shadows; i++) {
                const c = clips[i];
                pass.setViewport(c.x, c.y, c.w, c.h, 0, 1); pass.setScissorRect(c.x, c.y, c.w, c.h);
                this.pipe = null;
                if (i === 1) { pass.setPipeline(this.pipes.again); pass.setBindGroup(0, this.keptGroup); pass.draw(3, 1, 0, c.x | c.y << 16); }
                else { pass.setPipeline(this.pipes.wipe); pass.draw(3); }
                for (; passOf(cursor) === i; cursor++) {
                    if (i === 1 && !moves(slotOf(cursor))) continue;
                    this.use(pass, 'solid', 'solid'); this.batch(pass, d, cursor, 1 + i, 1 + i);
                }
                if (i < 2 && this.flesh.present()) this.flesh.shadow(this, pass, i);
            }
            pass.end();
        }
        // ---- Everything solid in the room goes down first, as depth alone, so
        // that nothing it hides is ever worked out: neither stone nor a wound.
        const range = (pass, layer) => { if (this.near !== (layer === 3)) { this.near = layer === 3; pass.setViewport(0, 0, this.w, this.h, this.near ? .9 : 0, this.near ? 1 : .9); } };
        const layerOf = i => slotOf(i) / MESHES | 0, start = cursor;
        {
            const pass = this.pass('laying', null, { view: this.depthview, depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' });
            this.near = null;
            for (; passOf(cursor) === 4; cursor++) { range(pass, layerOf(cursor)); this.use(pass, 'laying', 'solid'); this.batch(pass, d, cursor, 0, LAYING); }
            pass.end();
        }
        if (this.flesh.present()) this.flesh.veil(this);
        const color = load => ({ view: this.steps[0], clearValue: [0, 0, 0, 0], loadOp: load, storeOp: 'store' });
        const under = { view: this.depthview, depthLoadOp: 'load', depthStoreOp: 'store' };
        let pass = this.pass('room', color('clear'), under);
        this.near = null;
        for (let k = KINDS - 1; k >= 0; k--) for (let i = start; i < cursor; i++) {
            if (d.batches[i * M.DISPATCH + 5] !== k) continue;
            const key = `room${room}-${k}`;
            range(pass, layerOf(i)); this.use(pass, key, key); this.batch(pass, d, i, 0, 0);
        }
        // The skin, wherever nothing of the room has come to stand before it.
        pass.end();
        if (this.flesh.present()) {
            this.flesh.mend(this);
            pass = this.seen(this.pass('skin', color('load'))); this.flesh.skin(this, pass); pass.end();
        }
        pass = this.seen(this.pass('sky', color('load'), under));
        this.whole(pass, 'sky'); pass.end();
        // Same picture, without the depth attachment sampled by the mist.
        if (passOf(cursor) === 5) {
            pass = this.seen(this.pass('steam', color('load')));
            for (; passOf(cursor) === 5; cursor++) { this.use(pass, 'steam', 'steam'); this.batch(pass, d, cursor, 0, 0); }
            pass.end();
        }
        this.smaller.forEach((group, i) => {
            const step = this.pass('smaller', { view: this.steps[i + 1], loadOp: 'clear', storeOp: 'store' });
            const w = Math.max(1, this.w >> i), h = Math.max(1, this.h >> i);
            step.setViewport(0, 0, Math.max(1, w >> 1), Math.max(1, h >> 1), 0, 1);
            step.setPipeline(this.pipes.smaller); step.setBindGroup(0, group); step.draw(3, 1, 0, w | h << 16); step.end();
        });
        pass = this.pass('indirect', { view: this.lightview, loadOp: 'clear', storeOp: 'store' });
        pass.setViewport(0, 0, (this.w + 1) >> 1, (this.h + 1) >> 1, 0, 1);
        this.whole(pass, 'indirect'); pass.end();
    }
    // To the page: the last step, the letters over it, and off it goes.
    present(view) {
        const onto = (view, name = 'post') => this.pass(name, { view, loadOp: 'clear', clearValue: [0, 0, 0, 1], storeOp: 'store' });
        let pass, step = 'post';
        if (this.w !== this.wide || this.h !== this.high) {
            // Less than the whole window was drawn: finish it apart, then enlarge it.
            pass = this.seen(onto(this.partview, 'part')); this.whole(pass, 'post'); pass.end(); step = 'enlarge';
        }
        pass = onto(view);
        this.whole(pass, step); this.letters.flush(pass, this.numbers, this.pipes.ui); pass.end();
        const L = this.laps, asked = L && L.n, high = this.h;
        let back;
        if (asked) {
            back = L.spare.pop() ?? this.card.device.createBuffer({ size: 1024, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
            this.encoder.resolveQuerySet(L.set, 0, L.n, L.sum, 0); this.encoder.copyBufferToBuffer(L.sum, 0, back, 0, L.n * 8);
        }
        this.flesh.sent();
        this.card.device.queue.submit([this.encoder.finish()]);
        this.encoder = null;
        if (!asked) return null;
        const names = L.names, n = L.n; L.names = []; L.n = 0; L.out++;
        // Milliseconds on the card: the whole frame, and step by step.
        return back.mapAsync(GPUMapMode.READ).then(() => {
            const t = new BigUint64Array(back.getMappedRange().slice(0)), laps = {};
            back.unmap(); L.spare.push(back); L.out--;
            const pace = this.heard(...(L.every ? [t[0], t[n - 3], t[n - 1]] : t.slice(0, 3)), high);
            if (!L.every) return { pace, high };
            names.forEach((n, i) => { laps[n] = (laps[n] ?? 0) + Number(t[i * 2 + 1] - t[i * 2]) * 1e-6; });
            return { card: Number(t[names.length * 2 - 1] - t[0]) * 1e-6, laps, pace, high };
        });
    }
    // For the rule in ui/hold.blood: how long the card was busy with one of our
    // frames, by its own clock, a frame or two after it. As in native/host.c what
    // touches the page never counts for more than one simple step can take, since
    // the card may have to wait for the page first. And a card may note the
    // beginning of a frame while it still works on the one before.
    heard(from, last, to, high) {
        const p = this.pace, ms = (a, b) => Number(b - a) * 1e-6, begun = from > p.ended ? from : BigInt(p.ended);
        if (to > p.ended) p.ended = to;
        if (last <= begun || to < last) return 0;
        const drawn = ms(begun, last);
        p.card = drawn + Math.min(ms(last, to), .15 * drawn); p.high = high; p.turn++;
        // Two seconds and more at under thirty pictures a second (`weary`), by the card's own
        // clock and at the size the rule has come down to: `watched` is told once.
        this.weary = p.card > this.card.weary ? (this.weary ?? 0) + 1 : 0;
        if (this.weary === 120) this.watched?.();
        return p.card;
    }
}
