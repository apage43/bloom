#version 430 core
// 1 in the copy of this shader used in and near the two finished rooms, the
// pump hall and the foot of the dam. What only they need, and only close to,
// is behind it, so that the rest of the level does not carry it.
#define ROOMS 0
// 1 in the copy used on the road above the basin. From there neither room can
// be seen into, so this copy leaves them out altogether. The rooms' copy in
// turn leaves out what the basalt, rock and burnt timber up here need close to.
#define UPLAND 0
// What a thing is made of (`mat`), as in render/material_list.blood, which says
// more of each. matched_tests.blood holds these numbers to those.
#define DARK_STONE 0
#define IRON 1
#define BRASS 2
#define PALE_BONE 3
#define SINEW 4
#define GLOWING 5
#define FOLIAGE 6
#define PETAL 7
#define BLOOD 8
#define LAVA 9
#define BLOCKWORK 10
#define ENAMEL 11
#define BARK 12
#define GRASS_BLADE 13
#define FLAGSTONE 14
#define ROCK 15
#define MEMBRANE 16
#define POOLED_BLOOD 17
#define FLYING_BLOOD 18
#define VEINED 19
#define SALT_CRUST 20
#define RIVER 21
#define CAST_CONCRETE 22
#define TREAD_PLATE 23
#define FALLING_WATER 24
#define DAM_HIDE 25
#define TIDE_CONCRETE 26
#define WATER_MIST 27
#define WET_BLACK 28
#define CLIFF 29
#define FALLING_BLOOD 30
#define TORN_MUSCLE 31
#define BARE_FIBRE 32
#define SHEET_WATER 34
#define THIN_POUR 35
#define FALLING_SLAG 36
#define FAR_VALLEY 37
#define CURRENT 38
#define DAM_CONCRETE 39
#define STEEL 40
#define EYE 41
#define THROAT 42
#define HORN_PLATE 43
#define GROWN 44
#define MOLTEN 45
#define LIME 56
#define FLAG 57
#define PLATING 58
#define DULL_IRON 59
#define SALTBED 60
#define BASALT 61
#define CRAGS 62
// The shapes (`mesh`), from shape_list.blood and dam_stone.blood.
#define BOX 0
#define BOULDER 2
#define LEAF 3
#define PEBBLE 5
#define SPRIG 9
#define SWARD 10
#define FINE_LEAF 11
#define SWEEP 12
#define ARCH 13
#define RIBBON 14
#define CURTAIN 15
#define BLUFF 16
#define TALL_BLUFF 17
#define CUT_BLOCK 19
#define PATCH 21
#define FROND 22
#define DRUM 23
#define BROW 30
// Which things this copy draws: 1 plants alone, 2 the masonry of the
// waterworks and the rim, 3 standing water and blood, 4 bare metal, 5 the
// dam's own concrete, 0 whatever is left. Code a copy only carries and never runs still slows
// every point it draws, so each is built without what the others are for.
// The same list stands in clusters.blood (`Instance.kind`); they must agree.
#define KIND 0
#define OWNS(n) (KIND==1?(n==FOLIAGE || n==PETAL || n==GRASS_BLADE):KIND==2?n>=LIME:KIND==3?(n==RIVER || n==SHEET_WATER):KIND==4?(n==IRON || n==BRASS || n==ENAMEL || n==STEEL):KIND==5?n==DAM_CONCRETE: \
    !(n==FOLIAGE || n==PETAL || n==GRASS_BLADE || n>=LIME || n==RIVER || n==SHEET_WATER || n==IRON || n==BRASS || n==ENAMEL || n==STEEL || n==DAM_CONCRETE))
// Whether this is material n: settled when the copy is built, if it never can be.
#define IS(n) (OWNS(n) && mat==n)
layout(binding=0) uniform sampler2D mineral;
layout(binding=1) uniform sampler2D noiseMap;
layout(binding=2) uniform sampler2DShadow depthMap;
layout(binding=4) uniform sampler3D field;
uniform vec4 windowUV[4],tileUV[4];
in vec3 P,N,albedo,shadowUV;
in vec3 local;
in vec2 leafUV;
uniform bool macroView;
in float ao;
flat in int mat;
in float radius;
flat in vec3 span,seat;
uniform vec3 eye,epicenter;
uniform float lift;
uniform mat3 solar;
uniform float time,garden,front;
uniform int layer,mesh,numLights;
uniform vec4 lights[48];
out vec4 color;

// What stands in the water, and where it has just come down (water_contact):
// x, z, how thick it is, the height of the skin; then its age, its weight and
// the way it goes. An age below zero is a limb that is there now.
uniform int stirred;
uniform vec4 stirs[48];
// The lean this gives the skin (xy), torn white water (z) and shade (w).
vec4 disturbed(vec3 p) {
    vec4 s=vec4(0.,0.,0.,1.);
    vec4 grain=texture(mineral,p.xz*.31+vec2(.021,-.017)*time);
    for (int i=0;i<stirred;i++) {
        vec4 at=stirs[2*i],how=stirs[2*i+1];
        vec2 d=p.xz-at.xy;
        float r=dot(d,d);
        if (r>13. || abs(p.y-at.w)>.15) continue;
        r=sqrt(r);
        vec2 o=d/max(r,.02);
        // No limb is round and no ring stays so.
        r+=(.34*(grain.a-.5)+.22*(grain.r-.5))*min(r,.9);
        if (how.x<0.) {
            float e=max(0.,r-at.z),climb=how.y*exp(-e*14.);
            s.xy+=o*.62*climb;
            s.z+=.42*climb;
            s.w*=1.-.55*how.y*exp(-e*5.5);
            float v=length(how.zw);
            if (v>.1) {
                // Piled up ahead of it, and drawn out behind in two arms.
                vec2 w=how.zw/v;
                float ahead=dot(d,w),side=abs(dot(d,vec2(-w.y,w.x))),push=min(1.,v*.2);
                float bow=exp(-pow((r-at.z-.10)*7.,2.))*smoothstep(-.3,.9,dot(o,w));
                float arm=exp(-pow((side-.7*at.z+.38*min(0.,ahead))*6.,2.))*smoothstep(.15,-.1,ahead)*exp(1.2*min(0.,ahead));
                s.xy+=push*(.9*o*bow+.7*arm*o);
                s.z+=push*(.9*bow+.5*arm);
            }
        } else {
            float t=how.x,x=r-at.z-.10-1.75*t,wide=.11+.13*t;
            // Steep in front, and a few smaller ones after it.
            float pack=exp(-x*x/(wide*wide*(x>0.?1.6:9.)));
            float fade=how.y*exp(-1.9*t)*(1.-smoothstep(1.1,1.5,t))/sqrt(.7+.7*r);
            s.xy+=o*sin(x*6.2832/(.27+.15*t))*pack*fade*.95;
            // The hole it made, closing.
            float hole=how.y*(1.-smoothstep(.05,.34,t))*smoothstep(at.z+.55,at.z,r);
            s.xy-=o*hole*.7;
            s.w*=1.-.35*hole;
            s.z+=how.y*(.75*pack*exp(-3.6*t)+.62*smoothstep(.0,.14,t)*(1.-smoothstep(.2,1.,t))*smoothstep(at.z+.30+1.2*t,at.z,r));
        }
    }
    // Froth: a net of bubbles, coarse and fine, that opens as it dies.
    vec4 lace=texture(mineral,p.xz*1.7+.15*s.xy+vec2(-.03,.05)*time),fine=texture(mineral,p.zx*5.3-vec2(.04,.02)*time);
    s.z=.75*smoothstep(.10,.95,s.z-.75*abs(lace.r-.5)*3.2+.9*(fine.r-.5)+.5*(fine.a-.5));
    return s;
}
float spillway(vec3 p) { return smoothstep(-120.,-136.,p.z)*smoothstep(-712.,-696.,p.z)*smoothstep(-58.,-66.,p.x); }
// The foot of the dam: from the last of the crane road down through the gate
// to the wall itself. The same stone, light and air as the spillway.
#if UPLAND
float forebay(vec3 p) { return 0.; }
float hall(vec3 p) { return 0.; }
#else
float forebay(vec3 p) { return smoothstep(-640.,-656.,p.z)*smoothstep(96.,104.,p.x)*smoothstep(284.,268.,p.x); }
// The pump hall, indoors behind the pool's gate.
float hall(vec3 p) { return smoothstep(-667.,-673.,p.z)*smoothstep(-812.,-803.,p.z)*smoothstep(-52.,-62.,p.x)*step(p.y,66.)
#if !ROOMS
    // From the head of the canal its roof is one more pale thing in the haze.
    *max(smoothstep(-200.,-330.,eye.z),smoothstep(-350.,-430.,eye.x))
#endif
    ; }
