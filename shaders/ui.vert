#version 430 core
layout(location=0) in vec4 xyuv;
layout(location=1) in vec4 tint;
layout(location=2) in vec2 state;
flat out vec2 bloom;
uniform float aspect;
out vec4 ink;
out vec2 uv;
void main() {
    gl_Position=vec4(xyuv.xy/vec2(450.*aspect,-450.),0.,1.);
    bloom=state;
    ink=tint;
    uv=xyuv.zw;
}
