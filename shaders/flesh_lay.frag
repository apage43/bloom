// The depth of every square that was solved, over the whole screen.
layout(binding=2,r32f) readonly uniform image2D tried;
void main() {
    float z=imageLoad(tried,ivec2(gl_FragCoord.xy)).r;
    if (z>=0.) discard;
    gl_FragDepth=-z;
}
