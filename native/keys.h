#pragma once
// The bits of Input.bits. game/keys.blood has the same list and says what each
// one is; matched_tests.blood holds the two together.
enum {
    KEY_CLOSE=1,
    KEY_FORWARD=2,
    KEY_BACK=4,
    KEY_LEFT=8,
    KEY_RIGHT=16,
    KEY_FIRE=32,
    KEY_JUMP=64,
    KEY_DASH=128,
    KEY_RELOAD=256,
    KEY_CAST=512,
    KEY_ESCAPE=1024,
    KEY_ENTER=2048,
    KEY_LEAVE=4096,
    KEY_HIDE=8192,
    KEY_LOST=16384,
    KEY_TURN_LEFT=32768,
    KEY_TURN_RIGHT=65536,
    KEY_QUIETER=131072,
    KEY_LOUDER=262144,
    KEY_MUTE=524288,
    KEY_FIRST=1048576,
    KEY_SECOND=2097152,
    KEY_GUIDE=4194304,
    KEY_RETRY=8388608,
};
