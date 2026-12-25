#version 430 core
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
uniform bool zeroToOne;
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
out float radius;

void main() {
    vec3 q=vertex,n=normal;
    mat=int(properties.x)&63;
    int tag=int(properties.x)>>6;
    incisions=layer==1?0:tag;
    mat3 basis=mat3(axisX,axisY,axisZ);
    vec3 scale2=max(vec3(1e-12),vec3(dot(axisX,axisX),dot(axisY,axisY),dot(axisZ,axisZ)));
    radius=sqrt(scale2.x);
    if (mesh==0 || mesh==6) {
        vec3 s=sqrt(scale2);
        float bevel=min(0.065,min(s.x,min(s.y,s.z))*.135);
        q=sign(q)*(.5-step(abs(q),vec3(.9))*bevel/s);
        if (mesh==6) {
            q.x*=.6-.8*q.y;
            n.y+=.4*abs(n.x);
        }
    }
    if (mesh==14) {
        q*=.5;
        basis[1].xz=vec2(0.);
        basis[0]*=sign(axisZ.z)*mix(1.,properties.y,q.z+.5);
    }
    if (mesh==16 || mesh==17) {
        vec3 at=(center+basis*q)*vec3(.12,.065,.12);
        vec4 ridge=textureLod(field,at/64.,0.);
        vec4 chip=textureLod(field,(at*2.83+ridge.rgb)/64.,0.);
        float cut=.41*(ridge.x-.5)+.19*(chip.y-.5);
        q.xz*=1.+cut;
        q.y+=(.13*(ridge.z-.5)+.085*(chip.w-.5))*(mesh==17?.52:1.);
        n+=.37*(ridge.yzw-.5);
    }
    if (mesh==19) {
        vec3 at=center+basis*q;
        vec3 edge=smoothstep(vec3(.24),vec3(.5),abs(q));
        vec3 fieldUV=(at*vec3(.44,.92,.44))/64.;
        vec4 bed=textureLod(field,fieldUV,0.)-.5;
        vec3 weather=textureLod(field,fieldUV*2.4+bed.xyz*.021,0.).rgb-.5;
        vec3 cut=.35*bed.xyz+.16*weather-.17*edge.zxy*edge.yzx;
        cut.y*=.32;
        q+=sign(q)*edge*cut/sqrt(scale2);
    }
    if (mesh==7) {
        q.xz*=mix(1.,properties.y,q.y);
        n.y+=(1.-properties.y)*(1.-abs(n.y));
        if (abs(normal.y)<.5 && (mat==4 || mat==3 || mat==8 || mat==18 || mat==12 || mat==16 || mat==25 || mat==28)) {
            n.xz=vertex.xz;
        }
    }
    if (mat==18 && mesh==8) {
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
    if (mat==27 && (mesh==1 || mesh==8)) {
        float phase=dot(center,vec3(1.4,3.2,5.1));
        q*=1.+.08*sin(6.1*q.y+phase+time*3.1)*sin(8.*q.z+time*1.7);
    }
    leafUV=bladeUV;
    // Distance along a graded plate in tread periods. The end cuts keep
    // half a pitch, as on the real nosing; the sides stay plain.
    if (mesh==0 && (mat==14 || mat==23)) {
        float lengthXZ=length(axisZ.xz);
        float count=abs(axisZ.y)>.11*lengthXZ ? floor(lengthXZ/.86) : 0.;
        leafUV=vec2((q.z+.5)*count,normal.y>.9?count:0.);
    }
    local=q;
    vec3 offset=basis*q;
    N=normalize(basis*(n/scale2));
    if (mesh==14) {
        // Cross-sections share both their positions and flow derivatives.
        float slope=mix(axisY.x,axisY.z,q.z+.5);
        N=abs(n.y)>.5?vec3(0.,n.y,0.):abs(n.x)>.5?normalize(vec3(1.,0.,-slope))*n.x*sign(axisZ.z):n;
        local=vec3(q.x,normalize(vec2(slope,1.))*sign(axisZ.z));
    }
    bool sweep=mesh==12 || mesh==13;
    if (sweep) {
        float t=q.y;
        vec3 binormal=normalize(axisZ);
        vec3 derivative=2.*mix(axisX,axisY,t);
        vec3 tangent=normalize(derivative);
        vec3 across=cross(tangent,binormal);
        vec3 radial=binormal*q.x+across*q.z;
        float r=sqrt(scale2.z);
        float taper=properties.y-1.;
        float flex=mat==4?.22:mat==3?.073:mat==18?.17:0.;
        float belly=1.+flex*sin(t*3.141593);
        float size=r*(1.+t*taper);
        float slope=(r*taper*belly+size*flex*3.141593*cos(t*3.141593))/max(1e-7,length(derivative));
        offset=t*((2.-t)*axisX+t*axisY)+radial*(size*belly);
        N=abs(normal.y)>.5?tangent*normal.y:normalize(radial-tangent*slope);
        local=vec3(q.x*.29,q.y,q.z*.29);
        radius=mat==18?size*belly:r;
    }
    if (mat==4 || mat==16 || mat==25 || mat==28) {
        // Approximate material coordinates in metres on a moving flexor.
        // Compress the largest scales so the dam still reads at a distance.
        vec3 span=sweep?vec3(radius,length(axisX)+length(axisY),radius):sqrt(scale2);
        local=q*sqrt(span)*sqrt(mat==25?1.9:13.);
    }
    if (mesh==20) {
        // Inverse of the bowed, asymmetric tool used in both fragment
        // passes. Seat the rim lower on narrow wrists and ankles.
        float theta=q.z*(1.385-.314*properties.y);
        float r=sin(theta)+q.z*n.x;
        float x=1.223*r*q.x;
        float y=.808*r*q.y-.202*x*x;
        float z=.22-cos(theta)+n.x*q.z;
        offset=basis*vec3(x,y,z);
        N=normalize(basis*vec3(-r*(.818*q.x+.499*x*q.y),-1.237*r*q.y,cos(theta)));
        local=vec3(x,y,z);
    }
    if (mesh==21) {
        // Bilinear ruled patch with buckling perpendicular to the skin.
        // Its first derivatives are shared by shadow and lighting passes.
        vec3 du=axisX+q.y*axisZ,dv=axisY+q.x*axisZ;
        vec3 normal0=cross(du,dv);
        normal0*=inversesqrt(max(1e-16,dot(normal0,normal0)));
        vec3 rise=normal0*properties.y;
        offset=q.x*axisX+q.y*axisY+q.x*q.y*axisZ+q.z*rise;
        vec3 face=cross(du+n.x*rise,dv+n.y*rise);
        N=face*inversesqrt(max(1e-16,dot(face,face)));
        local=vec3(q.xy,q.z*.22);
        radius=abs(properties.y)*.75;
    }
    P=center+offset;
    if (mat==36) {
        vec3 scales=vec3(.79,.29,.79);
        vec3 uv=(P+vec3(0.,time*18.,0.))*scales;
        vec3 flow=textureLod(field,uv/64.,0.).rgb-.5;
        float tear=smoothstep(0.,.5,radius);
        P+=flow*vec3(.33,.57,.33)*tear;
        N=normalize(N+.56*flow);
    }
    if (mesh==21 && (mat==24 || mat==30)) {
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
    if (mesh==15) {
        float lap=sin(P.x*1.86+.32*sin(P.y*.61+time*2.8));
        float rush=sin(P.y*.54+time*5.1+P.x*2.);
        float fan=exp(-.23*abs(P.y));
        P.z+=.64*lap+.29*rush+fan*(3.8+1.25*lap);
        P.x+=.29*sin(P.y*.26+.7*P.x+time*.78);
    }
    albedo=tint*tint;
    ao=1.;
    if (cascade<2 && (mat==13 || mat==6 || mat==7)) {
        bool stalk=mesh==4 || mesh==10;
        if (layer==1 || layer==4 || mat==13) {
            // The same undeformed point on a stem and a petal must move as one.
            vec2 at=stalk?center.xz:P.xz;
            float wind=sin(dot(at,vec2(.48,.74))+time*2.23);
            wind+=.43*sin(dot(at,vec2(1.38,-.94))+time*3.65);
            float bend=stalk?q.y*q.y:clamp(P.y*1.9+.08,.08,1.);
            P.xz+=vec2(.063,.026)*wind*bend;
        }
        if (mesh==9) {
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
    if (cascade<2 && layer<2 && garden>0. && garden<1.) {
        // Rise in one connected sheet. Branches and petals meeting at one
        // point share its trajectory even if their instance centres differ.
        float travel=length(P.xz-epicenter.xz)+.6*max(P.y,0.);
        float wave=smoothstep(0.,50.,front-travel);
        P.y=mix(-2.,P.y,layer==0?1.-wave:wave);
    }
    if (layer==1 && tag!=0 && tag==int(nursery.x)) P.y=mix(-2.,P.y,smoothstep(0.,1.,nursery.y));
    shadowUV=transpose(solar)*(P-lightCenter);
    shadowUV.z=.5-shadowUV.z/3072.;
    if (cascade>=0) {
        vec4 crop=windowUV[cascade];
        gl_Position=vec4(2.*(shadowUV.xy-crop.xy)*crop.zw,2.*shadowUV.z-1.,1.);
    } else {
        vec3 view=layer==3?P:transpose(cam)*(P-eye);
        float f=layer==3?1.66428:focal;
        float near=layer==3?.025:.10;
        gl_Position=vec4(view.xy*vec2(f/aspect,f),zeroToOne?near:2.*near+view.z,-view.z);
    }
}
