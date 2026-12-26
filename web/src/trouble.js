// Everything the page says when the game can't run: what is wrong, then what to do.
export const TOUCH = 'Bloom is played with a mouse and a keyboard.\nPlease open this page on a computer.';
export const NO_WEBGPU = 'This browser can’t show the game: it has no WebGPU, which draws it.\nPlease use a current Chrome, Edge, Firefox or Safari on a computer.\nIf it is up to date already, it doesn’t have WebGPU on this kind of computer yet.';
export const OLD = 'This browser is too old for the game.\nPlease update it, or use Chrome or Edge 137, Firefox 153, Safari 27, or anything newer.';
export const NO_CARD = 'The browser found no graphics card it can use.\nCheck that graphics acceleration is on in the browser’s settings, update the graphics driver, then restart the browser.';
export const NO_REAL_CARD = 'The browser is drawing without the graphics card, which is far too slow for the game.\nCheck that graphics acceleration is on in the browser’s settings, update the graphics driver, then restart the browser.';
export const SMALL_CARD = 'This graphics card can’t run the game: it lacks something every WebGPU card should have.\nUpdating the graphics driver may help. Otherwise the game needs another computer.';
export const LOST = 'The graphics driver stopped working.\nPlease reload the page.';
export const FULL = 'The graphics card has no memory left for the game.\nClose other programs that use it, then reload the page.\nIf it happens again, make the browser’s window smaller before you reload.';
export const GONE = 'A newer version of the game has come out since this page was opened.\nPlease reload the page.';
export const SLOW = 'This graphics card is having a hard time. In Settings, lower the Resolution. Closing other programs helps too, and so does plugging in a laptop.';

// Known before anything is fetched.
export function cannot() {
    const fits = query => matchMedia(query).matches;
    if (fits('(any-pointer: coarse)') && !fits('(any-pointer: fine)')) return TOUCH;
    if (!navigator.gpu) return NO_WEBGPU;
    if (!WebAssembly.Suspending) return OLD;
}
// A file with this name is no longer there: see "Releases" in HANDOFF.md.
export function there(answer) {
    if (answer.status === 404) throw Object.assign(new Error(GONE), { gone: true });
    return answer;
}
