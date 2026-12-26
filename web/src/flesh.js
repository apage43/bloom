// Mirrors native/flesh.c, step for step: the animals' skin and their wounds.
// It differs where WebGPU has less to give: storage buffers, and pictures that
// can be both read and written.
import * as M from './memory.js';
import { shapeOf, nextNumber } from './card.js';

const BANDS = 6, SEEN = 5, SKINS = 6, TILE = 32, LISTS = 16384, LIST = 32, NOBODY = 0xffffffff;
const GRIDS = [[64, 56], [36, 32], [22, 20], [14, 12], [9, 7], [9, 7]];
const SUMS = ['near', 'shape', 'cell', 'mark', 'count', 'gather', 'between', 'solve', 'edge', 'mend'];
const HDR = 'rgba16float', DEPTH = 'depth32float', T = GPUTextureUsage, B = GPUBufferUsage;
// Corners the shapes are kept for. The dam's animal alone has up to 180000.
const ROOM = 262144;
// The buffer the card reads the size of its next step from: `corners` and
// `groups` of flesh_round.glsl, then what flesh_mark.comp counted.
const GROUPS = 16, TILES = 48;
// The closed skin is drawn to pictures, but no shader may read and write those.
// So the tiles with skin in them are copied to where the later steps work.
const TAKE = `
@group(0) @binding(0) var where_: texture_2d<u32>;
@group(0) @binding(1) var what: texture_2d<u32>;
struct Marked { some: array<u32, 7>, size: u32, tiles: array<u32> }
struct Rest { what: vec2u, tried: f32, won: u32 }
@group(0) @binding(2) var<storage, read> marked: Marked;
@group(0) @binding(3) var<storage, read_write> page: array<vec4u>;
@group(0) @binding(4) var<storage, read_write> rests: array<Rest>;
@compute @workgroup_size(8, 8) fn take(@builtin(workgroup_id) g: vec3u, @builtin(local_invocation_id) l: vec3u) {
    let size = vec2u(marked.size & 0xffffu, marked.size >> 16u); let t = marked.tiles[g.x]; let wide = (size.x + 31u) / 32u;
    let at = vec2u(t % wide, t / wide) * 32u + vec2u(g.y & 3u, g.y >> 2u) * 8u + l.xy;
    if (any(at >= size)) { return; }
    let i = at.y * size.x + at.x;
    page[i] = textureLoad(where_, at, 0); rests[i] = Rest(textureLoad(what, at, 0).xy, 0., 0u);
}`;

