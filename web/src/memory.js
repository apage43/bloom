// The game's memory, and the shapes of what it hands over (gpu.blood,
// native/geometry.h). A view goes stale when the memory grows, so none is kept.
let memory;
export function hold(m) { memory = m; }
export const raw = () => memory.buffer;
export const bytes = (at, n) => new Uint8Array(memory.buffer, at >>> 0, n);
export const words = (at, n) => new Uint32Array(memory.buffer, at >>> 0, n);
export const ints = (at, n) => new Int32Array(memory.buffer, at >>> 0, n);
export const floats = (at, n) => new Float32Array(memory.buffer, at >>> 0, n);
export const view = () => new DataView(memory.buffer);

export const VERTEX = 32, INSTANCE = 68, INCISION = 48, LAMP = 32; // bytes
export const CROP = 20, DISPATCH = 6, COMMAND = 5; // words
// Exposure, in words.
export const AT = { camera: 0, sun: 12, center: 24, focal: 27, time: 28, garden: 29, front: 30, hit: 31, flash: 32,
    burst: 33, age: 34, lift: 35, title: 36, width: 37, height: 38, shadows: 39, sheltered: 40, unfurl: 41, stirred: 42, stirs: 43 };
