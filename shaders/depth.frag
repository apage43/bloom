#version 430 core
flat in int incisions;
in vec3 P;
struct Cut { vec4 origin,tangent,bitangent; };
layout(std430,binding=1) readonly buffer Wounds { Cut wound[]; };
void main() {
    for (int mask=incisions&15;mask!=0;mask&=mask-1) {
        Cut cut=wound[(incisions>>4)+findLSB(mask)];
        vec3 a=cut.tangent.xyz,b=cut.bitangent.xyz;
        vec3 v=(P-cut.origin.xyz)*cut.origin.w;
        vec3 d=vec3(dot(v,a),dot(v,b),dot(v,cross(a,b)));
        d=vec3(.818*d.x,1.237*(d.y+.202*d.x*d.x),d.z-.22);
        if (dot(d,d)<1.) discard;
    }
}
