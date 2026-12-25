#version 430 core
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
flat in int mat,incisions;
struct Cut { vec4 origin,tangent,bitangent; };
layout(std430,binding=1) readonly buffer Wounds { Cut wound[]; };
in float radius;
uniform vec3 eye,epicenter;
uniform float lift;
uniform mat3 solar;
uniform float time,garden,front;
uniform int layer,mesh,numLights;
uniform vec4 lights[48];
out vec4 color;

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
    vec3 f=mix(shine,vec3(1.),pow(max(0.,1.-lh),5.));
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
    mist+=pow(facing,8.)*mix(vec3(.32,.116,.041),vec3(.38,.304,.169),garden);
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
void main() {
    float lip=0.;
    for (int mask=incisions&15;mask!=0;mask&=mask-1) {
        Cut cut=wound[(incisions>>4)+findLSB(mask)];
        vec3 a=cut.tangent.xyz,b=cut.bitangent.xyz;
        vec3 v=(P-cut.origin.xyz)*cut.origin.w;
        vec3 d=vec3(dot(v,a),dot(v,b),dot(v,cross(a,b)));
        d=vec3(.818*d.x,1.237*(d.y+.202*d.x*d.x),d.z-.22);
        float q=dot(d,d);
        if (q>1.43) continue;
        // Ripped, not drilled. A narrow band of broken fibres ends in a
        // wet edge. Deeper geometry and the inset bowl survive behind it.
        vec3 tooth=sin(d*vec3(23.,17.,31.));
        q+=.125*tooth.x*tooth.z+.073*tooth.y;
        if (q<1.) discard;
        lip=max(lip,1.-smoothstep(1.,1.33,q));
    }
    bool gun=layer==3;
    vec3 delta=(gun?vec3(0.):eye)-P;
    float dist=length(delta);
    vec3 V=delta/max(.001,dist),n=normalize(N);
    if (mesh==21 && dot(n,V)<0.) n=-n;
    if (mat==18) {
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
    if (mesh==2 || mesh==5 || mesh==15 || mesh==16 || mesh==17 || mesh==19) {
        vec3 flatN=normalize(cross(dFdx(P),dFdy(P)));
        if (dot(flatN,n)<0.) flatN=-flatN;
        n=normalize(mix(n,flatN,mesh==2 && mat!=6?.82:mesh==5?.55:mesh==15?.29:mesh==19?.8:.21));
    }
    vec3 base=albedo;
    if (mat==5) {
        vec3 emission=base*(gun?2.35:4.85)+base*base*.32;
        color=vec4(gun?emission:air(emission,-V,dist),1.); return;
    }
    if (mat==37 && n.y>.5) {
        color=vec4(headwater(V,dist),1.);
        return;
    }
    if (mat==36) {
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
    vec3 weight=abs(n);
    vec2 uv=weight.y>max(weight.x,weight.z)?P.xz:weight.x>weight.z?P.zy:P.xy;
    vec3 shine=vec3(.038),glow=vec3(0.);
    float power=18.,work=ao,wrap=.04;
    float oil=0.,crust=0.,wet=0.,transmit=0.;
    float living=growth();
    bool hide=mat==16 || mat==25;
    bool plant=mat==6 || mat==7 || mat==13;
    if (plant) {
        wrap=mat==7?.44:.28;
        if (dot(n,V)<0.) n=-n;
        shine=vec3(.027); power=43.;
        if (mesh==3 || mesh==9 || mesh==11 || mesh==10 || mesh==22) {
            vec2 st=leafUV;
            float midrib=1.-smoothstep(.01,.048,abs(st.x));
            float veinPhase=st.y*5.9-2.7*abs(st.x)-.66*st.x*st.x;
            float secondary=abs(fract(veinPhase)-.5);
            float veins=midrib+.54*(1.-smoothstep(.016,.074,secondary))*(1.-smoothstep(.22,.56,fwidth(veinPhase)));
            float ridges=texture(mineral,st*vec2(.91,.125)).r;
            base*=.85+.28*st.y+.29*ridges;
            if (mat==6 || mat==13) {
                base*=.73+veins*.46;
                if (mesh==9) {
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
                if (mesh==11) {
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
        if (mat==7) glow=base*(mesh==11?.12:.067);
        else {
            base*=.58+.65*texture(mineral,uv*.48).r;
            transmit=mat==13?.81:.64;
        }
    } else {
        vec4 a=texture(mineral,uv*.173);
        vec4 b=texture(mineral,uv*.913+vec2(.41,.74));
        float grains=texture(noiseMap,uv*.49).r;
        float height=0.;
        if (mat==29) {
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
            shine=vec3(.021+.061*wet); power=19.+144.*wet;
        } else if (mat==15 && (mesh==16 || mesh==17)) {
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
        } else if (mat==0 || mat==10 || mat==14 || mat==15) {
            float split=smoothstep(.014,.125,a.g);
            float detail=a.r*.55+b.r*.42+.03*grains;
            float facet=(.5+.83*a.b)*(.68+.48*a.a);
            float pit=texture(mineral,uv*2.71).r;
            float flakes=smoothstep(.16,.64,detail*.65+pit*.35);
            height=(detail-.5)*.119+.019*split+.018*a.b+.022*pit+.002*grains;
            base*=facet*(.22+1.38*detail)*(.26+.74*split)*(.64+.37*smoothstep(.015,.09,b.g));
            base*=mix(vec3(.22,.24,.32),vec3(.67,.59,.58),flakes);
            shine=vec3(.029)*(.35+1.75*b.b); power=12.+43.*a.a;
            if (mat==14 || mat==10) {
                vec2 tile=uv/(mat==14?vec2(1.19,.82):vec2(1.4,.66));
                tile.x+=mod(floor(tile.y),2.)*.5;
                vec2 edge=abs(fract(tile)-.5);
                float seam=.5-max(edge.x,edge.y)+.055*(b.r-.5)+.026*(a.r-.48);
                float slab=smoothstep(.004,.037,seam);
                float stone=textureLod(noiseMap,(floor(tile)+.5)/512.,0.).r;
                float chip=smoothstep(.036,.1,seam+.026*a.b);
                base*=mix(.092,.64+.71*stone,slab)*(.74+.26*chip);
                height+=.024*slab+.011*chip;
                if (mat==14) {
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
        } else if (mat==20) {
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
        } else if (mat==35) {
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
            if (mesh!=21 && mesh!=12 && mesh!=13) streak=.62*froth+.45*albedo.r;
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
        } else if (mat==21 || mat==34) {
            vec2 dir=mesh==14?normalize(local.yz):vec2(.03,1.);
            bool crossflow=mat==21 && mesh==14 && dir.y<0.;
            if (crossflow) {
                float curve=smoothstep(455.,463.,-P.z);
                dir=normalize(mix(dir,vec2(1.,-.013),curve))*mix(3.87,1.12,living);
            }
            float bank=mesh==14?smoothstep(.30,.5,abs(local.x)):0.;
            if (mat==34) {
                // A low dish: water catches in the contraction cracks
                // before it covers their shoulders. Keep the shoreline fixed.
                vec2 spill=local.xz*2.;
                float rim=length(spill)+.131*(a.a-.5)+.067*(b.r-.5)+.041*(a.g-.5);
                if (rim>.886) discard;
                bank=smoothstep(.57,.89,rim);
                dir=normalize(spill.yx*vec2(-1.,1.)+vec2(.015));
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
                float fizz=smoothstep(.54,.75,.46*run.r+.42*ripple.a+.27*chop.r-.097*turbulence.x);
                float wash=.34*fizz*(1.-.84*bank)*(1.-.68*living);
                base=mix(base,vec3(.61,.32,.22),wash);
                glow+=vec3(.28,.18,.09)*wash;
                n=normalize(n*vec3(1.59,1.,1.59));
            }
            wet=1.;
            if (mat==34) {
                float mud=smoothstep(.41,.84,a.r*.39+a.a*.4+b.r*.27);
                float rim=smoothstep(.44,1.02,bank+.18*a.b);
                vec3 silt=mix(vec3(.042,.021,.015),vec3(.157,.096,.051),mud);
                vec3 plume=mix(vec3(.034,.006,.005),vec3(.247,.053,.024),thread);
                float bubbles=smoothstep(.74,.98,a.a*.31+chop.r*.5+froth*.43);
                base=mix(mix(plume,bed,living),silt,bank*.86);
                base+=vec3(.63,.436,.251)*bubbles*(.14+rim);
                glow*=.17*(1.-rim);
                n=normalize(mix(n,vec3(.16*(a.r-.5),1.,.21*(a.a-.5)),.58));
            }
        } else if (mat==22 || mat==26) {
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
        } else if (mat==23) {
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
        } else if (mat==24 || mat==30) {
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
            if (P.y<2.7 && mesh==21) {
                vec4 eddy=texture(mineral,(P.xz-vec2(0.,1.86)*time)*vec2(.38,.51)+mist.ra*.16);
                float boil=smoothstep(.18,.89,.31*mist.a+.37*eddy.r+.39*eddy.a);
                float foam=1.-smoothstep(.17,2.7,P.y);
                froth=mix(froth,.24+.76*boil,foam);
                n=normalize(n+(eddy.raa-.5)*(.69*foam));
            }
            float veins=smoothstep(.39,.81,.66*strands.a+.34*stream.a);
            height=.11*fall.a+.034*stream.r+.074*mist.r+.013*strands.r;
            if (mat==30) {
                base=mix(vec3(.041,.0004,.001),vec3(.49,.0017,.005),strand)*(.44+.67*veins+.31*stream.r);
                base=mix(base,vec3(.47,.064,.047),froth*(.08+impact*.39));
                glow=base*vec3(.224,.04,.022);
                shine=vec3(.041); power=237.; wrap=.13;
            } else {
                base=mix(vec3(.014,.068,.084),vec3(.41,.53,.56),froth)*(.35+.61*veins+.26*mist.r);
                glow=vec3(.084,.171,.226)*(.1+froth*.76+impact*.38);
                shine=vec3(.023); power=137.; wrap=.22;
            }
            wet=.26+.69*veins;
        } else if (mat==27) {
            vec4 spray=texture(mineral,local.xy*.87+.39*local.z+time*vec2(.015,.13));
            base=mix(base,vec3(.74,.84,.96),.39)*(.67+.55*spray.r);
            height=.009*spray.r;
            wrap=.83; shine=vec3(.014);
            glow=base*vec3(.117,.143,.17);
        } else if (mat==28) {
            vec4 spill=volume(local*vec3(4.,1.8,4.));
            base=vec3(.001,.0014,.002)+base*.041;
            oil=.77+.23*spill.a;
            height=.0012*spill.r;
            power=840.; shine=vec3(.082,.091,.104);
        } else if (mat==9) {
            vec2 flow=uv*vec2(.36,.22)+vec2(time*.015,time*.087);
            vec4 pool=texture(mineral,flow+.045*b.rr);
            float hot=smoothstep(.27,.8,pool.r+.44*(1.-pool.g));
            base*=.15; height=pool.r*.14;
            glow=mix(vec3(.27,.009,.001),vec3(4.9,.91,.044),hot*hot)*(.6+pool.a);
        } else if (mat==1 || mat==2 || mat==11) {
            vec4 worn=texture(mineral,uv*(gun?4.7:1.49));
            float scrape=texture(noiseMap,uv*vec2(.046,1.42)).g;
            float oxide=worn.r*.57+grains*.28+scrape*.15;
            float edge=mesh==0?smoothstep(.14,.48,min(weight.x+weight.z,min(weight.x+weight.y,weight.y+weight.z))):0.;
            float scar=smoothstep(.68,.88,scrape*.64+worn.a*.36);
            base*=.16+.87*oxide;
            height=(oxide-.5)*(gun?.00138:.006);
            shine=mat==11?vec3(.064):mix(vec3(.16),base,.56)+.12;
            shine+=.24*scar+.075*edge;
            power=mat==11?94.:24.+167.*oxide;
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
                base=mix(base,scale*(.47+1.13*worn.a),rust*(mat==2?.49:.91));
                shine*=1.-.66*rust;
                height+=.0072*rust*(leach.r+.55*oxideBed);
                wet=(.38+.37*oxide)*(1.-.82*rust);
            }
        } else if (mat==8 || mat==17) {
            // Hemoglobin in thick fluid absorbs almost all green and blue light.
            vec3 R=reflect(-V,n);
            float wet=pow(1.-clamp(dot(n,V),0.,1.),3.);
            float glint=pow(max(0.,dot(R,normalize(vec3(-.38,.82,.49)))),39.);
            float strip=exp(-abs(R.y-.43)*41.)*(.5+.5*R.z);
            base*=vec3(.84,.06,.12);
            shine=vec3(.065); power=390.;
            glow=vec3(.116,.0002,.0004)+vec3(.065,.009,.011)*wet;
            glow+=vec3(1.15,.78,.66)*(1.13*glint+.47*strip)*(.4+wet);
            if (mat==17) { height=.005*b.r; glow*=.36; base*=.48; }
        } else if (mat==12) {
            vec4 bark=texture(mineral,uv*vec2(1.16,.14));
            height=(bark.r+bark.g*.42)*.071+.014*b.g;
            base*=.13+1.03*bark.r+.37*bark.g;
        } else if (mat==31 || mat==32) {
            vec3 pos=local*vec3(2.63,1.12,2.33);
            vec4 curd=volume(pos);
            vec4 strand=volume(pos*vec3(5.83,1.17,3.75)+.68*curd.rgb);
            float sinew=smoothstep(.18,.88,strand.a-.36*strand.g+.27*curd.r);
            base*=mix(vec3(.21,.092,.12),vec3(1.91,1.02,.77),sinew);
            if (mesh==20) base*=.17+1.21*smoothstep(-.79,-.23,local.z);
            height=.008*(sinew+.42*curd.g);
            wet=.91; shine=vec3(.092,.073,.068); power=380.;
            transmit=.64; wrap=.38;
            glow=base*vec3(.23,.088,.051);
        } else if (hide || mat==4) {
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
            float pale=mat==4?smoothstep(.21,.41,base.g):0.;
            vec3 fiber=mix(vec3(.44,.33,.35),vec3(1.55,1.59,1.31),smoothstep(.24,.81,mottling));
            base*=mix(fiber,vec3(1.22),pale*.84);
            base*=1.-(.24*vein+.12*line+.36*crease)*(1.-.72*pale);
            base=mix(base,vec3(.0026,.0031,.0052)*(.42+1.6*pore.g),oil);
            float reliefScale=mat==25?.11:clamp(.014*sqrt(radius),.0016,.009);
            height=reliefScale*(.62*pull.r+.17*pore.r+.54*bruise.r-.38*crease-.083*vein+.34*oil);
            n=normalize(n+(pore.rgb-.5)*(.24-.096*oil));
            shine=mix(vec3(.058,.046,.041),vec3(.081,.095,.111),oil);
            power=mix(214.,891.,oil)*(.31+.89*pore.a);
            wrap=mix(.14,.31,pale);
            transmit=(1.-.92*oil)*(.31+.63*bruise.a);
            glow=base*pale*vec3(.16,.105,.056);
        } else if (mat==3 || mat==19) {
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
            if (mat==3) {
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
        if (mat==25 || mat==26) {
            // The tide line peels off its counterpart on the wall. At the
            // wedged edges the bank rolls only a fraction of the distance.
            float load=mat==25?1.-.63*smoothstep(20.,42.,abs(P.x-epicenter.x)):0.;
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
        if (mesh==0 && (mat==23 || mat==14) && leafUV.y>.5) {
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
    }
    if (lip>0.) {
        base=mix(base,vec3(.49,.002,.012),lip*.93);
        wet=max(wet,lip); power=max(power,lip*362.);
        glow+=vec3(.12,.001,.004)*lip;
    }
    // Broaden subpixel highlights by screen-space normal variance.
    vec3 dx=dFdx(n),dy=dFdy(n);
    float kernel=min(.16,.19*(dot(dx,dx)+dot(dy,dy)));
    power=max(1.,2./(2./(power+2.)+kernel)-2.);
    float facing=clamp(dot(n,V),0.,1.);
    vec3 L=gun?normalize(vec3(-.47,.94,.34)):solar[2];
    float vis=gun?1.:shadow(dot(normalize(N),L));
    vec3 sun=mix(vec3(2.13,1.58,1.38),vec3(3.15,2.58,1.59),garden);
    vec3 hemi=mix(vec3(.072,.054,.048),vec3(.175,.204,.282),n.y*.5+.5);
    hemi=mix(hemi,mix(vec3(.161,.175,.063),vec3(.352,.479,.647),n.y*.5+.5),garden);
    if (living>0. && P.z < -716. && abs(P.x-180.)<52. && P.y<20. && mat!=21) {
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
    if (!gun && vis>.01) {
        vec2 cover=shadowUV.xy*.00084-vec2(.00095,.00026)*time;
        vec4 bank=textureLod(mineral,cover,1.);
        float cloud=smoothstep(.29,.72,.71*bank.a+.29*bank.r);
        vis*=1.-mix(.70,.36,garden)*cloud;
    }
    if (gun) { hemi+=vec3(.07,.074,.095); sun=vec3(.81,.99,1.23); }
    float rim=pow(1.-facing,3.);
    vec3 shaded=base*hemi+vis*sun*lit(L,n,V,base,shine,power,wrap);
    shaded+=rim*shine*mix(vec3(.26,.22,.29),vec3(.33,.5,.46),garden);
    if (plant || hide || mat==4) {
        float backlight=max(0.,dot(-n,L))*.62+pow(max(0.,dot(-V,L)),5.);
        vec3 thin=plant?base*vec3(1.24,.98,.59):vec3(.26,.041,.013)*(.085+.91*rim);
        shaded+=thin*transmit*backlight*vis;
    }
    if (hide || mat==4 || mat==28 || wet>0.) {
        vec3 r=reflect(-V,n);
        float band=exp(-abs(r.y-.44)*41.)*(.42+.54*abs(r.z));
        float glint=pow(max(0.,dot(r,normalize(vec3(.53,.78,.43)))),67.);
        float strip=band+1.67*glint;
        if (hide || mat==4 || mat==28) {
            float kicker=pow(max(0.,dot(r,normalize(vec3(-.76,.45,.29)))),87.);
            float sliver=exp(-abs(r.y+.19*r.z-.76)*54.)*max(0.,-r.x);
            float spec=(.24+.91*rim)*(.38+1.17*oil)*(1.-crust)/(1.+kernel*9.);
            shaded+=vec3(.66,.80,1.)*spec*(strip+1.46*sliver+.044*max(0.,r.y));
            shaded+=vec3(1.,.73,.56)*spec*kicker*1.57;
        } else if (mat==21 || mat==34 || (mat==35 && P.y>14.)) {
            float horizon=1.-smoothstep(.04,.83,r.y);
            vec3 sky=mix(vec3(.167,.068,.072),mix(vec3(.072,.164,.133),vec3(.30,.505,.71),1.-horizon),living);
            sky*=.45+.55*horizon;
            float streak=pow(max(0.,dot(r,L)),143.);
            float sunline=pow(max(0.,dot(normalize(r.xz),normalize(L.xz))),103.);
            float glitter=pow(max(0.,1.-abs(r.y-L.y)*2.1),5.);
            shaded+=sky*(.036+rim*mix(.23,.88,living));
            shaded+=vis*vec3(1.,.81,.61)*(3.1*streak+1.91*sunline*glitter+.18*strip)*mix(.59,1.,living);
        } else {
            float window=exp(-abs(r.x*.46+r.z*.31-.22)*39.)*smoothstep(.06,.47,r.y);
            shaded+=wet*vec3(.43,.56,.69)*(.082+.61*rim)*(.12+1.58*strip+window);
        }
    }
    if (layer==2 && mat!=14 && mat!=20) {
        vec3 key=normalize(vec3(-.54,.71,.55));
        vec3 fill=hide || mat==28?vec3(.32,.344,.379):vec3(.53,.619,.78);
        shaded+=fill*lit(key,n,V,base,shine,power,wrap);
    }
    if (!gun) {
        for (int i=0;i<numLights;i++) {
            vec4 src=lights[i*2], tint=lights[i*2+1];
            vec3 to=src.xyz-P;
            float r2=dot(to,to),falloff=1.-r2/(src.w*src.w);
            if (falloff<=0.) continue;
            vec3 point=to*inversesqrt(max(.0001,r2));
            float intensity=falloff*falloff/(1.+.19*r2);
            shaded+=tint.rgb*tint.rgb*tint.w*intensity*lit(point,n,V,base,shine,power,wrap);
        }
    } else {
        shaded+=vec3(1.41,.31,.09)*lit(normalize(vec3(.9,.15,-.6)),n,V,base,shine,power,wrap);
        if (macroView) shaded+=base*vec3(1.14,.56,.23)*pow(1.-facing,2.);
    }
    vec3 result=shaded*work+glow;
    float data=1.;
    if (mat==21 || mat==34 || (mat==35 && P.y>14. && n.y>.88 && dist<58.)) {
        vec2 slopes=round(clamp(n.xz*72.+16.,0.,31.));
        data=2.+dot(slopes,vec2(1.,32.))/512.;
    }
    color=vec4(gun?result:air(result,-V,dist),data);
}
