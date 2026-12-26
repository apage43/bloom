layout(binding=0,rgba32ui) writeonly uniform uimage2D where;
layout(binding=1,rg32ui) writeonly uniform uimage2D what;
// How near the solved square lies, less than nothing; or how near the one lay
// that had nothing behind it; or nothing where nobody is loose.
layout(binding=2,r32f) uniform image2D tried;
layout(binding=5) uniform sampler2D fore;
layout(binding=6) uniform usampler2D whose;
layout(binding=7) uniform sampler2D laid;
layout(binding=8) uniform usampler2D which;
uniform vec3 eye;
// What flesh_loose.frag left at one pixel.
Other nearest(ivec2 at) {
    uvec4 me=texelFetch(whose,at,0);
    return Other(uintBitsToFloat(me.xyz),me.w,texelFetch(which,at,0).xy,uint(at.x)|uint(at.y)<<16,texelFetch(fore,at,0).r);
}
ivec2 spot(Other s) { return ivec2(s.pixel&0xffffu,s.pixel>>16); }
bool airy(Other s) { return ((s.rest.y>>16)&AIR)!=0u; }
void leave(Other s) {
    imageStore(where,spot(s),uvec4(floatBitsToUint(s.Q),s.slot));
    imageStore(what,spot(s),uvec4(s.rest.x,s.rest.y&0xffffffu,0,0));
}
