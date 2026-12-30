// What Lua's os library names and WASI does not have; no `io` library (folder.lua makes POB's from engine.mjs's files).
#pragma once
#include <stddef.h>
static inline int system(const char *command) { return command ? -1 : 0; }
static inline char *tmpnam(char *s) { (void)s; return NULL; }
