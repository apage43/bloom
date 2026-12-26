#!/usr/bin/env node
// Does the page depend on a fast computer? Plays the first seconds as a player
// who does not wait, on a processor made slower, and takes the graphics card
// away while the shaders are being built. Then the same undisturbed. Both must
// come to the end, and the game must tell the same story, line for line.
//
//   node web/tools/slow.mjs OUTDIR [HOW_MANY_TIMES_SLOWER] [NAME=VALUE ...]
import { open } from './page.mjs';
const [out, times = '10', ...more] = process.argv.slice(2);
const args = ['BLOOM_REPLAY=live', 'BLOOM_RANGE=0:12', 'BLOOM_NOSAVE=1', 'BLOOM_SIZE=1280x720', 'BLOOM_TRACE=1', 'BLOOM_PROFILE=frame', 'eager=1', 'sound=at-once', ...more];
const run = async (name, slower, crash) => {
    const page = await open(`${out}/${name}`, args, slower);
    if (crash) {
        await page.until(async () => +(/^Preparing (\d+)/.exec(await page.ask(`document.getElementById('note')?.textContent`))?.[1] ?? 0) >= 3);
        await page.whole('Browser.crashGpuProcess');
    }
    const code = await page.left, log = page.log(), all = log.split('\n'), count = r => all.filter(l => r.test(l)).length;
    const last = all.findLastIndex(l => l.startsWith('starting over')); // the story of the try that went through
    const story = all.slice(last + 1).filter(l => /^[A-Z]? ?t=/.test(l) || /^[A-Z] /.test(l) && !l.startsWith('FAILED'));
    const after = k => all.findLast(l => l.startsWith(k))?.match(/after (\d+) ms/)?.[1] ?? '?';
    console.log(`${name}: ${code === 0 ? 'came to the end' : code === 124 ? 'NOT KNOWN' : 'FAILED'} (${page.lines.at(-1)}); started over ${count(/^starting over/)} times; ${all.slice(last + 1).filter(l => l.startsWith('frame ')).length} pictures; `
        + `first after ${after('first picture')} ms, animals ${after('animals ready')}, everything ${after('everything ready')}; ${all.filter(l => l.startsWith('held')).map(l => l.slice(0, 60)).join(' | ') || 'never held'}; sound: ${all.findLast(l => /sound: /.test(l)) ?? 'nothing said'}`);
    return { code, story };
};
const [slow, fast] = [await run('slow', +times, true), await run('fast', 1, false)];
const same = slow.story.length === fast.story.length && slow.story.every((l, i) => l === fast.story[i]);
console.log(`the game's story: ${fast.story.length} lines, ${same ? 'the same in both' : 'NOT THE SAME (' + slow.story.length + ' in the slow one)'}`);
process.exit(slow.code === 124 || fast.code === 124 ? 124 : slow.code || fast.code || !same ? 1 : 0);
