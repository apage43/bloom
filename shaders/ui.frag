#version 430 core
layout(binding=0) uniform sampler2D atlas;
in vec4 ink;
in vec2 uv;
flat in vec2 bloom;
out vec4 color;

// Four crinkled petals, dark basal patches and the fluted seed capsule. The
// waterline falls with health; unlike an angular gauge it stays legible at 1 hp.
vec4 poppy() {
    vec2 p=uv*vec2(1.,1.04);
    float r=length(p), px=fwidth(r)+.001;
    float a=atan(p.y,p.x+.00001)+.49;
    float t=bloom.y;
    float fold=a+.094*sin(3.*a+1.2*r)+.047*cos(2.*a+t*.83);
    float lobe=cos(4.*fold-.54*r);
    float rim=.765+.076*lobe+.033*sin(9.*fold)+.017*cos(17.*a)+.009*sin(29.*a);
    float inside=1.-smoothstep(-px,px,r-rim);
    float curl=r-rim+.047+.016*sin(13.*a+2.*r);
    float lit=exp(-32.*abs(curl));
    float ribs=sin(18.*fold+r*4.)+.48*sin(39.*fold-3.*r);
    vec3 dye=ink.rgb*(.85+.13*lobe+.11*ribs+.16*r);
    dye+=vec3(.53,.28,.16)*lit+vec3(.31,.076,.038)*smoothstep(.61,.84,r);
    float base=.305+.062*lobe+.024*cos(13.*a);
    dye=mix(vec3(.069,.018,.035),dye,smoothstep(base-.054,base+.089,r));
    float pollen=1.-smoothstep(.009,.035+px,abs(r-.234-.012*cos(11.*a)));
    dye+=vec3(1.,.69,.18)*pollen*(.6+.4*cos(18.*a));
    vec3 pod=vec3(.79,.66,.22)*(.71+.25*cos(10.*a)+.2*r);
    dye=mix(pod,dye,smoothstep(.124-px,.124+px,r));
    float level=.94-1.88*bloom.x+.018*sin(p.x*6.+t*2.);
    float wet=smoothstep(-px,px,p.y-level);
    vec3 dry=vec3(.062,.027,.046)+.20*dye+.32*lit*ink.rgb;
    vec3 c=mix(dry,dye,wet)+vec3(.96,.57,.29)*exp(-40.*abs(p.y-level));
    float halo=exp(-16.*abs(r-rim));
    return vec4(mix(ink.rgb*.62,c,inside),ink.a*max(inside,.58*halo));
}

// A sliver of the same crimped red corolla as the life gauge. Its
// torn tip points at the cause; the base and fine ribs trail inwards.
vec4 cut() {
    float x=uv.x, u=abs(x), age=bloom.y;
    float fold=.62*x*x+.017*sin(16.*x+2.2*age);
    float tip=.29*exp(-u*13.);
    float edge=.26-fold+tip+.014*sin(33.*x)+.008*sin(79.*x);
    float thick=.26*max(0.,1.-1.15*u)+.068*exp(-u*4.);
    float d=edge-uv.y;
    float b=max(max(-d,d-thick),u-.884);
    float aa=fwidth(b)+.001;
    float inside=1.-smoothstep(-aa,aa,b);
    float lip=exp(-33.*abs(d-.03));
    float rib=sin(x*97.+14.*d)+.6*cos(113.*x-10.*d);
    vec3 red=ink.rgb*(1.02+.12*rib+.24*sin(18.*x)-.64*max(d,0.));
    red+=vec3(1.,.81,.53)*lip+vec3(.89,.34,.13)*exp(-u*8.);
    float shadow=1.-smoothstep(.019,.09,b);
    float glow=exp(-9.*max(b,0.))*(1.-min(1.,u));
    float alpha=max(.89*shadow,.55*glow);
    return vec4(mix(vec3(.071,.006,.015)+ink.rgb*.29*glow,red,inside),ink.a*max(inside,alpha));
}

// The mouse on the hint for the thorns: an outline, and the right button full.
// Dark inside and around like the letters, so that it stands on bright salt.
float slab(vec2 p, vec2 half_, float r) { vec2 q=abs(p)-half_+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
vec4 mouse() {
    vec2 p=uv;
    float px=fwidth(p.y);
    float body=slab(p,vec2(.68,1.),.62);
    float wall=max(.13,1.3*px), split=-.12;
    float line=abs(body+.5*wall)-.5*wall;
    float seam=max(body,min(abs(p.x)-.5*wall,abs(p.y-split)-.5*wall));
    seam=max(seam,p.y-split-.5*wall);
    float key=max(body,max(-p.x,p.y-split));
    float d=min(min(line,seam),key);
    float face=1.-smoothstep(-.5*px,.5*px,d);
    float shadow=.94*(1.-smoothstep(-.02,.27,body));
    float alpha=face+(1.-face)*shadow;
    return vec4(mix(vec3(.023,.014,.024),ink.rgb,face/max(.001,alpha)),ink.a*alpha);
}

void main() {
    if (bloom.x>=0.) { color=poppy(); return; }
    if (bloom.x< -4.5) { color=mouse(); return; }
    if (bloom.x< -3.5) { color=cut(); return; }
    if (bloom.x< -2.5) { color=ink; return; }
    float coverage=texture(atlas,uv,-.32).a;
    if (bloom.x< -1.5) {
        float aura=textureLod(atlas,uv,2.7).a;
        float f=smoothstep(.23,.74,coverage);
        color=vec4(mix(vec3(1.,.29,.075),ink.rgb,f),ink.a*max(f,.42*aura));
    } else {
        // Composite the face over a slightly dropped, ink-dark halo before
        // blending with the scene. A single hard offset vanishes on bright salt.
        vec2 texel=1./vec2(textureSize(atlas,0));
        float blur=textureLod(atlas,uv-vec2(.45,1.4)*texel,2.65).a;
        float face=smoothstep(.045,.82,coverage);
        float shadow=.94*smoothstep(.016,.31,blur);
        float alpha=face+(1.-face)*shadow;
        color=vec4(mix(vec3(.023,.014,.024),ink.rgb,face/max(.001,alpha)),ink.a*alpha);
    }
}
