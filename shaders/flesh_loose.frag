// The nearest loose square at each pixel, not yet solved.
in vec3 Q;
in vec2 depths;
flat in uint hollow,slot;
flat in uvec2 list;
layout(location=0) out uvec4 where;
layout(location=1) out uvec2 what;
void main() {
    where=uvec4(floatBitsToUint(Q),slot);
    what=uvec2(list.x,min(list.y,255u)|deep(depths)|hollow<<16);
}
