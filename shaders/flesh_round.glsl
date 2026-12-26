// How the loose squares are solved (`cover` in native/flesh.c). Each pixel
// first asks only its nearest one. Where that has nothing behind it, all the
// others that pixel sees are asked at once, side by side, and the nearest that
// holds has it.
layout(std430,binding=13) buffer Orders { uint total,failed,behind,pad; uint corners[4],groups[8]; uint asking[2]; };
// Who asks. Pixels in a wound are far slower than the rest and fill the list
// from its other end.
layout(std430,binding=14) buffer Asking { uint pixels[]; };
uniform int room; // pixels on the screen; a quarter as many others
uint place(bool torn,uint i) { return torn?uint(room)-1u-i:i; }
// The others, solved in place: `z` ends up negative where there was something.
struct Other { vec3 Q; uint slot; uvec2 rest; uint pixel; float z; };
layout(std430,binding=15) buffer Others { Other others[]; };
