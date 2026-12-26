// STAND-IN for native/sound.c. Step 3 of the plan: the mixer on the browser's
// own sound thread. Answering 0 to `open` tells the game there is no device.
export const sound = {
    bl_audio_open: () => 0n, bl_audio_decode() {}, bl_audio_start() {}, bl_audio_listen() {}, bl_audio_play() {},
    bl_audio_mix() {}, bl_audio_write() {}, bl_audio_close() {},
};
