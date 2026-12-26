#version 430 core
in vec2 uv;
out vec4 color;
layout(binding=1) uniform sampler2D noiseMap;
layout(binding=4) uniform sampler3D field;
uniform mat3 cam,solar;
uniform vec3 eye;
uniform float garden,time,aspect,focal;

float cirrus(vec2 p) {
    mat2 r=mat2(1.76,-1.12,1.12,1.76);
    float a=.5, f=0.;
    for (int i=0;i<5;i++) {
        f+=a*textureLod(noiseMap,p/512.,0.).r;
        a*=.52; p=r*p+7.35;
    }
    return f;
}
// Smooth the derivative through lattice boundaries; otherwise the lit
// face of each bank shows the corners of the noise volume.
float vapor(vec3 p) {
    vec3 f=fract(p);
    return textureLod(field,(floor(p)+f*f*(3.-2.*f)+.5)/64.,0.).r;
}
void main() {
    vec3 ray=normalize(cam*vec3((uv*2.-1.)*vec2(aspect,1.),-focal));
    vec3 sun=solar[2];
    float h=clamp(ray.y,0.,1.),d=length(ray-sun);
    float glare=exp(-6.4*d);
    vec2 high=ray.xz/(h+.14)*5.3+eye.xz*.0036-vec2(.012*time,0.);
    float wisps=cirrus(high*vec2(1.4,4.)+2.7*cirrus(high));
    vec3 ash=mix(vec3(1.24,.163,.032),vec3(.011,.012,.024),pow(h,.24));
    ash*=.32+1.16*wisps;
    ash+=vec3(1.16,.103,.017)*exp(-h*14.)*(.23+wisps);
    vec3 blue=mix(vec3(.92,1.24,1.5),vec3(.034,.201,.64),pow(h,.33));
    vec3 sky=mix(ash,blue,garden)+glare*mix(vec3(.86,.299,.162),vec3(.55,.43,.27),garden);
    sky+=garden*smoothstep(.43,.77,wisps)*vec3(.42,.44,.48);

    // From the spillway road the west is still burning low down behind the
    // wheel: the brightest strip of the sky, for what stands against it.
    float road=smoothstep(-120.,-160.,eye.z)*smoothstep(-712.,-690.,eye.z)*smoothstep(-58.,-70.,eye.x)*(1.-garden);
    float low_=exp(-7.5*h)*pow(max(0.,dot(normalize(ray.xz),vec2(.10,-.995))),7.);
    vec3 west=road*low_*vec3(1.15,.44,.125);

    // Coarse billows bear the weight. Smaller vortices erode their edges
    // rather than sprinkling the whole sky with equally lit orange noise.
    float altitude=max(45.,194.-eye.y);
    vec3 p=vec3(eye.x,0.,eye.z)*.025+ray*(altitude*.025/(h+.087));
    p+=vec3(-.047*time,1.81,.021*time);
    vec3 stepRay=ray*(.177/(h+.215));
    vec3 turbulence=textureLod(field,(p*.75+vec3(3.4,1.,-7.))/64.,0.).rgb;
    p+=1.61*(turbulence-.5)+.41*(wisps-.5);
    float through=1.;
    vec3 cloud=vec3(0.);
    float back=exp(-3.7*d);
    for (int i=0;i<9;i++) {
        float height=float(i)/8.;
        float b=vapor(p);
        vec3 roll=vec3(p.z+.31*p.y,p.x-.37*p.z,-p.y+.18*p.x);
        float curl=vapor(roll*2.51+b*.91-vec3(.018*time,0.,0.));
        float detail=vapor(p*7.73+1.57*curl+wisps);
        float ridge=vapor(roll*22.1+detail*1.9);
        float f=.56*b+.27*curl+.124*detail+.046*ridge;
        float envelope=1.-abs(height*2.-1.);
        float body=smoothstep(.372+.172*garden,.681+.112*garden,f+.174*(envelope-.57));
        float alpha=1.-exp(-body*envelope*mix(1.72,.58,garden));
        float sunward=.72*vapor(p+sun*.71)+.28*vapor(p+sun*1.9);
        float edge=clamp(.39+1.64*(b-sunward)+.41*(curl-.5)+.16*(detail-.5),0.,1.);
        float front=exp(-3.37*sunward)*(1.31-body*.73);
        vec3 ember=mix(vec3(.004,.006,.016),vec3(.122,.046,.036),edge*edge);
        ember+=vec3(.69,.038,.006)*exp(-h*7.)*(.053+edge*.5+front);
        ember+=vec3(.68,.139,.047)*front*(.19+edge);
        vec3 daylight=mix(vec3(.32,.43,.61),vec3(1.62,1.49,1.36),edge);
        vec3 light=mix(ember,daylight,garden);
        light+=mix(vec3(1.86,.43,.104),vec3(1.51,.99,.52),garden)*back*(.076+edge)*front;
        cloud+=through*alpha*light;
        through*=1.-alpha;
        p+=stepRay;
    }
    sky=sky*through+cloud+west*(.45+.75*through);
    float halo=exp(-16.*d)*(.19+through)+exp(-53.*d)*1.52;
    // The same pinhole of light as the brass winding wheels. It opens as
    // pressure comes off the dam; the normal sun is left over the meadow.
    float radius=mix(.061,.015,garden);
    float disc=1.-smoothstep(radius-.0015,radius+.0015,d);
    float veil=min(1.,.15+1.37*through+.43*wisps);
    float eclipse=1.-smoothstep(.04,.67,garden);
    float ring=exp(-abs(d-radius)*340.);
    float arc=.72+.28*sin(44.*ray.y+15.*ray.x+2.4*wisps);
    vec3 warmth=mix(vec3(1.,.43,.18),vec3(1.,.84,.62),garden);
    sky+=warmth*(halo+eclipse*arc*(5.6*ring+.51*exp(-31.*abs(d-radius))))*veil;
    // Smoke crosses the rim of the disc and thins out over its face: the middle
    // is always the dark of the disc itself, never a hole in the smoke.
    float face_=mix(.96,.37+.63*veil,smoothstep(.62,1.,d/radius));
    sky=mix(sky,vec3(.018,.01,.014),disc*eclipse*face_);
    sky+=warmth*disc*(1.-eclipse)*(5.+8.*through)*veil;
    color=vec4(sky,1.);
}
