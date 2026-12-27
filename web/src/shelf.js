// The run a player has not finished, between visits: the bytes of
// game/kept_run.blood, some megabytes, so in the browser's database and not
// beside the settings. A page that may not keep anything still plays.
const name = 'bloom-high-water', shelf = 'kept', RUN = 'run';
const done = q => new Promise((yes, no) => { q.onsuccess = () => yes(q.result); q.onerror = q.onblocked = () => no(q.error); });
let base = null, last = null; // the database, and the last thing written to it
export let run = new Uint8Array();
export async function open() {
    try {
        const q = indexedDB.open(name, 1);
        q.onupgradeneeded = () => q.result.createObjectStore(shelf);
        base = await done(q);
        const kept = await done(base.transaction(shelf).objectStore(shelf).get(RUN));
        if (kept) run = new Uint8Array(await kept.arrayBuffer());
    } catch { /* nothing kept, or nothing may be */ }
}
// It is written whole or not at all: closing the page half way leaves the one before.
// As a Blob, because the database copies bytes on the spot (11 ms for seven
// megabytes, a picture lost) and takes a Blob as a name. `bytes` is the game's own
// memory, and the game keeps the run itself while it is open.
export function put(bytes) {
    if (!base) return;
    try {
        const s = base.transaction(shelf, 'readwrite').objectStore(shelf);
        last = done(bytes.length ? s.put(new Blob([bytes]), RUN) : s.delete(RUN)).catch(() => {});
    } catch { /* the browser has taken the database away */ }
}
export const settled = () => last;
