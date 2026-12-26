#!/usr/bin/env node
// Is what a server gives out what was built? Fetches everything the page asks for.
//
//   node web/tools/site.mjs https://bloom.plausiblyreliable.com    the real one
//   node web/tools/site.mjs releases/VERSION/site                  served here, by its own _headers
//
// Says the version, and leaves with 1 if anything is wrong. It only reads.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
let at = process.argv[2], server, wrong = 0;
const TYPES = { html: 'text/html', js: 'text/javascript', wasm: 'application/wasm', jpg: 'image/jpeg' };
if (!/^https?:/.test(at)) {
    const root = path.resolve(at), rules = fs.readFileSync(root + '/_headers', 'utf8').split(/^(?=\/)/m).filter(Boolean).map(r => r.trim().split('\n').map(l => l.trim()));
    server = http.createServer((q, r) => {
        let name = new URL(q.url, 'http://x').pathname; if (name.endsWith('/')) name += 'index.html';
        const file = path.join(root, path.normalize(name)), found = !name.endsWith('/_headers') && fs.existsSync(file) && fs.statSync(file).isFile();
        r.setHeader('cache-control', 'public, max-age=0, must-revalidate');
        for (const [rule, ...lines] of rules) if (rule.endsWith('*') ? name.startsWith(rule.slice(0, -1)) : name === rule) for (const l of lines) r.setHeader(...l.split(/:\s*/, 2));
        if (!found) { r.statusCode = 404; return r.end(); }
        r.setHeader('content-type', TYPES[file.split('.').pop()] ?? 'application/octet-stream'); fs.createReadStream(file).pipe(r);
    });
    await new Promise(ok => server.listen(0, '127.0.0.1', ok)); at = `http://127.0.0.1:${server.address().port}`;
}
at = at.replace(/\/*$/, '/');
const hash = b => crypto.createHash('sha256').update(b).digest('hex').slice(0, 12);
const check = (good, what) => { if (!good) { wrong++; console.log('WRONG  ' + what); } };
const get = async name => { const r = await fetch(at + name); return { r, body: Buffer.from(await r.arrayBuffer()), kept: r.headers.get('cache-control') ?? '' }; };
const page = await get(''), html = page.body.toString(), version = /data-version="([^"]*)"/.exec(html)?.[1];
check(page.r.status === 200 && version, 'the page');
check(!/immutable|max-age=[1-9]/.test(page.kept), `the page may be kept without asking: ${page.kept}`);
const licences = await get('licences/'); check(licences.r.status === 200 && /MIT LICENSE/.test(licences.body), 'the licences');
const files = JSON.parse(/id="files">([^<]*)</.exec(html)[1]), folder = /page\.\w+/.exec(html)[0];
let all = 0;
for (const name of [files.bloom, files.decoder, ...files.packs.map(p => p.url)]) {
    const { r, body, kept } = await get(name); all += body.length;
    check(r.status === 200, `${name}: ${r.status}`); check(name.includes(hash(body)), `${name}: other contents than its name says`);
    check(/immutable/.test(kept), `${name}: not kept for good (${kept})`);
    if (name.endsWith('.wasm')) {
        check(r.headers.get('content-type') === 'application/wasm', `${name}: sent as ${r.headers.get('content-type')}`);
        console.log(`${name}: ${r.headers.get('content-encoding') ? 'packed on the way, ' + r.headers.get('content-encoding') : 'not packed on the way'}`);
    }
}
// The picture shown beside a link. The page gives its address on the real site.
const card = /og:image" content="https:\/\/[^/]*\/([^"]*)"/.exec(html)?.[1];
if (card) { const { r, body } = await get(card); check(r.status === 200 && r.headers.get('content-type') === 'image/jpeg' && card.includes(hash(body)), `${card}: ${r.status} ${r.headers.get('content-type')}`); }
check(card, 'no picture beside a link');
// The scripts, from the first to whatever each one names.
const seen = new Set(['main.js']);
for (const f of seen) {
    const { r, body, kept } = await get(`${folder}/${f}`); check(r.status === 200, `${f}: ${r.status}`); check(/immutable/.test(kept), `${f}: not kept for good (${kept})`);
    for (const [, next] of body.toString().matchAll(/'\.\/(\w+\.js)'/g)) seen.add(next);
}
for (const name of ['bloom.000000000000.wasm', 'nothing/here']) { const { r, kept } = await get(name); check(r.status === 404, `${name}: ${r.status}, not 404`); check(!/immutable/.test(kept), `${name}: missing, and kept so for good`); }
if (at.startsWith('https:')) { const r = await fetch(at.replace('https:', 'http:'), { redirect: 'manual' }); console.log(`without https: ${r.status} ${r.headers.get('location') ?? ''} (the page also changes over by itself)`); }
console.log(`${version}: ${seen.size + files.packs.length + 5} files, ${(all / 1e6).toFixed(1)} MB, ${wrong ? wrong + ' wrong' : 'all as built'}`);
server?.close(); process.exitCode = wrong ? 1 : 0;
