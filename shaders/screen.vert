#version 430 core
out vec2 uv;
void main() {
    uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
    gl_Position=vec4(uv*2.-1.,-1.,1.);
#ifdef WEB
    gl_Position.z=0.; // as far off as the sky: depth runs from 0 to 1 there
#endif
}
