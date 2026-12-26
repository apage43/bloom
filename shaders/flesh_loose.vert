// The squares flesh_cell.comp set aside, six corners each, placed exactly as
// flesh.vert places them.
layout(std430,binding=8) readonly buffer Shapes { vec4 shapes[]; };
layout(std430,binding=12) readonly buffer Loose { uvec2 loose[]; };
uniform mat3 cam;
uniform vec3 eye;
uniform float aspect,focal;
uniform bool zeroToOne;
out vec3 Q;
out vec2 depths;
flat out uint hollow,slot;
flat out uvec2 list;
void main() {
    uvec2 square=loose[gl_VertexID/6];
    int me=int(square.x),cols=int(square.y>>16),corner=gl_VertexID%6;
    slot=square.y&0xffffu;
    vec4 shape=shapes[me-(corner==0||corner==4?cols+1:corner==1?cols:corner==3?1:0)];
    Q=shape.xyz;
    uint n=cells[me*CELL];
    hollow=n&(AIR|SUNK); n&=255u;
    list=n==WHOLE?uvec2(patches[slot].first,patches[slot].count):uvec2(TAIL|uint(me*CELL*2+2),n);
    float w=mod(shape.w,65536.);
    depths=vec2(mod(w,256.),floor(w/256.))/255.;
    Pelt a=pelts[patches[slot].pelt];
    vec3 P=a.x.xyz*Q.x+a.y.xyz*Q.y+a.z.xyz*Q.z+a.p.xyz;
    vec3 view=transpose(cam)*(P-eye);
    gl_Position=vec4(view.xy*vec2(focal/aspect,focal),zeroToOne?.10:.20+view.z,-view.z);
}
