// Which patch owns each pixel. Animals are many patches deep and their skin
// is dear, so depth goes down first and only the front one is ever shaded.
// This lays closed skin, which costs nothing. Squares over hollows and holes
// must be solved: flesh_loose.vert and flesh_solve.comp do those afterwards.
in vec3 P,Q;
flat in uint hollow;
flat in uvec2 list;
flat in uint slot;
in vec2 depths;
layout(location=0) out uvec4 where;
layout(location=1) out uvec2 what;
void main() {
    if ((hollow&(AIR|SUNK))!=0u) discard;
    if ((hollow&NICKED)!=0u && cut(Q,pelts[patches[slot].pelt],false)) discard;
    where=uvec4(floatBitsToUint(Q),slot);
    what=uvec2(list.x,min(list.y,255u)|deep(depths));
}
