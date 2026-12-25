#pragma once
#include <SDL3/SDL.h>
#include <epoxy/gl.h>
#include <stdint.h>

void mark_submission(void);
void renderer_init(void);
GLuint program(const char *vert, const char *frag);
void ui_init(void);
void ui_flush(int width, int height);