#endif
// The scour basin: dark concrete over a wet floor that empties to the middle.
float basin(vec3 p) { return smoothstep(-56.5,-55.,p.x)*smoothstep(106.,96.,p.x)*smoothstep(-598.,-606.,p.z)*smoothstep(-852.,-846.,p.z); }
float waterworks(vec3 p) { return max(max(spillway(p),forebay(p)),hall(p)); }
// What stands behind the gate keeps the light off the last of the crane road
// and the yard. The edge lies across the slope and leans up the walls towards
// the door; it heaves as slowly as the thing breathes.
float looming(vec3 p) {
#if !UPLAND
    if (p.z<-664. && p.z>-731. && p.x>112. && p.x<240.) {
        float down=dot(p.xz-vec2(121.41,-683.14),vec2(.8360,-.5487));
        float brow=17.+5.5*sin(time*.42)+1.6*sin(time*.97+1.)+2.2*sin(.19*(p.x+1.4*p.z));
        float shade=smoothstep(-1.8,1.8,down-brow-1.35*max(0.,p.y-1.));
        return shade*smoothstep(112.,124.,p.x)*smoothstep(240.,226.,p.x)*smoothstep(-664.,-676.,p.z);
    }
#endif
    return 0.;
}
float visibility(int i,vec2 q,float bias) {
    vec4 tile=tileUV[i];
    vec2 texel=1./vec2(textureSize(depthMap,0));
    float metres=texel.x/(tile.z*windowUV[i].z);
    vec3 coord=vec3(tile.xy+(q+.5)*tile.zw,shadowUV.z-bias*metres/3072.);
    vec2 d=vec2(.41,1.03)*texel;
    return .25*(textureLod(depthMap,coord+vec3(d,0.),0.)+textureLod(depthMap,coord-vec3(d,0.),0.)+
        textureLod(depthMap,coord+vec3(d.y,-d.x,0.),0.)+textureLod(depthMap,coord+vec3(-d.y,d.x,0.),0.));
}
float shadow(float cosine) {
    if (abs(shadowUV.z-.5)>=.5) return 1.;
    float bias=.23+.64*(1.-max(0.,cosine));
    // The plain stone and salt have no grain to hide a stepped shadow in, so
    // there the bias follows the slope of the face to the sun.
    if (KIND==2 || IS(SALT_CRUST)) bias+=.42*min(4.,sqrt(max(0.,1.-cosine*cosine))/max(.05,cosine));
    float vis=0.,remaining=1.;
    for (int i=0;i<3;i++) {
        vec4 crop=windowUV[i];
        vec2 q=(shadowUV.xy-crop.xy)*crop.zw;
        float edge=max(abs(q.x),abs(q.y));
        if (edge>=.495) continue; // Never filter across atlas boundaries.
        float weight=1.-smoothstep(.424,.495,edge);
        float lit=visibility(i==2 && garden>0.?3:i,q,bias);
        vis+=remaining*weight*lit;
        remaining*=1.-weight;
        if (remaining==0.) break;
    }
    return vis+remaining;
}
// The same question about a point that is not this one: is the sun on it? From
// the picture of the whole level, which is all a shaken mirror can show.
float sunlit(vec3 p) {
    vec3 d=(p-P)*solar,q=vec3(shadowUV.xy+d.xy,shadowUV.z-(d.z+1.2)/3072.);
    vec4 crop=windowUV[2],tile=tileUV[2];
    vec2 at=tile.xy+((q.xy-crop.xy)*crop.zw+.5)*tile.zw,o=vec2(.7,.3)*tile.zw*crop.zw;
    return .5*(textureLod(depthMap,vec3(at+o,q.z),0.)+textureLod(depthMap,vec3(at-o,q.z),0.));
}
float growth() {
    if (garden<=0. || garden>=1.) return garden;
    return smoothstep(0.,50.,front-distance(P.xz,epicenter.xz)-.6*max(P.y,0.));
}
vec3 relief(vec3 n,float h) {
    vec3 dx=dFdx(P),dy=dFdy(P), r1=cross(dy,n),r2=cross(n,dx);
    float det=dot(dx,r1);
    vec3 perturb=sign(det)*(dFdx(h)*r1+dFdy(h)*r2);
    return normalize(max(.00000001,abs(det))*n-perturb);
}
// The burning sky behind the player, over the west rim. The eclipse stands
// ahead on the spillway, so this is what rakes across every face you walk
// towards. One picture of the valley taken at load says where it gets in.
layout(binding=8) uniform sampler2DShadow glowMap;
uniform mat3 afterglow;
float railed=1.,raked=0.;
uniform vec4 glowUV[4];
layout(binding=9) uniform sampler2DShadow lowMap;
uniform mat3 lowsun;
uniform mat3 skylight;
// Two panes of the pump hall's roof are clear. What falls through one falls on
// the seal, and through the other on the way out. SHAFT is where each comes in
// (x, z, and half its size); the light leans the same way in both. The shade in
// the first is the third picture taken at load; nothing stands in the second.
#if ROOMS
const vec4 SHAFT[2]=vec4[2](vec4(-190.,-718.,8.5,7.5),vec4(-80.5,-770.,5.,5.5));
const float ROOF=63.;
const vec3 SHAFT_LIGHT=vec3(3.6,2.75,2.05);
float shafted(vec3 p,vec3 face) {
    int which=p.x>-130.?1:0;
    vec4 pane_=SHAFT[which];
    vec2 in_=pane_.zw-abs(p.xz+skylight[2].xz/skylight[2].y*(ROOF-p.y)-pane_.xy);
    float mask=smoothstep(-.35,.6,min(in_.x,in_.y))*hall(p);
    if (mask<=0. || which==1) return mask;
    vec3 q=(p+.20*face-vec3(0.,32.,-420.))*skylight;
    vec2 at=(q.xy-glowUV[2].xy)*glowUV[2].zw+.5,m=.5*glowUV[2].zw;
    float cosine=max(.08,dot(face,skylight[2]));
    float z=.5-(q.z+.06+.09*min(6.,sqrt(max(0.,1.-cosine*cosine))/cosine))/3072.;
    at=.5+.5*at;
    vec2 a=vec2(.10,.05)*m,b=vec2(-.05,.10)*m;
    return mask*.25*(textureLod(glowMap,vec3(at+a,z),0.)+textureLod(glowMap,vec3(at-a,z),0.)+
        textureLod(glowMap,vec3(at+b,z),0.)+textureLod(glowMap,vec3(at-b,z),0.));
}
// How many metres of the two shafts a line of sight goes through.
float in_shaft(vec3 ray,float dist) {
    vec2 lean=skylight[2].xz/skylight[2].y,v=ray.xz-lean*ray.y;
    v+=vec2(1e-5)*(1.-2.*step(v,vec2(0.)));
    float sum=0.,limit=ray.y>1e-4?min(dist,(ROOF-eye.y)/ray.y):dist;
    for (int i=0;i<2;i++) {
        vec2 a=eye.xz+lean*(ROOF-eye.y)-SHAFT[i].xy;
        vec2 p=(-SHAFT[i].zw-a)/v,q=(SHAFT[i].zw-a)/v;
        float from=max(0.,max(min(p.x,q.x),min(p.y,q.y))),to=min(limit,min(max(p.x,q.x),max(p.y,q.y)));
        if (to<=from) continue;
        // Dust hangs in it in sheets, and thins out towards the roof.
        vec2 mid=a+v*.5*(from+to);
        float h=eye.y+ray.y*.5*(from+to);
        float sheet=textureLod(mineral,mid*vec2(.021,.027)+vec2(.0021,-.0013)*time,2.).r;
        // From within it is clear air: only from outside does it stand out.
        vec2 in2=SHAFT[i].zw-abs(a);
        float inside=smoothstep(-2.,4.,min(in2.x,in2.y));
        sum+=24.*(1.-exp((from-to)/24.))*(1.-.85*inside)*(.35+1.3*sheet)*(i==1?1.:1.-.55*smoothstep(8.,60.,h));
    }
    return sum;
}
#endif
float glowing(vec3 p,vec3 face) {
    // Step off the face before asking, by more than a texel of the picture.
    vec3 q=(p+.30*face-vec3(0.,32.,-420.))*afterglow;
    int which=p.x>0.?1:0;
    vec4 frame=glowUV[which];
    vec2 at=(q.xy-frame.xy)*frame.zw+.5;
    if (min(min(at.x,at.y),min(1.-at.x,1.-at.y))<.002) return 1.;
    float slope=sqrt(max(0.,1.-pow(dot(face,afterglow[2]),2.)))/max(.08,dot(face,afterglow[2]));
    float z=.5-(q.z+.08+.13*min(6.,slope))/3072.;
    // Half the sky is alight, so its shadows are soft.
    vec2 tile=vec2(which==1?.5:1.,.5),m=frame.zw*tile;
    at=at*tile+vec2(0.,.5*float(which));
    vec2 a=vec2(.13,.09)*m,b=vec2(-.17,.31)*m,c=vec2(.41,-.10)*m,d=vec2(.24,.43)*m;
    return .125*(textureLod(glowMap,vec3(at+a,z),0.)+textureLod(glowMap,vec3(at-a,z),0.)+
        textureLod(glowMap,vec3(at+b,z),0.)+textureLod(glowMap,vec3(at-b,z),0.)+
        textureLod(glowMap,vec3(at+c,z),0.)+textureLod(glowMap,vec3(at-c,z),0.)+
        textureLod(glowMap,vec3(at+d,z),0.)+textureLod(glowMap,vec3(at-d,z),0.));
}
#if !ROOMS
// The road above the basin, where the light lies nearly level.
float highroad(vec3 p) { return smoothstep(-121.,-114.,p.z)*smoothstep(-330.,-322.,p.x); }
float barred(vec3 p,vec3 face) {
    vec3 q=(p+.10*face-vec3(0.,32.,-420.))*lowsun;
    vec2 at=(q.xy-glowUV[3].xy)*glowUV[3].zw+.5;
    if (min(min(at.x,at.y),min(1.-at.x,1.-at.y))<.002) return 1.;
    float cosine=max(.10,dot(face,lowsun[2]));
    float z=.5-(q.z+.05+.045*min(6.,sqrt(max(0.,1.-cosine*cosine))/cosine))/3072.;
    vec2 a=vec2(.030,.022)*glowUV[3].zw,b=vec2(-.022,.030)*glowUV[3].zw;
    // Smoke stands off the rim in banks. The light comes between them in
    // sheets, so on the ground it lies in long bars.
    float drift=q.x+.05*time+2.2*sin(q.y*.043+q.x*.05);
    float bank_=sin(drift*.31)+.62*sin(drift*.173+1.9)+.38*sin(drift*.83+q.y*.02);
    float gap=smoothstep(-.98,-.62,bank_);
    if (gap<=0.) return 0.;
    return gap*.25*(textureLod(lowMap,vec3(at+a,z),0.)+textureLod(lowMap,vec3(at-a,z),0.)+
        textureLod(lowMap,vec3(at+b,z),0.)+textureLod(lowMap,vec3(at-b,z),0.));
}
#endif
// How much of a grazing glare a surface gives back: dusty floors, hardly any.
float glare=1.;
vec3 lit(vec3 L,vec3 n,vec3 V,vec3 base,vec3 shine,float power,float wrap) {
    float nl=dot(n,L), diff=max(0.,(nl+wrap)/(1.+wrap));
    if (diff<=0.) return vec3(0.);
    vec3 H=normalize(L+V);
    float nv=max(.065,dot(n,V)),nh=max(.0,dot(n,H)),lh=max(.0,dot(L,H));
    // GGX with correlated visibility, and Schlick's grazing reflectance.
    float a2=max(.002,2./(power+2.));
    float h=(nh*a2-nh)*nh+1.;
    float D=.31831*a2/(h*h);
    float alpha=sqrt(a2);
    float g=.5/max(.002,mix(2.*nv*diff,nv+diff,alpha));
    vec3 f=mix(shine,vec3(1.),glare*pow(max(0.,1.-lh),5.));
    return diff*(base*(1.-f)+f*g*D);
}
vec3 air(vec3 source,vec3 ray,float dist) {
    // Integrate an exponential dust layer between eye and surface. Looking
    // down into a cut and back up out of it traverses the same thickness.
    float facing=max(0.,dot(ray,solar[2]));
    float path=max(0.,dist-3.);
    float a=max(eye.y,0.)*.064, b=max(P.y,0.)*.064;
    float low=abs(b-a)<.01 ? exp(-.5*(a+b)) : (exp(-a)-exp(-b))/(b-a);
    vec3 mist=mix(vec3(.121,.062,.062),vec3(.205,.294,.389),garden);
    float density=path*mix(.00072,.00091,garden);
    if (dist>19.) {
        vec2 at=mix(eye.xz,P.xz,.68)*.0026+vec2(-.0011,.00039)*time;
        vec4 sheet=textureLod(mineral,at,1.);
        float ground=smoothstep(.37,.74,sheet.a*.73+sheet.r*.27);
        float dust=low*(.34+ground)*smoothstep(19.,165.,dist);
        density+=dust*(.104+path*.00068);
        mist+=dust*mix(vec3(.113,.075,.062),vec3(.126,.118,.078),garden);
    }
    // At fighting distance on the spillway the air is clear.
    density*=1.-.72*waterworks(P)*(1.-smoothstep(70.,210.,dist))*(1.-garden);
#if UPLAND
    // From the rim the dam closes the valley: its face stands clear and dark
    // in front of its own haze.
    float dam=smoothstep(-748.,-790.,P.z)*smoothstep(-980.,-940.,P.z)*smoothstep(70.,64.,P.y)*(1.-garden);
    density*=1.-.62*dam;
    mist=mix(mist,vec3(.140,.088,.094),.7*dam);
    mist+=(1.-.75*dam)*pow(facing,8.)*mix(vec3(.32,.116,.041),vec3(.38,.304,.169),garden);
#else
    mist+=pow(facing,8.)*mix(vec3(.32,.116,.041),vec3(.38,.304,.169),garden);
#endif
    // Indoors the distance goes to a cold near-black, not to the red haze.
    float dark=hall(P)*(1.-garden);
    if (dark>0.) {
        float inside=eye.z>-670.?clamp((-670.-P.z)/(eye.z-P.z),0.,1.):1.;
        density=mix(density,max(0.,dist*inside-6.)*.0115,dark);
        mist=mix(mist,vec3(.0125,.0165,.0235),dark);
        source=mix(source,mist,1.-exp(-density));
        #if ROOMS
        source+=dark*vec3(.0036,.0037,.0039)*in_shaft(ray,dist);
#endif
        return source;
    }
    return mix(source,mist,1.-exp(-density));
}
vec4 volume(vec3 p) { return texture(field,p/64.); }
// A refracting current advects two overlapping samples half a cycle apart.
// Motion follows the bed without accumulating a discontinuity at each bend.
vec4 current(vec2 p,vec2 velocity,float t) {
    float a=fract(t), b=fract(t+.5);
    return mix(texture(mineral,p-velocity*a),texture(mineral,p-velocity*b),abs(2.*a-1.));
}
// In the impoundment, long capillary streaks break a low reflection
// of the far bank. Two differently directed swells keep the sun path
// coherent as the viewpoint goes from the grating to the top of the arc.
vec3 headwater(vec3 V,float dist) {
    vec2 st=P.xz;
    vec4 shoal=texture(mineral,st*vec2(.009,.015)+vec2(-.0023,.0017)*time);
    vec4 swell=texture(mineral,st*vec2(.034,.119)+.097*shoal.ra-vec2(.009,.027)*time);
    vec4 ripple=texture(mineral,st.yx*vec2(.159,.054)+.033*swell.ra+vec2(.056,-.017)*time);
    vec2 slope=(swell.ra-.5)*vec2(.13,.29)+(ripple.ra-.5)*vec2(.21,.14);
    vec3 n=normalize(vec3(slope.x,1.,slope.y));
    vec3 w=reflect(-V,n);
    float grazing=pow(1.-clamp(dot(n,V),0.,1.),4.);
    float h=clamp(.53*w.y+.36*shoal.r+.28*shoal.a,0.,1.);
    vec3 cloud=mix(vec3(.33,.054,.021),vec3(1.56,.31,.078),h);
    vec3 sky=mix(cloud,mix(vec3(.54,.85,1.28),vec3(.21,.52,.82),h),garden);
    float d=1.-max(0.,dot(w,solar[2]));
    float ridge=textureLod(noiseMap,w.xz*.45,1.).r;
    float shore=smoothstep(.018,.136,w.y-.23*ridge+.058);
    sky=mix(mix(vec3(.046,.026,.035),vec3(.063,.144,.126),garden),sky,shore);
    float shimmer=exp(-340.*d)+.076*exp(-18.*d);
    vec3 pool=mix(vec3(.154,.004,.009),vec3(.014,.111,.104),garden)*(.47+.71*shoal.r);
    vec3 surface=mix(pool,sky,.17+.79*grazing);
    surface+=mix(vec3(9.,3.1,.85),vec3(8.7,7.1,4.9),garden)*shimmer;
    float crest=smoothstep(.737,.912,.38*shoal.a+.35*ripple.a+.34*swell.r);
    return air(surface+crest*mix(vec3(.68,.28,.14),vec3(.9,.97,1.),garden),-V,dist);
}
// ---- The waterworks. One lime concrete, one dry flag, one iron, one plate,
// and one heavy liquid, shared by every part in waterworks.blood.
// Where the last flood stood. The lane, the cut and the pool were one lake,
// and it left one line round all of them; the upper road had its own.
float flood_mark(vec3 p) {
    // Behind the dam it was deeper, and stood where the wall still shows it.
    if (p.x>90.) return 27.;
    float upper=step(-333.,p.z)*step(p.x,-252.);
    return mix(6.3,24.6,upper);
}
// How much of the room overhead a face gives back; only the hall's iron does.
float polish=0.;
// How far a point on a box is from the nearest arris of its own face.
float arris() {
    if (span.x<=0.) return 9.;
    vec3 d=.5*span-abs(local);
    return max(min(d.x,d.y),min(max(d.x,d.y),d.z));
}
// The way through: down the lane, under the ramp, along the cut, to the gate.
float leg(vec2 p,vec2 a,vec2 b) {
    vec2 v=b-a; return distance(p,a+v*clamp(dot(p-a,v)/dot(v,v),0.,1.));
}
float trail(vec2 p) {
    float d=min(leg(p,vec2(-241.,-286.),vec2(-241.,-338.)),leg(p,vec2(-241.,-338.),vec2(-206.,-372.)));
    d=min(d,min(leg(p,vec2(-206.,-372.),vec2(-179.,-440.)),leg(p,vec2(-179.,-440.),vec2(-179.,-560.))));
    return min(d,min(leg(p,vec2(-179.,-560.),vec2(-187.,-590.)),leg(p,vec2(-187.,-590.),vec2(-174.,-662.))));
}
// How far a point on the ground is from the river's edge. The course is the
// one in route.blood; only its last bend comes through here.
float margin(vec2 p) {
    float d=-p.y;
    if (d<483. || d>842.) return 60.;
    float t=d<610.?(d-483.)/127.:min(1.,(d-610.)/180.);
    vec2 ends=d<610.?vec2(145.,-187.):vec2(-187.,180.);
    float x=mix(ends.x,ends.y,t*t*(3.-2.*t))+clamp((800.-d)*.017,0.,1.)*(5.29*sin(d*.076)+1.29*cos(d*.194)+.27*sin(d*.53));
    float grade=(ends.y-ends.x)*6.*t*(1.-t)/(d<610.?127.:180.);
    float half_=(9.43-1.83*sin(d*.048)+.54*cos(d*.139)-.21*sin(d*.92))*(1.+abs(grade)*.46);
    float shoulder=clamp((d-780.)*.032,0.,1.);
    half_+=19.7*shoulder*shoulder;
    return (abs(p.x-x)-half_)/sqrt(1.+grade*grade);
}
// Indoors no rain runs down the concrete: its boards and tears are quieter.
float indoors=0.,black_=.25;
// The apron at the foot of the dam: cast slabs, five metres by three and a
// half, laid half a bond over. They have settled and cracked across, and the
// corners have gone. x tone, y how open a joint or crack is, z water lying.
float hash1(vec2 p);
uint laid=0x00000080u;
vec4 laid_out() { return unpackUnorm4x8(laid)*vec4(2.,1.,1.,1.); }
vec4 apron(vec3 p,float foot,float dist) {
    // Asked for by level, so that no other stone pays for these three.
    float fine=log2(max(1e-4,foot*512.));
    vec4 broad=textureLod(mineral,p.xz*.0113+.37,max(0.,fine-6.47)),wear=textureLod(mineral,p.xz*.061,max(0.,fine-4.04));
    vec4 grit=textureLod(mineral,p.xz*.37,max(0.,fine-1.43));
    vec2 size=vec2(5.2,3.6),cell=p.xz/size;
    cell.x+=.5*mod(floor(cell.y),2.);
    vec2 id=floor(cell),in_=cell-id;
    vec2 e=(.5-abs(in_-.5))*size;
    float knock=smoothstep(.56,.72,.6*wear.a+.4*grit.a);
    float edge=min(e.x,e.y)-.05*(grit.r-.4)-.42*knock*smoothstep(1.1,.1,e.x+e.y)-.09*knock;
    float far_=1.-smoothstep(50.,130.,dist);
    float joint=(1.-smoothstep(.012,.050+foot,edge))*far_;
    // Two slabs in five are broken across; the break wanders with the grain.
    float key=hash1(id+3.7),slope=1.6*(hash1(id+9.1)-.5);
    float across=abs((in_.x-.5)*size.x+slope*(in_.y-.5)*size.y+(hash1(id)-.5)*2.4+.9*(wear.r-.5)+.35*(grit.r-.5));
    float crack=step(.52,key)*(1.-smoothstep(.006,.034+foot,across))*(1.-smoothstep(25.,60.,dist));
    float tone=.74+.50*hash1(id+1.3)+.44*(wear.r-.5)+.30*(grit.r-.5)+.70*(broad.r-.5);
    // The arris of each slab is rubbed pale, then drops into dirt.
    tone*=1.+.20*smoothstep(.22,.07,edge)*(1.-joint);
    float open_=max(joint,.8*crack);
    tone*=1.-.80*open_;
    float puddle=smoothstep(.55,.70,.62*broad.a+.38*wear.r);
    return vec4(tone,open_,puddle,knock);
}
// The last digit of this sum decides the dice below. The browser's compiler
// rounds it another way than native's and gave walls other stains, so there
// the order is spelled out: the one native's takes by itself.
float dice(vec2 p,vec2 k) {
#ifdef WEB
    return fma(p.y,k.y,p.x*k.x);
#else
    return dot(p,k);
#endif
}
float hash1(vec2 p) { return fract(sin(dice(p,vec2(12.99,78.23)))*437.585); }
// Concrete cast against boards, lift on lift, then left out for a hundred
// years. Returns tone; writes how it stands proud and how much rust is on it.
float shuttered(vec2 at,float foot,float dist,vec4 broad,vec4 wear,vec4 grit,out float high,out float rust,out float salt) {
    float near_=1.-smoothstep(12.,40.,dist),mid=1.-smoothstep(45.,130.,dist);
    // Lifts of 2.4 m, poured on different days. No joint is quite level.
    float y=at.y+.05*(wear.r-.5)+.035*(broad.a-.5);
    float lift=floor(y/2.4),up_=fract(y/2.4)*2.4;
    float day=hash1(vec2(lift,3.1));
    float line=min(up_,2.4-up_);
    float seam=1.-smoothstep(.006+.030*smoothstep(.45,.7,grit.r),.020+.05*smoothstep(.45,.7,grit.r)+foot,line);
    // Boards, a hand and a half wide, each with its own grain and its own age.
    float board=at.x/.24+.37*lift,plank=floor(board),in_=fract(board);
    float each=hash1(vec2(plank,lift));
    float gap=1.-smoothstep(.02,.09+foot*4.,min(in_,1.-in_));
    float lod=1.-smoothstep(.05,.13,foot);
    vec2 along=vec2(1.31,.047);
    vec4 grain=textureGrad(mineral,at*along+each,dFdx(at)*along,dFdy(at)*along);
    float tone=1.+.11*(day-.5)+((.070*(each-.5)-.045*gap)*lod+.11*(grain.r-.5)*(.35+.65*lod))*(1.-.75*indoors)+.20*(grit.a-.5)*mid;
    // Under a lift the stone is mean and full of holes; over it a lip.
    float mean_=smoothstep(.62,.78,wear.a*.5+grit.a*.5+.12*smoothstep(.5,0.,up_))*mid;
    tone*=1.-.30*mean_-.40*seam*mid;
    // The boards were tied through, and the ties are rusting.
    vec2 cell=vec2(at.x/2.4,(at.y-1.2)/2.4);
    vec2 off=(fract(cell)-.5)*2.4;
    float key=hash1(floor(cell)+7.);
    float hole=(1.-smoothstep(.028,.045+foot,length(off)))*near_;
    float weep=step(.55,key)*step(off.y,0.)*smoothstep(.16+.10*grain.a,.0,abs(off.x+.06*(grain.r-.5)))*smoothstep(-1.15,-.05,off.y+.5*(grain.a-.5));
    rust=.8*weep*mid*(1.-.5*indoors);
    // Salt sweats out of the joints and runs down.
    vec4 veil=texture(mineral,vec2(at.x*.33+.2*day,at.y*.021+.3*day));
    salt=smoothstep(.55,.80,veil.r)*smoothstep(2.4,.2,2.4-up_)*mid*step(.35,day);
    tone*=1.-.7*hole;
    high=-.010*seam-.0020*gap*lod+.0016*(grain.r-.5)*lod+.004*(grit.a-.5)-.012*mean_-.02*hole;
    return tone;
}
// Rain and pitch that has not dried: how much of it lies here.
float film=0.;
// 61 basalt in courses, 62 basalt and clinker as they lie, 63 burnt timber.
void upland(inout vec3 n,inout vec3 base,inout vec3 shine,inout float power,inout vec3 bounce,float dist,float living) {
    vec3 g=normalize(N);
    bool flat_=g.y>.72;
    vec2 T=normalize(vec2(-g.z,g.x)+vec2(1e-6));
    vec2 at=flat_?P.xz:vec2(dot(P.xz-seat.xz,T)+7.*floor(8.*T.x+.5)+40.*hash1(floor(seat.xz)*.1),P.y);
    vec4 broad=texture(mineral,at*vec2(.021,.013)+.07);
    vec4 grit=texture(mineral,at*.31);
    float tone=.42+.45*broad.r+.32*grit.r;
    bounce=mix(vec3(.054,.034,.027),vec3(.05,.055,.05),garden);
    shine=vec3(.018); power=12.; glare=.12;
#if !ROOMS
    float foot=max(fwidth(at.x),fwidth(at.y)),high=0.;
    vec4 wear=texture(mineral,at*.097+.04*broad.ra);
    vec4 sand=texture(mineral,at*1.37);
    float near_=1.-smoothstep(12.,42.,dist);
    if (IS(BASALT)) {
        // Long blocks in courses of two hands, no two cut to one length, each
        // with a drafted margin and a face left rough from the pick.
        vec2 size=flat_?vec2(2.7,1.7):vec2(2.5,1.05);
        float row=floor(at.y/size.y);
        vec2 cell=vec2(at.x/(size.x*(.82+.36*hash1(vec2(row,2.3))))+.5*mod(row,2.)+.4*hash1(vec2(row,9.1)),at.y/size.y);
        vec2 e=(.5-abs(fract(cell)-.5))*size;
        float key=hash1(floor(cell)+3.1);
        float side_=min(e.x,e.y)-.016*(grit.r-.4)-.05*smoothstep(.62,.76,.6*wear.a+.4*sand.r);
        float far_=1.-smoothstep(34.,120.,dist);
        float joint=(1.-smoothstep(.004,.022+foot,side_))*far_;
        float face=smoothstep(.035,.10,side_);
        tone*=mix(1.,.80+.40*key,.45+.55*far_)*(1.-.78*joint)*(1.+near_*.5*(sand.r-.5)*face);
        // The margin is dressed smooth, and paler for it.
        tone*=1.+.22*(1.-face)*(1.-joint)*near_;
        high=-.018*joint+.014*face*(.4+.6*sand.r)+.004*grit.r;
        float a_=arris(),rub=smoothstep(.10,.0,a_-.04*grit.r)*(1.-smoothstep(30.,80.,dist));
        tone*=1.+.38*rub;
        // Soot under every ledge, and rain through it.
        if (!flat_) tone*=1.-.40*smoothstep(.46,.68,texture(mineral,vec2(at.x*.19,at.y*.011)).r);
        else base=mix(base,vec3(.118,.098,.092),.45*smoothstep(.45,.72,.6*wear.a+.4*broad.a));
        base=mix(base,base*vec3(1.30,.86,.70),.5*smoothstep(.56,.76,.6*wear.b+.4*broad.a));
        shine=vec3(.030); power=16.+30.*key*face;
    } else if (IS(CRAGS)) {
        // One set of beds runs through every outcrop, dipping a little, and
        // one set of joints down through the beds; so the pieces are a hill.
        bool red=albedo.r>2.2*albedo.b;
        vec2 wall=g.y>.75?P.xz:vec2(.76*P.x+.64*P.z,P.y+.05*P.x-.04*P.z);
        vec4 beds=texture(mineral,wall*vec2(.011,.037));
        vec4 joints=texture(mineral,wall*(red?vec2(.031,.013):vec2(.047,.021))+.023*beds.ar);
        vec4 wash=texture(mineral,wall*vec2(.097,.011)+.031*joints.rr);
        float fracture=smoothstep(.020,.13,joints.g+.05*(beds.r-.48));
        float strata=smoothstep(.040,.17,beds.g+.07*(wash.r-.46));
        float drip=smoothstep(.34,.74,.41*wash.a+.34*wash.r+.25*joints.a);
        float flat2=smoothstep(.45,.85,n.y);
        base*=mix(vec3(.62,.62,.66),vec3(1.35,1.12,1.0),drip);
        tone=(.50+.50*fracture)*(.60+.40*strata)*(.60+.55*beds.b)*(.55+.75*grit.r)*(1.+near_*.6*(sand.r-.5));
        if (red) tone*=.72+.5*smoothstep(.2,.8,fract(P.y*.61+.03*P.x-.02*P.z+.8*(broad.a-.5)));
        // Ash and grit lodge on whatever lies flat.
        base=mix(base,vec3(.118,.092,.082)*(.6+.6*sand.r),.75*flat2*smoothstep(.42,.62,.5*wear.a+.5*grit.a+.15*flat2));
        high=.28*fracture+.20*strata+.10*wash.r+.03*grit.r+.012*sand.r;
        shine=vec3(.022); power=12.; bounce*=2.2;
        if (living>0.) {
            float moss=living*smoothstep(.40,.72,.35*g.y+.45*broad.a+.35*grit.r);
            base=mix(base,vec3(.077,.118,.026)*(.5+grit.r),moss*.85);
        }
    } else {
        // Burnt through: checked into scales across the grain, silver-black,
        // ash in the checks. Boards run the long way of the piece.
        vec3 s_=span; bool up_=s_.y>=max(s_.x,s_.z);
        vec2 q=span.x>0.?(up_?vec2(local.x+local.z,local.y):s_.x>=s_.z?vec2(local.y+local.z,local.x):vec2(local.x+local.y,local.z)):at;
        vec4 grain_=texture(mineral,q*vec2(1.9,.13));
        // Baulks that were never burnt: a hand and a half wide, four metres long.
        bool pine=albedo.r>.12;
        if (pine) {
            float row=floor(q.x/.34),run=q.y/4.1+hash1(vec2(row,5.7)),key=hash1(vec2(row,floor(run)));
            vec2 e=vec2(.5-abs(fract(q.x/.34)-.5),.5-abs(fract(run)-.5))*vec2(.34,4.1);
            float wide=fwidth(q.x)+.004,gap=(1.-smoothstep(.006,.014+wide,min(e.x,e.y)))*smoothstep(70.,20.,dist);
            float worn_=smoothstep(.44,.64,.5*wear.a+.5*grit.r);
            tone=(.62+.55*key)*(.55+.85*grain_.r)*(1.-.85*gap);
            base=mix(base,base*vec3(.62,.60,.62),smoothstep(.42,.62,.6*wear.r+.4*grit.a)*.8);
            base=mix(base,vec3(.30,.215,.145),.35*worn_);
            float nail=1.-smoothstep(.012,.022+wide,length(vec2(e.x-.07,mod(q.y,1.4)-.7)));
            tone*=1.-.7*nail*smoothstep(18.,8.,dist);
            high=-.014*gap+.004*grain_.r; shine=vec3(.035); power=22.;
            bounce=mix(vec3(.052,.034,.026),vec3(.05),garden);
        } else {
        float row=floor(q.x/.11);
        float check=abs(fract(q.y/.17+hash1(vec2(row,1.1)))-.5);
        float split=smoothstep(.44,.49,check+.10*(grain_.r-.5))*smoothstep(26.,9.,dist);
        float line=smoothstep(.36,.47,abs(fract(q.x/.11)-.5))*smoothstep(30.,12.,dist);
        tone=(.45+.9*grain_.r)*(1.-.72*max(split,line));
        float ash=smoothstep(.58,.76,.5*grit.a+.5*grain_.a);
        base=mix(base,vec3(.19,.165,.15),.35*ash);
        high=-.012*max(split,line)+.006*grain_.r;
        shine=vec3(.050); power=26.;
        }
    }
    if (living>0. && IS(BASALT)) {
        float moss=living*smoothstep(.46,.74,.5*broad.a+.35*grit.r+(flat_?.12:0.));
        base=mix(base,vec3(.077,.118,.026)*(.5+grit.r),moss*.75);
    }
    n=relief(n,high*(1.-smoothstep(24.,70.,dist)));
#endif
    base*=tone;
}
// 56 concrete, 57 flags, 58 plate, 59 iron, 60 bedded salt.
void works(inout vec3 n,inout vec3 base,inout vec3 shine,inout float power,inout vec3 bounce,float dist,float living) {
    vec3 g=normalize(N);
    float high=0.,soak=0.;
    bool flat_=g.y>.72;
    indoors=hall(P);
    float pool_=forebay(P);
    // The west bank never sees the low sun and has the wet main along it. The
    // back of that wall, which the crest looks at, is dry.
    float back_=pool_*smoothstep(-.2,-.5,g.x)*step(P.x,143.);
    float west=pool_*smoothstep(160.,143.,P.x)*(1.-back_);
    // A soffit is laid out on plan; mapped like a wall it drew out into planks.
    bool small_=false;
    bool soffit=g.y<-.72 && (indoors>0. || forebay(P)>0.);
    if (IS(LIME) || IS(SALTBED)) {
        // A face is laid out from its own middle, so the grain neither swims
        // on a wall far from the origin nor smears round a rubbed corner.
        vec2 T=normalize(vec2(-g.z,g.x)+vec2(1e-6));
        vec3 edge=.5*span-abs(local);
        vec2 at=flat_ || soffit?P.xz:vec2((span.x>0.?(edge.x<edge.z?local.z:local.x):dot(P.xz-seat.xz,T)+7.*floor(8.*T.x+.5))+40.*hash1(floor(seat.xz)*.1),P.y);
        if (mesh==DRUM && !flat_) {
            // Round a drum, by the arc, and with no tear where it closes.
            float turn=atan(local.z,local.x)*.15915494,back=fract(turn);
            at.x=(fwidth(turn)<=fwidth(back)+1e-5?turn:back)*6.2831853*radius;
        }
        float foot=max(fwidth(at.x),fwidth(at.y));
        vec4 broad=texture(mineral,at*vec2(.023,.0137)+.19);
        vec4 grit=texture(mineral,at*.27);
        vec4 wear=texture(mineral,at*.083+.031*broad.ra);
        float near_=1.-smoothstep(14.,46.,dist);
        float tone=.50+.40*broad.r+.40*wear.r+.20*grit.r;
        float rust=0.,salt=0.,broke=0.;
        if (IS(LIME)) {
            if (flat_) {
                // A trowelled top, crazed and dusty.
                float some=smoothstep(.50,.66,broad.a*.6+wear.a*.4);
                float craze=some*(1.-smoothstep(.002,.016+.4*foot,wear.g+.02*(grit.r-.5)))*(1.-smoothstep(20.,55.,dist));
                vec4 sand=texture(mineral,at*1.31);
                // The high crossing is cast concrete with traffic on it.
                bool brushed=P.y>50. && P.z<-690. && span.x>0.;
                float pock=brushed?0.:smoothstep(.63,.72,.65*sand.a+.35*grit.r)*near_;
                if (brushed) {
                    vec3 hw=.5*span; float x=abs(local.x),z=local.z,near1=1.-smoothstep(25.,70.,dist);
                    if (span.z>2.) {
                        // Bays seven metres long, two to the width, each its own pour.
                        float n_=max(1.,floor(span.z/7.+.5)),pitch=span.z/n_,t=(z+hw.z)/pitch,bay=floor(t);
                        vec2 e=vec2(hw.x>4.?2.6*x:99.,min(fract(t),1.-fract(t))*pitch);
                        if (bay<.5 && fract(t)<.5) e.y=99.; if (bay>n_-1.5 && fract(t)>.5) e.y=99.;
                        float gap=min(e.x,e.y)+(.022*(grit.r-.5)+.026*(sand.a-.5))*near1,key=hash1(vec2(bay+floor(seat.z*.3),local.x>0.?3.:8.));
                        float knock=.05+.44*smoothstep(.50,.70,.55*grit.r+.45*sand.a)*step(.35,hash1(floor(vec2(local.x*1.7,local.z*1.7))));
                        float open_=1.-smoothstep(.014,.030+.7*foot,gap),chip=(1.-smoothstep(knock-.03,knock+foot,gap))*(1.-open_);
                        tone*=.84+.30*key;
                        // Tamped across from board to board; the marks have worn off
                        // where the wheels ran.
                        float ruts=smoothstep(.62,.30,abs(x-1.75-.05*sin(z*.9))+.12*(wear.r-.5));
                        float board=abs(fract(z/.31)-.5)*.31,mark=(1.-smoothstep(.004,.014+foot,board))*smoothstep(.40,.56,wear.a*.6+broad.r*.4)*near1*(1.-ruts);
                        tone*=1.-.20*mark;
                        base=mix(base,base*vec3(.58,.56,.56),.72*ruts*(.55+.45*wear.r));
                        // Rain has gone to the gutters and carried what it found.
                        float out_=smoothstep(.10,.95,x/max(1.,hw.x-1.4)),lead=.05*x;
                        float run_=textureLod(mineral,vec2(local.x*.021+.37*key,(z+lead)*.23),log2(max(1.,foot*260.))).r;
                        float damp=smoothstep(.50,.62,run_+.14*(out_-.6))*out_;
                        base=mix(base,base*vec3(.40,.385,.40),.85*damp); soak=max(soak,.55*damp);
                        // Under each post of the rail its rust.
                        float posts=1.+floor(span.z*N.y/3.87),at_=(z+hw.z)/span.z*posts;
                        float from_=abs(fract(at_+.5)-.5)*span.z/posts,edge_=hw.x-1.4-x;
                        float bleed=smoothstep(.62,.05,from_+.22*(grit.r-.5))*smoothstep(1.9,-.1,edge_+1.1*(run_-.5));
                        base=mix(base,vec3(.155,.058,.025)*(.6+.8*grit.r),.80*bleed);
                        // Cut out and filled again, here and there, in a darker mix.
                        vec2 cut=vec2(abs(x-mix(2.2,hw.x-3.1,fract(key*7.3))),abs((fract(t)-.35-.3*fract(key*3.7))*pitch));
                        vec2 size_=vec2(.7+.9*fract(key*5.1),.6+.8*fract(key*11.3));
                        float in_=min(size_.x-cut.x,size_.y-cut.y)-.03*(grit.r-.5);
                        float patch_=step(.52,key)*smoothstep(-foot,foot,in_);
                        base=mix(base,vec3(dot(base,vec3(.34)))*vec3(.60,.585,.60)*(.8+.4*sand.r),patch_);
                        base*=1.-.6*step(.52,key)*(1.-smoothstep(.012,.022+foot,abs(in_)))*near1;
                        // Broken arrises show the stone in the mix.
                        base=mix(base,mix(vec3(.24,.205,.175),vec3(.075,.062,.055),smoothstep(.42,.60,sand.a))*(.6+.8*grit.r),.70*chip);
                        base*=1.-.93*open_; soak*=1.-open_;
                        high-=.05*open_+.022*chip+.004*mark;
                        raked=.24;
                        // The bias that keeps so flat a light clean loses the rail;
                        // its shadow is worked out instead.
                        vec2 l_=vec2(local.x,local.z*N.y),d_=P.xz-seat.xz;
                        float m_=dot(l_,l_);
                        if (m_>.02) {
                            float c_=dot(d_,l_)/m_,s_=(d_.x*l_.y-d_.y*l_.x)/m_;
                            float across=dot(solar[2].xz,vec2(c_,-s_)),along_=dot(solar[2].xz,vec2(s_,c_));
                            float u=(hw.x-.04-sign(across)*local.x)/max(.05,abs(across));
                            float h_=u*dot(solar[2],N)/N.y,soft=.012+.010*u;
                            float bar=max(smoothstep(.06+soft,.03,abs(h_-.53)),smoothstep(.06+soft,.03,abs(h_-1.04)));
                            float a_=(l_.y+along_*u+hw.z*N.y)/(span.z*N.y)*posts;
                            float post=smoothstep(.09+soft,.05,abs(fract(a_+.5)-.5)*span.z*N.y/posts)*(1.-smoothstep(1.05,1.12+soft,h_));
                            railed=1.-max(bar,post)*smoothstep(26.,8.,u);
                        }
                    } else if (span.z<.6) {
                        // The kerb: stained down from the foot of every post.
                        float run1=span.x*N.y,posts=1.+floor(run1/3.87),from_=abs(fract((local.x+hw.x)/span.x*posts+.5)-.5)*run1/posts;
                        base=mix(base,vec3(.150,.052,.022)*(.6+.8*grit.r),.85*smoothstep(.55,.06,from_+.25*(grit.r-.5)));
                    }
                }
                tone*=(1.-.35*craze)*(1.-.30*pock)*(1.+near_*.42*(sand.r-.5));
                // Dust and old water lie on it in broad stains.
                base=mix(base,base*vec3(.80,.74,.70),smoothstep(.36,.74,.45*wear.a+.55*broad.r));
                high=-.004*craze-.006*pock+.004*sand.r*near_;
                if (pool_>0. && P.y<5.) {
                    vec4 a_=laid_out();
                    tone*=mix(1.,a_.x,pool_); high-=.03*a_.y*pool_;
                    base=mix(base,base*vec3(.46,.44,.45),.8*pool_*a_.z);
                    soak=max(soak,.7*pool_*a_.z);
                }
            } else if (soffit) {
                // Cast on big sheets: a joint every 2.4 by 4.8 m, one sheet
                // darker than the next, and old damp in rings.
                vec2 sheet=at/vec2(4.8,2.4),e=(.5-abs(fract(sheet)-.5))*vec2(4.8,2.4);
                float line=1.-smoothstep(.012,.035+foot,min(e.x,e.y));
                tone*=(.86+.28*hash1(floor(sheet)))*(1.-.5*line*(1.-smoothstep(30.,90.,dist)))*(1.-.35*smoothstep(.5,.7,.6*broad.a+.4*wear.a));
                high=-.01*line;
            } else tone*=shuttered(at,foot,dist,broad,wear,grit,high,rust,salt);
            // Corners take the knocks: broken back to the stones in places,
            // rubbed pale along the rest.
            float e=arris();
            float bite=.022+.20*smoothstep(.54,.76,.62*wear.a+.38*grit.r);
            broke=smoothstep(.012+foot,-.012-foot,e-bite)*(1.-smoothstep(30.,75.,dist))*(1.-smoothstep(.022,.055,foot));
            float rub=smoothstep(.16,.0,e-.05*grit.r)*(1.-smoothstep(40.,110.,dist));
            tone*=1.+.16*rub;
            if (broke>.01) tone=mix(tone,.62+.75*textureLod(mineral,at*1.7,log2(max(1.,foot*870.))).r,.8*broke);
            high-=.028*broke;
            base=mix(base,base*vec3(1.03,.92,.84),smoothstep(.46,.72,.6*wear.b+.4*broad.a)*.7);
            base=mix(base,vec3(.150,.052,.022)*(.5+.9*grit.r),rust*.75);
            base=mix(base,vec3(.42,.35,.285),salt*.30);
        } else {
            // Beds of salt and mud, dipping a little, each worn back in turn.
            float bed=P.y+.013*P.x-.021*P.z+.9*(broad.a-.5);
            float layer=fract(bed*.62);
            float soft=smoothstep(0.,.16,layer)*(1.-smoothstep(.72,1.,layer));
            if (P.z<-590. && P.x>95.) {
                // The spring stairs. Lime laid down by dripping water: flutes
                // and curtains, cream where it is young, ochre where iron came
                // with it, black and green where it is always wet.
                float to=P.x+.6*P.z,fan=smoothstep(103.,113.,P.x)*smoothstep(300.,270.,P.x);
                vec4 flute=texture(mineral,vec2(to*.31,P.y*.021)),drop=texture(mineral,vec2(to*.97,P.y*.063));
                vec4 stain=texture(mineral,vec2(to*.057,P.y*.031+.3));
                if (!flat_) {
                    float rib=.6*flute.r+.4*drop.r;
                    tone=mix(tone*(.70+.38*soft),.55+.95*rib,fan);
                    base=mix(base,base*vec3(.84,.60,.40),fan*.75*smoothstep(.50,.66,stain.r*.55+.45*flute.a));
                    base=mix(base,mix(vec3(.060,.020,.015),vec3(.055,.095,.028),living)*(.5+rib),fan*.82*smoothstep(.52,.66,.35*stain.a+.65*flute.r));
                    base*=1.+.55*living*fan;
                    high=.16*fan*rib+.05*soft*(1.-fan);
                } else tone*=.72+.42*drop.r;
                soft=1.; if (!flat_) { tone/=1.08; high-=.05; }
            }
            if (!flat_) { tone*=.70+.38*soft; high=.05*soft; }
        }
        base*=tone;
        // A housing was put in after the flood: no mark on it.
        bool late=span.x>0. && max(span.x,max(span.y,span.z))<5.6 && (indoors>0. || forebay(P)>0.);
        small_=late;
        if (!flat_ && !soffit && !late) {
            // The waterline: a crust of salt as thick as a hand, broken along
            // both edges, that turns every corner at one height. It has run
            // from its lower edge; under it the stone is stained for good.
            float level=flood_mark(P);
            bool near=abs(P.y-level+1.8)<2.8;
            float fine=log2(max(1.,foot*512.*.31));
            vec4 crust=near?textureLod(mineral,vec2(at.x*.19,P.y*.31),fine):vec4(.5);
            // Rain finds its own way down: a run wanders with the face, some
            // of the wall gets most of it and some none, and what one lift
            // sheds has dried a lift or two further on.
            float wander=at.x+1.5*(broad.r-.5)+.34*(wear.r-.5);
            float streak=textureLod(mineral,vec2(wander*.043+.3,P.y*.0067),max(0.,fine-2.85)).r;
            float shed=smoothstep(.33,.56,.55*broad.a+.45*wear.a+.16*(streak-.5));
            float d=(P.y-level)*mix(1.,.42,pool_)+.16*(broad.a-.5)+.24*(crust.r-.5)+.07*(grit.r-.5);
            float below=smoothstep(.10,-.10,d);
            base=mix(base,base*mix(vec3(.46,.375,.355),vec3(.70,.67,.65),pool_),below*(.82+.18*streak));
            if (abs(d+1.8)<2.4 && (level<20. || P.y>22.)) {
                // Older, lower stands of the same water, hardly there.
                float low=max(1.-abs(d+2.1)*6.,1.-abs(d+3.7)*8.);
                float runs=smoothstep(.50,.66,textureLod(mineral,vec2(at.x*.37,P.y*.017),max(0.,log2(max(1.,foot*512.*.37))-1.)).r);
                float ring=smoothstep(.20,.12,d)*smoothstep(-.26-mix(1.3,.30,pool_)*runs,-.20,d);
                ring*=.62+.38*smoothstep(.36,.52,crust.a*.5+grit.a*.5)*step(-.2,d)+.0;
                ring*=mix(1.,.42,smoothstep(-.2,-.5,d));
                ring=max(ring,.22*max(0.,low)*smoothstep(.35,.6,broad.r+.2*grit.r));
                base=mix(base,mix(vec3(.66,.565,.47),vec3(.86,.80,.72),pool_)*(.62+.55*grit.r),ring*(IS(LIME)?mix(.86,.97,pool_):.6));
                high+=.03*ring*grit.r;
            }
            // Rain off the coping keeps to a few dark tongues.
            float run_=textureLod(mineral,vec2(wander*.21,P.y*.0121+.4),max(0.,fine-.56)).r;
            base*=1.-(.05+.95*shed)*(.44*smoothstep(.50,.72,streak)+.36*smoothstep(.50,.70,run_))*(1.-below)*(1.-.6*broke)*(1.-.8*max(indoors,back_));
            // Damp at the foot.
            base*=1.-.42*smoothstep(1.5,.0,P.y-.8*broad.a);
        } else if (living>0. && flat_) {
            float moss=living*smoothstep(.42,.7,.6*broad.a+.4*grit.r);
            base=mix(base,vec3(.077,.118,.026)*(.5+grit.r),moss*.8);
        }
        if (living>0. && !flat_ && !soffit) {
            float moss=living*smoothstep(.52,.8,.5*broad.a+.3*grit.r+.3*smoothstep(6.,0.,P.y));
            base=mix(base,vec3(.077,.118,.026)*(.5+grit.r),moss*.7);
        }
        if (pool_>0. && IS(LIME)) {
            // Two banks: this one pale and dry, that one black with water. It
            // comes down from the main in sheets and the stone shines in them.
            float run2=textureLod(mineral,vec2(at.x*.093+.6,P.y*.0061),max(0.,log2(max(1e-4,foot*47.6)))).r;
            float sheet=smoothstep(.34,.58,run2+.25*(grit.r-.5))*(flat_?.3:1.);
            float dry=(1.-west)*pool_*(1.-living);
            base*=mix(vec3(1.),vec3(1.24,1.13,1.00),dry);
            base*=mix(vec3(1.),mix(vec3(.60,.63,.66),vec3(.27,.30,.33),sheet),west*(1.-living));
            soak=west*sheet*(1.-living);
        }
        // Dry under a roof, it has kept the colour it was cast.
        if (indoors>.5) base*=soffit?mix(vec3(1.34,1.20,1.04),vec3(.94,.94,1.20),living):vec3(1.34,1.20,1.04);
        shine=vec3(.016)+.040*soak; power=9.+70.*soak;
        // The pale ground throws light back up a wall that faces away.
        bounce=mix(vec3(.092,.069,.060),vec3(.10,.115,.12),garden)*(.55+.45*exp(-.045*max(0.,P.y)))*(flat_?.40:1.);
        // Round the pool the blood lights the foot of the walls.
        if (!flat_) bounce+=mix(vec3(.060,.010,.006),vec3(.01,.03,.03),garden)*exp(-.14*max(0.,P.y))*smoothstep(-575.,-605.,P.z)*(1.-.75*pool_);
        bounce=mix(bounce,bounce*vec3(.72,.86,.98),pool_*(1.-garden));
        // A housing stands on open grating, lit from under as well as above.
        if (small_) bounce*=1.+1.2*indoors;
    } else if (IS(FLAG)) {
        // Broad dry flags across the way, half a bond to each course.
        vec2 at=g.y>.6?local.xz:vec2(local.x+local.z,P.y);
        vec2 size=vec2(2.9,1.9);
#if !ROOMS
        // The yard round the bell is setts, three to a stride.
        bool yard=P.y<36.4 && P.y>35.6 && P.z>-120.;
        if (yard) { at=P.zx; size=vec2(.62,.40); }
#endif
        vec2 cell=at/size;
        cell.x+=.5*mod(floor(cell.y),2.);
        vec2 e=(.5-abs(fract(cell)-.5))*size;
        float foot=max(fwidth(at.x),fwidth(at.y));
        vec4 grit=texture(mineral,P.xz*.21+P.y*.07);
        vec4 broad=texture(mineral,P.xz*.017);
        vec4 sand=texture(mineral,P.xz*1.27+P.y*.3);
        // Laid by hand: no edge is straight, and every corner has been knocked.
        float knock=smoothstep(.60,.74,.6*grit.a+.4*sand.r);
        float side_=min(e.x,e.y)-.030*(grit.r-.35)-.075*knock-.10*smoothstep(.34,.0,e.x+e.y)*grit.a;
        float joint=1.-smoothstep(.004,.030+foot,side_);
        joint*=1.-smoothstep(26.,90.,dist);
#if !ROOMS
        if (yard) { side_=min(e.x,e.y)-.020*(grit.r-.35)-.05*smoothstep(.3,.0,e.x+e.y); joint=(1.-smoothstep(.004,.034+foot,side_))*(1.-smoothstep(9.,34.,dist)); }
#endif
        float stone=fract(sin(dice(floor(cell),vec2(41.7,17.3)))*913.1);
        vec4 wear=texture(mineral,P.xz*.067+P.y*.03+.05*broad.ra);
        float near_=1.-smoothstep(14.,46.,dist);
        float pit=smoothstep(.58,.74,.5*wear.a+.5*grit.a);
        base*=(.72+.36*stone)*(.52+.34*broad.r+.42*wear.r+.24*grit.r)*(1.-.62*joint)*(1.-.22*pit)*(1.+near_*.44*(sand.r-.5));
        base=mix(base,base*vec3(1.06,.84,.72),smoothstep(.46,.72,wear.b)*.6);
#if !ROOMS
        // It stands in the joints, and in the stones that have sunk.
        if (highroad(P)>0. && g.y>.6) film=max(.9*(1.-smoothstep(.012,.075+foot,side_))*smoothstep(.40,.58,.5*wear.r+.5*broad.a)*(1.-smoothstep(16.,50.,dist)),
            .85*smoothstep(.52,.60,.45*broad.a+.35*wear.b+.20*grit.a+.10*(stone-.5)));
#endif
        // Trodden pale along the middle of a stone, dirt kept by its edges.
        base*=.84+.22*smoothstep(.0,.42,min(e.x,e.y)+.25*(wear.r-.5));
        high=-.016*joint+.003*grit.r-.007*pit*near_+.004*sand.r*near_;
        // Salt has blown into the joints and along the lee of a stone.
        float blown=smoothstep(.52,.70,.6*broad.a+.4*wear.r)*smoothstep(.30,.0,min(e.x,e.y)-.22*grit.r);
        base=mix(base,vec3(.30,.255,.215)*(.6+.6*grit.r),.55*blown);
        if (living>0.) {
            float moss=living*smoothstep(.45,.72,.55*broad.a+.35*grit.r+.4*joint);
            base=mix(base,vec3(.077,.118,.026)*(.5+grit.r),moss*.8);
        }
        shine=vec3(.013); power=9.;
        bounce=mix(vec3(.030,.018,.013),vec3(.03),garden);
    } else if (IS(PLATING)) {
        // Rolled deck plate, worn to a dull brown, one seam to a frame.
        vec2 at=g.y>.6?local.xz:P.xy;
        vec2 size=vec2(3.1,5.2);
        vec2 e=(.5-abs(fract(at/size+vec2(.5,0.))-.5))*size;
        float foot=max(fwidth(at.x),fwidth(at.y));
        vec4 wear=texture(mineral,P.xz*vec2(.071,.043));
        vec4 grit=texture(mineral,P.xz*.37);
        float seam=1.-smoothstep(.02,.044+foot,min(e.x,e.y));
        seam*=1.-smoothstep(30.,110.,dist);
        vec4 scuff=texture(mineral,P.xz*vec2(.83,.19)+.06*wear.ra);
        // Bolted down in pairs where the sheets meet.
        float bolt=length(vec2(e.x-.20,e.y-.34)),head=(1.-smoothstep(.050,.062+foot,bolt))*(1.-smoothstep(16.,40.,dist));
        float ring_=(1.-smoothstep(.07,.13+foot,bolt))*(1.-head)*(1.-smoothstep(16.,40.,dist));
        base*=.70*(.44+.50*wear.r+.30*grit.r+.34*scuff.r)*(1.-.68*seam)*(1.-.45*ring_)*(1.+.7*head);
        // Rust creeps out from the seams, and collects in the hollows.
        float rust=smoothstep(.45,.70,.5*wear.a+.3*grit.a+.35*(1.-smoothstep(.0,.55,min(e.x,e.y))));
        base=mix(base,base*vec3(1.05,.72,.55),rust*.7);
        base=mix(base,base*vec3(1.06,.95,.88),smoothstep(.45,.72,wear.a));
        high=-.012*seam+.0024*grit.r+.012*head;
        shine=vec3(.030); power=11.+7.*wear.r;
        bounce=mix(vec3(.024,.014,.010),vec3(.03),garden);
        float tray_=basin(P)*(1.-garden)*step(.6,g.y);
        if (tray_>0.) {
            // Under the falls the plate is scrubbed grey, and stands wet.
            float film=smoothstep(.40,.60,.6*wear.b+.4*scuff.a);
            base=mix(base,(dot(base,vec3(.4))+.012)*vec3(1.72,1.76,1.84)*mix(1.25,.72,film),tray_);
            shine=mix(shine,mix(vec3(.05),vec3(.16),film),tray_); power=mix(power,mix(24.,90.,film),tray_);
        }
        if (max(indoors,pool_)>.5 && g.y<=.6) { base=vec3(.020,.020,.022)*(.6+.8*wear.r)*(1.-.5*seam); shine=vec3(.055); power=90.; polish=indoors>.5?.5:0.; bounce=vec3(.010,.012,.016); }
        if (max(indoors,pool_)>.5 && g.y>.6) {
#if ROOMS
            // In the pump hall the decks are open grating: flat bars on edge,
            // a round bar across them, in frames a man can lift. Look down and
            // the bars have sides, and there is a beam and the dark below.
            vec2 dp=dFdx(P.xz)+dFdy(P.xz)*.37,dl=dFdx(local.xz)+dFdy(local.xz)*.37;
            vec2 turn=vec2(dot(dl,dp),dl.y*dp.x-dl.x*dp.y); turn/=max(1e-6,length(turn));
            vec3 to=eye-P;
            vec2 away=-to.xz/max(.12,to.y);
            away=vec2(turn.x*away.x-turn.y*away.y,turn.y*away.x+turn.x*away.y);
            const vec2 pitch=vec2(.115,.46),thick=vec2(.024,.030);
            const float deep=.075;
            vec2 u=fract(local.xz/pitch)*pitch;
            vec2 gap=mix(u-thick,pitch-u,step(0.,away));
            vec2 reach=gap/max(abs(away),vec2(1e-4));
            float hit=min(reach.x,reach.y*1.6);
            // Finer than a pixel it goes to its own mean.
            vec2 blur=vec2(max(abs(dFdx(local.x)),abs(dFdy(local.x))),max(abs(dFdx(local.z)),abs(dFdy(local.z))));
            vec2 wide_=max(blur/pitch,vec2(1e-3)),bar=thick/pitch;
            float fine=1.-smoothstep(.16,.42,max(wide_.x,wide_.y));
            // How much of the pixel each set of bars covers, exactly.
            vec2 lo=local.xz/pitch-.5*wide_,hi=lo+wide_;
            vec2 over=(floor(hi)*bar+min(fract(hi),bar)-floor(lo)*bar-min(fract(lo),bar))/wide_;
            float top=1.-(1.-over.x)*(1.-over.y);
            float side=(1.-top)*step(hit,deep);
            float mtop=thick.x/pitch.x+thick.y/pitch.y,mside=min(1.-mtop,deep*(abs(away.x)/pitch.x+.6*abs(away.y)/pitch.y));
            side=mix(mside,side,fine);
            float dim=mix(.45,1.-.8*hit/deep,fine);
            // Frames, a metre and a bit by three, lying on their own angle.
            vec2 frame=vec2(1.15,3.22),f=(.5-abs(fract(local.xz/frame)-.5))*frame;
            float rim_=1.-smoothstep(.045,.055+foot,min(f.x,f.y)),slit=1.-smoothstep(.006,.012+foot,min(f.x,f.y));
            top=mix(top,1.,rim_)*(1.-slit); side*=1.-rim_;
            // Trodden bright down the middle, black where nobody walks.
            float worn_=smoothstep(.35,.75,.55*wear.r+.45*grit.r+.18*(1.-smoothstep(.8,3.2,abs(span.z>span.x?local.x:local.z))));
            vec3 metal=mix(vec3(.020,.021,.024),vec3(.115,.108,.104),worn_);
            metal=mix(metal,vec3(.085,.031,.013),.7*smoothstep(.60,.78,.6*wear.a+.4*grit.a));
            vec2 lower=P.xz-to.xz/max(.12,to.y)*.85;
            float beam=smoothstep(.17,.13,abs(fract(lower.y/2.6)-.5)*2.6)+smoothstep(.12,.08,abs(fract(lower.x/3.4)-.5)*3.4);
            vec3 below=vec3(.0022,.0026,.0034)+vec3(.012,.0115,.012)*min(1.,beam)*fine;
            high=0.;
            base=metal*top+metal*.55*dim*side+below*max(0.,1.-top-side);
            shine=mix(vec3(.004),vec3(.21,.205,.20),top)+.03*side;
            power=mix(34.,120.,worn_);
            bounce=vec3(.004,.005,.007);
            polish=indoors>.5?1.5*top+.25*side:0.;
#else
            base=vec3(.030,.030,.032)*(.6+.8*wear.r); shine=vec3(.06); power=40.; bounce=vec3(.004,.005,.007); high=0.;
#endif
        }
    } else {
        // Dull brown iron. Nothing on it is bright but a worn edge.
        vec2 at=abs(g.y)>.7?P.xz:abs(g.x)>abs(g.z)?P.zy:P.xy;
        vec4 scale=texture(mineral,at*vec2(.21,.083));
        vec4 grit=texture(mineral,at*.83);
        base*=.66+.42*scale.r+.30*grit.r;
        base=mix(base,base*vec3(1.18,.96,.84),smoothstep(.46,.72,scale.a));
        high=.0022*grit.r;
        shine=vec3(.052); power=20.+18.*scale.r;
        bounce=mix(vec3(.050,.028,.019),vec3(.06),garden);
#if !ROOMS
        if (P.z>-120.) {
            // Black iron above the basin: scaled, rust where it has flaked,
            // and its arrises worn down to the metal.
            float rust=smoothstep(.50,.72,.55*scale.a+.45*grit.a);
            base=mix(base,vec3(.058,.030,.021)*(.5+grit.r),.60*rust);
            float e=arris(),worn_=smoothstep(.032,.006,e-.012*grit.r)*smoothstep(.38,.60,.6*scale.r+.4*grit.a)*(1.-smoothstep(12.,45.,dist));
            bool black2=dot(albedo,vec3(.34))<.045;
            if (black2) base=mix(base,vec3(.0125,.0115,.0125)*(.5+scale.r),.55*(1.-rust)*(1.-garden));
            base=mix(base,vec3(.34,.285,.24),.8*worn_);
            shine=mix(vec3(black2?.045:.026),vec3(.16),worn_)*(1.-.6*rust); power=18.+30.*scale.r*(1.-rust); black_=.1;
            bounce=mix(vec3(.030,.018,.014),vec3(.05),garden);
        }
#endif
        if (pool_>0.) {
            // Black iron at the foot of the dam, and one thing of rust: the
            // leaves of the sluice, with the flood's line across them.
            if (albedo.g<.25*albedo.r) {
                float run2=textureLod(mineral,vec2(at.x*.17,P.y*.013),max(0.,log2(max(1e-4,fwidth(at.x)*87.)))).r;
                float old=smoothstep(.40,.72,.5*scale.a+.5*run2);
                base=mix(vec3(.105,.0290,.0165),vec3(.048,.0165,.0125),old)*(.6+.75*grit.r);
                float d=(P.y-27.)*.42+.24*(grit.r-.5)+.16*(scale.a-.5);
                float runs=smoothstep(.46,.62,run2);
                float ring=smoothstep(.20,.12,d)*smoothstep(-.30-.30*runs,-.20,d)*(.7+.3*smoothstep(.36,.5,grit.a));
                base=mix(base,vec3(.80,.74,.66)*(.6+.5*grit.r),ring*.93);
                shine=vec3(.030); power=14.;
            } else {
                float wet2=smoothstep(.5,.75,.5*scale.a+.5*grit.a);
                float rust=smoothstep(.56,.74,.6*scale.a+.4*grit.r);
                vec3 black=vec3(.040,.037,.037)*(.5+.8*scale.r);
                black=mix(black,vec3(.110,.036,.015)*(.5+grit.r),.75*rust);
                float e=arris();
                black=mix(black,vec3(.17,.145,.13),.6*smoothstep(.03,.008,e)*smoothstep(.4,.6,grit.a)*(1.-smoothstep(15.,40.,dist)));
                base=mix(base,black,pool_);
                shine=mix(shine,vec3(.055)*(1.-.6*rust),pool_); power=mix(power,45.+60.*wet2,pool_);
            }
            bounce=mix(bounce,vec3(.022,.018,.018),pool_);
        }
        if (indoors>.5) {
            // The pump hall keeps its iron in oil: black, slick, its arrises
            // rubbed to bare metal, and rust only where a joint lets water in.
            float bright=dot(albedo,vec3(.3,.55,.15));
            bool paint=albedo.b<.17*albedo.r && bright>.12;
            float foot=max(fwidth(at.x),fwidth(at.y)),e=arris();
            vec4 film=textureLod(mineral,at*vec2(.47,.31)+.3,max(0.,log2(max(1e-4,foot*240.))));
            float chip=smoothstep(.60,.68,.55*grit.a+.45*film.r+.22*smoothstep(.10,.0,e));
            float rubbed=smoothstep(.026+foot,.004,e-.022*(grit.r-.3))*smoothstep(.36,.60,.6*film.a+.4*scale.r+.1*grit.a)*(1.-smoothstep(.014,.05,foot));
            float drip=smoothstep(.66,.80,.5*scale.a+.5*film.a+.10*smoothstep(.5,.0,e));
            if (paint) {
                // Worn yellow: the one colour in the room, and only on what
                // stops a fall. Under a chip there is black iron.
                base=mix(vec3(.50,.225,.018)*(.62+.55*scale.r),vec3(.040,.022,.014),chip*.9);
                base*=1.-.45*smoothstep(.5,.8,film.a);
                shine=vec3(.045); power=60.; polish=.35*(1.-chip);
            } else if (bright>.20) {
                // Turned collars, bolts and straps: bare worn steel.
                base=vec3(.215,.195,.178)*(.55+.65*scale.r);
                base=mix(base,vec3(.10,.040,.018),.8*drip);
                shine=vec3(.24,.23,.215)*(1.-.7*drip); power=70.; polish=.75*(1.-drip);
            } else {
                float value=clamp(bright*5.,.25,1.1);
                base=vec3(.0215,.0212,.0235)*(.55+.75*value)*(.55+.9*film.r);
                base=mix(base,vec3(.27,.245,.225),rubbed*.85);
                base=mix(base,vec3(.115,.040,.015)*(.5+grit.r),.85*drip*(1.-rubbed));
                shine=mix(vec3(.058,.060,.066),vec3(.14),rubbed)*(1.-.75*drip);
                power=mix(mix(95.,240.,film.r),40.,rubbed); polish=(.55+.45*film.a)*(1.-.85*drip)*(1.-.6*rubbed);
            }
            high=.0016*film.r+.0010*grit.r;
            bounce=vec3(.010,.012,.016);
        }
    }
    if (indoors>.5 && (IS(PLATING) || IS(DULL_IRON))) glare=.6; else if (flat_ || IS(FLAG) || IS(PLATING)) glare=.08; else if (IS(DULL_IRON)) glare=black_;
    n=relief(n,high*(1.-smoothstep(20.,60.,dist)));
}
#if ROOMS
// What stands over a point in the hall, as polished iron sees it: the clear
// slots in the roof, the lantern over the crossing and the panes under the press.
float pane(vec3 p,vec3 r,float y,vec4 box,float rough) {
    float t=(y-p.y)/max(r.y,.02);
    if (t<=0. || r.y<.02) return 0.;
    vec2 e=box.zw-abs(p.xz+r.xz*t-box.xy);
    float soft=.15+rough*t;
    return smoothstep(-soft,soft,min(e.x,e.y))*min(1.,min(box.z,box.w)/soft);
}
vec3 overhead(vec3 p,vec3 r,float rough) {
    float roof=max(max(pane(p,r,63.,vec4(-233.,-772.,67.,8.6),rough),pane(p,r,63.,vec4(-115.,-769.,50.,34.),rough)),pane(p,r,63.,vec4(-182.,-718.,117.,8.6),rough));
    float lamp=0.;
    if (p.y<16.) {
        lamp=pane(p,r,16.7,vec4(-182.4,-760.8,20.5,6.),rough);
        if (p.y<10.8) lamp=max(lamp,max(pane(p,r,10.9,vec4(-178.8,-724.2,1.8,11.6),rough),pane(p,r,10.9,vec4(-169.2,-724.2,1.8,11.6),rough)));
    }
    return vec3(.78,.47,.38)*roof+vec3(1.05,.86,.66)*lamp+vec3(.012,.016,.024);
}
#endif
// The liquid itself, wherever it runs. A stream is a dark body with a skin:
// short waves lie across the way it goes and are carried down it, long
// threads lie along it. The skin mirrors a dark bank and a burning sky, and
// the waves break that mirror into bars. `at` is across and along, in metres.
struct Stream { vec3 n,body; float froth,open_; };
Stream stream(vec2 at,vec3 T,vec3 S,float speed,float bank,float cause,float living) {
    Stream q;
    float run=time*speed*.0390625;
    // A chevron: the middle runs ahead of the sides, moving or still.
    float z=at.y+.9*(1.-exp(-.9*abs(at.x)));
    vec4 wave=texture(mineral,vec2(at.x*.043+.31,z*.15625-fract(run*3.)));
    vec4 ripple=texture(mineral,vec2(at.x*.109+.07,z*.390625-fract(run*8.))+.03*wave.r);
    vec4 thread=texture(mineral,vec2(at.x*.27+.13,at.y*.0234375-fract(run*.6))+.012*wave.a);
    float pitch=(wave.r-.5)*.34+(ripple.r-.5)*.19,roll=(thread.r-.5)*.15+(wave.a-.5)*.06;
    pitch+=cause*(ripple.a-.5)*.9; roll+=cause*(ripple.r-.5)*.9;
    q.n=normalize(cross(T,S)*sign(cross(T,S).y)+T*pitch+S*roll);
    float deep=smoothstep(.34,.68,thread.r);
    q.body=mix(mix(vec3(.0085,.0008,.0009),vec3(.024,.0016,.0018),deep),
               mix(vec3(.010,.052,.055),vec3(.030,.086,.082),deep),living);
    // Froth only where the stream is worked: along a wall, round a leg, at a fall.
    float lace=.5*thread.r+.3*ripple.r+.2*wave.r;
    float level=.70-.075*bank-.21*cause;
    q.froth=smoothstep(level,level+.05,lace);
    q.open_=deep;
    return q;
}
#if ROOMS
// The same question as glowing(), for the east wall seen in a shaken mirror:
// two taps are plenty.
float glimpse(vec3 p) {
    vec3 q=(p-vec3(.30,32.,-420.))*afterglow;
    vec4 frame=glowUV[1];
    vec2 at=(q.xy-frame.xy)*frame.zw+.5;
    if (min(min(at.x,at.y),min(1.-at.x,1.-at.y))<.002) return 1.;
    vec2 m=frame.zw*vec2(.12,.10);
    at=at*.5+vec2(0.,.5);
    float z=.5-(q.z+.4)/3072.;
    return .5*(textureLod(glowMap,vec3(at+m,z),0.)+textureLod(glowMap,vec3(at-m,z),0.));
}
#endif
vec3 skin(Stream q,vec3 V,float vis,float dist,float living) {
    vec3 r=reflect(-V,q.n);
    float up=r.y+.02;
    float nv=clamp(dot(q.n,V),0.,1.);
    float f=.028+.80*pow(1.-nv,4.2);
    vec2 sunward=normalize(solar[2].xz);
    float toward=.5+.5*dot(normalize(r.xz+vec2(1e-5)),sunward);
    vec3 bank=mix(vec3(.010,.0030,.0028),vec3(.020,.048,.044),living);
    vec3 sky=mix(vec3(.20,.040,.017)*(.45+1.25*toward*toward),vec3(.27,.44,.60),living);
    // At the foot of the dam the walls stand close and there is little sky.
    float shut=forebay(P)*(1.-living);
    sky*=1.-shut*vec3(.60,.72,.66);
    float lined=0.;
    vec3 walls=vec3(0.);
#if ROOMS
    if (shut>0. && r.y>-.02) {
        // The pool lies in a box of lit walls, and the skin shows them, drawn
        // out long and broken by the swell: where the line of sight comes to
        // the wall, ask the same light that falls on it.
        vec3 w=normalize(vec3(r.x,max(r.y,.012),r.z));
        float tx=w.x>0.?(230.-P.x)/max(w.x,1e-4):(133.-P.x)/min(w.x,-1e-4);
        float tz=w.z>0.?(-731.-P.z)/max(w.z,1e-4):1e4;
        float t=min(max(tx,.5),max(tz,.5));
        vec3 h=P+w*t;
        lined=shut*(1.-smoothstep(36.,46.,h.y))*(tz<tx || h.z>-806.?1.:0.);
        if (lined>0.) {
            vec3 face=tz<tx?vec3(0.,0.,-1.):vec3(-sign(w.x),0.,0.);
            float along=tz<tx?h.x:h.z;
            // Buttress and bay, coarse enough for a shaken mirror.
            float rib=smoothstep(.30,.42,abs(fract(along/7.75)-.5));
            float sunny=0.;
            if (w.x>0. && tz>=tx) sunny=glimpse(h);
            else sunny=.75*sunlit(h+face*.6);
            float dark_=smoothstep(158.,143.,h.x);
            vec3 stone_=mix(vec3(.026,.0155,.0145),vec3(.66,.37,.225)*mix(.55,1.,rib),sunny)*mix(1.,.42,dark_);
            stone_=mix(stone_,stone_*1.9+.02,smoothstep(1.5,.6,abs(h.y-26.6)));
            if (tz<tx && abs(h.x-173.)<8.5) stone_=mix(vec3(.14,.024,.013)*(.35+sunny),vec3(.010,.004,.004),step(h.y,8.6));
            walls=stone_;
        }
    }
#endif
    vec3 c=mix(bank,sky,smoothstep(.13+.12*shut,.46+.20*shut,up));
    c=mix(c,walls,lined);
    float glint=pow(max(0.,dot(r,solar[2])),210.);
    float path=pow(max(0.,dot(normalize(r.xz+vec2(1e-5)),sunward)),240.)*smoothstep(.12,.0,abs(r.y-solar[2].y));
    vec3 fire=mix(vec3(1.25,.36,.10),vec3(1.7,1.45,1.05),living);
    vec3 foam=mix(vec3(.24,.060,.042),vec3(.50,.60,.58),living)*(.42+.5*vis);
    // A falling sheet shows its own body, not the sky.
    f*=mix(.22,1.,smoothstep(.25,.8,abs(q.n.y)));
    if (shut>0.) {
        // Deep, but not opaque: light goes in, comes back red, and comes back
        // most where there is least of it over the floor.
        float brink=margin(P.xz),thin_=smoothstep(-7.,1.5,brink);
        vec3 red=mix(vec3(.026,.0011,.0014),vec3(.092,.0036,.0036),q.open_);
        red=mix(red,vec3(.150,.0085,.0065)*(.6+.7*q.open_),.75*thin_);
        q.body=mix(q.body,red*(.45+.75*nv),shut);
        f=mix(f,min(1.,1.25*f+.05),shut);
    }
    vec3 result=q.body*(.50+.70*vis)+c*f+vis*fire*(1.6*glint+.42*path);
    return mix(result,foam,q.froth*.72);
}
void main() {
    // Worked out before anything else is held, and kept folded small.
#if ROOMS && KIND!=1
    if ((IS(SALT_CRUST) || (IS(LIME) && N.y>.5 && P.y<5.)) && P.x>96. && P.z<-640.) laid=packUnorm4x8(apron(P,max(fwidth(P.x),fwidth(P.z)),distance(P,eye))*vec4(.5,1.,1.,1.));
#endif
    bool gun=layer==3;
    vec3 delta=(gun?vec3(0.):eye)-P;
    float dist=length(delta);
    vec3 V=delta/max(.001,dist),n=normalize(N);
    if (mesh==PATCH && dot(n,V)<0.) n=-n;
#if KIND==0
    if (IS(FLYING_BLOOD)) {
        // Preserve the exact curved normal in the two dark channels;
        // the largest encoded value is still below the glow threshold.
        // The signed half-chord distinguishes this from water and tissue.
        if (dot(n,V)<0.) n=-n;
        vec2 oct=n.xy/(abs(n.x)+abs(n.y)+abs(n.z));
        if (n.z<0.) oct=(1.-abs(oct.yx))*mix(vec2(-1.),vec2(1.),step(vec2(0.),oct));
        float chord=radius*max(dot(n,V),.083);
        color=vec4(.416*albedo.r+.062,(oct+1.)*vec2(.0018,.0034),-chord);
        return;
    }
#endif
    if (mesh==BOULDER || mesh==PEBBLE || mesh==CURTAIN || mesh==BLUFF || mesh==TALL_BLUFF || mesh==CUT_BLOCK) {
        vec3 flatN=normalize(cross(dFdx(P),dFdy(P)));
        if (dot(flatN,n)<0.) flatN=-flatN;
        n=normalize(mix(n,flatN,mesh==BOULDER && !IS(FOLIAGE)?.82:mesh==PEBBLE?.55:mesh==CURTAIN?.29:mesh==CUT_BLOCK?.8:.21));
    }
    vec3 base=albedo;
#if KIND==0
    if (IS(GLOWING)) {
        vec3 emission=base*(gun?2.35:4.85)+base*base*.32;
        color=vec4(gun?emission:air(emission,-V,dist),1.); return;
    }
    if (IS(FAR_VALLEY) && n.y>.5) {
        color=vec4(headwater(V,dist),1.);
        return;
    }
    if (IS(FALLING_SLAG)) {
        // The honeycomb of cold flakes stretches with the accelerating
        // sheet. Heat shines through the seams and out of its thin edges.
        float fall=sqrt(max(.03,52.-P.y));
        vec2 st=vec2(.77*P.x+.951*P.z,-fall+2.67*time);
        vec4 seam=texture(mineral,st*vec2(.39,.27));
        vec4 scale=texture(mineral,st*vec2(1.27,.73)+.17*seam.ra);
        float film=smoothstep(.034,.167,seam.g+.053*(scale.r-.59));
        float tears=smoothstep(.01,.07,scale.g-.12*(seam.a-.58));
        float ash=film*tears*smoothstep(.43,.72,.67*seam.r+.34*scale.a);
        float edge=1.-clamp(dot(n,V),0.,1.);
        float heat=smoothstep(.27,.83,.46*scale.r+.61*seam.a+.23*edge);
        vec3 ember=mix(vec3(2.7,.109,.012),vec3(10.57,4.67,.91),heat*heat);
        vec3 outflow=mix(ember,vec3(.29,.027,.009)*(.64+scale.a),ash*.97);
        color=vec4(air(outflow,-V,dist),1.);
        return;
    }
#endif
    vec3 weight=abs(n);
    vec2 uv=weight.y>max(weight.x,weight.z)?P.xz:weight.x>weight.z?P.zy:P.xy;
    if (IS(DAM_CONCRETE) || IS(STEEL)) uv=leafUV; // it moves: painted in its own metres
    vec3 shine=vec3(.038),glow=vec3(0.);
    float power=18.,work=ao,wrap=.04;
    float oil=0.,crust=0.,wet=0.,transmit=0.;
    float living=growth();
#if KIND==0
    bool hide=IS(MEMBRANE) || IS(DAM_HIDE);
    const bool plant=false;
#else
    const bool hide=false,plant=KIND==1;
#endif
    vec3 bounce=vec3(0.);
    bool heavy=false;
    float river_=1.;
    Stream flow;
#if !ROOMS
    // Basalt is cold and nearly black; only the light on it is warm.
    if ((IS(BASALT) || IS(CRAGS) || IS(FLAG)) && P.z>-120. && albedo.r<1.6*albedo.b) base*=mix(vec3(.70,.78,.92),vec3(1.),garden);
#endif
#if KIND!=2
    if (false) {
#else
    if (mat>SALTBED) {
        upland(n,base,shine,power,bounce,dist,living);
#if KIND==2
    } else {
#else
    } else if (KIND==2) {
#endif
        works(n,base,shine,power,bounce,dist,living);
#endif
#if KIND!=2
    } else if (plant) {
        wrap=IS(PETAL)?.44:.28;
        if (dot(n,V)<0.) n=-n;
        shine=vec3(.027); power=43.;
        if (mesh==LEAF || mesh==SPRIG || mesh==FINE_LEAF || mesh==SWARD || mesh==FROND) {
            vec2 st=leafUV;
            float midrib=1.-smoothstep(.01,.048,abs(st.x));
            float veinPhase=st.y*5.9-2.7*abs(st.x)-.66*st.x*st.x;
            float secondary=abs(fract(veinPhase)-.5);
            float veins=midrib+.54*(1.-smoothstep(.016,.074,secondary))*(1.-smoothstep(.22,.56,fwidth(veinPhase)));
            float ridges=texture(mineral,st*vec2(.91,.125)).r;
            base*=.85+.28*st.y+.29*ridges;
            if (IS(FOLIAGE) || IS(GRASS_BLADE)) {
                base*=.73+veins*.46;
                if (mesh==SPRIG) {
                    float lace=texture(mineral,st*vec2(.41,.62)).a;
                    base*=mix(vec3(.48,.58,.45),vec3(1.38,1.28,.88),lace);
                    float rim=smoothstep(.55,1.,abs(st.x)+abs(st.y));
                    base*=1.-rim*.59*smoothstep(.37,.78,ridges);
                }
                n=relief(n,ridges*.0024+veins*.0013);
            } else {
                float freq=56.*st.x+4.*ridges+sin(st.y*7.);
                float striae=.5+.5*sin(freq)*(1.-smoothstep(1.,3.1,fwidth(freq)));
                float edge=smoothstep(.62,1.,max(abs(st.x),st.y));
                base*=.48+.61*ridges+.16*striae+.27*edge;
                transmit=.61+.35*edge+.22*ridges;
                shine=vec3(.019);
                n=relief(n,(ridges+.12*striae)*.00054);
                if (mesh==FINE_LEAF) {
                    float radial=atan(st.x,.64+st.y);
                    float floss=texture(mineral,vec2(radial*1.42,st.y*.061)+.016*ridges).r;
                    float center=1.-smoothstep(-.42,-.13,st.y+.42*st.x*st.x+.21*floss);
                    base*=vec3(.47,.64,.72)*(.32+1.23*floss+.25*ridges);
                    base=mix(base,vec3(.011,.002,.008),center);
                    base+=vec3(.079,.008,.003)*edge;
                    shine=vec3(.023); power=17.;
                    n=relief(n,(floss+.63*ridges+.21*striae)*.0023);
                }
            }
        }
        if (IS(PETAL)) glow=base*(mesh==FINE_LEAF?.12:.067);
        else {
            base*=.58+.65*texture(mineral,uv*.48).r;
            transmit=IS(GRASS_BLADE)?.81:.64;
        }
#if KIND!=1 && KIND!=2
    } else {
        vec4 a=texture(mineral,uv*.173);
        vec4 b=texture(mineral,uv*.913+vec2(.41,.74));
        float grains=texture(noiseMap,uv*.49).r;
        float height=0.;
        if (IS(CLIFF)) {
            vec2 along=vec2(.817*P.x+.62*P.z,P.y-.019*P.x+.04*P.z);
            vec4 fold=texture(mineral,along*vec2(.007,.024));
            vec4 split=texture(mineral,along*vec2(.086,.013)+fold.ar*.095);
            vec4 vein=texture(mineral,along*vec2(.017,.29)+.063*fold.ra+.011*split.rr);
            float flake=smoothstep(.044,.183,vein.g+.12*(b.a-.5));
            float fault=smoothstep(.022,.12,split.g+.08*(fold.a-.5));
            vec4 crust=texture(mineral,P.xz*.0074+.021*fold.ra);
            vec4 pans=texture(mineral,P.xz*.028+.049*crust.ar);
            float ledge=smoothstep(.24,.81,n.y);
            float dry=.57*crust.a+.21*pans.r+.17*fold.r+.17*pans.b+.13*a.r;
            float chalk=ledge*smoothstep(.493,.855,dry);
            float wash=smoothstep(.35,.77,.47*fold.a+.31*split.r+.22*vein.a);
            vec3 strata=mix(base*vec3(.49,.37,.39),base*vec3(1.44,.97,.81),wash);
            strata*=.41+.74*fold.b+.29*vein.b;
            // Pale efflorescence, rust, exposed clinker, then two scales
            // of contraction. Across a seam each side belongs to one bed.
            float plate=smoothstep(.035,.199,pans.g+.071*(a.r-.5));
            float frost=smoothstep(.024,.22,crust.g+.081*(pans.a-.44));
            vec3 salt=vec3(.47,.368,.287)*(.36+.81*crust.r+.32*pans.r);
            vec3 ochre=mix(vec3(.047,.028,.031),vec3(.24,.104,.053),crust.b);
            vec3 crusted=mix(ochre,salt,chalk)*(.43+.57*plate)*(.48+.52*frost);
            base=mix(strata,crusted,ledge);
            base*=(.39+.61*flake)*(.26+.74*fault)*(.48+.74*b.r+.23*grains);
            float damp=smoothstep(.41,.83,.63*crust.a+.23*pans.r+.27*pans.a);
            float green=living*smoothstep(.13,.82,n.y-.24+.38*split.a+.33*fold.r);
            vec3 turf=mix(vec3(.014,.044,.012),vec3(.131,.157,.031),damp);
            turf+=vec3(.117,.093,.034)*smoothstep(.73,.93,dry);
            turf*=(.18+.62*pans.r+.45*pans.b+.27*a.r)*(.54+.46*plate);
            base=mix(base,turf,green);
            height=.049*flake+.136*fault+.122*fold.r+.04*vein.a+.023*b.r;
            height+=ledge*(.167*plate+.216*frost+.24*crust.r+.096*pans.a);
            wet=.52*smoothstep(.57,.9,split.a)*(.89-.68*chalk)*(1.-green);
#if UPLAND
            // From the rim the crust by the river is a dull thing, not a mirror.
            float here_=smoothstep(-145.,-105.,eye.z)*smoothstep(-337.,-300.,eye.x);
            wet*=1.-.88*here_; glare=1.-.88*here_;
            // Seen from there it is dry salt, pale, and the river the one dark
            // line through it. Gone before the road comes down to it.
            float far_=smoothstep(70.,190.,length(P-eye))*here_*(1.-green);
            base*=1.-.35*here_*ledge*(1.-far_);
            base=mix(base,vec3(.40,.31,.255)*(.55+.55*b.r+.25*fault),far_*smoothstep(.25,.75,n.y)*smoothstep(26.,16.,P.y));
#endif
            shine=vec3(.021+.061*wet); power=19.+144.*wet;
        } else if (IS(ROCK) && (mesh==BLUFF || mesh==TALL_BLUFF)) {
            // A coherent dipping seam across outcrops with smaller cross-joints,
            // rust wash and pale weathering where a face catches the rain.
            vec2 wall=vec2(.76*P.x+.64*P.z,P.y+.083*P.x-.047*P.z);
            vec4 beds=texture(mineral,wall*vec2(.008,.023));
            vec4 joint=texture(mineral,wall*vec2(.019,.005)+.023*beds.ar);
            vec4 wash=texture(mineral,wall*vec2(.097,.011)+.031*joint.rr);
            float fracture=smoothstep(.023,.15,joint.g+.062*(beds.r-.48));
            float strata=smoothstep(.048,.19,beds.g+.088*(wash.r-.46));
            float drip=smoothstep(.34,.74,.41*wash.a+.34*wash.r+.25*joint.a);
            base*=mix(vec3(.43,.44,.49),vec3(1.23,1.09,.99),drip);
            base*=(.23+.77*fracture)*(.61+.39*strata)*(.56+.61*beds.b)*(.54+.87*a.r);
            float grass=living*smoothstep(.19,.61,n.y+.35*wash.a-.1);
            base=mix(base,vec3(.071,.109,.021)*(.44+wash.a),grass);
            height=.63*fracture+.49*strata+.93*joint.r+.43*wash.r+.05*a.r;
            shine=vec3(.018); power=9.;
        } else if (IS(DARK_STONE) || IS(BLOCKWORK) || IS(FLAGSTONE) || IS(ROCK)) {
            float split=smoothstep(.014,.125,a.g);
            float detail=a.r*.55+b.r*.42+.03*grains;
            float facet=(.5+.83*a.b)*(.68+.48*a.a);
            float pit=texture(mineral,uv*2.71).r;
            float flakes=smoothstep(.16,.64,detail*.65+pit*.35);
            height=(detail-.5)*.119+.019*split+.018*a.b+.022*pit+.002*grains;
            base*=facet*(.22+1.38*detail)*(.26+.74*split)*(.64+.37*smoothstep(.015,.09,b.g));
            base*=mix(vec3(.22,.24,.32),vec3(.67,.59,.58),flakes);
            shine=vec3(.029)*(.35+1.75*b.b); power=12.+43.*a.a;
            if (IS(FLAGSTONE) || IS(BLOCKWORK)) {
                vec2 tile=uv/(IS(FLAGSTONE)?vec2(1.19,.82):vec2(1.4,.66));
                tile.x+=mod(floor(tile.y),2.)*.5;
                vec2 edge=abs(fract(tile)-.5);
                float seam=.5-max(edge.x,edge.y)+.055*(b.r-.5)+.026*(a.r-.48);
                float slab=smoothstep(.004,.037,seam);
                float stone=textureLod(noiseMap,(floor(tile)+.5)/512.,0.).r;
                float chip=smoothstep(.036,.1,seam+.026*a.b);
                base*=mix(.092,.64+.71*stone,slab)*(.74+.26*chip);
                height+=.024*slab+.011*chip;
                if (IS(FLAGSTONE)) {
                    vec4 patina=texture(mineral,uv*.037);
                    float damp=smoothstep(.38,.74,.61*patina.a+.26*patina.r+.17*a.r);
                    base*=mix(vec3(.92,.91,.91),vec3(.45,.52,.63),damp);
                    wet=.23+.63*damp;
                    power=mix(power,222.,damp);
                    float moss=smoothstep(.48,.83,a.a*.61+.39*(1.-split)+.22*b.r)*living;
                    vec3 verdure=mix(vec3(.045,.074,.014),vec3(.19,.24,.052),b.a);
                    base=mix(base,verdure,moss);
                    height=mix(height,detail*.065,moss);
                    shine*=1.-.84*moss;
                }
            }
        } else if (IS(SALT_CRUST)) {
            // On the spillway the salt is one broad dry floor: a drift of tone,
            // a hairline where a pan has shrunk, and nothing to look at.
            float calm=smoothstep(-112.,-126.,P.z)*smoothstep(-712.,-690.,P.z)*smoothstep(-46.,-68.,P.x);
            calm=max(calm,max(forebay(P),hall(P)));
            float basin_=basin(P);
            calm=max(calm,basin_);
            // So is the bed of the upper valley, which the first view looks down on.
            calm=max(calm,smoothstep(-352.,-338.,P.z)*smoothstep(-46.,-40.,P.x+step(-116.,P.z)*400.));
            // Three scales of contraction polygons, with raised, crumbling lips.
            vec4 drift=texture(mineral,uv*.00317);
            vec4 plates=texture(mineral,uv*.0104+.027*drift.ra);
            vec4 cracks=texture(mineral,uv*.071+.013*plates.ra);
            float cover=smoothstep(.025,.122,plates.g+.077*(a.r-.52));
            float lip=cover*(1.-smoothstep(.10,.22,plates.g));
            float chip=smoothstep(.016,.103,cracks.g+.042*(b.r-.53));
            float detail=.51*a.r+.36*b.r+.13*grains;
            float flakes=smoothstep(.06,.23,a.g);
            float surface=cover*(.53+.47*chip)*(.78+.22*flakes);
            // Outside the cliffs the pans never dried: rafts of crust on brine.
            float shore=P.z<-404.?241.:P.z<-202.?40.:112.;
            float pan=max(smoothstep(shore,shore+13.,P.x),smoothstep(0.,-13.,P.x+(P.z>-349.&&P.z<-45.?344.:301.)));
            float rotten=pan*smoothstep(.30,.52,.55*plates.r+.31*cracks.g+.25*drift.a);
            surface*=1.-.93*rotten;
            float iron=smoothstep(.51,.81,.61*drift.a+.23*plates.r+.29*cracks.b);
            vec3 salt=base*(.14+.41*plates.b+.3*drift.a+.48*detail);
            salt*=mix(vec3(.58,.54,.54),vec3(.241,.139,.108),iron);
            salt+=vec3(.11,.085,.068)*lip;
            vec3 brine=vec3(.081,.046,.037)*(.59+.77*detail);
            base=mix(brine,salt,surface);
            float blush=smoothstep(.47,.76,.61*drift.a+.39*plates.r);
            base*=mix(vec3(.81,.88,.91),vec3(1.25,.94,.77),blush);
            height=.025*cover+.016*lip+.017*chip+.006*flakes+.021*detail;
            shine=vec3(.012+.021*cracks.a); power=9.+23.*b.a;
            wet=max(wet,.86*rotten*(1.-surface)); shine+=.07*rotten; power+=90.*rotten;
            if (calm>0. && living<1.) {
                vec4 sweep=texture(mineral,uv*.0057+.013*drift.a);
                float hair=1.-smoothstep(.006,.05,cracks.g+.03*(sweep.a-.45));
                vec4 silt=texture(mineral,uv*.041+.05*sweep.ra);
                // Pans have shrunk only here and there, and the feet of a
                // hundred years have polished one way through the middle.
                float shrunk=smoothstep(.50,.64,.55*sweep.r+.45*silt.a);
                float way=trail(P.xz+.8*(sweep.ra-.5));
                float worn=smoothstep(4.6,1.4,way+2.2*(silt.r-.5)+1.4*(sweep.a-.5));
                float rut=smoothstep(.17,.05,abs(way-.82)-.05*a.r)*smoothstep(.34,.56,silt.r+.2*a.r);
                // Grit and flakes underfoot; gone a few steps away.
                float near_=1.-smoothstep(9.,30.,dist);
                vec4 grit=texture(mineral,uv*1.37);
                float stones=smoothstep(.66,.74,.7*grit.a+.3*a.r)*near_;
                hair*=shrunk*(1.-worn);
                // Loose salt drifts where nobody walks.
                float drifted=smoothstep(.52,.66,.7*sweep.a+.3*silt.r)*(1.-worn);
                float tone=.52+.34*sweep.r+.30*silt.r+.16*a.r+.10*b.r;
                vec3 crust=vec3(.128,.103,.088)*tone;
                crust=mix(crust,vec3(.196,.165,.139)*tone,.75*worn);
                crust=mix(crust,vec3(.270,.235,.200)*tone,.55*drifted);
                crust*=(1.-.30*hair)*(1.-.26*rut*worn)*(1.+near_*(.62*(grit.r-.5)))*(1.+.38*stones);
                // Near the blood the salt has drunk it: a dark wet margin,
                // a pale dry tide line, then clean ground.
                float brink=margin(P.xz)+1.5*(silt.r-.5)+.7*(a.r-.5);
                float soaked=smoothstep(3.4,1.2,brink);
                float dried=smoothstep(.55,.0,abs(brink-3.7));
                crust=mix(crust,vec3(.060,.021,.015)*(.6+.8*silt.r),.86*soaked);
                crust=mix(crust,vec3(.40,.325,.27)*tone,.5*dried);
                // Washed clean at the foot of the dam, and paler for it.
                crust*=1.+.7*hall(P);
                if (basin_>0.) {
                    // Everything here runs to the sump: a wet dark dish, the
                    // pale line the water stood at, and dry ground outside.
                    float r=length((P.xz-vec2(-19.,-716.))*vec2(1.,.93))+3.2*(sweep.r-.5)+1.1*(silt.r-.5);
                    float dish=basin_*smoothstep(20.,17.6,r),line_=basin_*smoothstep(1.7,.2,abs(r-20.6));
                    crust=mix(crust,vec3(.052,.044,.041)*tone,.88*dish);
                    crust=mix(crust,vec3(.46,.40,.35)*tone,.75*line_*(.6+.4*grit.r));
                    soaked=max(soaked,.8*dish);
                }
                float slabs=forebay(P);
                if (slabs>0.) {
                    // Washed clean there, down to the apron it was cast as.
                    vec4 a_=laid_out();
                    float stain=smoothstep(8.5,1.4,brink+2.6*(sweep.r-.5));
                    float bankside=smoothstep(158.,143.,P.x);
                    vec3 cast_=vec3(.335,.292,.252)*a_.x*mix(vec3(1.),vec3(.50,.52,.55),bankside);
                    cast_*=1.+near_*.35*(grit.r-.5);
                    cast_=mix(cast_,cast_*vec3(.27,.225,.22),max(stain,.62*a_.z));
                    cast_=mix(cast_,vec3(.110,.016,.012)*(.5+.8*silt.r),.7*soaked);
                    cast_=mix(cast_,vec3(.26,.215,.18)*tone,.45*drifted*(1.-stain)*(1.-a_.y)*near_);
                    crust=mix(crust,cast_,slabs);
                    hair=mix(hair,8.*a_.y,slabs); stones*=1.-.8*slabs;
                    soaked=max(soaked,slabs*max(stain,.8*a_.z*(1.-a_.y)));
                }
                // Salt thrown up by a blow is dry and pale, whatever it lands on.
                float loose=layer==2?forebay(P)*calm:0.;
                calm*=1.-loose;
                base=mix(base,albedo*(.55+.5*detail),loose);
                base=mix(base,crust,calm);
                height=mix(height,-.0035*hair-.008*rut*worn+.006*drifted*a.r+.005*near_*grit.r+.006*stones,calm);
                shine=mix(shine,mix(vec3(.011),vec3(.030),soaked)*(1.+.8*forebay(P)),calm); power=mix(power,8.+mix(40.,120.,forebay(P))*soaked,calm); wet*=1.-calm;
                bounce=mix(vec3(.046,.026,.019),vec3(.031,.029,.031),forebay(P))*calm; glare=1.-.92*calm*(1.-.5*soaked);
                // The pool has no edge of its own at the foot of the dam. It
                // thins out over the floor and stands in the low places.
                float film=layer==2?0.:forebay(P)*(1.-living)*smoothstep(1.75,1.35,brink+.9*(grit.r-.5)*near_+1.1*(sweep.r-.5));
                if (film>0.) {
                    heavy=true; river_=film;
                    flow=stream(vec2(P.x*.55,P.z*1.15),vec3(.03,0.,1.),vec3(1.,0.,-.03),.5,0.,0.,living);
                    n=normalize(mix(n,flow.n,film)); base=mix(base,flow.body,film);
                }
            }
            if (living>0.) {
                float gust=texture(mineral,uv*vec2(.019,.055)-vec2(.029,.009)*time).r;
                vec2 brush=uv+vec2(.062,.015)*(gust-.5);
                vec4 straw=texture(mineral,brush*vec2(.23,1.18)+.055*cracks.rr);
                float tufts=.41*drift.a+.32*plates.r+.37*cracks.a+.35*(gust-.57);
                vec3 turf=mix(vec3(.027,.064,.012),vec3(.254,.282,.063),smoothstep(.28,.85,tufts));
                float thatch=smoothstep(.41,.79,.64*straw.r+.36*straw.a);
                turf*=.13+.76*a.r+.38*b.a+.57*thatch;
                turf+=vec3(.143,.109,.025)*thatch*smoothstep(.44,.74,tufts);
                base=mix(base,turf,living);
                height=mix(height,(a.r+.31*straw.r+.16*b.r)*.082,living);
                shine*=1.-.82*living;
            }
        } else if (IS(THIN_POUR)) {
            // The parabolic lip's horizontal velocity is constant. A second
            // phase tied to fall height stretches fine bubbles as they drop.
            bool intake=P.y>14.;
            float speed=intake?(P.x<43.5?-8.42:8.42):5.72;
            speed*=mix(1.,intake?-.16:.59,living);
            vec2 st=vec2(P.x,P.z+speed*time);
            vec4 rill=texture(mineral,st*vec2(.51,.122));
            vec4 mist=texture(mineral,st*vec2(1.7,.47)+.17*rill.ra+vec2(0.,.285*speed*time+.122*P.y));
            vec4 veil=texture(mineral,st*vec2(3.13,.91)+mist.ra*.078+vec2(0.,.37*speed*time));
            float froth=smoothstep(.42,.79,rill.a*.57+mist.r*.47+.18*veil.a);
            float head=smoothstep(.34,1.47,P.y);
            float streak=mix(.16+.71*froth,.14*smoothstep(.26,.81,rill.r)+.58*froth*froth,head);
            if (mesh!=PATCH && mesh!=SWEEP && mesh!=ARCH) streak=.62*froth+.45*albedo.r;
            float air=0.;
            if (intake) {
                air=smoothstep(.37,.96,sqrt(albedo.r));
                float filament=smoothstep(.49,.72,mist.a*.53+veil.a*.27+.23*rill.r);
                streak=clamp(air*(.72+.34*froth)+.38*filament*froth,0.,1.);
            }
            base=mix(mix(vec3(.22,.0007,.0024),vec3(.86,.23,.15),streak),
                     mix(vec3(.029,.127,.144),vec3(.71,.92,.93),.87*streak+.14),living);
            float agitation=1.-.71*living;
            if (intake) {
                float thickness=smoothstep(.21,.73,rill.a*.41+mist.a*.29+rill.r*.33);
                vec3 clot=mix(vec3(.013,.00009,.00025),vec3(.29,.00093,.0027),thickness*thickness);
                base=mix(mix(clot,vec3(.011,.085,.092)*(.35+thickness),living),base,streak);
                base=mix(base,mix(vec3(.91,.71,.55),vec3(.78,.97,.96),living),air*air*.89);
            }
            height=(.041*rill.a+.016*mist.r+.006*veil.a)*agitation;
            n=normalize(n+vec3(mist.r-.5,veil.a-.5,mist.a-.5)*(.39*agitation));
            wet=1.; shine=vec3(.065); power=412.; wrap=.31;
            glow=mix(vec3(.09,.001,.002),vec3(.009,.067,.069),living)+base*.12*froth;
            if (intake) glow*=.15+.63*air;
        } else if (IS(RIVER) || IS(SHEET_WATER)) {
            vec2 dir=mesh==RIBBON?normalize(local.yz):vec2(.03,1.);
            bool crossflow=IS(RIVER) && mesh==RIBBON && dir.y<0.;
            if (crossflow) {
                float curve=smoothstep(455.,463.,-P.z);
                dir=normalize(mix(dir,vec2(1.,-.013),curve))*mix(3.87,1.12,living);
            }
            float bank=mesh==RIBBON?smoothstep(.30,.5,abs(local.x)):0.;
            if (IS(SHEET_WATER)) {
                // A low dish: water catches in the contraction cracks
                // before it covers their shoulders. Keep the shoreline fixed.
                vec2 spill=local.xz*2.;
                float rim=length(spill)+.131*(a.a-.5)+.067*(b.r-.5)+.041*(a.g-.5);
                if (layer==2 && basin(P)>0. && living<1.) {
                    // The scour basin's sheets lie edge to edge and are one
                    // water, with one shore, which draws in to the sump.
                    float s=span.x/15.6,k=(s-.36)*1.1875+.24;
                    vec2 q=(P.xz-vec2(-19.35,-716.+7.*k))/(k*vec2(22.65,38.)+s*vec2(7.8,9.75));
                    q*=q; rim=sqrt(sqrt(dot(q,q)))+.09*(a.a-.5)+.035*(b.r-.5);
                    if (rim>.97) discard;
                    bank=smoothstep(.88,.97,rim);
                    dir=normalize(vec2(-19.,-716.)-P.xz+vec2(.015));
                } else {
                    if (rim>.886) discard;
                    bank=smoothstep(.57,.89,rim);
                    dir=normalize(spill.yx*vec2(-1.,1.)+vec2(.015));
                }
            }
            vec2 uv0=P.xz;
            vec4 run=current(uv0*.12,dir*.46,time*.285);
            vec2 turbulence=vec2(run.a-.5,run.r-.5);
            vec4 ripple=current(uv0*vec2(.213,.54)+.153*turbulence,dir*vec2(.45,.84),time*.47);
            vec4 chop=texture(mineral,uv0.yx*vec2(1.17,.63)+.04*ripple.ra-vec2(.6,.29)*time);
            float curl=sin(uv0.x*5.7-uv0.y*9.7+time*7.6+5.1*run.r);
            vec2 slopes=vec2(.21,-.18)*turbulence+.24*(ripple.ra-.5)+.082*(chop.ar-.5);
            slopes+=vec2(.021,-.037)*curl*(1.-smoothstep(28.,62.,dist));
            // The last fan still hits the water hard. Behind it, sheltered
            // by the two retaining walls, long ripples replace the chop.
            river_=IS(RIVER) && !crossflow ? max(smoothstep(-712.,-690.,P.z),(1.-living)*max(forebay(P),basin(P))) : 0.;
            float still=living*smoothstep(711.,746.,-P.z)*smoothstep(-806.,-789.,P.z);
            slopes=mix(slopes,.29*slopes+.011*vec2(sin(.93*P.y+P.x+1.9*time),sin(2.6*P.z+time)),still);
            n=normalize(vec3(slopes.x,1.,slopes.y));
            float depth=clamp(.31+.63*a.a+.17*run.a-.31*bank,0.,1.);
            vec3 bed=mix(vec3(.142,.139,.089)*(.31+a.b),vec3(.009,.055,.061),depth);
            float thread=smoothstep(.43,.77,.35*ripple.r+.65*run.a);
            vec3 blood=mix(vec3(.095,.0005,.0014),vec3(.49,.003,.007),thread);
            float froth=smoothstep(.59,.82,ripple.r+.19*chop.r);
            float scar=bank*smoothstep(.39,.71,run.r+.23*chop.r);
            float boil=(1.-smoothstep(1.,16.,abs(P.z+808.)))*(1.-smoothstep(33.,40.,abs(P.x-180.)));
            float drop=length((P.xz+vec2(15.9,131.3))*vec2(.067,.155));
            float plunge=(1.-smoothstep(.59,1.73,drop))*(1.-smoothstep(.2,1.,P.y));
            boil+=plunge*(.53+.42*run.a);
            n=normalize(n+plunge*.73*vec3(chop.r-.5,0.,chop.a-.5));
            blood=mix(blood,vec3(.53,.049,.025),plunge*froth*.47);
            float whitewater=clamp(.61*scar*froth+boil*(.41+froth),0.,1.);
            base=mix(blood*(1.-.71*scar),mix(bed,vec3(.67,.81,.79),whitewater),living);
            shine=vec3(.031); power=925.;
            glow=mix(vec3(.22,.0004,.001)*(.22+thread),vec3(.003,.016,.018),living);
            glow+=living*whitewater*vec3(.39,.54,.59);
            if (crossflow) {
                // Streaks and thin froth drawn out along the way it runs, down
                // from the sluices and then round towards the east, at the
                // speed the race carries a player. Rough at the two falls'
                // feet, and along both banks.
                float round_=smoothstep(454.,464.,-P.z);
                float pace=time*4.9*(1.-.45*living)*.0390625;
                vec2 st=P.xz*.0390625;
                vec4 down=texture(mineral,vec2(st.x*8.6,st.y*1.6+fract(pace*1.6)));
                vec4 off=texture(mineral,vec2(st.x*1.6-fract(pace*1.6),st.y*8.6));
                vec4 downer=texture(mineral,vec2(st.x*23.,st.y*5.+fract(pace*5.)));
                vec4 offer=texture(mineral,vec2(st.x*5.-fract(pace*5.),st.y*23.));
                float streak=mix(down.r,off.r,round_),fine=mix(downer.r,offer.r,round_);
                vec4 churn=texture(mineral,P.xz*.23+.1*fine+vec2(.11,-.14)*time);
                float feet=exp(-max(0.,-425.6-P.z)*.42)*max(1.-smoothstep(6.,7.6,abs(P.x-76.2)),1.-smoothstep(6.,7.6,abs(P.x-103.7)));
                float cause=clamp(feet+.3*bank,0.,1.);
                float lace=mix(.62*streak+.38*fine,.6*churn.r+.4*fine,.7*cause);
                float level=.585-.115*cause;
                float wash=smoothstep(level,level+.05,lace)*smoothstep(.43,.6,fine+.1*cause);
                float dark=smoothstep(.39,.64,.7*streak+.3*fine);
                base=mix(mix(vec3(.036,.0004,.001),vec3(.23,.0016,.004),dark),mix(vec3(.006,.041,.047),vec3(.082,.096,.062),dark),living);
                base=mix(base,mix(vec3(.38,.095,.062),vec3(.55,.68,.66),living),wash*.62);
                glow=mix(vec3(.075,.0003,.0008)*(.2+dark),vec3(.002,.009,.011),living)*(1.-wash);
                n=normalize(vec3(.5*slopes.x+.5*(fine-.5)+1.3*cause*(churn.r-.5),1.,.5*slopes.y+.4*(streak-.5)+1.3*cause*(fine-.5)));
                power=mix(925.,60.,wash);
            }
            wet=1.;
            if (river_>0.) {
                // The river between its shelves: the same liquid, broad and slow.
                heavy=true;
                vec3 T=vec3(dir.x,0.,dir.y),S=vec3(dir.y,0.,-dir.x);
                float across=mesh==RIBBON?local.x*radius:P.x;
                float e=mesh==RIBBON?(.5-abs(local.x))*radius:9.;
                flow=stream(vec2(across*.55,P.z*1.15),T,S,2.4,1.-smoothstep(0.,1.3,e),plunge,living);
                n=normalize(mix(n,flow.n,river_));
                base=mix(base,flow.body,river_);
                glow*=1.-river_;
                work=1.-.5*river_*(1.-smoothstep(0.,.8,e));
            }
            if (IS(SHEET_WATER)) {
                float mud=smoothstep(.41,.84,a.r*.39+a.a*.4+b.r*.27);
                float rim=smoothstep(.44,1.02,bank+.18*a.b);
                vec3 silt=mix(vec3(.042,.021,.015),vec3(.157,.096,.051),mud);
                vec3 plume=mix(vec3(.034,.006,.005),vec3(.247,.053,.024),thread);
                float bubbles=smoothstep(.74,.98,a.a*.31+chop.r*.5+froth*.43);
                base=mix(mix(plume,bed,living),silt,bank*.86);
                base+=vec3(.63,.436,.251)*bubbles*(.14+rim);
                glow*=.17*(1.-rim);
                // What stands in the scour basin came down from the intake: it
                // is water, over black silt.
                float clear_=basin(P)*(1.-living);
                if (clear_>0.) {
                    vec3 deep=mix(vec3(.004,.016,.017),vec3(.018,.060,.060),thread);
                    base=mix(base,mix(deep,vec3(.050,.042,.038)*(.6+.8*a.a),smoothstep(.35,1.,bank)),clear_);
                    glow*=1.-clear_;
                }
                n=normalize(mix(n,vec3(.16*(a.r-.5),1.,.21*(a.a-.5)),.58));
            }
            if (stirred>0) {
                vec4 s=disturbed(P);
                if (s.w<1. || s.z>0. || dot(s.xy,s.xy)>0.) {
                    n=normalize(n+vec3(s.x,0.,s.y));
                    flow.n=normalize(flow.n+vec3(s.x,0.,s.y));
                    // The side of a wave turned this way shows more of the sky.
                    float lit_=max(0.,dot(s.xy,normalize(eye.xz-P.xz)));
                    vec3 white=mix(vec3(.36,.070,.050),vec3(.33,.41,.41),max(living,basin(P)));
                    glow+=.15*lit_*mix(vec3(.24,.05,.035),vec3(.13,.17,.18),max(living,basin(P)));
                    base=mix(base*s.w,white,.85*s.z); flow.body=mix(flow.body*s.w,white,.85*s.z);
                    glow=mix(glow*s.w,.05*white,s.z);
                    flow.froth=max(flow.froth,s.z);
                }
            }
        } else if (IS(CURRENT)) {
            // The liquid in the cut channels; see current.blood. Every
            // pattern here is carried along the run at the speed the
            // current pushes a player, except what stands where it is made.
            vec3 T=normalize(vec3(leafUV.x,radius,leafUV.y)),S=normalize(cross(n,T));
            vec3 code=floor(albedo*255.+.5);
            bool strip=mesh==PATCH;
            // Only its face shows; the ends butt against the next run.
            if (!strip && N.y<.5) discard;
            float slam=strip?0.:step(128.,code.r);
            float speed=(code.r-128.*slam)*.125;
            float x=local.x,z=local.z,W=strip?local.y:2.32;
            float cause=0.,elbow=0.,tear=0.,outer=0.;
            // Past 200 the strip is one step of a sheet falling clear: how far
            // it has come, in sevenths or in thirds.
            bool sheet=strip && code.b>199.;
            float fallen=sheet?(code.b>209.?(code.b-210.+ao)/3.:(code.b-200.+ao)/7.):0.;
            if (strip) tear=code.b<1. || sheet?0.:code.b/255.+.22*ao;
            else {
                float before=code.g<1.?0.:(code.g-128.)*.01,after=code.b<1.?0.:(code.b-128.)*.01;
                float sa=z+local.y-2.32*abs(before),sb=local.y-2.32*abs(after)-z;
                if (sa<before*x || sb<after*x) discard;
                float ea=exp(-max(0.,sa)*.5)*min(1.,2.6*abs(before)),eb=exp(-max(0.,sb)*.72)*min(1.,2.6*abs(after));
                elbow=max(ea,eb);
                // It climbs the outside wall of a bend and drags at the inside.
                outer=elbow*smoothstep(-.3,2.2,-sign(ea>eb?before:after)*x);
                cause=.42*elbow+.5*outer+slam*.85*exp(-sa*.42);
                if (code.b<1.) tear=.8*(1.-smoothstep(0.,1.4,sb));
            }
            // Round the legs of whoever stands in it, and trailing off down.
            vec3 from=P-vec3(eye.x,P.y,eye.z);
            float feet=1.-smoothstep(1.9,2.6,abs(eye.y-P.y));
            if (feet>0. && !strip) {
                float down=dot(from,T),side=abs(dot(from,S)),ring=length(from.xz)-.46;
                float bow=exp(-ring*ring*46.);
                float trail=step(0.,down)*exp(-down*.62)*exp(-pow((side-.34-.27*down)*(4.6-.5*min(down,5.)),2.));
                cause+=feet*(.8*bow+.95*trail);
            }
            cause=clamp(cause,0.,1.);
            float hit=2.,sunk=0.,hand=1.;
            if (!strip) {
                // It lies well down between two stone walls. Follow the eye
                // past the lip to whichever it meets, the wall or the liquid.
                float fall=max(.05,dot(V,n)),dx=-dot(V,S)/fall*.23,dz=-dot(V,T)/fall*.23;
                hand=dx<0.?-1.:1.;
                hit=(W-hand*x)/max(1e-4,abs(dx));
                x+=dx*min(1.,hit); z+=dz*min(1.,hit);
                sunk=min(1.,hit);
            }
            float e=max(0.,W-abs(x));
            if (sheet) {
                // One skin of water: glass at the lip, drawn out in long bright
                // threads as it drops, ragged down both sides, and white and
                // full of holes only at the very end.
                heavy=true;
                float run=time*speed;
                vec4 cord=texture(mineral,vec2(x*.23+.17,z*.046875-fract(run*.046875)));
                vec4 hair=texture(mineral,vec2(x*.83+.05*cord.a,z*.09375-fract(run*.09375)));
                bool tall=code.b>209.;
                vec4 clot=texture(mineral,vec2(x*.47+.4,z*(tall?.125:.3125)-fract(run*(tall?.125:.3125))));
                float late=smoothstep(.45,1.,fallen);
                if (e<(.05+.42*fallen)*smoothstep(.34,.66,.6*clot.r+.4*hair.r)*min(1.,W*.7)) discard;
                float hold=.5*cord.r+.3*clot.r+.2*hair.r;
                if (hold<.45*late) discard;
                bool boil=N.y>.8 && fallen>.8;
                // Foam round the landing: thick at its middle, lace at the edge.
                if (boil) {
                    vec2 q_=vec2(x/max(.1,W),2.*ao-1.);
                    vec4 lace=texture(mineral,P.xz*.61+vec2(.13,-.09)*time*.6),knot=texture(mineral,P.xz*1.7-vec2(.11,.07)*time);
                    if (.5*lace.r+.3*lace.g+.35*knot.r<.26+.95*dot(q_,q_)) discard;
                }
                float white=clamp(smoothstep(.60-.25*fallen,.70-.13*fallen,.45*clot.r+.35*hair.r+.2*cord.a)*(.25+.75*fallen)+.55*late*late+.30*living*(tall?0.:1.),0.,1.);
                if (tall) white=max(white,.95*smoothstep(.42,.60,.5*hair.a+.5*cord.r)*smoothstep(.02,.22,fallen));
                n=normalize(n+S*((cord.r-.5)*1.5+(hair.r-.5)*.9)+T*(clot.a-.5)*.35);
                base=mix(mix(vec3(.070,.0035,.0035),tall?vec3(.21,.40,.42):vec3(.075,.215,.230),living),mix(vec3(.26,.050,.036),vec3(.62,.74,.73),living),white);
                float gleam=pow(max(0.,1.-abs(dot(n,normalize(V+vec3(0.,.9,0.))))),2.)*.35+smoothstep(.55,.72,.6*hair.r+.4*cord.r);
                glow+=mix(vec3(.105,.018,.010),vec3(.15,.20,.22),living)*gleam*(1.-.6*white)+mix(vec3(.030,.005,.003),tall?vec3(.34,.39,.39):vec3(.22,.27,.28),living)*white;
                shine=vec3(.05); power=52.; wet=1.-.8*white; wrap=.35; work=1.;
            } else if (hit<1. || speed<.05) {
                // Dressed stone, stained to where the stream has stood.
                vec4 dress=texture(mineral,hit<1.?vec2(z*.31,sunk*.09):vec2(x,z)*.13);
                float joint=1.-smoothstep(.012,.04+fwidth(z),abs(fract(z/2.4)-.5)*2.4);
                base=vec3(.285,.190,.130)*(.62+.6*dress.r)*(1.-.5*joint);
                float stain=hit<1.?smoothstep(.26,.38,sunk+.34*(dress.a-.5)):.82+.3*(dress.a-.5);
                base=mix(base,mix(vec3(.052,.013,.011),vec3(.055,.058,.045),living)*(.6+.8*dress.r),stain);
                if (hit<1.) n=-hand*S;
                shine=vec3(.02); power=14.; work=1.-.45*sunk*step(hit,1.);
                bounce=vec3(.04,.024,.018);
            } else {
                heavy=true;
                flow=stream(vec2(x,z),T,S,speed,1.-smoothstep(.0,.7,e),cause,living);
                if (tear>0.) {
                    float hold=smoothstep(.30,.68,.62*flow.open_+.38*texture(mineral,vec2(x*.61,z*.0781-fract(time*speed*.078))).r);
                    if (hold<tear) discard;
                    flow.froth=max(flow.froth,.5*(1.-smoothstep(0.,.14,hold-tear))*min(1.,3.*tear));
                }
                base=flow.body; n=flow.n; shine=vec3(.03); power=70.;
                if (strip && speed<.2) {
                    // A standing basin: milky over the lime at its lip, deep behind.
                    float shoal=exp(-.55*max(0.,W-x))+.35*(texture(mineral,P.xz*.041).r-.4);
                    base=mix(base,mix(vec3(.018,.118,.128),vec3(.17,.36,.32),clamp(shoal,0.,1.)),living);
                    flow.froth=0.;
                }
                work=strip?1.:.35+.65*smoothstep(0.,.42,e);
                wet=1.-flow.froth;
            }
        } else if (IS(CAST_CONCRETE) || IS(TIDE_CONCRETE)) {
            // Cast panels, form-tie recesses and dark vertical rain tracks.
            vec2 at=vec2(uv.x,weight.y>.7?uv.y:P.y);
            vec4 weather=texture(mineral,at*vec2(.033,.009));
            vec4 run=texture(mineral,at*vec2(.29,.019)+.016*weather.r);
            vec2 panel=at/vec2(3.65,2.41);
            vec2 border=abs(fract(panel)-.5);
            float seam=.5-max(border.x,border.y)+.014*(b.r-.5);
            float joint=smoothstep(.001,.013,seam);
            float hole=smoothstep(.027,.048,length((border-vec2(.379,.341))*vec2(3.65,2.41)));
            float aggregate=.58*a.r+.34*b.r+.08*grains;
            float stain=smoothstep(.28,.79,weather.a*.55+.39*run.r+.22*run.a);
            wet=stain*(.36+.64*run.r);
            base*=mix(vec3(1.08,.97,.89),vec3(.39,.47,.50),stain);
            base*=(.21+1.27*aggregate)*(.27+.73*joint)*(.16+.84*hole)*(.27+1.09*weather.b);
            float spall=1.-smoothstep(.028,.105,a.g+.12*(weather.r-.41));
            base*=1.-.53*spall;
            height=.017*joint+.018*hole+.055*aggregate-.017*spall;
            if (P.y<3.7) {
                // Salt rising through the formwork leaves a pale broken
                // lip, with a dark water-saturated band below it.
                float band=P.y-1.34*weather.a-.41*run.a-.16*a.r;
                float wick=1.-smoothstep(-.24,1.94,band);
                float bloom=1.-smoothstep(.037,.35,abs(band)+.08*b.g);
                wet=mix(wet,.96,wick);
                base*=1.-.32*wick;
                base+=vec3(.29,.222,.171)*bloom*(.09+.93*b.r)*joint;
                height+=.024*bloom*b.a;
            }
            shine=vec3(.033+.069*wet); power=32.+370.*wet;
            float moss=living*smoothstep(.49,.79,.48*run.a+.37*weather.r+.18*b.r+.19*(1.-joint));
            base=mix(base,vec3(.079,.129,.024)*(.44+run.a),moss);
        } else if (IS(DAM_CONCRETE)) {
            // The road the Breach carries (dam_stone.blood): the wall's own
            // panels and rain tracks, in the metres of the piece itself, so
            // nothing slides over it when it stands up.
            bool chip=mesh==BROW;
            float broke=chip?step(100.,uv.x):1.-smoothstep(.55,.86,abs(N.z));
            vec4 weather=texture(mineral,uv*vec2(.033,.009));
            vec4 run=texture(mineral,uv*vec2(.29,.019)+.016*weather.r);
            vec4 fine=texture(mineral,uv*vec2(.83,.71)),wide=texture(mineral,uv*.021+.31);
            // It was cast in lifts, and each took the weather its own way.
            vec2 lift2=floor((uv+vec2(.6*(weather.a-.5),.35*(fine.r-.5)))/vec2(9.1,6.2));
            float pour=fract(sin(dice(lift2,vec2(12.9898,78.233)))*43758.5453);
            float aggregate=.58*a.r+.34*b.r+.08*grains;
            // What has run down it from the road, blackest just under the edge.
            float brim=mix(56.,46.,smoothstep(-30.,20.,uv.x)),fall=max(0.,brim-uv.y);
            vec4 leak=texture(mineral,vec2(uv.x*.093+.035*weather.r+.012*fine.r,uv.y*.0043)),thread=texture(mineral,vec2(uv.x*.47+.04*fine.a,uv.y*.0092+.4));
            float reach=.30+.55*leak.a+.25*thread.r;
            vec4 blot=texture(mineral,uv*vec2(.031,.017)+.05*fine.ra+.6);
            // It gathers where the edge let it over, and is dry between.
            float spate=smoothstep(.36,.66,.7*blot.r+.3*wide.b);
            float streak=smoothstep(.40,.72,.50*leak.r+.25*thread.a+.20*run.a+.12*fine.r)*(1.-smoothstep(.40,1.2,fall/(34.*reach)))*(1.-.75*broke)*(.25+.75*spate);
            float stain=clamp(.62*smoothstep(.34,.72,.5*blot.a+.35*wide.r+.2*fine.r)+.85*streak,0.,1.)*(1.-.6*broke);
            base*=mix(vec3(.80,.83,.86),vec3(.19,.195,.19),stain)*(.84+.32*pour);
            base*=(.42+.92*aggregate)*(.55+.7*weather.b)*(chip?.66:1.);
            // Rust out of the rail and the bars; moss where it stays wet.
            float rust=smoothstep(.50,1.02,.40*leak.b+.34*thread.g+.30*blot.g+.10*fine.b)*(1.-smoothstep(3.,24.,fall))*(1.-broke);
            base=mix(base,vec3(.17,.082,.036)*(.5+.9*fine.r),(chip?.3:.75)*rust);
            vec4 clump=texture(mineral,uv*vec2(.11,.043)+.03*fine.ra);
            float damp=.55*exp(-fall*.11)+.40*smoothstep(33.,26.,uv.y+.4*uv.x*step(0.,uv.x))+.35*streak;
            float moss=smoothstep(.62,1.12,.62*clump.r+.36*fine.a+.46*damp+.10*b.r)*(1.-.45*broke)*(chip?.5:1.);
            base=mix(base,vec3(.070,.068,.024)*(.40+1.2*fine.r),.72*moss);
            // Where the water stood it never dried out: darker, greener, and
            // drawn down in tongues.
            float drowned=(chip?0.:smoothstep(36.5,31.6,uv.y+5.*(blot.r-.5)+1.4*(weather.r-.5)))*(1.-broke);
            float tongue=smoothstep(.34,.70,.30*texture(mineral,vec2(uv.x*.151+.05*weather.r,uv.y*.021+.7)).r+.18*thread.r+.34*blot.b+.18*wide.a);
            base*=mix(vec3(1.),mix(vec3(.90,.87,.80),vec3(.38,.37,.335),tongue),drowned);
            base=mix(base,vec3(.052,.056,.020)*(.5+1.1*fine.r),drowned*.45*smoothstep(.50,.80,.5*blot.g+.3*clump.r+.2*fine.a));
            // A fresh break: pale paste, dark pits where stones let go.
            vec3 paste=albedo*vec3(1.12,1.04,.92)*(.30+.72*fine.r+.3*a.b)*mix(.28,1.,smoothstep(.05,.2,b.g))*(.72+.5*weather.b);
            // The lump over its eyes tore generations ago, and has been under since.
            if (chip) paste*=mix(vec3(.60,.61,.62),vec3(.40,.24,.13),.85*smoothstep(.46,.78,.5*blot.g+.5*wide.r))*mix(1.,.45,smoothstep(.42,.70,.6*weather.r+.4*clump.g));
            base=mix(base,paste,broke*.86);
            float spall=1.-smoothstep(.028,.105,a.g+.12*(weather.r-.41));
            base*=1.-.40*spall;
            // The top edge is worn round and bleached by feet and rain.
            float edge=chip?0.:(1.-smoothstep(.1,.9,abs(fall-.35)+.7*fine.r))*(1.-broke);
            base*=1.+.55*edge;
            float cut=9.;
            if (!chip) {
                vec2 q=uv+1.3*(wide.ra-.5)+.55*(texture(mineral,uv*.17).ra-.5)+.26*(fine.ra-.5);
                const vec2 way[17]=vec2[17](vec2(4.2,48.2),vec2(7.4,46.4),vec2(7.7,43.5),vec2(10.6,41.8),vec2(13.2,39.9),vec2(17.6,41.),
                    vec2(16.,36.2),vec2(11.4,33.6),vec2(5.6,32.2),vec2(-.6,31.4),
                    vec2(-23.6,26.4),vec2(-22.3,30.2),vec2(-17.2,31.6),
                    vec2(-14.8,47.),vec2(-13.6,43.4),vec2(-9.2,41.7),vec2(-7.9,38.1));
                for (int i=0;i<16;i++) {
                    if (i==5 || i==9 || i==12) continue;
                    vec2 v=way[i+1]-way[i],w=q-way[i];
                    cut=min(cut,length(w-v*clamp(dot(w,v)/dot(v,v),0.,1.))*(1.6-1.1*fine.b));
                }
            }
            float crack=1.-smoothstep(.02,.10+.0011*dist,cut),bruised=1.-smoothstep(.1,.9,cut);
            base*=(1.-.88*crack*(1.-broke))*(1.-.30*bruised*(1.-broke));
            float close=1.-smoothstep(9.,38.,dist);
            height=.075*aggregate*close+.05*fine.r*(.3+.7*close)+.012*pour-.022*spall-.10*crack+broke*(.10*fine.r+.05*a.r);
            // Fifty years of high water dried on it at one level.
            float rag=uv.y-36.18+.5*(weather.a-.5)+.55*(run.r-.5)+.5*(b.r-.5);
            float chalk=chip?0.:(1.-smoothstep(.16+.4*run.g,.42+.4*run.g,abs(rag)))*smoothstep(.24,.46,fine.r+.3*a.r);
            // Some of it has since run down.
            float ran=chip?0.:smoothstep(.44,.66,.6*run.r+.4*fine.g)*(1.-smoothstep(0.,3.4*run.a,36.18-uv.y))*step(uv.y,36.18);
            chalk=max(chalk*(.55+.45*smoothstep(.25,.5,fine.g)),.42*ran);
            base=mix(base,vec3(.66,.61,.54)*(.62+.5*b.r),chalk);
            float below=chip?0.:smoothstep(36.4,35.6,uv.y+.8*(weather.r-.5));
            base*=1.-.30*below*(1.-chalk);
            wet=.5*stain*(1.-chalk)*(1.-broke);
            shine=vec3(.024+.034*wet); power=20.+200.*wet;
        } else if (IS(THROAT)) {
            // The bore of the furnace, seen through a lid the size of its mouth
            // and nine metres deep: iron, then dark, then the fire at the end.
            vec3 z=normalize(abs(N.y)>.9*length(N)?vec3(N.x,0.,1.):N),y=normalize(vec3(0.,1.,0.)-z*z.y),x=cross(y,z);
            vec3 d=vec3(dot(-V,x),dot(-V,y),dot(-V,z));
            vec2 o=local.xy*1.95;
            float A=max(1e-5,dot(d.xy,d.xy)),B=dot(o,d.xy),C=dot(o,o)-3.81;
            float t=(-B+sqrt(max(0.,B*B-A*C)))/A,deep=-t*d.z,far=9.;
            bool end=deep>far;
            if (end) { t=far/max(.05,-d.z); deep=far; }
            deep=max(0.,deep);
            vec3 at=vec3(o,0.)+d*t;
            // Tongues of it, drawn out along the bore and licking up its end: one
            // fire in one space, or the edge of that end shows as a ring.
            float low=.5-.5*at.y/1.95,heat=albedo.r;
            vec4 roil=volume(vec3(at.x*1.5,at.y*.62-time*3.1,time*1.3+.32*(far-deep)));
            vec4 lick=volume(vec3(at.x*4.1+3.*roil.r,at.y*1.5-time*7.3,time*2.1+9.+.7*(far-deep)));
            float fire=clamp(.62*roil.r+.45*lick.g+.55*(low-.62)+.16*(heat-.4),0.,1.);
            // It lies along the floor of the bore and leaves the roof black.
            float burn=smoothstep(.20,1.,deep/far+.5*heat*(low-.35))*mix(.22,1.2,low);
            vec3 flame=mix(vec3(.34,.012,.002),mix(vec3(2.3,.30,.018),vec3(4.6,1.9,.36),smoothstep(.56,.80,fire)),smoothstep(.30,.60,fire));
            base=mix(vec3(.030,.016,.013),vec3(.050,.010,.008),smoothstep(0.,2.5,deep))*(.5+.8*roil.b);
            // Brightest at its heart, so that no edge of the bore is seen in it.
            float heart=mix(.22+.3*heat,1.,end?1.-smoothstep(.25,1.,length(at.xy)/1.95):0.);
            glow=flame*burn*burn*heart*(.16+1.7*heat)*(1.-albedo.b);
            shine=vec3(.02); power=30.; work=.4*exp(-.9*deep);
#if ROOMS
        } else if (IS(GROWN)) {
            // The way through the fire (safe_road): leaf, root and bell, lit from
            // inside. Light runs down the veins, away from the gate.
            vec3 code=sqrt(albedo);
            float out_=30.*code.r,lit_=code.g;
            if (dot(n,V)<0.) n=-n;
            const vec3 cool=vec3(.085,1.,.62);
            if (code.b>.9) {
                vec2 st=leafUV;
                // It comes to a point, and its edge is a little torn.
                vec4 worn_=texture(mineral,vec2(st.y*.37+.13*code.r,.31*sign(st.x)));
                float limit=(1.-.93*pow(clamp((st.y+.10)/1.10,0.,1.),1.9))*(.965+.09*(worn_.a-.5)),across=abs(st.x)/limit,s=out_+1.1*(st.y+1.);
                if (across>1.) discard;
                vec4 cell=texture(mineral,st*vec2(.31,.19)+.07*code.r),fine_=texture(mineral,st*vec2(1.3,.9)+.31*code.r);
                // Long veins that leave the stalk together, bow out and meet again.
                float bow=across*5.2+.12*(cell.a-.5),lane=abs(fract(bow+.5)-.5),lod=1.-smoothstep(.25,.7,fwidth(bow));
                float vein=(1.-smoothstep(.03,.15,lane))*step(.35,bow)*lod*(1.-.45*across);
                float rib=1.-smoothstep(.03,.085,across*limit);
                                float beat=.5+.5*cos(6.2832*(s*.29-time*1.55)),run=beat*beat*beat*beat;
                float tip=smoothstep(-1.,-.45,st.y),rim=smoothstep(.86,.97,across);
                base=mix(vec3(.004,.052,.034),vec3(.012,.135,.078),cell.r)*(.55+.45*tip);
                // The flesh of it is lit too, thickest between the veins.
                float groove=smoothstep(.0,.34,lane)*lod+.5*(1.-lod);
                float flesh=(.16+.34*cell.a*cell.a+.14*fine_.r)*(.50+.50*tip)*(.66+.5*groove);
                glow=cool*flesh*(.80+.55*run)*lit_;
                glow+=vec3(.25,1.,.76)*max(rib,vein)*(.55+3.2*run)*lit_*(.45+.55*tip);
                glow+=vec3(.30,1.,.74)*rim*(.62+.9*run)*lit_*(.4+.6*tip);
                height=.010*(vein+1.5*rib)+.004*fine_.r;
                shine=vec3(.045); power=70.; wrap=.3;
            } else if (code.b>.7) {
                // The vine in the air: a plain leaf, broad below the middle, one
                // rib and a few side veins, all quieter than the flesh of it.
                // Cut well inside the mesh, which has only a few corners.
                float v=.5+.55*local.y,edge=v<=0.||v>=1.?0.:2.42*pow(v,.72)*(1.-v)*(1.+.035*sin(v*47.)),across=abs(local.x)/max(edge,.001);
                if (across>1. || edge<.035) discard;
                vec4 cell=texture(mineral,local.xy*vec2(.31,.19)+.07*code.r),fine_=texture(mineral,local.xy*vec2(1.3,.9)+.31*code.r);
                float q=v*6.5-1.9*abs(local.x)-.5*step(0.,local.x),lane=abs(fract(q)-.5),lod=1.-smoothstep(.2,.6,fwidth(q));
                float rib=1.-smoothstep(.5,1.,abs(local.x)/(.050*(1.15-v)));
                float vein=(1.-smoothstep(.02,.09,lane))*lod*(1.-.6*across);
                float s=out_+v,beat=.5+.5*cos(6.2832*(s*.29-time*1.55)),run=beat*beat*beat*beat;
                // Darker to the rim, so that one leaf stands off the next.
                // The two halves lie at an angle to each other, and the flesh
                // swells between the veins.
                float flesh=(.34+.40*cell.a+.16*fine_.r)*(1.-.70*smoothstep(.30,1.,across))*(.55+.45*smoothstep(0.,.55,v));
                flesh*=mix(1.12,.62,smoothstep(-.03,.03,local.x))*(1.-lod*.38*(1.-smoothstep(.0,.30,lane)));
                base=vec3(.012,.13,.06)*(.6+.8*cell.r);
                glow=vec3(.055,.80,.32)*flesh*(.55+.45*max(dot(n,normalize(vec3(.3,.9,.3))),0.))*(1.+.30*run)*lit_;
                glow+=vec3(.20,.62,.36)*max(rib,.42*vein)*(.8+.5*run)*lit_;
                height=.006*(vein+1.5*rib)+.003*fine_.r;
                shine=vec3(.05); power=60.; wrap=.3;
            } else if (code.b>.4) {
                // Bark the colour of wet slate, split along its length.
                float turn=atan(local.z,local.x)*.318,s=out_+.92*local.y;
                vec4 cord=texture(mineral,vec2(turn*.9+.13*s,s*.21));
                float split_=1.-smoothstep(.03,.17,abs(fract(turn*2.+.55*s+.5*(cord.a-.5))-.5));
                float beat=.5+.5*cos(6.2832*(s*.29-time*1.55)),run=beat*beat*beat*beat;
                base=vec3(.034,.034,.024)*(.45+1.1*cord.r);
                glow=cool*split_*(.55+2.6*run)*lit_+cool*.03*lit_*(.4+cord.r);
                height=.012*cord.r-.02*split_;
                shine=vec3(.025); power=40.; wrap=.2;
            } else {
                vec2 st=leafUV;
                float thread=1.-smoothstep(.04,.3,abs(fract(st.x*4.)-.5)),deep_=smoothstep(.9,-.9,st.y);
                base=vec3(.10,.36,.27);
                glow=mix(vec3(.16,1.25,.86),vec3(1.35,3.5,2.7),deep_)*(.72+.5*thread*deep_)*lit_*(.9+.18*sin(time*5.+out_));
                shine=vec3(.03); power=40.; wrap=.4;
            }
        } else if (IS(MOLTEN)) {
            // Iron running over stone. Its own metres: x across, s down the lane.
            vec3 code=floor(sqrt(albedo)*255.+.5);
            if (dot(n,V)<0.) n=-n;
            float lane=code.r*.137,s=(code.g+local.y)*2.3+lane*5.,x=(local.x-.5)*2.*(.62+.035*(code.g+local.y));
            vec4 way=texture(mineral,vec2(s*.031,lane)),bank=texture(mineral,P.xz*.23),grit=texture(mineral,P.xz*.83);
            x+=.34*(way.r-.5)+.10*(bank.a-.5);
            // Pools and narrows, and a ragged shore.
            float wide=.235+.16*(way.a-.5)+.13*(bank.r-.5)+.045*(grit.r-.5),in_=wide-abs(x);
            float burnt=.33+.34*(bank.a-.5)+.30*(grit.a-.5);
            if (-in_>burnt) discard;
            float heat=code.b/255.,iron=smoothstep(-.012,.020,in_);
            // It drags along its banks and runs down its middle.
            float pace=time*(.55+.75*smoothstep(0.,.22,in_));
            vec4 slow=texture(mineral,vec2(x*.62+lane,(s-time*.62)*.23)),quick=texture(mineral,vec2(x*1.7+lane,(s-time*1.35)*.47));
            float scum=smoothstep(.46,.60,.62*slow.r+.38*quick.a+.20*(1.-smoothstep(.0,.16,in_))-.05);
            float seam=1.-smoothstep(.02,.14,abs(.62*slow.r+.38*quick.a-.47));
            float hot=(.80+.30*(quick.r-.5)+.16*seam-.36*scum*(1.-seam)-.24*(1.-smoothstep(0.,.09,in_)))*(.35+.65*heat);
            vec3 molten=vec3(3.9*pow(hot,1.9),1.75*pow(hot,3.6),.42*pow(hot,7.));
            // The stone: black where it burnt, still red in its cracks near the bank.
            float near_=exp(-7.5*max(0.,-in_)),crack=1.-smoothstep(.02,.12,abs(grit.g-.42)+.22*(1.-near_));
            vec3 ember=vec3(.85,.060,.004)*near_*near_*(.12+1.1*crack)*heat;
            base=mix(vec3(.0045,.0036,.0034)*(.4+1.4*grit.r),vec3(.022,.011,.008),iron);
            glow=mix(ember,molten*mix(.25,1.,heat),iron);
            height=iron*(.055*sqrt(clamp(in_/.24,0.,1.))+.012*scum)+(1.-iron)*(.03*grit.r+.03*bank.a);
            shine=vec3(mix(.008,.09,iron)); power=mix(24.,120.,iron*scum);
#endif
        } else if (IS(HORN_PLATE)) {
            // A tooth. The colour says which one, and how far along it this
            // piece begins and ends. Dense and dull, laid down in fine rings
            // across it, never in a grain along it; brown at the neck, thin
            // enough at the worn end for light to come through, and in at the
            // root a wet dark gum that has crept up it.
            vec3 code=sqrt(albedo);
            float up_=mix(code.g,code.b,local.y),turn=atan(local.z,local.x)*.31831,face=abs(turn);
            vec4 cloud_=volume(vec3(local.xz*21.,up_*8.+code.r*40.)),pit=volume(vec3(local.xz*74.,up_*31.+code.r*17.));
            float ring=volume(vec3(face*3.,code.r*23.,up_*64.+3.*cloud_.r)).r,worn_=smoothstep(.70,1.,up_+.14*(cloud_.a-.5));
            float stain=clamp(smoothstep(.66,.10,up_+.55*(cloud_.r-.5))+.30*smoothstep(.50,.80,cloud_.g),0.,1.);
            base=mix(vec3(.47,.425,.335),vec3(.150,.090,.050),stain)*(.80+.26*ring+.18*pit.r);
            base=mix(base,vec3(.50,.495,.455),.75*worn_);
            base*=1.-.40*smoothstep(.62,.80,pit.a);
            transmit=.55*worn_; wrap=.12+.22*worn_;
            shine=vec3(.040); power=46.+60.*worn_; height=.0035*ring+.006*pit.r;
            float gum=1.-smoothstep(.0,.05,up_-.13-.13*(cloud_.a-.35)-.05*(pit.r-.5));
            base=mix(base,mix(vec3(.060,.005,.009),vec3(.17,.017,.020),pit.r)*(.7+.6*cloud_.r),gum);
            height=mix(height,.030+.012*pit.r,gum); power=mix(power,340.,gum); shine=mix(shine,vec3(.075),gum); wet=gum;
        } else if (IS(EYE)) {
            // One wet eye. local is the ball itself, looking down +z.
            float r=length(local.xy)/max(.001,length(local));
            float side=step(0.,local.z);
            vec4 vein=texture(mineral,local.xy*.61+.2);
            float iris=side*(1.-smoothstep(.46,.52,r)),hole=side*(1.-smoothstep(.19,.23,r));
            float ray=texture(mineral,vec2(atan(local.y,local.x)*.41,r*.13)).r;
            base=mix(base*mix(vec3(1.),vec3(.5,.13,.09),max(smoothstep(.55,.95,r),1.-smoothstep(.02,.2,vein.g))),mix(vec3(.46,.14,.012),vec3(.95,.46,.070),ray)*(1.15-1.1*r),iris);
            base*=1.-.75*side*smoothstep(.40,.47,r)*(1.-smoothstep(.50,.60,r));
            base=mix(base,vec3(.004),hole);
            shine=vec3(.07); power=1400.; wet=1.;
            // It throws back what light there is, as a bull's does at night.
            glow=base*(1.7*iris*(1.-hole)+.04*side);
        } else if (IS(TREAD_PLATE)) {
            // Raised square ribbing and a second, finer diagonal tread.
            vec2 cell=uv/vec2(.092,.162);
            vec2 pitch=abs(fract(cell)-.5);
            float bevel=max(pitch.x,pitch.y);
            float ribs=smoothstep(.337,.432,bevel);
            float lod=smoothstep(.13,.62,max(fwidth(cell.x),fwidth(cell.y)));
            ribs=mix(ribs,.41,lod);
            float grip=smoothstep(.37,.48,abs(fract(cell.x+cell.y)-.5))*(1.-lod);
            float rust=smoothstep(.53,.83,.54*a.a+.33*b.r+.13*grains);
            float puddle=smoothstep(.33,.64,.54*a.a+.46*a.r);
            vec4 scale=texture(mineral,uv*.039);
            float rain=smoothstep(.31,.74,scale.a*.73+scale.r*.27);
            base=mix(base,vec3(.18,.063,.018),rust)*(.108+.64*ribs+.18*grip)*(.41+b.r);
            base*=mix(vec3(.42,.47,.55),vec3(1.26,1.02,.87),rain);
            height=.008*ribs+.0023*grip+.0021*b.r;
            wet=(.25+.61*ribs)*(1.-rust)*(.43+.57*puddle)*(1.-.36*lod);
            shine=mix(vec3(.029),vec3(.22,.23,.24),wet);
            power=39.+310.*wet;
        } else if (IS(FALLING_WATER) || IS(FALLING_BLOOD)) {
            // Stretch the descending eddies as they accelerate. Separate
            // the fixed spines at the lip from the turbulence below it.
            float u=P.x+.32*P.z;
            float age=sqrt(max(.2,35.-P.y));
            float v=time*.63-age*.293;
            vec4 fall=texture(mineral,vec2(u*.047,P.z*.013+v*.18));
            vec2 ribbon=vec2(.31*u+.054*fall.a,.62*v+.028*fall.r);
            vec4 stream=texture(mineral,ribbon);
            vec4 strands=texture(mineral,ribbon*vec2(3.17,1.47)+stream.ar*.041);
            vec4 mist=volume(vec3(P.x*.47,v*3.3,P.z*.41)+fall.r*1.77);
            float impact=exp(-abs(P.y)*.32);
            float strand=smoothstep(.24,.78,.44*fall.a+.33*stream.r+.26*stream.a);
            // Ground-hugging spray turns back in the roller. Break up
            // the white line at impact with the downstream bubble field.
            float froth=smoothstep(.45,.82,.39*strand+.33*mist.r+.19*stream.r+.17*strands.a+impact*.34);
            if (P.y<2.7 && mesh==PATCH) {
                vec4 eddy=texture(mineral,(P.xz-vec2(0.,1.86)*time)*vec2(.38,.51)+mist.ra*.16);
                float boil=smoothstep(.18,.89,.31*mist.a+.37*eddy.r+.39*eddy.a);
                float foam=1.-smoothstep(.17,2.7,P.y);
                froth=mix(froth,.24+.76*boil,foam);
                n=normalize(n+(eddy.raa-.5)*(.69*foam));
            }
            float veins=smoothstep(.39,.81,.66*strands.a+.34*stream.a);
            height=.11*fall.a+.034*stream.r+.074*mist.r+.013*strands.r;
            if (IS(FALLING_BLOOD)) {
                base=mix(vec3(.041,.0004,.001),vec3(.49,.0017,.005),strand)*(.44+.67*veins+.31*stream.r);
                base=mix(base,vec3(.47,.064,.047),froth*(.08+impact*.39));
                glow=base*vec3(.224,.04,.022);
                shine=vec3(.041); power=237.; wrap=.13;
                if (P.x<-60. && P.z<-118. && P.z>-700.) { base=base*.8+vec3(.035,.0004,.0006)*strand; glow*=.8; shine=vec3(.018); power=70.; }
            } else {
                base=mix(vec3(.014,.068,.084),vec3(.41,.53,.56),froth)*(.35+.61*veins+.26*mist.r);
                glow=vec3(.084,.171,.226)*(.1+froth*.76+impact*.38);
                shine=vec3(.023); power=137.; wrap=.22;
                // No blue: what comes out of the dam's head, painted along the jet
                // by the place each patch has in it, blood first and then water.
                if (albedo.b==0. && mesh==PATCH) {
                    ivec2 at=ivec2(sqrt(albedo.rg)*255.+.5);
                    float lane=(float(at.x-1)+local.y)/16.,down=(float(at.y/32)+local.x)/8.,clean=float(at.y%32)/31.,run=.9*down-1.7*time;
                    float big=texture(mineral,vec2(lane+.09*sin(5.*down-4.*time),run*.41)).r,rope=texture(mineral,vec2(lane*3.+.3*big,run*.8)).a;
                    float fine=texture(mineral,vec2(lane*8.+.5*rope,run*2.1)).r,bead=texture(mineral,vec2(lane*23.+fine,run*6.7)).a;
                    // Where every lane comes together at the root it is one boil.
                    float root=smoothstep(.13,.02,down);
                    float body2=.33*big+.31*rope+.22*fine+.14*bead,cut=mix(.12,.62,smoothstep(.1,1.,down));
                    rope=mix(rope,.5,root); fine=mix(fine,.5,root); bead=mix(bead,texture(mineral,P.xy*.9+time*.7).r,root);
                    if (body2<cut) discard;
                    float foam=smoothstep(.40,.70,.42*rope+.30*fine+.28*bead+.12*down-.35*min(.2,body2-cut));
                    float red=1.-smoothstep(-.18,.18,clean*1.36-.18-big*.9+.25*(rope-.5));
                    vec3 gore=mix(vec3(.11,.0012,.003),vec3(.42,.008,.013),smoothstep(.25,.7,rope))+vec3(.42,.19,.16)*foam*foam;
                    base=mix(mix(vec3(.07,.10,.115),vec3(.60,.68,.70),foam),gore,red);
                    glow=base*mix(.12,.20,red); n=normalize(n+vec3(1.3*(fine-.5),1.1*(rope-.5),.9*(bead-.5)));
                    height=.03*rope+.015*bead; shine=vec3(.06); power=240.; wrap=.25;
                }
                // Pure white: a torrent with the air beaten into it.
                // It falls in clots that string out, wander into each other and
                // tear, thin at the edges and white only where it is beaten.
                if (albedo.r>.99) {
                    float drop=sqrt(max(.2,48.-P.y)),fallen=time*.95-.30*drop,side=abs(local.y-.5)*2.,far=smoothstep(2.,6.5,drop);
                    // Green for how much of it is missing. A joined sheet knows
                    // its own column and row as well (dam_lake), since where it
                    // turns side on, down is no longer down.
                    float mass=1.-albedo.g,rim=0.; bool joined=albedo.g<.99 && albedo.b>.4;
                    if (joined) {
                        vec2 at=floor(sqrt(albedo.gb)*255.+.5);
                        float thin=(225.-7.5*mod(at.x,13.))/255.;
                        float row=floor(at.x/13.)+local.x;
                        u=(at.y-200.+local.y)*2.9; fallen=time*1.15-.185*row; far=smoothstep(2.,16.,row);
                        mass=albedo.r>.996?1.-thin*thin:0.;
                        // Over the crest, against the sky, it is only spray.
                        rim=(1.-smoothstep(.04,.42,abs(dot(N,V))))*(1.-smoothstep(3.,9.,row));
                    }
                    float bend=texture(mineral,vec2(u*.061,fallen*.30)).r-.5,kink=texture(mineral,vec2(u*.23+.3*bend,fallen*.83)).a-.5;
                    float w=u+2.6*bend+.75*kink;
                    float clot=texture(mineral,vec2(w*.083,fallen*.41)).r,rope=texture(mineral,vec2(w*.31,fallen*.77+.1*clot)).a;
                    float hair=texture(mineral,vec2(w*1.13+.12*rope,fallen*1.31)).r,drip=texture(mineral,vec2(w*3.3,fallen*3.4)).a;
                    float body2=.36*clot+.30*rope+.21*hair+.13*drip;
                    float grain=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
                    float cut=.372+.055*far+(mass>0.?0.:.34*pow(side,5.))+(albedo.b<.4?(mass>0.?.30+.42*local.x:.42)*local.x*local.x:0.)-.42*mass+.38*rim;
                    if (body2+.022*(grain-.5)<cut) discard;
                    float thick=smoothstep(0.,.17,body2-cut),air=smoothstep(.10,.75,thick*(.35+.9*hair)+.35*(drip-.5));
                    if (mass>0.) air=mix(air,smoothstep(.36,.66,body2+.25*(drip-.5)),.85);
                    base=mix(vec3(.085,.115,.130),vec3(.62,.70,.72),air)*(joined?vec3(.56,.68,.75):vec3(1.)); glow=vec3(.010,.014,.016)+vec3(.105,.125,.132)*air*air;
                    n=normalize(n+vec3(1.5*(hair-.5)+.8*(rope-.5),.5*(drip-.5),0.));
                    height=.03*hair+.012*drip; shine=vec3(.05); power=90.;
                }
            }
            wet=.26+.69*veins;
        } else if (IS(WATER_MIST)) {
            vec4 spray=texture(mineral,local.xy*.87+.39*local.z+time*vec2(.015,.13));
            base=mix(base,vec3(.74,.84,.96),.39)*(.67+.55*spray.r);
            height=.009*spray.r;
            wrap=.83; shine=vec3(.014);
            glow=base*vec3(.117,.143,.17);
        } else if (IS(WET_BLACK)) {
            vec4 spill=volume(local*vec3(4.,1.8,4.));
            base=vec3(.001,.0014,.002)+base*.041;
            oil=.77+.23*spill.a;
            height=.0012*spill.r;
            power=840.; shine=vec3(.082,.091,.104);
        } else if (IS(LAVA)) {
            vec2 flow=uv*vec2(.36,.22)+vec2(time*.015,time*.087);
            vec4 pool=texture(mineral,flow+.045*b.rr);
            float hot=smoothstep(.27,.8,pool.r+.44*(1.-pool.g));
            base*=.15; height=pool.r*.14;
            glow=mix(vec3(.27,.009,.001),vec3(4.9,.91,.044),hot*hot)*(.6+pool.a);
        } else if (IS(IRON) || IS(BRASS) || IS(ENAMEL) || IS(STEEL)) {
            // Full blue: a bar with the fire in it, red as hot as it is at one
            // end of the piece, green at the other (dam_gate).
            bool forged=IS(STEEL) && mesh==PATCH && albedo.b>.98;
            if (forged) base=vec3(.050,.029,.019);
            vec4 worn=texture(mineral,uv*(gun?4.7:1.49));
            float scrape=texture(noiseMap,uv*vec2(.046,1.42)).g;
            float oxide=worn.r*.57+grains*.28+scrape*.15;
            float edge=mesh==BOX?smoothstep(.14,.48,min(weight.x+weight.z,min(weight.x+weight.y,weight.y+weight.z))):0.;
            float scar=smoothstep(.68,.88,scrape*.64+worn.a*.36);
            base*=.16+.87*oxide;
            height=(oxide-.5)*(gun?.00138:.006);
            shine=IS(ENAMEL)?vec3(.064):mix(vec3(.16),base,.56)+.12;
            shine+=.24*scar+.075*edge;
            power=IS(ENAMEL)?94.:24.+167.*oxide;
            vec3 R=reflect(-V,n);
            vec3 env=mix(vec3(.165,.046,.02),vec3(.23,.3,.42),R.y*.5+.5);
            if (gun) env+=vec3(.65,.75,.88)*pow(max(0.,dot(R,normalize(vec3(-.55,1.,.24)))),7.);
            glow+=env*(.022+.47*pow(1.-abs(dot(n,V)),3.))*shine;
            glow+=vec3(.028,.024,.021)*edge;
            if (!gun) {
                vec4 leach=texture(mineral,uv*vec2(.281,.047));
                float rust=smoothstep(.49,.81,.32*oxide+.51*leach.a+.27*leach.r-.22*edge);
                float oxideBed=smoothstep(.004,.24,worn.g);
                vec3 scale=mix(vec3(.048,.015,.009),vec3(.21,.063,.026),oxideBed);
                base=mix(base,scale*(.47+1.13*worn.a),rust*(IS(BRASS)?.49:.91));
                if (IS(STEEL)) base*=vec3(.62,.78,.95);
                shine*=1.-.66*rust;
                height+=.0072*rust*(leach.r+.55*oxideBed);
                wet=(.38+.37*oxide)*(1.-.82*rust);
                if (forged) {
                    // It shines out from under its scale, which is darker, and
                    // cools first along the corners.
                    float skin=smoothstep(.30,.62,.55*leach.r+.45*worn.a),rim=smoothstep(.36,.5,abs(local.x-.5));
                    float hot=max(0.,mix(sqrt(albedo.r),sqrt(albedo.g),local.y)*(1.-.10*rim)-.17*skin*(1.-.4*sqrt(albedo.g))-.05*worn.g);
                    glow+=vec3(5.2*pow(hot,2.3),2.7*pow(hot,4.3),.62*pow(hot,8.));
                    shine*=1.-.8*min(1.,1.6*hot); wet*=1.-min(1.,2.*hot);
                }
            }
        } else if (IS(BLOOD) || IS(POOLED_BLOOD)) {
            // No blue at all: a sheet thrown into the air, going to threads.
            // Its green is how far gone it is, a quarter of the scale for all.
            if (mesh==PATCH && albedo.b==0. && albedo.r<.04) {
                // Thin blood drawn over a floor. Its colour is its place in the
                // flow: across it in red, along it and how strongly in green.
                ivec2 at=ivec2(sqrt(albedo.rg)*255.+.5);
                float lane=(float(at.x-1)+local.x)/48.,along=(float(at.y/32)+local.y)/8.,on=float(at.y%32)/20.;
                float run=time*(.22+.2*on)+.02*texture(mineral,vec2(lane*5.,along*.6)).a;
                float thread=.45*texture(mineral,vec2(lane*7.,along*.31+run)).r+.33*texture(mineral,vec2(lane*23.,along*.62+run*1.6)).a
                    +.22*texture(mineral,vec2(lane*61.,along*1.4+run*2.7)).r;
                float cut=.66-.2*on+.3*smoothstep(.62,1.,along)+.3*smoothstep(.3,0.,along);
                if (thread<cut) discard;
                float edge=1.-smoothstep(0.,.07,thread-cut);
                base=vec3(.40,.012,.016)+vec3(.62,.38,.30)*edge*edge*on;
                n=normalize(n+vec3(2.6*(thread-.55),0.,1.9*(texture(mineral,vec2(lane*61.,along*1.4+run*2.7)).a-.5)));
            } else if (mesh==PATCH && albedo.b==0. && albedo.g>.25) {
                // Froth: thick on the crest that beats it up, veins behind it.
                vec2 at=P.xz+.9*(texture(mineral,P.xz*.06+vec2(0.,time*.05)).ra-.5);
                float wide=texture(mineral,at*.17-vec2(time*.03,0.)).r,fine=texture(mineral,at*.52+vec2(time*.05,0.)).a,bead=texture(mineral,at*1.9).r;
                float froth=.5*(1.-smoothstep(0.,.16,abs(wide-.5)))+.3*(1.-smoothstep(0.,.18,abs(fine-.5)))+.2*bead;
                float cut=mix(.12,.80,sqrt(local.y))+1.6*(sqrt(albedo.g)-.502);
                if (froth<cut) discard;
                float crest=1.-smoothstep(.04,.46,local.y);
                float air=smoothstep(0.,mix(.34,.14,crest),froth-cut)*(.45+.8*bead*bead+.25*crest);
                // Given back what the red below will take out of it.
                base=vec3(.40,.03,.03)+mix(vec3(.17,.026,.024),vec3(.56,.31,.25),crest)*air/vec3(.403,.0288,.0576);
                n=normalize(n+vec3(.8*(fine-.5),0.,.8*(bead-.5)));
            } else if (mesh==PATCH && albedo.b==0.) {
                vec2 at=vec2(P.x+.7*P.z,P.y+(albedo.r<.3?.41*P.z+9.*time:0.));
                float lace=.4*texture(mineral,at*vec2(.23,.07)-vec2(0.,time*.31)).r+.34*texture(mineral,at*vec2(.79,.25)-vec2(0.,time*.47)).a
                    +.26*texture(mineral,at*vec2(2.3,.81)-vec2(0.,time*.9)).r;
                float gone=.35+.95*sqrt(albedo.g);
                // Dark red runs down over something instead, thin at the sides.
                if (albedo.r<.3) gone+=.8*(local.y-.5)*(local.y-.5);
                if (lace<gone) discard;
                float edge=1.-smoothstep(0.,.09,lace-gone);
                base+=vec3(.55,.4,.3)*edge; n=normalize(n+vec3(.5*(lace-.5)));
            }
            // Hemoglobin in thick fluid absorbs almost all green and blue light.
            vec3 R=reflect(-V,n);
            float wet=pow(1.-clamp(dot(n,V),0.,1.),3.);
            float glint=pow(max(0.,dot(R,normalize(vec3(-.38,.82,.49)))),39.);
            float strip=exp(-abs(R.y-.43)*41.)*(.5+.5*R.z);
            base*=vec3(.84,.06,.12);
            shine=vec3(.065); power=390.;
            glow=vec3(.116,.0002,.0004)+vec3(.065,.009,.011)*wet;
            glow+=vec3(1.15,.78,.66)*(1.13*glint+.47*strip)*(.4+wet);
            if (IS(POOLED_BLOOD)) {
                height=.005*b.r; glow*=.36; base*=.48;
                // Old blood in the works lies dark; only fresh blood shines.
                glow*=mix(1.,smoothstep(.02,.30,albedo.r),waterworks(P)*(1.-garden));
#if UPLAND
                glow*=.45; // dried on the old kerbs, with the low sun straight across it
#endif
            }
        } else if (IS(BARK)) {
            // On the spillway's one old root the bark follows the wood.
            if ((mesh==SWEEP || mesh==ARCH) && P.z<-640. && P.z>-712.) uv=vec2(atan(local.z,local.x)*.62*max(radius,.2)+.31*sin(P.x*.7),P.x);
            // No blue: the great roots over the dam's crest. Furrowed the way they
            // grow, mossed on the back, and the sap in their veins gives light.
            if (albedo.b==0. && (mesh==SWEEP || mesh==ARCH)) {
                // Red and green are packed (root_tint, LitLane.tint).
                vec2 code=floor(sqrt(albedo.rg)*255.+.5);
                float id=floor(code.r/16.),low=code.r-16.*id,lane_=step(128.,code.g),grow=mix(code.g/127.,1.,lane_);
                bool over=id<9.5;
                // Round it by where its skin faces, along it in metres: so the
                // grain runs on from one piece into the next.
                float round_=(over?atan(N.z,N.y):atan(N.x,N.z))*.15915+id*.37,s=over?P.x+.3*P.z:P.y*1.1+.3*P.x;
                float folds=id<2.5?5.:over?3.:6.,coil=round_+.045*s*(mod(id,2.)<.5?1.:-1.);
                vec4 broad=texture(mineral,vec2(coil*2.,s*.11+id*.31)),grain=texture(mineral,vec2(coil*folds+.22*broad.a,s*.46+id*.17)),nap=texture(mineral,vec2(coil*folds*2.,s*1.3)+.1*grain.rg);
                // It is roped with muscle, and the skin over that is cracked in plates.
                float rope=.5+.5*cos(6.2832*(coil*folds+.22*(broad.g-.5)+.10*sin(1.3*s+id)));
                float crack=smoothstep(.36,.52,.62*grain.r+.26*nap.a+.20*rope);
                base=mix(vec3(.020,.012,.008),mix(vec3(.125,.074,.040),vec3(.30,.215,.135),.55*nap.r+.45*rope*grain.g),crack)*(.60+.65*broad.r);
                float moss=smoothstep(.55,.97,n.y)*smoothstep(.50,.72,broad.g+.35*(nap.g-.5))*(1.-.6*rope);
                base=mix(base,vec3(.052,.085,.016)*(.45+1.2*nap.g),.75*moss);
                // It is dark where one goes under another.
                if (over) base*=mix(1.,smoothstep(1.05,.10,4.65*grow*clamp((15.12-abs(P.x-180.))/11.72,0.,1.)-P.y),.85);
                // The sap: a vein down the bottom of every fold, and twigs off it.
                float line_=abs(fract(coil*folds+.5+.16*(broad.r-.5)+.05*sin(2.1*s))-.5)*6.2832*radius/folds;
                float twig=abs(fract(coil*folds*2.+.55*s+.30*(grain.a-.5))-.5)*3.1416*radius/folds;
                float wide_=.010+.022*broad.a,vein=max(1.-smoothstep(wide_*.4,wide_+fwidth(line_),line_),.7*(1.-smoothstep(wide_*.2,wide_*.7+fwidth(twig),twig)));
                float beat=.5+.5*cos(6.2832*(abs(P.x-180.)*.10+time*.42+.21*id)),run=beat*beat*beat*beat;
                glow=vec3(.52,.74,.13)*vein*(.05+.55*run)*grow;
                if (lane_>.5) {
                    // Here the fire will not come: the same veins, all of them open.
                    float cross_=(2.*(code.g-128.)+floor(low/8.)-127.5)*.10667;
                    float u=abs(P.x-180.-cross_*(1.+(P.z+783.28)*.0962)),on_=mod(low,8.)/7.*(1.-smoothstep(.95,1.03,u+.16*(crack-.7)*nap.g));
                    float go=.5+.5*cos(6.2832*(P.z*.29-time*1.55)),flow_=go*go*go*go,side_=smoothstep(.70,.94,u);
                    float sap=max(vein,.30*(1.-crack));
                    vec3 cool=vec3(.085,1.,.62);
                    glow=mix(glow,cool*(sap*(.75+2.2*flow_+1.1*side_)+(.03+.09*side_)*(.4+1.2*nap.r))+vec3(.2,.5,.4)*vein*flow_,on_);
                }
                height=.05*rope+.045*crack+.012*nap.r-.02*vein; shine=vec3(.035); power=30.; wrap=.12;
            } else {
                vec4 bark=texture(mineral,uv*vec2(1.16,.14));
                height=(bark.r+bark.g*.42)*.071+.014*b.g;
                base*=.13+1.03*bark.r+.37*bark.g;
            }
        } else if (IS(TORN_MUSCLE) || IS(BARE_FIBRE)) {
            vec3 pos=local*vec3(2.63,1.12,2.33);
            vec4 curd=volume(pos);
            vec4 strand=volume(pos*vec3(5.83,1.17,3.75)+.68*curd.rgb);
            float sinew=smoothstep(.18,.88,strand.a-.36*strand.g+.27*curd.r);
            base*=mix(vec3(.21,.092,.12),vec3(1.91,1.02,.77),sinew);
            height=.008*(sinew+.42*curd.g);
            wet=.91; shine=vec3(.092,.073,.068); power=380.;
            transmit=.64; wrap=.38;
            glow=base*vec3(.23,.088,.051);
        } else if (hide || IS(SINEW)) {
            // Object-space tissue volume. The coarse warp travels with a
            // flexor and steers both the capillaries and its compression folds.
            vec3 p=local+albedo*vec3(16.4,37.1,28.3);
            vec4 fat=volume(p*1.38);
            vec3 q=p+.33*(fat.gbr-.5);
            vec4 bruise=volume(q*vec3(3.4,2.1,3.4));
            vec4 pull=volume(q*vec3(9.4,2.7,8.7)+bruise.rgb*1.2);
            vec4 pore=volume(q*vec3(29.,18.,34.)+pull.bgr*2.);
            float fold=q.y*18.+2.4*sin(3.7*q.z+1.33*q.x)+5.2*bruise.a;
            float crease=pow(.5+.5*sin(fold),5.)*(1.-smoothstep(.82,3.,fwidth(fold)));
            float vein=1.-smoothstep(.014,.076,abs(bruise.g+.081*pull.b-.54));
            float line=1.-smoothstep(.02,.127,abs(pull.g+.13*pore.r-.57));
            float mottling=clamp(.47*bruise.b+.33*pull.a+.34*pore.r-.09,0.,1.);
            float pools=.63*fat.r+.25*bruise.r+.12*pull.a+.061*crease+.036*vein;
            oil=hide?smoothstep(.523,.618,pools):.12*smoothstep(.51,.68,pools);
            float pale=IS(SINEW)?smoothstep(.21,.41,base.g):0.;
            vec3 fiber=mix(vec3(.44,.33,.35),vec3(1.55,1.59,1.31),smoothstep(.24,.81,mottling));
            base*=mix(fiber,vec3(1.22),pale*.84);
            base*=1.-(.24*vein+.12*line+.36*crease)*(1.-.72*pale);
            base=mix(base,vec3(.0026,.0031,.0052)*(.42+1.6*pore.g),oil);
            float reliefScale=IS(DAM_HIDE)?.11:clamp(.014*sqrt(radius),.0016,.009);
            height=reliefScale*(.62*pull.r+.17*pore.r+.54*bruise.r-.38*crease-.083*vein+.34*oil);
            n=normalize(n+(pore.rgb-.5)*(.24-.096*oil));
            shine=mix(vec3(.058,.046,.041),vec3(.081,.095,.111),oil);
            power=mix(214.,891.,oil)*(.31+.89*pore.a);
            wrap=mix(.14,.31,pale);
            transmit=(1.-.92*oil)*(.31+.63*bruise.a);
            glow=base*pale*vec3(.16,.105,.056);
        } else if (IS(PALE_BONE) || IS(VEINED)) {
            // Object-locked anisotropic fibres and subdermal capillary beds.
            vec2 skin=local.xy+.38*local.z;
            vec4 dermis=texture(mineral,skin*.7);
            vec4 flesh=texture(mineral,skin*vec2(1.87,.36)+dermis.r*.068);
            float vein=1.-smoothstep(.004,.094,dermis.g);
            float bands=texture(mineral,skin*vec2(5.6,.53)+.045*flesh.r).r;
            vec4 pore=texture(mineral,skin*vec2(2.4,1.72)+.05*bands);
            float threads=1.-smoothstep(.009,.089,pore.g);
            height=.0068*(flesh.r+.63*bands+.32*vein+.1*threads);
            base*=.14+.94*flesh.r+.47*bands;
            if (IS(PALE_BONE)) {
                float stain=smoothstep(.47,.88,.44*flesh.r+.56*dermis.a);
                base*=mix(vec3(.22,.125,.077),vec3(.82,.71,.61),smoothstep(.015,.77,bands));
                base*=vec3(.89,.87,.82)-stain*vec3(.16,.35,.42)-.16*threads;
                shine=vec3(.046); power=81.;
            } else {
                base*=mix(vec3(1.),vec3(.28,.038,.074),min(1.,vein*.82+threads*.32));
                float film=pow(1.-clamp(dot(n,V),0.,1.),2.);
                float vascular=1.-clamp(vein*.67+threads*.56,0.,.88);
                float pulp=(.6+dermis.a)*(.56+flesh.r)*vascular;
                float pulse=1.+.24*sin(time*7.41+local.y*1.5);
                glow=vec3(1.29,.259,.027)*pulp*pulse*(1.-.76*film)*(.47+.85*bands);
                base*=vec3(.74,.32,.19);
                shine=vec3(.151); power=211.; wrap=.29;
            }
        }
        if (IS(DAM_HIDE) || IS(TIDE_CONCRETE)) {
            // The tide line peels off its counterpart on the wall. At the
            // wedged edges the bank rolls only a fraction of the distance.
            float load=IS(DAM_HIDE)?1.-.63*smoothstep(20.,42.,abs(P.x-epicenter.x)):0.;
            vec2 tide=vec2(P.x+.57*P.z,P.y-load*lift);
            vec4 scale=texture(mineral,tide*vec2(.054,.16));
            float edge=abs(tide.y-27.+.45*(scale.a-.5)+.46*(b.r-.5));
            crust=1.-smoothstep(.18,.83,edge-.68*(scale.r-.48)-.38*(scale.b-.4));
            crust*=.51+.46*smoothstep(.03,.29,b.g);
            crust*=1.-smoothstep(1.,9.,lift)*load*smoothstep(.51,.83,scale.a+.15*b.r);
            base=mix(base,vec3(.89,.834,.724)*(.61+.68*b.r),crust);
            shine=mix(shine,vec3(.025),crust);
            power=mix(power,23.,crust);
            oil*=1.-crust; transmit*=1.-crust;
            height+=.033*crust+.038*crust*b.r;
        }
        // Integrate the periodic metal strip over the pixel, so a distant
        // slope goes smoothly to its mean rather than beating against rows.
        if (mesh==BOX && (IS(TREAD_PLATE) || IS(FLAGSTONE)) && leafUV.y>.5) {
            float width=max(.018,fwidth(leafUV.x));
            vec2 ends=leafUV.x-.435+vec2(-.5,.5)*width;
            vec2 area=floor(ends)*.13+min(fract(ends),.13);
            float strip=clamp((area.y-area.x)/width,0.,1.);
            float lipWeight=strip*(1.-smoothstep(.17,.74,width));
            base=mix(base,vec3(.029,.019,.014)*(.51+1.06*a.b),strip);
            height=mix(height,.025,lipWeight);
            shine=mix(shine,vec3(.087),strip);
            power=mix(power,82.,strip);
        }
        n=relief(n,height);
#endif
#endif
    }
    // Broaden subpixel highlights by screen-space normal variance.
    vec3 dx=dFdx(n),dy=dFdy(n);
    float kernel=min(.16,.19*(dot(dx,dx)+dot(dy,dy)));
    power=max(1.,2./(2./(power+2.)+kernel)-2.);
    float facing=clamp(dot(n,V),0.,1.);
    vec3 L=gun?normalize(vec3(-.47,.94,.34)):solar[2];
    float vis=gun?1.:shadow(dot(normalize(N),L));
    vec3 sun=mix(vec3(2.13,1.58,1.38),vec3(3.15,2.58,1.59),garden);
    float open_=vis; vec3 glowing_=vec3(0.);
    vec3 hemi=mix(vec3(.072,.054,.048),vec3(.175,.204,.282),n.y*.5+.5);
    hemi=mix(hemi,mix(vec3(.161,.175,.063),vec3(.352,.479,.647),n.y*.5+.5),garden);
    if (living>0. && P.z < -716. && abs(P.x-180.)<52. && P.y<20. && !IS(RIVER)) {
        // The spill lights the cut side of the trees from underneath. The
        // two refracted bands move at different speeds over the same stone.
        float nearWater=(1.-smoothstep(19.,52.,abs(P.x-180.)))*smoothstep(716.,764.,-P.z);
        vec2 uv=P.xz*.071+P.y*vec2(.127,.073);
        vec4 a=textureLod(mineral,uv+vec2(time*.021,.0),.7);
        vec4 b=textureLod(mineral,uv.yx*.93+vec2(-time*.016,.08*a.a),.7);
        float veins=1.-smoothstep(.012,.084,abs(a.a+b.r-1.02));
        float graze=dot(n,normalize(vec3(.039*(180.-P.x),-.41,-.18)));
        hemi+=vec3(.26,.351,.28)*living*nearWater*(.21+max(.0,graze))*
              (.64+.65*veins)*(1.-smoothstep(.28,20.,P.y));
    }
    vis*=railed; wrap=max(wrap,raked);
    if (!gun && vis>.01) {
        vec2 cover=shadowUV.xy*.00084-vec2(.00095,.00026)*time;
        vec4 bank=textureLod(mineral,cover,1.);
        float cloud=smoothstep(.29,.72,.71*bank.a+.29*bank.r);
        vis*=1.-mix(.70,.36,garden)*cloud;
    }
#if !ROOMS
    // On the high road the eclipse shines in under the smoke: orange where it
    // gets in, in long bars, and between them only the cold top of the sky.
    float high_=gun?0.:highroad(P)*(1.-garden);
    if (high_>0.) {
        // Inside the court it is only what falls through the gate.
        float court=smoothstep(-27.,-25.,P.z);
        float bar=open_>.01 && court<1.?barred(P,normalize(N)):0.;
        // Between the walls of the lower road so low a sun would never come.
        bar=mix(bar,1.,smoothstep(-172.,-205.,P.x));
        vis=mix(vis,mix(open_*bar,.55*open_,court),high_);
        sun=mix(sun,vec3(6.6,3.5,1.85)*(IS(FLAG)?vec3(1.42,1.13,.80):IS(BASALT)?vec3(1.22,.97,.72):vec3(1.)),high_);
        float up=clamp(n.y*.5+.5,0.,1.);
        hemi=mix(hemi,mix(vec3(.066,.067,.082),vec3(.178,.188,.238),up*up)*(IS(FLAG) || IS(BASALT)?1.45:1.),high_);
        bounce*=1.-.55*high_;
        if (film>0.) {
            n=normalize(mix(n,normalize(N),.75*film*high_));
            shine=mix(shine,vec3(.055),film*high_); power=mix(power,170.,film*high_);
            base*=1.-.45*film*high_; glare=mix(glare,.75,film*high_);
        }
    }
#endif
    // After the dam the salt has greened over, thickest by the water.
    if (IS(SALTBED) && garden>0. && P.z<-100. && P.z>-640. && P.x>-20. && N.y>.6) {
        vec4 sward=texture(mineral,P.xz*.0061),blade=texture(mineral,P.xz*.043);
        base=mix(base,vec3(.085,.150,.036)*(.55+.9*blade.r),garden*.92*smoothstep(.40,.56,.7*sward.a+.3*blade.a));
    }
    // The pans take the light warmer than the stone does.
    if (IS(SALTBED) && P.z<-147. && P.z>-640. && P.x>-20. && P.y>13.) sun*=mix(vec3(1.22,.96,.74),vec3(1.),garden);
    // Shade on the spillway: a warm sky overhead, and little else.
    float here=gun?0.:waterworks(P)*(1.-garden);
    float shade_=gun?0.:max(here,basin(P)*(1.-garden));
    if (shade_>0. && (KIND==2 || IS(SALT_CRUST) || IS(BARK) || (IS(CURRENT) && !heavy))) {
        hemi=mix(hemi,mix(vec3(.082,.052,.041),vec3(.172,.124,.114),pow(clamp(n.y*.5+.5,0.,1.),1.4)),shade_);
        bounce*=1.-.35*shade_;
        // Indoors there is only what the roof lets in: cold, weak, and gone a
        // few metres down. Warmth comes with the lamps and the one shaft.
        float in_=hall(P);
        if (in_>0.) {
            float roof=smoothstep(4.,52.,P.y);
            vec3 cold=mix(vec3(.016,.021,.030),mix(vec3(.058,.069,.088),vec3(.150,.150,.170),roof),pow(clamp(n.y*.5+.5,0.,1.),1.3));
            hemi=mix(hemi,cold,in_);
            bounce=mix(bounce,min(bounce,vec3(.014,.017,.023)),in_);
        }
        // Down in the basin it comes off wet concrete, and is colder.
        hemi=mix(hemi,mix(vec3(.047,.049,.057),vec3(.142,.135,.146),n.y*.5+.5),.85*basin(P)*smoothstep(52.,30.,P.y));
        // At its foot the shade is the sky's, not the salt's.
        hemi=mix(hemi,mix(vec3(.046,.046,.052),vec3(.138,.128,.136),n.y*.5+.5),.75*forebay(P));
        // Close under the dam the only light left is the cold top of the sky.
        float under=forebay(P)*smoothstep(-772.,-804.,P.z);
        hemi=mix(hemi,mix(vec3(.030,.034,.044),vec3(.078,.090,.118),n.y*.5+.5),.85*under);
        bounce*=1.-.6*under;
    }
#if !ROOMS
    if (film>0. && high_>0.) {
        // What lies wet gives the sky back, and most of it low down.
        vec3 r=reflect(-V,n);
        float back=.04+.96*pow(1.-max(0.,dot(n,V)),5.);
        float toward=pow(max(0.,dot(normalize(r.xz+1e-5),normalize(L.xz))),6.);
        glowing_=film*high_*min(back,.55)*mix(vec3(.16,.060,.055),vec3(.95,.36,.15),exp(-5.*max(0.,r.y))*(.35+.65*toward));
    }
#endif
    // The way in to the pool runs under eight metres of concrete.
    float throat=smoothstep(162.,166.,P.x)*smoothstep(184.,180.,P.x)*smoothstep(-713.,-719.,P.z)*smoothstep(-733.,-729.,P.z)*smoothstep(11.,7.,P.y)*here;
    hemi*=1.-.80*throat; bounce*=1.-.85*throat;
    if (gun) { hemi+=vec3(.07,.074,.095); sun=vec3(.81,.99,1.23); }
    float rim=pow(1.-facing,3.);
    vec3 shaded=glowing_+base*(hemi+bounce)+vis*sun*lit(L,n,V,base,shine,power,wrap);
    float dusk=0.;
    if (here>0.) {
        {
            vec3 K=afterglow[2];
            float cosine=dot(normalize(N),K);
            if (cosine>0. || wrap>.1) dusk=here*glowing(P,normalize(N)*sign(cosine));
            // The wall itself stands in its own shade: whatever is in front of
            // it, stone or skin, has a dark ground behind it.
            dusk*=(1.-forebay(P)*smoothstep(-781.,-800.,P.z))*(1.-hall(P));
            dusk*=1.-.92*looming(P);
            if (dusk>0.) shaded+=dusk*vec3(2.20,1.49,1.13)*lit(K,n,V,base,shine,power,wrap);
        }
    }
#if !ROOMS
    // Black iron in the cold shade keeps its shape by its turned edges.
    if (IS(DULL_IRON) && high_>0.) shaded+=high_*(.32*rim*(1.-.75*max(0.,n.y))+.004)*vec3(.17,.18,.23);
#endif
    shaded+=rim*shine*mix(vec3(.26,.22,.29),vec3(.33,.5,.46),garden);
#if ROOMS
    if (!gun && hall(P)>0. && garden<1.) {
        if (dot(N,skylight[2])>0. || wrap>.1) {
            float beam=(1.-garden)*shafted(P,normalize(N));
            if (beam>0.) shaded+=beam*SHAFT_LIGHT*lit(skylight[2],n,V,base,shine,power,wrap);
        }
    }
    if (polish>0.) {
        vec3 r=reflect(-V,n);
        vec3 f=shine+(1.-shine)*.8*pow(1.-facing,5.);
        shaded+=polish*f*overhead(P,r,.9/sqrt(power))*mix(vec3(1.),vec3(.8,1.1,1.3),garden);
    }
#endif
    if (heavy) shaded=mix(shaded,skin(flow,V,vis,dist,living),river_);
    if (plant || hide || IS(SINEW)) {
        float backlight=max(0.,dot(-n,L))*.62+pow(max(0.,dot(-V,L)),5.);
        vec3 thin=plant?base*vec3(1.24,.98,.59):vec3(.26,.041,.013)*(.085+.91*rim);
        shaded+=thin*transmit*backlight*vis;
    }
    if (hide || IS(SINEW) || IS(WET_BLACK) || wet>0.) {
        vec3 r=reflect(-V,n);
        float band=exp(-abs(r.y-.44)*41.)*(.42+.54*abs(r.z));
        float glint=pow(max(0.,dot(r,normalize(vec3(.53,.78,.43)))),67.);
        float strip=band+1.67*glint;
        if (hide || IS(SINEW) || IS(WET_BLACK)) {
            float kicker=pow(max(0.,dot(r,normalize(vec3(-.76,.45,.29)))),87.);
            float sliver=exp(-abs(r.y+.19*r.z-.76)*54.)*max(0.,-r.x);
            float spec=(.24+.91*rim)*(.38+1.17*oil)*(1.-crust)/(1.+kernel*9.);
            shaded+=vec3(.66,.80,1.)*spec*(strip+1.46*sliver+.044*max(0.,r.y));
            shaded+=vec3(1.,.73,.56)*spec*kicker*1.57;
        } else if (IS(RIVER) || IS(SHEET_WATER) || IS(CURRENT) || (IS(THIN_POUR) && P.y>14.)) {
            if (!heavy || river_<1.) {
            float horizon=1.-smoothstep(.04,.83,r.y);
            vec3 sky=mix(vec3(.167,.068,.072),mix(vec3(.072,.164,.133),vec3(.30,.505,.71),1.-horizon),living);
            if (IS(SHEET_WATER)) sky=mix(sky,vec3(.088,.082,.080),.8*basin(P)*(1.-living));
            sky*=.45+.55*horizon;
            float streak=pow(max(0.,dot(r,L)),143.);
            float sunline=pow(max(0.,dot(normalize(r.xz),normalize(L.xz))),103.);
            float glitter=pow(max(0.,1.-abs(r.y-L.y)*2.1),5.);
            float own=heavy?1.-river_:1.;
            shaded+=own*sky*(.036+rim*mix(.23,.88,living));
            shaded+=own*vis*vec3(1.,.81,.61)*(3.1*streak+1.91*sunline*glitter+.18*strip)*mix(.59,1.,living);
            }
        } else {
            float window=exp(-abs(r.x*.46+r.z*.31-.22)*39.)*smoothstep(.06,.47,r.y);
            shaded+=wet*vec3(.43,.56,.69)*(.082+.61*rim)*(.12+1.58*strip+window);
        }
    }
    if (layer==2 && !IS(FLAGSTONE) && !IS(SALT_CRUST) && KIND!=2 && !heavy) {
        vec3 key=normalize(vec3(-.54,.71,.55));
        vec3 fill=hide || IS(WET_BLACK)?vec3(.32,.344,.379):vec3(.53,.619,.78);
        shaded+=fill*lit(key,n,V,base,shine,power,wrap);
    }
    if (IS(DAM_CONCRETE) || IS(STEEL)) {
        // The last of the low sun, over the wall of the approach: a patch of it
        // high on the left, the rest raked just enough to show the breaks.
        const vec3 rake=vec3(-.689,.400,.604);
        bool worn=IS(DAM_CONCRETE) && mesh!=BROW;
        vec2 on=worn?uv:vec2(-30.,40.);
        float edge=on.x*.86+on.y*.51+3.*(texture(mineral,on*.021).a-.5);
        float beam=worn?mix(.16,1.9,(1.-smoothstep(3.,8.5,edge))*smoothstep(33.,43.,on.y)):.2;
        shaded+=1.7*vec3(1.75,1.12,.66)*beam*lit(rake,n,V,base,shine,power,wrap);
    }
    if (living<1. && P.z<-817. && abs(P.x-180.)<46. && P.y<40. && !IS(BLOOD) && !IS(RIVER)) {
        // Cold and dark behind the legs, so that they stand off it.
        float recess=(1.-living)*smoothstep(-817.,-826.,P.z)*(1.-smoothstep(38.,46.,abs(P.x-180.)))*(1.-smoothstep(26.,40.,P.y));
        shaded*=mix(vec3(1.),vec3(.62,.70,.80),recess);
        shaded+=vec3(.0030,.0052,.0080)*recess;
    }
    if (!gun) {
        for (int i=0;i<numLights;i++) {
            vec4 src=lights[i*2], tint=lights[i*2+1];
            vec3 to=src.xyz-P;
            float r2=dot(to,to),falloff=1.-r2/(src.w*src.w);
            if (falloff<=0.) continue;
            vec3 point=to*inversesqrt(max(.0001,r2));
            float intensity=falloff*falloff/(1.+.19*r2);
            // The stone over the furnace is lit by it, never lost in it.
            if (IS(DAM_CONCRETE)) intensity*=.7/(1.+1.1*tint.w*intensity);
            shaded+=tint.rgb*tint.rgb*tint.w*intensity*lit(point,n,V,base,shine,power,wrap);
        }
    } else {
        shaded+=vec3(1.41,.31,.09)*lit(normalize(vec3(.9,.15,-.6)),n,V,base,shine,power,wrap);
        if (macroView) shaded+=base*vec3(1.14,.56,.23)*pow(1.-facing,2.);
    }
    vec3 result=shaded*work+glow;
    float data=1.;
    if (IS(RIVER) || IS(SHEET_WATER) || (IS(CURRENT) && heavy && abs(radius)<.05 && wet>.5) || (IS(THIN_POUR) && P.y>14. && n.y>.88 && dist<58.)) {
        // Six bits a way, as a count of half floats up from two.
        uvec2 slopes=uvec2(round(clamp(n.xz*144.+32.,0.,63.)));
        data=unpackHalf2x16(0x4000u+slopes.x+64u*slopes.y).x;
    }
    color=vec4(gun?result:air(result,-V,dist*(mat>=DAM_CONCRETE && mat<=HORN_PLATE?.42:1.)),data);
}
