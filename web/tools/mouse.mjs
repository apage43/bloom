// A mouse for the desktop without a screen: moves its pointer and presses its
// buttons through that desktop itself, so the browser sees what a real mouse
// does. (What the inspector sends goes round the desktop, and so can never show
// whether the browser holds the mouse.) Speaks wlr-virtual-pointer by hand.
import net from 'node:net';
export async function mouse(socket) {
    const line = net.connect(socket), found = new Map(); let left = Buffer.alloc(0), heard = () => {};
    await new Promise((yes, no) => { line.once('connect', yes); line.once('error', no); });
    const word = n => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; }, fixed = x => { const b = Buffer.alloc(4); b.writeInt32LE(Math.round(x * 256)); return b; };
    const text = s => { const b = Buffer.from(s + '\0'), o = Buffer.alloc((b.length + 3) & ~3); b.copy(o); return Buffer.concat([word(b.length), o]); };
    const send = (id, op, ...parts) => { const body = Buffer.concat(parts); line.write(Buffer.concat([word(id), word((body.length + 8) << 16 | op), body])); };
    line.on('data', d => {
        left = Buffer.concat([left, d]);
        while (left.length >= 8) {
            const id = left.readUInt32LE(0), what = left.readUInt32LE(4), size = what >>> 16, op = what & 65535; if (left.length < size) break;
            const body = left.subarray(8, size); left = left.subarray(size);
            if (id === 1 && op === 0) throw new Error('the desktop refused: ' + body.subarray(12).toString());
            if (id === 2 && op === 0) { const n = body.readUInt32LE(4); found.set(body.subarray(8, 7 + n).toString(), body.readUInt32LE(0)); }
            if (id === 3 && op === 0) heard();
        }
    });
    send(1, 1, word(2)); send(1, 0, word(3)); await new Promise(r => { heard = r; });
    const kind = 'zwlr_virtual_pointer_manager_v1'; if (!found.has(kind)) throw new Error('this desktop takes no mouse of ours');
    send(2, 0, word(found.get(kind)), text(kind), word(1), word(4)); send(4, 0, word(0), word(5));
    const now = () => word(performance.now() | 0);
    return {
        by: (x, y) => { send(5, 0, now(), fixed(x), fixed(y)); send(5, 4); },
        to: (x, y, w, h) => { send(5, 1, now(), word(x), word(y), word(w), word(h)); send(5, 4); },
        press: (down, button = 0x110) => { send(5, 2, now(), word(button), word(down ? 1 : 0)); send(5, 4); },
        close: () => line.end(),
    };
}
