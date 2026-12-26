// Mirrors the input half of native/host.c and native/menu.c: what each key
// means, edges kept between frames, and the pointer on the menu pages.
const EDGES = { Space: 64, ShiftLeft: 128, ShiftRight: 128, KeyR: 256, Backspace: 8388608, KeyE: 512, Escape: 1024, Comma: 131072, Period: 262144,
    KeyM: 524288, Digit1: 1048576, Digit2: 2097152, Enter: 2048, KeyQ: 4096, F1: 8192 };
const HELD = { KeyW: 2, KeyS: 4, KeyA: 8, KeyD: 16, Tab: 4194304, ArrowUp: 2, ArrowDown: 4, ArrowLeft: 32768, ArrowRight: 65536 };
const PAGES = { ArrowUp: 16, KeyW: 16, ArrowDown: 32, KeyS: 32, ArrowLeft: 64, KeyA: 64, ArrowRight: 128, KeyD: 128 };
const LOST = 16384; // the window is no longer ours: the game pauses

export class Input {
    constructor(canvas) {
        this.canvas = canvas; this.down = new Set(); this.wanted = false; this.captured = false; this.asking = false;
        this.hand = { x: -9999, y: -9999, wheel: 0, held: 0, edges: 0, moved: 0 };
        this.reset();
        const on = (what, name, f) => what.addEventListener(name, f, { passive: false });
        on(window, 'keydown', e => {
            if (e.ctrlKey || e.metaKey || e.altKey) return;
            const k = e.code;
            if (k in EDGES || k in HELD) e.preventDefault();
            this.down.add(k);
            if (e.repeat) return;
            this.bits |= EDGES[k] ?? 0; this.hand.edges |= PAGES[k] ?? 0;
            if (this.wanted) this.lock();
        });
        on(window, 'keyup', e => this.down.delete(e.code));
        on(window, 'blur', () => this.left());
        on(document, 'visibilitychange', () => { if (document.hidden) this.left(); });
        on(canvas, 'contextmenu', e => e.preventDefault());
        on(window, 'mousemove', e => {
            if (this.captured) { this.dx += e.movementX; this.dy += e.movementY; }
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
            const had = this.captured;
            this.captured = document.pointerLockElement === canvas;
            // Esc lets the mouse go and never reaches the page. It means pause.
            if (had && !this.captured && this.wanted) this.bits |= LOST;
            if (this.captured && !this.wanted) document.exitPointerLock();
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
        this.wanted = grab;
        if (grab) this.lock(); else if (document.pointerLockElement) document.exitPointerLock();
    }
    // Movement as the mouse sends it, without the desktop's own speed-up. For a
    // second or so after Esc the browser refuses; the next try or click has it.
    async lock() {
        if (this.captured || this.asking) return;
        this.asking = true;
        try { await this.canvas.requestPointerLock({ unadjustedMovement: true }); }
        catch (why) {
            if (why.name === 'NotSupportedError') { try { await this.canvas.requestPointerLock(); } catch { /* the next click asks again */ } }
            else setTimeout(() => { if (this.wanted && !this.captured) this.lock(); }, 400);
        }
        this.asking = false;
    }
    reset() { this.bits = 0; this.dx = 0; this.dy = 0; this.fire = false; this.down.clear(); }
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
