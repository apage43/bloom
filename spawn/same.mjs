// Do two builds of the browser's game play the same, bit for bit?
//
//     node spawn/same.mjs OUT A.wasm B.wasm [PARTS]
//
// Each is run without a picture or a sound. Everything it hands over (every
// copy, light, letter, sound, camera, kept run and line of text) goes into one
// running sum, and the sum is written down every ten frames. Two builds agree
// when all of those agree. Nothing here depends on the clock.
//
// The runs: both roads whole by the pilot that knows the way, both with the
// other flower first, players that miss, die and retry (BLOOM_PILOT), and, from
// each checkpoint the pilots left behind, the way a person plays: the title,
// Continue, then keys and a mouse from a dice that knows nothing of the game.
import fs from 'node:fs'
import os from 'node:os'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

function play(file, name, env, hands, kept, out, orders) {
    const mod = new WebAssembly.Module(fs.readFileSync(file)), utf = new TextEncoder(), text = [], sums = [], runs = []
    let mem, frame = 0, sum = 0x811c9dc5 | 0, line = '', handed = 0, state = 0, told = null, spent = 0
    const u8 = (at, n) => new Uint8Array(mem.buffer, at >>> 0, Number(n))
    const take = (at, n) => {   // into the sum, four bytes at a time
        at >>>= 0; n = Number(n); handed += n
        const w = new Uint32Array(mem.buffer, at, n >> 2)
        let h = sum
        for (let i = 0; i < w.length; i++) { h = Math.imul(h ^ w[i], 0x01000193); h ^= h >>> 15 }
        sum = h
    }
    const num = x => { sum = Math.imul(sum ^ Number(BigInt.asIntN(32, BigInt(Math.trunc(Number(x))))), 0x01000193) ^ (sum >>> 13) }
    const lay = (at, n, s) => { const b = utf.encode(s); u8(at, n).set(b.subarray(0, Number(n))); return BigInt(Math.min(Number(n), b.length)) }
    let dice = hands >>> 0 || 1
    const roll = () => { dice ^= dice << 13; dice >>>= 0; dice ^= dice >>> 17; dice ^= dice << 5; dice >>>= 0; return dice / 4294967296 }
    let held = 0, turn = 0, tilt = 0
    const env_ = {
        bl_web_options: (at, n) => lay(at, n, Object.entries(env).map(([k, v]) => `${k}=${v}\n`).join('')),
        bl_web_kept: () => 0n, bl_web_run_length: () => BigInt(kept?.length ?? 0), bl_web_take_run: (at, n) => u8(at, n).set(kept),
        bl_web_put_run: (at, n) => { num(n); take(at, Number(n) & ~3); if (Number(n) > 48) runs.push(u8(at, n).slice()) },
        bl_poll: at => {
            const v = new DataView(mem.buffer, at >>> 0, 96)
            for (let i = 0; i < 96; i += 4) v.setUint32(i, 0, true)
            const f = frame, on = f > 40
            // As steady and as unsteady as a screen: long frames too.
            v.setFloat64(0, hands ? (roll() < .02 ? .05 : roll() < .1 ? 1 / 30 : 1 / 60) : 1 / 60, true)
            v.setFloat64(24, 1600 / 900, true)
            let bits = 0, edges = 0
            if (hands && on) {
                if (f % 9 === 0) { held = 0; if (roll() < .8) held |= 2; if (roll() < .08) held |= 4; if (roll() < .3) held |= 8; if (roll() < .3) held |= 16; if (roll() < .5) held |= 32; if (roll() < .04) held |= 4194304 }
                if (f % 23 === 0) { turn = (roll() - .5) * 60 * (roll() < .3 ? 3 : 1); tilt = (roll() - .5) * 9 }
                bits = held
                for (const [k, odds] of [[64, .03], [128, .02], [256, .01], [512, .01], [8192, .001], [131072, .0005]]) if (roll() < odds) bits |= k
                v.setFloat64(8, turn, true); v.setFloat64(16, tilt, true)
                // Enter now and then: it retries after a death and means nothing in play. Escape, and Enter to go on.
                if (roll() < .02) bits |= 2048
                if (f % 1777 === 1776) bits |= 1024
            } else if (hands && f === 40) bits |= 2048
            v.setBigInt64(32, BigInt(bits), true); v.setInt32(40, 1600, true); v.setInt32(44, 900, true)
            v.setBigInt64(80, BigInt(edges), true)
            if (hands && f >= hands % 7 * 60 + 5400) v.setBigInt64(32, 1n, true)
            step()
        },
        bl_materials: (p, _n, d) => { take(p, 1048576); take(d, 1048576) },
        bl_mesh: (id, v, nv, i, ni) => { num(id); take(v, Number(nv) * 32); take(i, Number(ni) * 2 & ~3) },
        bl_instances: (slot, fixed, at, n) => { num(slot); num(fixed); take(at, Number(n) * 68) },
        bl_flesh: (s, ns, p, np, q, nq, most, x, y, z, g, ng, r, nr) => { take(s, Number(ns) * 128); take(p, Number(np) * 144); take(q, Number(nq) * 16); num(most); num(x * 4096); num(y * 4096); num(z * 4096); take(g, Number(ng) * 64); take(r, Number(nr) * 32) },
        bl_render: (f, c, nc, l, nl, b, nb, w, nw, snap) => { take(f, 940); take(c, Number(nc) * 80); take(l, Number(nl) * 32); take(b, Number(nb) * 24); take(w, Number(nw) * 20); num(snap) },
        bl_ui_batch: (at, n) => take(at, Number(n) * 40), bl_audio_play: at => take(at, 24), bl_audio_listen: at => { take(at, 44); take((at >>> 0) + 48, 48) }, bl_audio_mix: dt => num(dt * 1e6),
        bl_capture_mouse: num, bl_beat: num, bl_audio_open: () => 1n,
        bl_state: (at, n) => { state++; told?.(new Float64Array(mem.buffer, at >>> 0, Number(n)), frame) },
        bl_orders: (at, n) => { if (!orders) return 0n; const a = orders(frame, state), v = new Float64Array(mem.buffer, at >>> 0, Number(n)); a.forEach((o, i) => o.forEach((x, j) => { v[8 * i + j] = x })); return BigInt(a.length) },
    }
    const step = () => { frame++; if (frame % 10 === 0) sums.push(sum >>> 0) }
    const wasi = { proc_exit: c => { throw Error('exit ' + c) }, fd_write: (_f, l, n, w) => {
        const v = new DataView(mem.buffer); let all = 0
        for (let i = 0; i < n; i++) { const a = v.getUint32((l >>> 0) + 8 * i, true), s = v.getUint32((l >>> 0) + 8 * i + 4, true); line += new TextDecoder().decode(u8(a, s)); all += s }
        v.setUint32(w >>> 0, all, true); const q = line.split('\n'); line = q.pop(); text.push(...q); return 0 } }
    const real = {}; for (const i of WebAssembly.Module.imports(mod)) if (i.module === 'env') real[i.name] = env_[i.name] ?? (() => {})
    const inst = new WebAssembly.Instance(mod, { env: real, wasi_snapshot_preview1: new Proxy(wasi, { get: (o, k) => o[k] ?? (() => 8) }) })
    mem = inst.exports.memory
    let end = 'ended'
    try { inst.exports._start() } catch (e) { end = 'stopped: ' + String(e.message).slice(0, 200) }
    for (const l of text) for (const c of utf.encode(l)) sum = Math.imul(sum ^ c, 0x01000193)
    sums.push(sum >>> 0)
    fs.writeFileSync(out, JSON.stringify({ name, end, frames: frame, handed, state, sums, last: text.filter(l => l.startsWith('t=') || l.startsWith('N ')).at(-1) ?? text.at(-1), text }))
    return runs
}
export { play }

