#version 430 core
layout(binding=1) uniform sampler2D depth;
layout(binding=2) uniform sampler2DShadow depthMap;
layout(binding=4) uniform sampler3D field;
uniform vec3 eye;
uniform mat3 solar;
uniform vec4 windowUV[4],tileUV[4];
uniform float time,front;
uniform vec3 epicenter;
in vec3 P,N,albedo,local,shadowUV;
in float radius;
out vec4 color;

void main() {
    vec3 ray=normalize(P-eye);
    float chord=dot(-ray,normalize(N));
    if (chord<=0.) discard;
    float d=texelFetch(depth,ivec2(gl_FragCoord.xy),0).r;
    float available=.09/max(.00003,d)-1./gl_FragCoord.w;
    if (d>=.90 || available<=0.) discard;
    // Limit the optical path to the visible portion of the puff. This softens
    // intersections where a jet cuts across the railing or leaves a vent.
    float path=min(chord,available/(2.*radius));
    vec3 p=P*1.8+local*1.43-vec3(.25,1.2,.34)*time;
    float a=textureLod(field,p/64.,0.).r;
    float f=.61*a+.28*textureLod(field,(p*2.54+a)/64.,0.).r;
    f+=.11*textureLod(field,(p*6.38+f)/64.,0.).r;
    float opacity=1.-exp(-.69*path*chord*smoothstep(.21,.76,f));
    // Off a fall the height of this one it is wisps, drawn out the way it goes.
    if (albedo.r>.37 && albedo.r<.39) {
        vec3 q=vec3(P.x*.30,P.y*.16-time*.30,P.z*.26);
        float w=textureLod(field,q/64.*3.,0.).r;
        float v=.5*w+.3*textureLod(field,(q*2.7+2.*w)/64.*3.,0.).r+.2*textureLod(field,(q*vec3(9.,5.,9.)+3.*w)/64.*3.,0.).r;
        opacity=1.-exp(-1.15*path*chord*chord*smoothstep(.40,.74,v));
    }
    // A jet: no blue in its tint, and how much steam is left of it in the green.
    vec3 body=albedo;
    if (albedo.b==0.) {
        vec3 q=vec3(P.x*.62,P.y*.62-time*.25,P.z*.34-time*1.1);
        float w=textureLod(field,q/64.*3.,0.).r;
        float v=.5*w+.3*textureLod(field,(q*2.6+w)/64.*3.,0.).r+.2*textureLod(field,(q*6.1+2.*w)/64.*3.,0.).r;
        opacity=1.-exp(-1.9*sqrt(albedo.g)*path*chord*chord*(.25+smoothstep(.30,.72,v)));
        body=vec3(.80,.66,.55);
    }
    float sun=1.;
    for (int i=0;i<3;i++) {
        int j=i==2 && front>0.?3:i;
        vec4 crop=windowUV[j], tile=tileUV[j];
        vec2 q=(shadowUV.xy-crop.xy)*crop.zw;
        if (max(abs(q.x),abs(q.y))>=.49) continue;
        sun=textureLod(depthMap,vec3(tile.xy+tile.zw*(q+.5),shadowUV.z),0.);
        break;
    }
    float forward=pow(max(0.,dot(ray,solar[2])),5.);
    vec3 light=vec3(.36,.49,.61)+sun*vec3(.82,.77,.64)*(.71+forward);
    color=vec4(body*light,opacity);
}
