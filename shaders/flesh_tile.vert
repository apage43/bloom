// One square of the screen after another, those without any skin in them folded
// up to nothing.
layout(std430,binding=10) readonly buffer Busy { uint busy[]; };
uniform uint found;
uniform ivec2 screen;
void main() {
    const int TILE=32;
    int wide=(screen.x+TILE-1)/TILE;
    ivec2 at=(ivec2(gl_InstanceID%wide,gl_InstanceID/wide)+ivec2(gl_VertexID&1,gl_VertexID>>1))*TILE;
    gl_Position=(busy[gl_InstanceID]&found)==0u?vec4(-2,-2,0,1):vec4(2.*vec2(at)/vec2(screen)-1.,0,1);
}
