#version 430 core
// The last step when less than the whole window is drawn (Settings.drawn): the
// finished picture, enlarged. A cubic through four pixels each way keeps edges
// firmer than a straight line between two; pairing the inner two makes nine
// readings of it. The letters go on afterwards, at the window's own size.
layout(binding=0) uniform sampler2D picture;
in vec2 uv;
out vec4 color;
void main() {
    vec2 size=vec2(textureSize(picture,0)), at=uv*size;
#ifdef WEB
    at.y=size.y-at.y; // this picture lies the page's way up, see `spot`
#endif
    vec2 base=floor(at-.5)+.5, f=at-base;
    vec2 a=f*(-.5+f*(1.-.5*f)), b=1.+f*f*(-2.5+1.5*f), c=f*(.5+f*(2.-1.5*f)), d=f*f*(-.5+.5*f);
    vec2 inner=b+c;
    vec2 place[3]=vec2[3]((base-1.)/size,(base+c/inner)/size,(base+2.)/size);
    vec2 share[3]=vec2[3](a,inner,d);
    vec3 sum=vec3(0.);
    for (int i=0;i<3;i++) for (int j=0;j<3;j++)
        sum+=textureLod(picture,vec2(place[i].x,place[j].y),0.).rgb*share[i].x*share[j].y;
    color=vec4(clamp(sum,0.,1.),1.);
}