const me = fileURLToPath(import.meta.url)
if (process.argv[2] === '--one') {
    const [file, name, env, hands, kept, out, keep] = process.argv.slice(3)
    const runs = play(file, name, JSON.parse(env), +hands, kept ? fs.readFileSync(kept) : null, out)
    if (keep) runs.forEach((r, i) => fs.writeFileSync(`${keep}-${String(i).padStart(2, '0')}.run`, r))
} else if (process.argv[1] === me) {
    const [out, a, b, parts = 10] = process.argv.slice(2)
    fs.mkdirSync(out, { recursive: true })
    const one = (file, side, [name, env, hands, kept, keep]) => new Promise(r => spawn(process.execPath, [me, '--one', file, name, JSON.stringify(env), hands, kept, `${out}/${name}.${side}.json`, keep && side === 'a' ? `${out}/${name}` : ''], { stdio: 'inherit' }).on('exit', r))
    const all = async list => {
        const jobs = list.flatMap(l => [[a, 'a', l], [b, 'b', l]]), next = async () => { while (jobs.length) await one(...jobs.shift()) }
        await Promise.all(Array.from({ length: +parts }, next))
        for (const [name] of list) {
            const [x, y] = ['a', 'b'].map(s => JSON.parse(fs.readFileSync(`${out}/${name}.${s}.json`)))
            const at = x.sums.findIndex((s, i) => s !== y.sums[i]), same = at < 0 && x.sums.length === y.sums.length && x.end === y.end
            if (!same) bad++
            total += x.frames; bytes += x.handed
            console.log(`${same ? 'same' : 'DIFFERENT from frame ' + at * 10}  ${name}  ${x.end}, ${x.frames} and ${y.frames} frames, ${(x.handed / 1e9).toFixed(1)} GB compared, told ${y.state} times | ${x.last?.slice(0, 110)}`)
        }
    }
    let bad = 0, total = 0, bytes = 0
    const video = { BLOOM_REPLAY: 'video', BLOOM_TRACE: 1, BLOOM_KEEP: 'x' }
    await all([
        ['upper', video, 0, '', 1], ['lower', { ...video, BLOOM_ROUTE: 'lower' }, 0, '', 1],
        ['upper-sun', { ...video, BLOOM_CAST: 'sunflower' }, 0, ''], ['lower-sun', { ...video, BLOOM_ROUTE: 'lower', BLOOM_CAST: 'sunflower' }, 0, ''],
        ...[1, 2, 3].flatMap(luck => ['average', 'still', 'quick'].map(who => [`${who}-${luck}`, { ...video, BLOOM_PILOT: who, BLOOM_LUCK: luck, ...(luck === 2 ? { BLOOM_ROUTE: 'lower' } : {}) }, 0, '']))])
    const runs = fs.readdirSync(out).filter(f => f.endsWith('.run')).sort()
    await all([['hands-new', { BLOOM_SETTINGS: '/kept/settings.txt', BLOOM_STAYS: 1 }, 1000, ''], ...runs.map((f, i) => [`hands-${f.slice(0, -4)}`, { BLOOM_SETTINGS: '/kept/settings.txt', BLOOM_STAYS: 1 }, 2001 + i * 97, `${out}/${f}`])])
    console.log(bad ? `${bad} DIFFERENT` : 'all the same', '|', total, 'frames,', (bytes / 1e9).toFixed(0), 'GB on each side')
    process.exit(bad ? 1 : 0)
}
