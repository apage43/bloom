// How a small square of the screen hands on those of its pixels that look into
// a wound: together, and in the order of the squares, so that whoever works
// side by side later looks the same way. Sixteen places at a time.
shared uint wanted[2],first_,handed[64];
void hand(uint pixel) {
    uint me=gl_LocalInvocationIndex;
    if (me<2u) wanted[me]=0u;
    handed[me]=NONE;
    barrier();
    if (pixel!=NONE) atomicOr(wanted[me>>5],1u<<(me&31u));
    barrier();
    uint n=(uint(bitCount(wanted[0])+bitCount(wanted[1]))+15u)&~15u;
    if (me==0u && n>0u) first_=atomicAdd(asking[1],n);
    if (pixel!=NONE) handed[bitCount(wanted[0]&(me<32u?(1u<<me)-1u:~0u))+(me<32u?0:bitCount(wanted[1]&((1u<<(me&31u))-1u)))]=pixel;
    barrier();
    if (me<n) pixels[place(true,first_+me)]=handed[me];
}
ivec2 mine(int across) {
    uint n=gl_WorkGroupID.y*gl_NumWorkGroups.x+gl_WorkGroupID.x,t=tiles[n>>4],part=n&15u,wide=uint(across+31)/32u;
    return ivec2(t%wide,t/wide)*32+ivec2(part&3u,part>>2)*8+ivec2(gl_LocalInvocationID.xy);
}
