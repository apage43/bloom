// Squares of the screen, 32 pixels each: 1 where skin may be, 2 where
// flesh_mend.comp found some, and 4, 8, 16 and so on for each sort of skin among it
// (`SHOWS` in flesh.frag). Then those of the first kind in a list, headed by
// how many groups it takes to go over them, for groups of 64 and of 128 pixels
// (`mark` in native/flesh.c).
// The sheets are as large as the picture ever gets: what is being drawn now
// may be only their lower left corner.
uniform ivec2 screen;
layout(std430,binding=10) buffer Busy { uint busy[]; };
layout(std430,binding=16) buffer Marked { uint some[8],tiles[]; };
