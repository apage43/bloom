#version 430 core
// What a thing is made of (`mat`), as in render/material_list.blood, which says
// more of each. matched_tests.blood holds these numbers to those.
#define PALE_BONE 3
#define SINEW 4
#define FOLIAGE 6
#define PETAL 7
#define BLOOD 8
#define BARK 12
#define GRASS_BLADE 13
#define FLAGSTONE 14
#define MEMBRANE 16
#define POOLED_BLOOD 17
#define FLYING_BLOOD 18
#define RIVER 21
#define TREAD_PLATE 23
#define FALLING_WATER 24
#define DAM_HIDE 25
#define WATER_MIST 27
#define WET_BLACK 28
#define FALLING_BLOOD 30
#define FROND_LEAF 33
#define SHEET_WATER 34
#define THIN_POUR 35
#define FALLING_SLAG 36
#define FAR_VALLEY 37
#define CURRENT 38
#define GROWN 44
#define MOLTEN 45
#define LIME 56
// The shapes (`mesh`), from shape_list.blood and dam_stone.blood.
#define BOX 0
#define BALL 1
#define TUFT 4
#define WEDGE 6
#define ROD 7
#define DROP 8
#define SPRIG 9
#define SWARD 10
#define SWEEP 12
#define ARCH 13
#define RIBBON 14
#define CURTAIN 15
#define BLUFF 16
#define TALL_BLUFF 17
#define CUT_BLOCK 19
#define SCOOP 20
#define PATCH 21
#define DRUM 23
layout(location=0) in vec3 vertex;
layout(location=1) in vec3 normal;
layout(location=2) in vec3 axisX;
layout(location=3) in vec3 axisY;
layout(location=4) in vec3 axisZ;
layout(location=5) in vec3 center;
layout(location=6) in vec3 tint;
layout(location=7) in vec2 properties;
layout(location=8) in vec2 bladeUV;
uniform int layer,mesh,cascade;
layout(binding=4) uniform sampler3D field;
uniform bool zeroToOne,laying;
uniform vec4 windowUV[4];
uniform mat3 solar,cam;
uniform vec3 eye,epicenter,lightCenter;
uniform float time,garden,front,aspect,focal;
uniform vec2 nursery;
out vec3 P,N,albedo,shadowUV;
out vec2 leafUV;
out vec3 local;
out float ao;
flat out int mat,incisions;
invariant gl_Position;
out float radius;
flat out vec3 span,seat;

