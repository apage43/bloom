// The shape was solved in flesh_shape.comp. This only places it.
layout(std430,binding=8) readonly buffer Shapes { vec4 shapes[]; };
uniform int base,start,cascade;
uniform ivec2 grid;
uniform vec4 windowUV[4];
uniform mat3 solar,cam;
uniform vec3 eye,lightCenter;
uniform float aspect,focal;
uniform bool zeroToOne;
invariant gl_Position;
out vec3 P,shadowUV,Q;
flat out uvec2 list;
flat out uint hollow;
out vec2 depths;
flat out uint slot;
void main() {
    slot=uint(base+gl_InstanceID);
    int me=start+gl_InstanceID*(grid.x+1)*(grid.y+1)+gl_VertexID;
    vec4 shape=shapes[me];
    Q=shape.xyz;
    // Both triangles of a square end on its last corner, which owns the list.
    uint n=cells[me*CELL];
    hollow=n&(AIR|SUNK|NICKED); n&=255u;
    list=n==WHOLE?uvec2(patches[slot].first,patches[slot].count):uvec2(TAIL|uint(me*CELL*2+2),n);
    float w=mod(shape.w,65536.);
    depths=vec2(mod(w,256.),floor(w/256.))/255.;
    Pelt a=pelts[patches[slot].pelt];
    P=a.x.xyz*Q.x+a.y.xyz*Q.y+a.z.xyz*Q.z+a.p.xyz;
    shadowUV=transpose(solar)*(P-lightCenter);
    shadowUV.z=.5-shadowUV.z/3072.;
    if (cascade>=0) {
        vec4 crop=windowUV[cascade];
        float down=2.*shadowUV.z-1.;
#ifdef WEB
        down=shadowUV.z; // depth runs from 0 to 1 there, not from -1
#endif
        gl_Position=vec4(2.*(shadowUV.xy-crop.xy)*crop.zw,down,1.);
    } else {
        vec3 view=transpose(cam)*(P-eye);
        gl_Position=vec4(view.xy*vec2(focal/aspect,focal),zeroToOne?.10:.20+view.z,-view.z);
    }
}
