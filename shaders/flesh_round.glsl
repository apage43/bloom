// How the loose squares are solved (`cover` in native/flesh.c). Each pixel
// first asks only its nearest one; in a wound close by, one pixel in four does,
// and most of the rest are filled in between them (flesh_between.comp). Where
// that has nothing behind it, all the others that pixel sees are looked at: those
// that lead through flesh its own ray has been down already are dropped, the rest
// are asked side by side, and the nearest that holds has it.
#ifndef WEB
layout(std430,binding=13) buffer Orders { uint total,failed,behind,pad; uint corners[4],groups[8]; uint asking[2]; };
#else
// There a step may not write to the buffer that says how large it is.
layout(std430,binding=13) buffer Orders { uint total,failed,behind,pad,asking[2]; };
layout(std430,binding=19) buffer Go { uint corners[4],groups[8]; };
#endif
// Who asks. Pixels in a wound are far slower than the rest and fill the list
// from its other end.
layout(std430,binding=14) buffer Asking { uint pixels[]; };
uniform int room; // pixels on the screen; a quarter as many others
// Nobody: a place in the list that was not needed.
const uint NONE=~0u;
// On the sheet `tried`: to be asked in the second round (no depth is as near);
// and, added to the depth, for one between four that all found nothing at first:
// it looks for skin like anyone else, but leaves the dear search below it to
// those four.
const float LATER=2.,WAITS=4.;
uint place(bool torn,uint i) { return torn?uint(room)-1u-i:i; }
// The others, solved in place: `z` ends up negative where there was something.
struct Other { vec3 Q; uint slot; uvec2 rest; uint pixel; float z; };
layout(std430,binding=15) buffer Others { Other others[]; };