void main() {
    vec3 q=vertex,n=normal;
    mat=int(properties.x)&63;
    int tag=int(properties.x)>>6;
    incisions=layer==1?0:tag;
    // The garden behind its front (tree_growth). `sap` is how many metres of
    // wood there has been time for since this part's turn came.
    float taper=properties.y,sap=1e6,stout=1.;
    float turn=8.;
    if (layer==1 && tag!=0) { turn=floor(taper)*.1; taper=fract(taper)*8.; }
    bool waiting=layer==1 && tag!=0 && tag==int(nursery.x);
    bool rising=cascade<2 && layer==1 && (waiting || (garden>0. && garden<1.)) && (tag!=0 || mat==FOLIAGE || mat==PETAL || mat==BARK || mat==GRASS_BLADE || mat==FROND_LEAF || mat==PALE_BONE);
    if (rising) {
        float off=distance(center.xz,epicenter.xz);
        // The last trees on the rim have less time than the rest.
        sap=waiting?nursery.y-.3*off:.3*(front-off-(tag==0?.6*max(center.y,0.):0.))*max(1.,235./max(60.,1060.-off));
        sap+=8.-turn;
    }
    mat3 basis=mat3(axisX,axisY,axisZ);
    vec3 scale2=max(vec3(1e-12),vec3(dot(axisX,axisX),dot(axisY,axisY),dot(axisZ,axisZ)));
    radius=sqrt(scale2.x);
    if (mesh==BOX || mesh==WEDGE) {
        vec3 s=sqrt(scale2);
        float bevel=min(0.065,min(s.x,min(s.y,s.z))*.135);
        q=sign(q)*(.5-step(abs(q),vec3(.9))*bevel/s);
        if (mesh==WEDGE) {
            q.x*=.6-.8*q.y;
            n.y+=.4*abs(n.x);
        }
    }
    if (mesh==RIBBON) {
        q*=.5;
        basis[1].xz=vec2(0.);
        basis[0]*=sign(axisZ.z)*mix(1.,taper,q.z+.5);
    }
    if (mesh==BLUFF || mesh==TALL_BLUFF) {
        vec3 at=(center+basis*q)*vec3(.12,.065,.12);
        vec4 ridge=textureLod(field,at/64.,0.);
        vec4 chip=textureLod(field,(at*2.83+ridge.rgb)/64.,0.);
        float cut=.41*(ridge.x-.5)+.19*(chip.y-.5);
        q.xz*=1.+cut;
        q.y+=(.13*(ridge.z-.5)+.085*(chip.w-.5))*(mesh==TALL_BLUFF?.52:1.);
        n+=.37*(ridge.yzw-.5);
    }
    if (mesh==CUT_BLOCK) {
        vec3 at=center+basis*q;
        vec3 edge=smoothstep(vec3(.24),vec3(.5),abs(q));
        vec3 fieldUV=(at*vec3(.44,.92,.44))/64.;
        vec4 bed=textureLod(field,fieldUV,0.)-.5;
        vec3 weather=textureLod(field,fieldUV*2.4+bed.xyz*.021,0.).rgb-.5;
        vec3 cut=.35*bed.xyz+.16*weather-.17*edge.zxy*edge.yzx;
        cut.y*=.32;
        q+=sign(q)*edge*cut/sqrt(scale2);
    }
    if (rising && (mesh==ROD || mesh==DRUM || mesh==SWEEP || mesh==ARCH)) {
        // A shoot lengthens at its tip and thickens behind it.
        float run=mesh==ROD || mesh==DRUM?length(axisY):.5*(length(axisX)+length(axisY)+length(axisX+axisY));
        q.y=min(q.y,clamp(sap/max(run,1e-4),0.,1.));
        stout=clamp((sap-q.y*run)/8.,0.,1.);
        stout*=2.-stout;
    }
    if (mesh==ROD || mesh==DRUM) {
        q.xz*=mix(1.,taper,q.y)*stout;
        n.y+=(1.-taper)*(1.-abs(n.y));
        if (mesh==ROD && abs(normal.y)<.5 && (mat==SINEW || mat==PALE_BONE || mat==BLOOD || mat==FLYING_BLOOD || mat==BARK || mat==MEMBRANE || mat==DAM_HIDE || mat==WET_BLACK)) {
            n.xz=vertex.xz;
        }
    }
    if (mat==FLYING_BLOOD && mesh==DROP) {
        // Transport the normal through the contracting jet as well as
        // displacing the outline. Keep the highlight on its moving surface.
        float phase=dot(axisY,vec3(1.7,4.2,1.3))+time*7.3;
        float y=q.y, a=y*5.7+phase, b=y*3.92+phase;
        float swell=1.+.119*sin(a), slope=.6783*cos(a);
        float lean=.116*y*sin(b), tilt=.116*(sin(b)+3.92*y*cos(b));
        n.y=n.y*swell-dot(n.xz,q.xz)*slope-n.x*tilt;
        q.xz*=swell;
        q.x+=lean;
    }
    if (mat==WATER_MIST && (mesh==BALL || mesh==DROP)) {
        float phase=dot(center,vec3(1.4,3.2,5.1));
        q*=1.+.08*sin(6.1*q.y+phase+time*3.1)*sin(8.*q.z+time*1.7);
    }
    leafUV=bladeUV;
    // Distance along a graded plate in tread periods. The end cuts keep
    // half a pitch, as on the real nosing; the sides stay plain.
    if (mesh==BOX && (mat==FLAGSTONE || mat==TREAD_PLATE)) {
        float lengthXZ=length(axisZ.xz);
        float count=abs(axisZ.y)>.11*lengthXZ ? floor(lengthXZ/.86) : 0.;
        leafUV=vec2((q.z+.5)*count,normal.y>.9?count:0.);
    }
    local=q; seat=center;
    // Flags and plates are laid out in metres on their own deck.
    span=mesh==BOX?sqrt(scale2):vec3(0.);
    if (mat>=LIME && mesh==BOX) local=q*span;
    vec3 offset=basis*q;
    N=normalize(basis*(n/scale2));
    if (mesh==RIBBON) {
        // Cross-sections share both their positions and flow derivatives.
        float slope=mix(axisY.x,axisY.z,q.z+.5);
        N=abs(n.y)>.5?vec3(0.,n.y,0.):abs(n.x)>.5?normalize(vec3(1.,0.,-slope))*n.x*sign(axisZ.z):n;
        local=vec3(q.x,normalize(vec2(slope,1.))*sign(axisZ.z));
        radius*=mix(1.,taper,q.z+.5);
    }
    bool sweep=mesh==SWEEP || mesh==ARCH;
    if (sweep) {
        float t=q.y;
        vec3 binormal=normalize(axisZ);
        vec3 derivative=2.*mix(axisX,axisY,t);
        vec3 tangent=normalize(derivative);
        vec3 across=cross(tangent,binormal);
        vec3 radial=binormal*q.x+across*q.z;
        float r=sqrt(scale2.z);
        float thins=taper-1.;
        float flex=mat==SINEW?.22:mat==PALE_BONE?.073:mat==FLYING_BLOOD?.17:0.;
        float belly=1.+flex*sin(t*3.141593);
        float size=r*(1.+t*thins)*stout;
        float slope=(r*thins*belly+size*flex*3.141593*cos(t*3.141593))/max(1e-7,length(derivative));
        offset=t*((2.-t)*axisX+t*axisY)+radial*(size*belly);
        N=abs(normal.y)>.5?tangent*normal.y:normalize(radial-tangent*slope);
        local=vec3(q.x*.29,q.y,q.z*.29);
        radius=mat==FLYING_BLOOD?size*belly:r;
    }
    if (mat==SINEW || mat==MEMBRANE || mat==DAM_HIDE || mat==WET_BLACK) {
        // Approximate material coordinates in metres on a moving flexor.
        // Compress the largest scales so the dam still reads at a distance.
        vec3 span=sweep?vec3(radius,length(axisX)+length(axisY),radius):sqrt(scale2);
        local=q*sqrt(span)*sqrt(mat==DAM_HIDE?1.9:13.);
    }
    if (mesh==SCOOP) {
        // Inverse of the bowed, asymmetric tool used in both fragment
        // passes. Seat the rim lower on narrow wrists and ankles.
        float theta=q.z*(1.385-.314*taper);
        float r=sin(theta)+q.z*n.x;
        float x=1.223*r*q.x;
        float y=.808*r*q.y-.202*x*x;
        float z=.22-cos(theta)+n.x*q.z;
        offset=basis*vec3(x,y,z);
        N=normalize(basis*vec3(-r*(.818*q.x+.499*x*q.y),-1.237*r*q.y,cos(theta)));
        local=vec3(x,y,z);
    }
    if (mesh==PATCH) {
        // Bilinear ruled patch with buckling perpendicular to the skin.
        // Its first derivatives are shared by shadow and lighting passes.
        vec3 du=axisX+q.y*axisZ,dv=axisY+q.x*axisZ;
        vec3 normal0=cross(du,dv);
        normal0*=inversesqrt(max(1e-16,dot(normal0,normal0)));
        vec3 rise=normal0*taper;
        offset=q.x*axisX+q.y*axisY+q.x*q.y*axisZ+q.z*rise;
        vec3 face=cross(du+n.x*rise,dv+n.y*rise);
        N=face*inversesqrt(max(1e-16,dot(face,face)));
        local=vec3(q.xy,q.z*.22);
        radius=abs(taper)*.75;
    }
    if (rising && mesh!=ROD && mesh!=DRUM && !sweep) {
        // A leaf opens where it belongs, some time after its twig has got there.
        float late=fract(dot(center,vec3(3.17,5.71,4.33)));
        float open=clamp((sap-6.-4.*late)/9.,0.,1.);
        offset*=open*open*(3.-2.*open)+.10*sin(3.14159*open)*open;
    }
    P=center+offset;
    if (mat==FALLING_SLAG) {
        vec3 scales=vec3(.79,.29,.79);
        vec3 uv=(P+vec3(0.,time*18.,0.))*scales;
        vec3 flow=textureLod(field,uv/64.,0.).rgb-.5;
        float tear=smoothstep(0.,.5,radius);
        P+=flow*vec3(.33,.57,.33)*tear;
        N=normalize(N+.56*flow);
    }
    if (mesh==PATCH && (mat==FALLING_WATER || mat==FALLING_BLOOD)) {
        // Adjacent patches must sample the same advected material point.
        // Accordion folds arrive at the bottom then spread into the pool.
        float foam=1.-smoothstep(.3,3.14,P.y);
        float wet=1.-smoothstep(12.7,14.49,P.y);
        vec3 at=P*vec3(1.19,.62,.71);
        at.y+=time*4.15;
        at.z-=time*1.21*foam;
        vec3 swell=textureLod(field,at/64.,0.).rgb-.5;
        float fan=foam*max(.0,1.-abs(P.y-.74)*.71);
        P+=swell*wet*vec3(.14+.31*fan,.89*fan,.17+.48*fan);
        N=normalize(N+(.23+.65*fan)*swell);
    }
    if (mesh==CURTAIN) {
        float lap=sin(P.x*1.86+.32*sin(P.y*.61+time*2.8));
        float rush=sin(P.y*.54+time*5.1+P.x*2.);
        float fan=exp(-.23*abs(P.y));
        P.z+=.64*lap+.29*rush+fan*(3.8+1.25*lap);
        P.x+=.29*sin(P.y*.26+.7*P.x+time*.78);
    }
    albedo=tint*tint;
    ao=1.;
    if (mat==CURRENT) {
        // A cut channel's own frame: across, half its width or length, and
        // along, in metres, with the way it runs in world space.
        vec3 way;
        if (mesh==PATCH) {
            way=axisY+q.x*axisZ;
            float wide=length(axisX+q.y*axisZ);
            local=vec3((q.x-.5)*wide,.5*wide,q.y*length(way)+floor(tint.g*255.+.5)*.1);
            ao=q.y;
        } else {
            way=axisZ;
            local=vec3(q.x*sqrt(scale2.x),.5*sqrt(scale2.z),q.z*sqrt(scale2.z));
        }
        way=normalize(way);
        leafUV=way.xz;
        radius=way.y;
        albedo=tint;
    }
    if (cascade<2 && (mat==GRASS_BLADE || mat==FOLIAGE || mat==PETAL)) {
        bool stalk=mesh==TUFT || mesh==SWARD;
        if (layer==1 || layer==4 || mat==GRASS_BLADE) {
            // The same undeformed point on a stem and a petal must move as one.
            vec2 at=stalk?center.xz:P.xz;
            float wind=sin(dot(at,vec2(.48,.74))+time*2.23);
            wind+=.43*sin(dot(at,vec2(1.38,-.94))+time*3.65);
            float bend=stalk?q.y*q.y:clamp(P.y*1.9+.08,.08,1.);
            P.xz+=vec2(.063,.026)*wind*bend;
        }
        if (mesh==SPRIG) {
            float flutter=sin(dot(P,vec3(5.,6.,4.))+time*4.8);
            P.y+=.043*flutter*(1.+bladeUV.y);
            ao=.66+.24*q.y+.19*sin(float(gl_VertexID/5)*19.41);
        }
        if (stalk) {
            ao=.12+1.07*q.y;
            P.xz+=vec2(.047,.013)*q.y*q.y*sin(dot(P.xz,vec2(2.17,-1.3))+time*3.);
            if (layer!=3) P=mix(P,center,smoothstep(51.,80.,distance(eye,center)));
        }
    }
    if (cascade<2 && layer<2 && !rising && garden>0. && garden<1.) {
        // The ruins sink and the clean water rises, each as one sheet. The falls
        // stand behind the lake from when it hides them (LAKE_COVERS), and are
        // there when it goes.
        float travel=length(P.xz-epicenter.xz)+.6*max(P.y,0.);
        float wave=smoothstep(0.,50.,front-travel);
        if (layer==1 && (mesh==CURTAIN || (mat==FALLING_WATER && P.z<-815.))) { if (front<.62*81.54) P=vec3(0.,-9.,0.); }
        else P.y=mix(-2.,P.y,layer==0?1.-wave:wave);
    }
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
        vec3 view=layer==3?P:transpose(cam)*(P-eye);
        float f=layer==3?1.66428:focal;
        float near=layer==3?.025:.10;
        gl_Position=vec4(view.xy*vec2(f/aspect,f),zeroToOne?near:2.*near+view.z,-view.z);
    }
    // Laying the scene down as depth: whatever lit.frag may cut a hole in waits.
    if (laying && (incisions!=0 || mat==CURRENT || mat==RIVER || mat==SHEET_WATER || mat==THIN_POUR || mat==FAR_VALLEY || mat==BLOOD || mat==POOLED_BLOOD ||
        mat==FALLING_WATER || mat==FALLING_BLOOD || mat==GROWN || mat==MOLTEN || mat==FLYING_BLOOD || mat==FALLING_SLAG)) gl_Position=vec4(2.,2.,2.,1.);
}
