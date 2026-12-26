// Every loose square further back than one that turned out to have nothing
// behind it. `tried` says how near that one was; it is nothing or less where
// nobody needs to look again.
#ifndef WEB
layout(early_fragment_tests) in;
#else
layout(binding=7) uniform sampler2D laid; // no early tests there: it looks for itself
#endif
layout(binding=2,r32f) readonly uniform image2D tried;
in vec3 Q;
in vec2 depths;
flat in uint hollow,slot;
flat in uvec2 list;
void main() {
    ivec2 at=ivec2(gl_FragCoord.xy);
#ifdef WEB
    if (gl_FragCoord.z<=texelFetch(laid,at,0).r) return;
#endif
    float met=imageLoad(tried,at).r;
    if (met==LATER || gl_FragCoord.z>=(met>WAITS?met-WAITS:met)) return;
    uint n=atomicAdd(behind,1u);
    if (n<uint(room/4)) others[n]=Other(Q,slot,uvec2(list.x,min(list.y,255u)|deep(depths)|hollow<<16),uint(at.x)|uint(at.y)<<16,gl_FragCoord.z);
}
