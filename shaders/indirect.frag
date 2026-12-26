#version 430 core
// Two half-resolution slices, each divided into 32 finite-thickness sectors.
// Therrien et al., Screen Space Indirect Lighting with Visibility Bitmask.
layout(binding=0) uniform sampler2D hdr;
layout(binding=1) uniform sampler2D depth;
layout(binding=3) uniform sampler2DShadow solarDepth;
layout(binding=4) uniform sampler3D field;
uniform vec4 windowUV[4],tileUV[4];
uniform vec3 eye,lightCenter;
uniform mat3 solar,cam;
uniform float focal,aspect,garden,time;
in vec2 uv;
out vec4 indirect;
// This pass is half size, so its pixel centres fall on the corners between
// four depth texels. Read from the middle of one, or rounding picks a side and
// prints stripes on every plain wall.
vec2 middle(vec2 p) { vec2 size=vec2(textureSize(depth,0)); return (floor(p*size)+.5)/size; }

float noise(vec2 p) { return fract(52.982 * fract(dot(p,vec2(.06711056,.00583715)))); }
float distanceAt(float d) {
    return d>=.90?.0025/max(.00001,d-.90):.09/max(.00003,d);
}
vec3 reconstruct(vec2 p,float raw) {
    vec2 scale=raw>=.90?vec2(aspect,1.)/1.66428:vec2(aspect,1.)/focal;
    return vec3((2.*p-1.)*scale,-1.)*distanceAt(raw);
}
vec3 position(vec2 p) { return reconstruct(p,textureLod(depth,p,0.).r); }
vec3 slope(vec3 p, vec2 uv, vec2 pixel) {
    vec3 a=position(uv+pixel)-p,b=p-position(uv-pixel);
    return abs(a.z)<abs(b.z)?a:b;
}
// atan2 with a positive horizontal denominator. Normalizing first avoids two
// transcendentals per tap and gives uniform sector endpoints around grazing rays.
float inclination(float h, float len2) {
    float x=h*inversesqrt(max(.0000001,len2));
    return sign(x)*(1.570796-(1.570796-.175*abs(x))*sqrt(max(0.,1.-abs(x))));
}
uint sectors(float a,float b) {
    uint lo=uint(clamp(16.5+min(a,b)*10.1859,0.,32.));
    uint hi=uint(clamp(16.5+max(a,b)*10.1859,0.,32.));
    return bitfieldInsert(0u,0xffffffffu,int(lo),int(hi-lo));
}
void main() {
    vec2 uv=middle(uv-.25/vec2(textureSize(depth,0)));
    float centerDepth=textureLod(depth,uv,0.).r;
    vec3 p=reconstruct(uv,centerDepth);
    float z=-p.z;
    float j=noise(gl_FragCoord.xy);
    vec2 dp=1./vec2(textureSize(depth,0));
    bool gun=centerDepth>=.90;
    vec3 bounce=vec3(0.);
    float amount=0.;
    if (z<46.) {
        vec3 V=normalize(-p);
        vec3 N=normalize(cross(slope(p,uv,vec2(dp.x,0.)),slope(p,uv,vec2(0.,dp.y))));
        float radius=gun?.15:1.25;
        float thickness=gun?.028:.135+.009*z;
        float rotation=j*1.570796;
        vec2 dir=vec2(cos(rotation),sin(rotation));
        for (int i=0;i<2;i++) {
            vec3 axis=normalize(cross(vec3(dir,0.),V));
            vec3 tangent=normalize(cross(V,axis));
            float cosine=dot(N,V), sine=dot(N,tangent);
            float offset=inclination(sine,cosine*cosine+sine*sine);
            float weight=clamp(length(vec2(cosine,sine)),0.,1.);
            vec2 reach=vec2(1./aspect,1.)*dir*min(.19,radius*.5*(gun?1.66428:focal)/z);
            uint occupied=0u;
            for (int side=-1;side<=1;side+=2) {
                for (int k=0;k<5;k++) {
                    float t=(float(k)+.64+.53*fract(j*3.57))/5.3;
                    vec2 st=middle(uv+float(side)*(reach*t*t+dir*dp*1.2));
                    float raw=textureLod(depth,st,0.).r;
                    if ((raw>=.90)!=gun) continue;
                    vec3 D=reconstruct(st,raw)-p;
                    float d2=dot(D,D);
                    if (d2>radius*radius || d2<1e-8) continue;
                    float h=dot(D,V);
                    float front=inclination(h,d2);
                    float rear=inclination(h-thickness,d2+thickness*(thickness-2.*h));
                    float base=float(side)*1.570796-offset;
                    uint mask=sectors(base-float(side)*front,base-float(side)*rear);
                    int fresh=bitCount(int(mask & ~occupied)); // signed: naga takes the kind of the answer from it
                    if (fresh==0) continue;
                    occupied|=mask;
                    float facing=clamp(dot(N,D)*inversesqrt(d2)-.065,0.,1.);
                    float w=weight*float(fresh)*.015625*facing*(1.-d2/(radius*radius));
                    amount+=w;
                    bounce+=min(vec3(2.5),textureLod(hdr,st,1.).rgb)*w;
                }
            }
            dir=vec2(-dir.y,dir.x);
        }
        // Bridge the gap between a caster and its biased shadow map at toes,
        // cables and the bases of small plants. Ignore disjoint depth layers.
        vec3 towardSun=transpose(cam)*solar[2];
        if (!gun && dot(N,towardSun)>.025) {
            float bias=.005+.0012*z;
            float contact=0.;
            for (int i=0;i<6;i++) {
                float t=(float(i)+.53+j*.6)/6.;
                vec3 q=p+N*bias+towardSun*(.53*t*t+.012);
                if (q.z>=-.1) break;
                vec2 st=.5-.5*focal*q.xy/(q.z*vec2(aspect,1.));
                if (max(abs(st.x-.5),abs(st.y-.5))>=.5) break;
                float raw=textureLod(depth,st,0.).r;
                float diff=-q.z-distanceAt(raw);
                if (raw<.90 && diff>bias && diff<.14+.001*z) contact=max(contact,1.-t*t);
            }
            amount+=.30*contact;
        }
    }
    vec3 scatter=vec3(0.);
    if (!gun) {
        vec3 ray=normalize(cam*p);
        // All samples lie inside the camera crop, even at the most oblique
        // FOV. Stop at the first visible surface, not the back of the room.
        float path=min(length(p),37.);
        vec3 start=transpose(solar)*(eye-lightCenter);
        vec3 dir=transpose(solar)*ray;
        vec4 tile=tileUV[0],crop=windowUV[0];
        vec2 scale=tile.zw*crop.zw;
        vec3 a=vec3(tile.xy+.5*tile.zw+(start.xy-crop.xy)*scale,.5-start.z/3072.);
        vec3 stepUV=dir*vec3(scale,-1./3072.)*path/13.;
        float shafts=0.;
        vec3 drift=vec3(-time*.017,time*.008,time*.006);
        for (int k=0;k<13;k++) {
            float t=float(k)+j;
            vec3 projected=a+stepUV*t;
            vec3 at=eye+ray*(t*path/13.);
            float eddy=textureLod(field,(at*vec3(.21,.37,.21)+drift*64.)/64.,0.).r;
            shafts+=textureLod(solarDepth,projected,0.)*(.24+1.65*eddy*eddy);
        }
        float facing=pow(max(0.,dot(ray,solar[2])),6.);
        float fog=1.-exp(-path*.047);
        vec3 tint=mix(vec3(1.,.61,.51),vec3(1.,.85,.52),garden);
        float open=clamp(shafts/9.,0.,1.);
        // The deepest contrast is across the edge of a shaft. Fully open
        // air should not lay a constant bright screen over distant silhouettes.
        scatter=tint*open*fog*(.004+.009*facing+.052*(1.-open));
        scatter+=tint*open*(1.-open)*fog*garden*(.087+.29*facing);
        scatter+=vec3(.004,.008,.011)*fog*(1.-open);
        float farPath=min(length(p),760.)-37.;
        if (farPath>0.) {
            float light=0.;
            for (int k=0;k<8;k++) {
                float t=(float(k)+j)/8.;
                vec3 q=start+dir*(37.+t*farPath);
                int cropIndex=t*farPath<110.?1:(garden>0.?3:2);
                vec4 win=windowUV[cropIndex],rect=tileUV[cropIndex];
                vec2 at=(q.xy-win.xy)*win.zw;
                if (max(abs(at.x),abs(at.y))>.49) continue;
                vec3 proj=vec3(rect.xy+rect.zw*(at+.5),.5-q.z/3072.);
                vec2 weather=q.xy*.0124-vec2(.031,.006)*time;
                vec3 banks=textureLod(field,vec3(weather,19.2)/64.,0.).rgb;
                float beam=smoothstep(.51,.82,.67*banks.r+.33*banks.g);
                light+=textureLod(solarDepth,proj,0.)*beam;
            }
            scatter+=tint*(light/8.)*(.02+.19*facing)*(1.-exp(-farPath*.0056));
        }
    }
    indirect=vec4(scatter+bounce*.28,clamp(1.-amount*1.85,.26,1.));
}
