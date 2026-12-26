// Holds the page by Chrome's own inspector, for hands.mjs and slow.mjs.
// Nothing here goes by the clock: every wait is for the thing itself, and
// play.mjs ends a run that hangs.
import path from 'node:path'; import fs from 'node:fs'; import { spawn } from 'node:child_process'; import { fileURLToPath } from 'node:url';
export const wait = ms => new Promise(r => setTimeout(r, ms));
// slower: how many times slower the page's processor is made, from its first line on.
export async function open(out, args, slower = 1) {
    out = path.resolve(out); fs.mkdirSync(out, { recursive: true });
    const port = 9300 + process.pid % 500, lines = [];
    const game = spawn('node', [fileURLToPath(new URL('./play.mjs', import.meta.url)), out, '--blank', ...args], { env: { ...process.env, CHROME_FLAGS: `--remote-debugging-port=${port}` }, stdio: ['ignore', 'pipe', 'inherit'] });
    let over = false; const left = new Promise(r => game.on('exit', code => { over = true; r(code); }));
    game.stdout.on('data', d => lines.push(...d.toString().split('\n').filter(Boolean)));
    const until = async (there, every = 100) => { for (;;) { const it = await there(); if (it) return it; if (over) throw new Error('the run ended: ' + lines.at(-1)); await wait(every); } };
    const get = async what => { try { return await (await fetch(`http://127.0.0.1:${port}/json${what}`)).json(); } catch { return null; } };
    const join = async url => {
        const line = new WebSocket(url), waits = new Map(); let id = 0;
        await new Promise((yes, no) => { line.onopen = yes; line.onerror = no; });
        const drop = () => { waits.forEach(r => r({})); waits.clear(); }; line.onclose = drop;
        line.onmessage = m => { const d = JSON.parse(m.data); if (d.id) { waits.get(d.id)?.(d.result ?? d.error); waits.delete(d.id); } };
        return { call: (method, params = {}) => new Promise(r => { waits.set(++id, r); if (line.readyState === 1) line.send(JSON.stringify({ id, method, params })); else drop(); }), close: () => line.close() };
    };
    const address = await until(() => lines.find(l => l.startsWith('address '))?.slice(8));
    const { call, close } = await join((await until(async () => (await get(''))?.find(p => p.type === 'page'))).webSocketDebuggerUrl);
    const whole = await join((await get('/version')).webSocketDebuggerUrl); // Chrome itself, not the page
    if (slower > 1) await call('Emulation.setCPUThrottlingRate', { rate: slower });
    await call('Page.navigate', { url: address });
    const ask = async expression => (await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.value;
    const desktop = lines.find(l => l.startsWith('desktop '))?.slice(8); // for mouse.mjs
    return { call, ask, until, left, lines, desktop, whole: whole.call, log: () => { try { return fs.readFileSync(out + '/log.txt', 'utf8'); } catch { return ''; } },
        // so many pictures of the page, however long they take
        pictures: n => ask(`new Promise(r => { let n = ${n}; const next = () => n-- > 0 ? requestAnimationFrame(next) : r(true); next(); })`),
        stop: async () => { close(); game.kill(); return left; } };
}
