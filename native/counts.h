#pragma once
// How many shapes there are, and how many layers of them the renderer keeps.
// render.c, host.c (BLOOM_DUMP) and tools/audit.c all take them from here;
// matched_tests.blood holds them to mesh.blood.
enum { MESHES=32, LAYERS=6 };
// What moves: animals, tools and sparks in one layer, plants in the other.
enum { MOVING=2, HELD=3, GROWING=5 };
