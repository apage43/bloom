// Between the closed skin and the solved: what both sides must agree on.
// Only what lies near a hole is solved with the holes in it: one wound must
// not make every hollow of a large body as dear as the wound itself.
bool cut(vec3 Q,Pelt a,bool air) {
    for (int i=0;i<a.span.w;i++) {
        Gash g=gashes[a.span.z+i];
        if (distance(Q,g.p.xyz)<=g.p.w*1.9+(air?.6*a.state.x:0.)) return true;
    }
    return false;
}
uint deep(vec2 depths) { uvec2 far=uvec2(clamp(depths,0.,1.)*255.+.5); return far.x<<8|far.y<<16; }