export class Flesh {
    constructor(card) {
        this.card = card; this.bands = new Uint32Array(BANDS + 1); this.starts = new Uint32Array(BANDS); this.pelts = []; this.widest = 0;
        const { device, tissues } = card, step = Math.ceil(card.blocks.Draw.size / device.limits.minUniformBufferOffsetAlignment) * device.limits.minUniformBufferOffsetAlignment;
        const buffer = (size, usage) => device.createBuffer({ size, usage });
        this.places = tissues; this.step = step; this.used = 0;
        this.numbersOf = new ArrayBuffer(step * 64); this.draws = buffer(this.numbersOf.byteLength, B.UNIFORM | B.COPY_DST);
        const last = Math.max(...Object.values(tissues).map(([at, size]) => at + size));
        this.buffers = { Tissues: buffer(last, B.STORAGE | B.COPY_DST), Orders: buffer(32, B.STORAGE | B.COPY_DST | B.COPY_SRC) };
        this.go = buffer(80, B.STORAGE | B.INDIRECT | B.COPY_DST | B.COPY_SRC); this.buffers.Go = this.go;
        this.head = buffer(32, B.COPY_SRC | B.COPY_DST);
        device.queue.writeBuffer(this.head, 0, new Uint32Array([0, TILE * TILE / 64, 1, 0, 0, TILE * TILE / 128, 1, 0]));
        this.index = GRIDS.map(([cols, rows]) => {
            const index = new Uint16Array(cols * rows * 6); let at = 0;
            for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
                const a = j * (cols + 1) + i, b = a + cols + 1;
                // The corner that owns the list: in OpenGL a triangle takes what is
                // flat from its last corner, here from its first.
                index.set([b + 1, a, a + 1, b + 1, b, a], at); at += 6;
            }
            const held = buffer(index.byteLength, B.INDEX | B.COPY_DST); device.queue.writeBuffer(held, 0, index);
            return { held, count: index.length };
        });
        this.lean = new Float32Array(0);
        this.makeRoom(ROOM);
    }
    makeRoom(corners) {
        this.room = corners;
        for (const [name, words] of [['Shapes', 4], ['Cells', 16], ['Loose', 2]]) {
            this.buffers[name]?.destroy();
            this.buffers[name] = this.card.device.createBuffer({ size: (corners * words + (name === 'Cells' ? LISTS * LIST : 0)) * 4, usage: B.STORAGE });
        }
        this.groups = null;
    }
    // What is to be built: `make` for what draws, `sum` for what reckons.
    wanted(make, sum) {
        const cull = { primitive: { cullMode: 'back', frontFace: 'cw' } };
        const depth = (depthCompare, more) => ({ format: DEPTH, depthWriteEnabled: true, depthCompare, ...more }), sheet = [{ format: 'rgba32uint' }, { format: 'rg32uint' }];
        const near = { depthBias: -8, depthBiasSlopeScale: -1.5 }, strip = { primitive: { topology: 'triangle-strip' } };
        make('flesh-shadow', 'flesh-shadow', { ...cull, depthStencil: depth('less', { depthBias: 2, depthBiasSlopeScale: 1.25 }) });
        make('flesh-veil', 'flesh-veil', { ...cull, targets: sheet, depthStencil: depth('greater') });
        make('flesh-loose', 'flesh-loose', { ...cull, targets: sheet, depthStencil: depth('greater', near) });
        make('flesh-others', 'flesh-others', { ...cull, targets: [], depthStencil: depth('greater', { ...near, depthWriteEnabled: false }) });
        make('flesh-lay', 'flesh-lay', { ...strip, targets: [], depthStencil: depth('always') });
        for (const k of [0, 1, 4, 5, 2, 3]) make(`flesh-skin${k}`, `flesh-skin${k}`, { ...strip, targets: [{ format: HDR }] });
        for (const name of SUMS) sum(`flesh-${name}`, `flesh-${name}`);
        const module = this.card.device.createShaderModule({ label: 'take', code: TAKE });
        sum('flesh-take', null, { layout: 'auto', compute: { module, entryPoint: 'take' } });
    }
    // What is drawn from now on: all of the sheets, or their corner. Each pixel
    // is only ever looked up by its number.
    size(w, h) {
        this.w = w; this.h = h; this.tiles = Math.ceil(w / TILE) * Math.ceil(h / TILE);
        this.card.device.queue.writeBuffer(this.head, 28, new Uint32Array([w | h << 16]));
    }
    // Room on every sheet for a picture as large as this.
    resize(w, h, depth) {
        const { device } = this.card, tiles = Math.ceil(w / TILE) * Math.ceil(h / TILE);
        this.wide = w; this.high = h; this.ground = depth;
        for (const [name, size, more] of [['Busy', tiles * 4, B.COPY_DST], ['Marked', (8 + tiles) * 4, B.COPY_DST | B.COPY_SRC], ['Where', w * h * 16], ['Rests', w * h * 16],
            ['Asking', w * h * 4], ['Others', (w * h >> 2) * 32]]) {
            this.buffers[name]?.destroy(); this.buffers[name] = device.createBuffer({ size: Math.max(256, size), usage: B.STORAGE | (more ?? 0) });
        }
        const sheet = (format, usage) => device.createTexture({ size: [w, h], format, usage: usage | T.TEXTURE_BINDING });
        for (const t of [...(this.sheets ?? []), ...(this.loose ?? []), this.laid, this.fore]) t?.destroy();
        this.sheets = ['rgba32uint', 'rg32uint'].map(f => sheet(f, T.RENDER_ATTACHMENT)); this.loose = ['rgba32uint', 'rg32uint'].map(f => sheet(f, T.RENDER_ATTACHMENT));
        this.laid = sheet(DEPTH, T.COPY_DST); this.fore = sheet(DEPTH, T.COPY_DST | T.RENDER_ATTACHMENT);
        this.groups = null;
    }

    // ---- What the game hands over ------------------------------------------
    store(name, at, bytes) {
        const [to] = this.places[name];
        if (bytes) this.card.device.queue.writeBuffer(this.buffers.Tissues, to, M.raw(), at >>> 0, bytes);
    }
    upload(strands, ns, pelts, np, patches, nq, most, _x, _y, _z, gashes, ng, reaches, nr, ends) {
        this.bands.set(M.words(ends, BANDS + 1));
        if (!nq) return;
        this.known = true;
        this.widest = Number(most);
        // The room is fixed, four times and more what the replays ask for. If it
        // is ever too small, a picture without animals is better than no game.
        const sizes = { strands: ns * 128, pelts: np * 144, patches: nq * 16, gashes: ng * 64, reaches: nr * 32, nears: nq * this.widest * 4 };
        const over = Object.entries(sizes).filter(([name, bytes]) => bytes > this.places[name][1]);
        if (over.length) { this.bands.fill(0); if (!this.told) console.error(`too many animals for TISSUES in web/build.py: ${over.join(' ')}`); this.told = true; return; }
        const p = M.floats(pelts, np * 36), whole = M.words(pelts, np * 36);
        this.pelts = Array.from({ length: np }, (_, i) => ({ at: p.slice(i * 36 + 12, i * 36 + 15), size: p[i * 36 + 31], torn: whole[i * 36 + 35] > 0, beast: p[i * 36 + 19] > 0 || p[i * 36 + 27] > 0 }));
        this.store('strands', strands, sizes.strands); this.store('pelts', pelts, sizes.pelts); this.store('patches', patches, sizes.patches);
        this.store('gashes', gashes, sizes.gashes); this.store('reaches', reaches, sizes.reaches);
        this.thin(M.floats(strands, ns * 32), ns);
        this.card.device.queue.writeBuffer(this.buffers.Tissues, this.places.leans[0], this.lean, 0, ns * 16);
        let need = 0;
        for (let k = 0; k < BANDS; k++) { this.starts[k] = need; need += this.corners(k); }
        if (need > this.room) this.makeRoom(Math.ceil(need * 1.5));
    }
    corners(k) { return (this.bands[k + 1] - this.bands[k]) * (GRIDS[k][0] + 1) * (GRIDS[k][1] + 1); }
    // `lean` in native/flesh.c: all of a tissue that does not depend on the point
    // that is asked about.
    thin(s, n) {
        if (this.lean.length < n * 16) this.lean = new Float32Array(n * 32);
        const g = this.lean;
        for (let i = 0; i < n; i++) {
            const a = i * 32, b = a + 4, c = a + 8, more = a + 28, o = i * 16;
            const k = Math.max(1e-5, s[c + 3]);
            g[o] = s[a]; g[o + 1] = s[a + 1]; g[o + 2] = s[a + 2]; g[o + 15] = s[more] === 1 ? -k : k;
            if (s[a + 3] === 0) {
                const x = s[c], y = s[c + 1], z = s[c + 2], w = Math.sqrt(Math.max(0, 1 - (x * x + y * y + z * z)));
                const put = (j, r0, r1, r2) => { g[o + 4 + j] = r0 / s[b]; g[o + 8 + j] = r1 / s[b + 1]; g[o + 12 + j] = r2 / s[b + 2]; };
                // The way back from its own frame, one corner of it after another.
                for (let j = 0; j < 3; j++) {
                    const e0 = +(j === 0), e1 = +(j === 1), e2 = +(j === 2);
                    const u0 = y * e2 - z * e1 - w * e0, u1 = z * e0 - x * e2 - w * e1, u2 = x * e1 - y * e0 - w * e2;
                    put(j, e0 + 2 * (y * u2 - z * u1), e1 + 2 * (z * u0 - x * u2), e2 + 2 * (x * u1 - y * u0));
                }
                g[o + 3] = g[o + 7] = g[o + 11] = 0;
                continue;
            }
            let long2 = 0, bow2 = 0;
            for (let j = 0; j < 3; j++) {
                const chord = s[c + j] - s[a + j], bow = 2 * s[b + j] - s[a + j] - s[c + j];
                g[o + 4 + j] = 2 * (s[b + j] - s[a + j]); g[o + 8 + j] = -bow; g[o + 12 + j] = chord;
                long2 += chord * chord; bow2 += bow * bow;
            }
            for (let j = 12; j < 15; j++) g[o + j] /= Math.max(1e-9, long2);
            g[o + 3] = bow2 < 1e-4 * long2 ? -s[a + 3] : s[a + 3];
            g[o + 7] = s[b + 3] - s[a + 3]; g[o + 11] = s[more + 1];
        }
    }
    present() { return this.bands[BANDS] > 0; }

    // ---- Tools ---------------------------------------------------------------
    // The numbers of one step, by the names the shaders give them.
    say(values) {
        const at = this.used++ * this.step, d = new Int32Array(this.numbersOf, at, this.card.blocks.Draw.size / 4), { members } = this.card.blocks.Draw;
        if (this.used > 64) throw new Error('too many steps in flesh.js');
        d.fill(0); d[members.screen[0] / 4] = this.w; d[members.screen[0] / 4 + 1] = this.h; d[members.room[0] / 4] = this.w * this.h; d[members.cascade[0] / 4] = -1;
        for (const [name, v] of Object.entries(values)) Array.isArray(v) ? d.set(v, members[name][0] / 4) : d[members[name][0] / 4] = v;
        return at;
    }
    gather(r) {
        if (this.groups) return;
        const { device } = this.card, what = { fore: [this.fore, 'sharp'], laid: [this.laid, 'sharp'], ground: [this.ground, 'sharp'], whose: [this.loose[0], 'sharp'], which: [this.loose[1], 'sharp'] };
        this.groups = {};
        for (const [name, shape] of Object.entries(r.shapes)) if (name.startsWith('flesh')) {
            const { programs } = this.card, asked = Object.assign({}, ...Object.values(programs[name]).map(s => s.buffers));
            this.groups[name] = [r.group(shape, { ...r.what, ...what }), shape.layouts[2] && device.createBindGroup({ layout: shape.layouts[2],
                entries: Object.entries(asked).map(([n, b]) => ({ binding: b.binding, resource: { buffer: this.buffers[n] } })) })];
        }
        this.takes = device.createBindGroup({ layout: r.pipes['flesh-take'].getBindGroupLayout(0), entries: [this.sheets[0].createView(), this.sheets[1].createView(),
            { buffer: this.buffers.Marked }, { buffer: this.buffers.Where }, { buffer: this.buffers.Rests }].map((resource, binding) => ({ binding, resource })) });
        this.numbers = device.createBindGroup({ layout: this.card.numbers, entries: [{ binding: 0, resource: { buffer: r.frames, size: this.card.blocks.Frame.size } },
            { binding: 1, resource: { buffer: this.draws, size: this.card.blocks.Draw.size } }] });
        this.views = { ground: this.ground.createView(), fore: this.fore.createView(), sheets: this.sheets.map(t => t.createView()), loose: this.loose.map(t => t.createView()) };
    }
    use(r, pass, name, values, frame = 0) {
        const [pictures, buffers] = this.groups[name];
        pass.setPipeline(r.pipes[name]); pass.setBindGroup(0, this.numbers, [frame * r.frameStep, this.say(values)]);
        pass.setBindGroup(1, pictures); if (buffers) pass.setBindGroup(2, buffers);
    }
    // One step over every corner of every patch of the first `bands` bands.
    spread(r, pass, name, bands, more = () => ({})) {
        for (let k = 0; k < bands; k++) {
            const total = this.corners(k);
            if (!total) continue;
            this.use(r, pass, name, { base: this.bands[k], start: this.starts[k], total, grid: GRIDS[k], ...more(k) });
            pass.dispatchWorkgroups(Math.ceil(total / 64));
        }
    }
    wrap(r, pass, name, bands, frame = 0, cascade = -1) {
        for (let k = 0; k < bands; k++) {
            const n = this.bands[k + 1] - this.bands[k], { held, count } = this.index[k];
            if (!n) continue;
            this.use(r, pass, name, { base: this.bands[k], start: this.starts[k], grid: GRIDS[k], cascade }, frame);
            pass.setIndexBuffer(held, 'uint16'); pass.drawIndexed(count, n);
        }
    }
    sent() { if (this.used) this.card.device.queue.writeBuffer(this.draws, 0, this.numbersOf, 0, this.used * this.step); this.used = 0; }

    // BLOOM_PROFILE=tally: what `flesh_tally` tells natively, of the last frame.
    async tally(say) {
        const { device } = this.card, back = device.createBuffer({ size: 112, usage: B.COPY_DST | B.MAP_READ }), e = device.createCommandEncoder();
        e.copyBufferToBuffer(this.buffers.Orders, 0, back, 0, 32); e.copyBufferToBuffer(this.go, 0, back, 32, 80); device.queue.submit([e.finish()]);
        await back.mapAsync(GPUMapMode.READ);
        const n = new Uint32Array(back.getMappedRange().slice(0)); back.destroy();
        say(`tally squares ${n[0]} failed ${n[1]} behind ${n[2]} whole ${n[4]} torn ${n[5]} tiles ${n[20]}`);
    }

    // ---- Steps ---------------------------------------------------------------
    solve(r) {
        this.gather(r);
        r.encoder.clearBuffer(this.buffers.Orders, 0, 16);
        const pass = r.sum('f:shape'), total = this.bands[BANDS];
        this.use(r, pass, 'flesh-near', { total, most: this.widest }); pass.dispatchWorkgroups(Math.ceil(total / 8));
        this.spread(r, pass, 'flesh-shape', BANDS, k => ({ shade: +(k < SEEN) }));
        this.spread(r, pass, 'flesh-cell', SEEN);
        pass.end();
    }
    shadow(r, pass, i) { this.wrap(r, pass, 'flesh-shadow', BANDS, 1 + i, i); r.pipe = null; r.slot = -1; }
    // `cover` in native/flesh.c, where it says what each step is for.
    veil(r) {
        const { encoder } = r, { views } = this, sheet = ([a, b], loadOp) => [{ view: a, loadOp, storeOp: 'store', clearValue: [0, 0, 0, NOBODY] }, { view: b, loadOp, storeOp: 'store' }];
        const all = { width: this.wide, height: this.high }, copy = to => encoder.copyTextureToTexture({ texture: this.ground }, { texture: to }, all);
        const depth = (view, more = { depthLoadOp: 'load', depthStoreOp: 'store' }) => ({ view, ...more });
        let pass = r.pass('v:closed', sheet(views.sheets, 'clear'), depth(views.ground));
        pass.setViewport(0, 0, this.w, this.h, 0, .9);
        this.wrap(r, pass, 'flesh-veil', SEEN); pass.end();

        encoder.clearBuffer(this.buffers.Busy); encoder.copyBufferToBuffer(this.head, 0, this.buffers.Marked, 0, 32);
        pass = r.sum('v:mark'); this.spread(r, pass, 'flesh-mark', SEEN); pass.end();
        encoder.copyBufferToBuffer(this.buffers.Marked, 0, this.go, TILES, 32);
        copy(this.laid); copy(this.fore);

        const step = (name, values, at) => { this.use(r, pass, name, values); at === undefined ? pass.dispatchWorkgroups(1) : pass.dispatchWorkgroupsIndirect(this.go, at); };
        const count = stage => step('flesh-count', { stage }), solved = (kind, group, late) => step('flesh-solve', { kind, late }, GROUPS + 16 * group);
        const loose = (name, targets, view) => {
            pass = r.pass(name === 'flesh-loose' ? 'v:pick' : 'v:others', targets, view); pass.setViewport(0, 0, this.w, this.h, 0, .9);
            this.use(r, pass, name, {}); pass.drawIndirect(this.go, 0); pass.end();
        };
        pass = r.sum('v:take');
        pass.setPipeline(r.pipes['flesh-take']); pass.setBindGroup(0, this.takes); pass.dispatchWorkgroupsIndirect(this.go, TILES);
        count(0); pass.end();
        loose('flesh-loose', sheet(views.loose, 'load'), depth(views.fore));
        pass = r.sum('v:torn');
        for (let late = 0; late < 2; late++) {
            step(late ? 'flesh-between' : 'flesh-gather', { late: 0 }, TILES);
            count(1);
            if (!late) solved(0, 0, late);
            solved(1, 1, late);
            if (!late) count(4);
        }
        count(2); pass.end();
        loose('flesh-others', null, depth(views.ground, { depthReadOnly: true }));
        pass = r.sum('v:known');
        count(3); solved(2, 0, 0); count(5); solved(4, 0, 0); count(6); solved(3, 0, 0); count(4);
        step('flesh-between', { late: 1 }, TILES); count(1); step('flesh-edge', {}, GROUPS + 16);
        pass.end();
        pass = r.seen(r.pass('v:lay', null, depth(views.ground)));
        this.use(r, pass, 'flesh-lay', { found: 1 }); pass.draw(4, this.tiles); pass.end();
        copy(this.laid);
    }
    mend(r) {
        const pass = r.sum('mend');
        this.use(r, pass, 'flesh-mend', { spare: this.room * 16, lists: LISTS }); pass.dispatchWorkgroupsIndirect(this.go, TILES + 16);
        pass.end();
    }
    // Which sorts of skin the picture may show, as flesh_mend.comp sorts them
    // (`sort` in flesh.glsl), from far enough off never to miss one: with a
    // wound, of the dam's own animal, within arm's reach of the eye.
    sorts(eye) {
        const all = new Set();
        for (const { at, size, torn, beast } of this.pelts) {
            const near = Math.hypot(at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]) < size + .7;
            for (const wound of torn ? [0, 1] : [0]) { all.add(wound + 2 * beast); if (near && !beast) all.add(wound + 4); }
        }
        return all;
    }
    // The first use of a shader and of a large buffer costs the driver some time
    // once. So behind the title, as soon as the shaders are there, every step runs
    // once over six patches of nothing, into pictures that are cleared after it.
    rehearse(r) {
        if (this.known || !this.keys.every(key => r.pipes[key])) return;
        this.known = true;
        this.bands.set([0, 1, 2, 3, 4, 5, 6]); this.widest = 1; this.shown = new Set([0, 1, 4, 5]);
        for (let k = 0, at = 0; k < BANDS; k++) { this.starts[k] = at; at += this.corners(k); }
        this.solve(r);
        let pass = r.pass('shadows', null, { view: this.ground.createView(), depthLoadOp: 'clear', depthClearValue: 1, depthStoreOp: 'store' });
        this.shadow(r, pass, 0); pass.end();
        this.veil(r); this.mend(r);
        pass = r.seen(r.pass('skin', { view: r.steps[0], loadOp: 'clear', storeOp: 'store' })); this.skin(r, pass); pass.end();
        this.bands.fill(0);
    }
    skin(r, pass) {
        for (let k = 0; k < SKINS; k++) {
            if (!this.shown.has(k)) continue;
            this.use(r, pass, `flesh-skin${k}`, { found: 4 << k, layer: 2 }); pass.draw(4, this.tiles);
        }
        r.pipe = null; r.slot = -1;
    }
}
