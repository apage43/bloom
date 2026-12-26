#version 430 core
layout(binding=0) uniform sampler2D hdr;
layout(binding=1) uniform sampler2D depth;
layout(binding=2) uniform sampler2D dither;
layout(binding=3) uniform sampler2D lighting;
layout(binding=4) uniform sampler3D field;
uniform vec3 eye,epicenter;
uniform float victory;
uniform vec3 impulse;
uniform float garden,time,aspect,focal;
uniform mat3 cam,solar;
uniform bool indirectLight,macroView;
uniform float reduced; // log2 of the share of the window that is drawn: 0 when all of it is
in vec2 uv;
out vec4 color;
float linearDepth(vec2 st) {
    float d=textureLod(depth,st,0.).r;
    return d>=.90?.0025/max(.00001,d-.90):.09/max(.00003,d);
}
// Joint bilateral reconstruction retains the cutout around a moving gun or leaf.
vec4 resolveLight(float z) {
    vec2 size=vec2(textureSize(lighting,0));
    vec2 center=floor(uv*size)+.5;
    vec4 sum=vec4(0.); float weights=0.;
    for (int i=-1;i<=1;i++) for (int j=-1;j<=1;j++) {
        vec2 pixel=center+vec2(i,j);
        vec2 d=pixel-uv*size;
        vec2 at=pixel/size;
        float dz=(linearDepth(at-.25/size)-z)/(.023+.046*z);
        float w=exp2(-dot(d,d)*.85)/(1.+dz*dz);
        sum+=textureLod(lighting,at,0.)*w;
        weights+=w;
    }
    return (sum+vec4(0.,0.,0.,.01))/(weights+.01);
}
float luma(vec3 c) { return sqrt(dot(c,vec3(.25,.62,.13))); }
vec3 edgeAA(vec3 center) {
    vec2 px=1./vec2(textureSize(hdr,0));
    float a=luma(textureLod(hdr,uv+px*vec2(-1,-1),0.).rgb);
    float b=luma(textureLod(hdr,uv+px*vec2(1,-1),0.).rgb);
    float d=luma(textureLod(hdr,uv+px*vec2(-1,1),0.).rgb);
    float e=luma(textureLod(hdr,uv+px*vec2(1,1),0.).rgb);
    float lo=min(min(a,b),min(d,e)),hi=max(max(a,b),max(d,e));
    if (hi-lo<max(.024,hi*.17)) return center;
    vec2 along=vec2(a+b-d-e,d+a-b-e);
    along.y=-along.y;
    vec2 axis=px*clamp(along/(min(abs(along.x),abs(along.y))+.05*(a+b+d+e)+.005),-6.,6.);
    vec3 narrow=.5*(textureLod(hdr,uv+axis*.166,0.).rgb+textureLod(hdr,uv-axis*.166,0.).rgb);
    vec3 wide=.5*narrow+.25*(textureLod(hdr,uv+axis*.5,0.).rgb+textureLod(hdr,uv-axis*.5,0.).rgb);
    float y=luma(wide);
    return mix(center,y<lo || y>hi?narrow:wide,.76);
}
// As wide on the window whatever share of it is drawn.
vec3 glow(float level) {
    vec2 px=exp2(reduced)/max(vec2(1.),vec2(textureSize(hdr,int(level))));
    level+=reduced;
    vec3 a=vec3(0.);
    for(int i=0;i<4;i++) {
        vec2 signUV=vec2(i%2,i/2)*2.-1.;
        vec3 c=textureLod(hdr,uv+px*signUV*.54,level).rgb;
        a+=c*smoothstep(.49,1.62,max(c.r,max(c.g,c.b)));
    }
    return a*.25;
}
// Fit depth only across droplets belonging to the same sheet. On convex
// spans carry the analytic normal through; near a junction blend toward the
// free surface of the union. A low pixel radius is not a faceted puddle.
vec3 liquid(vec4 source,float z) {
    vec2 xy=(uv*2.-1.)*vec2(aspect,1.)/focal;
    vec3 ray=normalize(cam*vec3(xy,-1.));
    vec2 oct=clamp(source.gb/vec2(.0018,.0034)-1.,-1.,1.);
    vec3 n=vec3(oct,1.-abs(oct.x)-abs(oct.y));
    n.xy+=mix(vec2(1.),vec2(-1.),step(vec2(0.),oct))*max(0.,-n.z);
    n=normalize(n);
    vec2 px=1./vec2(textureSize(depth,0));
    float metre=2.*px.y*z/focal;
    float reach=-source.a/metre;
    if (reach>1.15) {
        vec2 slope=vec2(0.);
        float support=0.;
        float stepSize=clamp(reach*.64,1.,11.);
        vec2 dir=vec2(1.,0.);
        for (int i=0;i<8;i++) {
            vec2 q=dir*(i%2==0?stepSize:stepSize*.61);
            dir=mat2(.707107,.707107,-.707107,.707107)*dir;
            vec2 st=uv+px*q;
            float d=linearDepth(st)-z;
            float limit=-source.a*1.36+metre;
            float w=1.-smoothstep(.41*limit,limit,abs(d));
            if (textureLod(hdr,st,0.).a>=0.) w=0.;
            slope+=q*d*w;
            support+=dot(q,q)*w;
        }
        if (support>stepSize*stepSize*.81) {
            vec3 fit=normalize(cam*vec3(slope,.5*metre*support+dot(slope,xy)));
            float edge=1.-smoothstep(.19,.94,dot(fit,n));
            n=normalize(mix(n,fit,(.29+.46*edge)*smoothstep(1.15,3.41,reach)));
        }
    }
    vec3 R=reflect(ray,n);
    float wet=pow(1.-clamp(dot(-ray,n),0.,1.),3.);
    float sun=pow(max(0.,dot(R,solar[2])),63.);
    float sky=pow(max(0.,dot(R,normalize(vec3(.41,.83,.43)))),32.);
    float strip=exp(-abs(R.y-.51)*34.)*(.52+.46*R.z);
    float transmit=exp(source.a*34.);
    float light=.59+.36*n.y+.49*max(0.,dot(n,solar[2]));
    vec3 tint=vec3(source.r,.0017,.0049);
    vec3 fluid=tint*(.44+transmit*1.46)*light;
    float rim=exp(-abs(dot(R,vec3(-.36,.88,.307))-.63)*74.);
    vec3 sheen=vec3(1.,.76,.59)*(sun*3.17+strip*.42)+vec3(.93,.96,1.)*(sky*1.69+rim*.48);
    return fluid+sheen*(.52+wet)+vec3(.045,.002,.006)*wet;
}
// Two five-bit slopes in the ten-bit mantissa of positive HDR alpha.
// Geometric spacing covers tight contact shadows and the far end of the
// gallery. Refine the first depth bracket rather than thickening every hit.
vec3 river(vec3 c,float encoded,float z) {
    vec3 p=vec3((2.*uv-1.)*vec2(aspect,1.)/focal,-1.)*z;
    vec3 ray=normalize(cam*p);
    uint bits=packHalf2x16(vec2(encoded,0.))-0x4000u;
    vec2 slope=(vec2(bits&63u,bits>>6)-32.)/144.;
    vec3 up=normalize(vec3(slope.x,1.,slope.y));
    vec3 r=reflect(ray,up);
    r.y=max(.017,r.y);
    vec3 dir=transpose(cam)*r;
    float fresnel=pow(1.-clamp(-dot(ray,up),0.,1.),3.);
    float last=0.,travel=0.,stepSize=max(.143,z*.071);
    for (int i=0;i<15;i++) {
        last=travel;
        travel+=stepSize;
        stepSize*=1.43;
        vec3 q=p+dir*travel;
        if (q.z>=-.1) break;
        vec2 st=.5-.5*focal*q.xy/(q.z*vec2(aspect,1.));
        float edge=max(abs(st.x-.5),abs(st.y-.5));
        if (edge>=.5) break;
        float d=textureLod(depth,st,0.).r;
        if (d>=.90 || d<=0.) continue;
        float crossing=-q.z-.09/d;
        if (crossing<=0. || crossing>travel-last+.31) continue;
        if (texelFetch(hdr,ivec2(st*textureSize(hdr,0)),0).a>1.5) continue;
        float lo=last,hi=travel;
        for (int j=0;j<3;j++) {
            float mid=(lo+hi)*.5;
            vec3 h=p+dir*mid;
            vec2 at=.5-.5*focal*h.xy/(h.z*vec2(aspect,1.));
            float raw=textureLod(depth,at,0.).r;
            if (raw<.9 && -h.z*raw>=.09 && texelFetch(hdr,ivec2(at*textureSize(hdr,0)),0).a<=1.5) {
                st=at;
                hi=mid;
            } else lo=mid;
        }
        vec3 reflected=textureLod(hdr,st,.69+min(1.15,.019*hi+length(slope)*2.7)).rgb;
        float f=(1.-smoothstep(.412,.50,edge))*(.27+.69*fresnel);
        // Bright stone comes back from it red and never white.
        reflected/=1.+.9*max(reflected.r,reflected.g);
        reflected*=mix(vec3(1.,.55,.44),vec3(1.),garden);
        // Down on the spillway the liquid is a dark mirror: near the feet you
        // look into it, far off it throws back bars of lit wall, gone red.
        // The arena keeps its own.
        float here=smoothstep(-712.,-690.,(eye+cam*p).z)*(1.-garden);
        reflected*=mix(vec3(1.),vec3(.74,.38,.27),here);
        f=mix(f,(1.-smoothstep(.412,.50,edge))*(.022+.72*pow(fresnel,1.25)),here);
        return mix(c,reflected,f*mix(mix(.245,1.,here),1.,garden));
    }
    return c;
}
// Integrate only the part of a ray inside the moving plume, stopping at the
// first opaque fragment. Petals and architectural ribs cut through the light.
vec3 rupture(vec3 scene,float z,float jitter) {
    vec3 v=vec3((uv*2.-1.)*vec2(aspect,1.)/focal,-1.);
    vec3 ray=cam*normalize(v);
    float t=victory;
    vec3 orig=eye-epicenter-vec3(0.,3.64+1.28*t*t,0.);
    float r=1.24+4.55*(1.-exp(-2.95*t));
    float along=-dot(orig,ray);
    float disc=r*r-dot(orig,orig)+along*along;
    if (disc<=0.) return scene;
    float halfChord=sqrt(disc);
    float start=max(0.,along-halfChord), end=min(z*length(v),along+halfChord);
    if (start>=end) return scene;
    float ds=(end-start)/23.;
    float fade=1.-smoothstep(.46,1.16,t);
    vec3 p=(orig+ray*(start+ds*jitter))/r;
    vec3 stepRay=ray*ds/r;
    float through=1.;
    vec3 light=vec3(0.);
    for (int i=0;i<23;i++) {
        vec3 q=p*vec3(4.7,4.,4.7)-vec3(.23,t*2.29,.41);
        float w=textureLod(field,q/64.,0.).r;
        float f=.53*w+.29*textureLod(field,(2.43*q+w)/64.,0.).r;
        f+=.18*textureLod(field,(q*6.12+2.7*f)/64.,0.).r;
        float heat=clamp(.52+1.74*(f-.45)+.67*(.52-length(p))-.18*t,0.,1.);
        float density=smoothstep(.0,.18,.73-length(p)+.88*(f-.51))*heat;
        float alpha=1.-exp(-ds*density*fade*2.15);
        vec3 radiance=mix(vec3(.27,.006,.019),vec3(3.4,.337,.014),heat*heat);
        radiance+=vec3(4.36,2.25,.63)*pow(heat,6.);
        light+=through*alpha*radiance;
        through*=1.-alpha;
        p+=stepRay;
        if (through<.015) break;
    }
    return scene*through+light;
}
vec3 film(vec3 x) { return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
// Which pixel this is, counted from the bottom. In the browser this one step
// draws straight to the page, whose first row is the top one.
vec2 spot() {
#ifdef WEB
    return vec2(gl_FragCoord.x,float(textureSize(hdr,0).y)-gl_FragCoord.y);
#else
    return gl_FragCoord.xy;
#endif
}
void main() {
    vec2 p=uv-.5;
    float radius=dot(p,p);
    float noise=textureLod(dither,(spot()+floor(time*24.)*vec2(73.,41.))/512.,0.).b;
    float z=linearDepth(uv);
    vec4 source=texelFetch(hdr,ivec2(spot()),0);
    vec3 c=source.a<0.?liquid(source,z):edgeAA(source.rgb);
    if (source.a>1.5 && z<185.) c=river(c,source.a,z);
    if (indirectLight) {
        vec4 light=resolveLight(z);
        c=c*mix(light.a,1.,smoothstep(.45,2.4,max(max(c.r,c.g),c.b)))+light.rgb;
    }
    c+=.091*glow(2.)+.095*glow(4.)+.107*glow(6.);
    if (victory>0. && victory<1.16) c=rupture(c,z,noise);
    if (macroView && textureLod(depth,uv,0.).r<.90) {
        vec3 bokeh=vec3(0.);
        for (int i=0;i<16;i++) {
            float a=float(i)*2.39996;
            vec2 q=vec2(cos(a)/aspect,sin(a))*sqrt(float(i)+.3)*.0043;
            bokeh+=textureLod(hdr,uv+q,2.7).rgb;
        }
        c=mix(c,bokeh/16.,.96)*(.085+.47*smoothstep(.18,.78,uv.x));
    }
    if (impulse.z>0.) {
        vec3 streak=vec3(0.);
        for (int i=0;i<6;i++) streak+=textureLod(hdr,uv-p*(float(i)+noise)*.024*impulse.z,0.).rgb;
        c=mix(c,streak/6.,radius*1.8*impulse.z);
    }
    // Meter two broad footprints of the luminance pyramid. Limit compensation
    // so a bright muzzle flash can't close the iris or bleach the galleries.
    float exposure=1.;
    if (!macroView) {
        float level=log2(float(textureSize(hdr,0).y));
        vec3 local=textureLod(hdr,uv,level-2.5).rgb;
        vec3 average=textureLod(hdr,vec2(.5),level).rgb;
        float meter=dot(mix(local,average,.46),vec3(.24,.65,.11));
        exposure=exp2(clamp(-.24*log2((meter+.048)/.285),-.37,.52));
    }
    c*=exposure*(1.-radius*mix(.82,.55,garden));
    c+=impulse.y*vec3(.82,.58,.28);
    c+=impulse.x*vec3(.73,.002,.003)*smoothstep(.123,.46,radius);
    c=film(max(vec3(0.),c-.0025)*mix(1.03,.93,garden));
    c=pow(c,vec3(.454545));
    c=mix(vec3(dot(c,vec3(.23,.69,.08))),c,1.08);
    color=vec4(c+(noise-.5)/186.,1.);
}
