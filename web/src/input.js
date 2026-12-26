// Mirrors the input half of native/host.c and native/menu.c: what each key
// means, edges kept between frames, and the pointer on the menu pages.
const EDGES = { Space: 64, ShiftLeft: 128, ShiftRight: 128, KeyR: 256, Backspace: 8388608, KeyE: 512, Escape: 1024, Comma: 131072, Period: 262144,
    KeyM: 524288, Digit1: 1048576, Digit2: 2097152, Enter: 2048, KeyQ: 4096, F1: 8192 };
const HELD = { KeyW: 2, KeyS: 4, KeyA: 8, KeyD: 16, Tab: 4194304, ArrowUp: 2, ArrowDown: 4, ArrowLeft: 32768, ArrowRight: 65536 };
const PAGES = { ArrowUp: 16, KeyW: 16, ArrowDown: 32, KeyS: 32, ArrowLeft: 64, KeyA: 64, ArrowRight: 128, KeyD: 128 };
const LOST = 16384; // the window is no longer ours: the game pauses

// native/menu.c, draw_arrow: an arrowhead in the title's warm white with a dark
// edge. Distances to its outline are in 32nds of its square.
function arrow(scale) {
    const px = [3, 3, 9.6, 21.5], py = [2.5, 28, 21.2, 20.6], n = 32 * scale, image = new ImageData(n, n), one = x => Math.min(1, Math.max(0, x));
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const ax = (x + .5) / scale, ay = (y + .5) / scale; let d = 1e9, inside = false;
        for (let i = 0, j = 3; i < 4; j = i++) {
            const ex = px[j] - px[i], ey = py[j] - py[i], wx = ax - px[i], wy = ay - py[i], t = one((wx * ex + wy * ey) / (ex * ex + ey * ey));
            d = Math.min(d, Math.hypot(wx - ex * t, wy - ey * t));
            if ((py[i] > ay) !== (py[j] > ay) && ax < (px[j] - px[i]) * (ay - py[i]) / (py[j] - py[i]) + px[i]) inside = !inside;
        }
        if (inside) d = -d;
        const face = one(.5 - (d + .6) * scale), edge = one(.5 - (d - 1.3) * scale);
        image.data.set([20 + face * 235, 10 + face * 235, 14 + face * 212, edge * 255], (y * n + x) * 4);
    }
    const sheet = document.createElement('canvas'); sheet.width = sheet.height = n; sheet.getContext('2d').putImageData(image, 0, 0);
    return `url(${sheet.toDataURL()})`;
}
export class Input {
    constructor(canvas) {
        this.arrow = canvas.style.cursor = `image-set(${arrow(1)} 1x, ${arrow(2)} 2x) 2 2, default`;
        this.canvas = canvas; this.leaving = false; this.next = 0; this.free = document.getElementById('free'); this.down = new Set(); this.wanted = false; this.captured = false; this.asking = false;
        this.hand = { x: -9999, y: -9999, wheel: 0, held: 0, edges: 0, moved: 0 };
        this.reset();
        const on = (what, name, f) => what.addEventListener(name, f, { passive: false });
        on(window, 'keydown', e => {
            if (e.ctrlKey || e.metaKey || e.altKey) return;
            const k = e.code;
            if (k in EDGES || k in HELD) e.preventDefault();
            this.down.add(k);
            if (this.wanted) this.lock();
            if (e.repeat) return;
            this.bits |= EDGES[k] ?? 0; this.hand.edges |= PAGES[k] ?? 0;
        });
        on(window, 'keyup', e => this.down.delete(e.code));
        on(window, 'blur', () => this.left());
        on(window, 'focus', () => { if (this.wanted) this.lock(); });
        on(document, 'visibilitychange', () => { if (document.hidden) this.left(); });
        on(canvas, 'contextmenu', e => e.preventDefault());
        on(window, 'mousemove', e => {
            // In play the mouse turns the head even before the browser hands it over.
            if (this.captured || this.wanted) { this.dx += e.movementX; this.dy += e.movementY; }
            else { this.at(e); this.hand.moved = 1; }
        });
        on(window, 'wheel', e => { e.preventDefault(); this.hand.wheel -= Math.sign(e.deltaY) * Math.min(1, Math.abs(e.deltaY) / (e.deltaMode ? 3 : 100)); });
        on(window, 'mousedown', e => {
            e.preventDefault(); canvas.focus();
            if (e.button === 0) { this.bits |= 32; this.fire = true; }
            if (e.button === 2) this.bits |= 512;
            const b = e.button === 0 ? 1 : e.button === 2 ? 2 : 0;
            if (!this.captured) this.at(e);
            this.hand.held |= b; this.hand.edges |= b === 2 ? 4 : b;
            if (this.wanted) this.lock();
        });
        on(window, 'mouseup', e => {
            if (e.button === 0) this.fire = false;
            const b = e.button === 0 ? 1 : e.button === 2 ? 2 : 0;
            if (!this.captured) this.at(e);
            this.hand.held &= ~b; this.hand.edges |= b === 2 ? 8 : b * 2;
        });
        on(document, 'pointerlockchange', () => {
            const had = this.captured, ours = this.leaving;
            this.captured = document.pointerLockElement === canvas; this.leaving = false; this.told();
            // Esc lets the mouse go and never reaches the page. It means pause.
            if (had && !this.captured && this.wanted) { if (ours) this.lock(); else this.bits |= LOST; }
            if (this.captured && !this.wanted) this.let();
            // Esc while the game stood still, then a click: play on, no pause any more.
            if (this.captured && this.wanted) this.bits &= ~LOST;
        });
    }
    left() { if (this.wanted) this.bits |= LOST; this.down.clear(); this.fire = false; this.hand.held = 0; }
    at(e) {
        const r = this.canvas.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) return;
        this.hand.x = ((e.clientX - r.left) / r.width - .5) * 900 * r.width / r.height;
        this.hand.y = ((e.clientY - r.top) / r.height - .5) * 900;
    }
    capture(grab) {
        if (this.wanted === grab) return;
        this.wanted = grab; this.canvas.style.cursor = grab ? 'none' : this.arrow; this.told();
        if (grab) this.lock(); else if (document.pointerLockElement) this.let();
    }
    let() { this.leaving = true; document.exitPointerLock(); }
    // Playing on without the mouse in hand is worth a word, if it lasts.
    told() {
        clearTimeout(this.word); this.free.hidden = true;
        if (this.wanted && !this.captured) this.word = setTimeout(() => { this.free.hidden = false; }, 700);
    }
    // A browser gives the mouse only for a key or a click, and Esc is not one, though
    // it resumes the game; and for a second or so after Esc Chrome refuses even those.
    // So it is asked again while the last key or click still counts, and at every new
    // one, but never more often than every 0.4 s: Chrome turns away a page that asks
    // more than ten times in two seconds. Some browsers never answer, some answer
    // nothing: what counts is whether the mouse is held.
    // It is asked for in the plainest way. Movement without the desktop's own speed-up
    // (unadjustedMovement) is refused on Linux, so it could not be tried here, and a
    // way that nobody has tried is no way to give somebody the mouse.
    async lock() {
        if (this.captured || this.asking) return;
        clearTimeout(this.again);
        const now = performance.now(), soon = ms => { this.again = setTimeout(() => { if (this.wanted) this.lock(); }, ms); };
        if (now < this.next) return soon(this.next - now);
        this.next = now + 400; this.asking = true;
        try { await Promise.race([this.canvas.requestPointerLock(), new Promise(r => setTimeout(r, 1000))]); } catch { /* again below, or at the next key or click */ }
        this.asking = false;
        if (!this.captured && navigator.userActivation?.isActive) soon(Math.max(0, this.next - performance.now()));
    }
    // The mouse let go is not forgotten: it pauses the game as soon as it goes on.
    reset() { this.bits &= LOST; this.dx = 0; this.dy = 0; this.fire = false; this.down.clear(); }
    // One frame's worth, then a clean slate.
    take() {
        let bits = this.bits;
        for (const k of this.down) bits |= HELD[k] ?? 0;
        if (this.captured && this.fire) bits |= 32;
        const out = { bits, dx: this.dx, dy: this.dy, hand: { ...this.hand } };
        this.bits = 0; this.dx = 0; this.dy = 0;
        Object.assign(this.hand, { wheel: 0, edges: 0, moved: 0 });
        return out;
    }
}
