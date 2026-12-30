// The Lua the web app runs Path of Building on: Lua 5.2 with what POB takes from LuaJIT (the `bit` library, Lua 5.1's
// table.insert and table.remove), files that are the page's (engine.mjs gives them), and zlib. engine.mjs drives it.
#include <stdint.h>
#include <stdlib.h>
#include <string.h>
#include <zlib.h>
#include "lauxlib.h"
#include "lua.h"
#include "lualib.h"

#define IMPORT(name) __attribute__((import_module("pobt"), import_name(#name)))
#define EXPORT(name) __attribute__((export_name(#name)))

// Each file call names its path; an answer of bytes is kept by the page until `host_take` copies it.
IMPORT(read) int host_read(const char *path, size_t len);
IMPORT(take) void host_take(char *to);
IMPORT(write) int host_write(const char *path, size_t len, const char *data, size_t size);
IMPORT(remove) int host_remove(const char *path, size_t len);
IMPORT(rename) int host_rename(const char *from, size_t len, const char *to, size_t to_len);
IMPORT(list) int host_list(const char *spec, size_t len, int dirs);
IMPORT(mkdir) int host_mkdir(const char *path, size_t len);
IMPORT(now) double host_now(void);
IMPORT(log) void host_log(const char *text, size_t len);

static lua_State *L;

// linit.c opens it: an empty one, which folder.lua fills.
LUAMOD_API int luaopen_io(lua_State *l) {
  lua_newtable(l);
  return 1;
}

static int n_read(lua_State *l) {
  size_t n;
  const char *path = luaL_checklstring(l, 1, &n);
  int size = host_read(path, n);
  if (size < 0) return 0;
  luaL_Buffer b;
  char *to = luaL_buffinitsize(l, &b, size);
  host_take(to);
  luaL_pushresultsize(&b, size);
  return 1;
}

// `compile(path, name)`: the chunk of a file, or nil and why not. Its text is never a string of Lua's.
static int n_compile(lua_State *l) {
  size_t n;
  const char *path = luaL_checklstring(l, 1, &n);
  const char *name = luaL_optstring(l, 2, path);
  int size = host_read(path, n);
  if (size < 0) {
    lua_pushnil(l);
    lua_pushfstring(l, "cannot open %s", path);
    return 2;
  }
  char *text = malloc(size + 1);
  host_take(text);
  char *from = text;
  // "#@ SimpleGraphic": not Lua
  if (size && *from == '#') while (from < text + size && *from != '\n') from++;
  lua_pushfstring(l, "@%s", name);
  int bad = luaL_loadbuffer(l, from, text + size - from, lua_tostring(l, -1));
  free(text);
  if (!bad) return 1;
  lua_pushnil(l);
  lua_insert(l, -2);
  return 2;
}

static int n_write(lua_State *l) {
  size_t n, size;
  const char *path = luaL_checklstring(l, 1, &n);
  const char *data = luaL_checklstring(l, 2, &size);
  lua_pushboolean(l, host_write(path, n, data, size));
  return 1;
}

static int n_remove(lua_State *l) {
  size_t n;
  const char *path = luaL_checklstring(l, 1, &n);
  lua_pushboolean(l, host_remove(path, n));
  return 1;
}

static int n_rename(lua_State *l) {
  size_t n, m;
  const char *from = luaL_checklstring(l, 1, &n), *to = luaL_checklstring(l, 2, &m);
  lua_pushboolean(l, host_rename(from, n, to, m));
  return 1;
}

static int n_mkdir(lua_State *l) {
  size_t n;
  const char *path = luaL_checklstring(l, 1, &n);
  lua_pushboolean(l, host_mkdir(path, n));
  return 1;
}

static int n_list(lua_State *l) {
  size_t n;
  const char *spec = luaL_checklstring(l, 1, &n);
  int size = host_list(spec, n, lua_toboolean(l, 2));
  if (size < 0) size = 0;
  luaL_Buffer b;
  char *to = luaL_buffinitsize(l, &b, size);
  if (size) host_take(to);
  luaL_pushresultsize(&b, size);
  return 1;
}

static int n_now(lua_State *l) {
  lua_pushnumber(l, host_now());
  return 1;
}

static int n_log(lua_State *l) {
  size_t n;
  const char *text = luaL_checklstring(l, 1, &n);
  host_log(text, n);
  return 0;
}

static int n_deflate(lua_State *l) {
  size_t n;
  const char *data = luaL_checklstring(l, 1, &n);
  uLongf size = compressBound(n);
  Bytef *out = malloc(size);
  int bad = compress2(out, &size, (const Bytef *)data, n, 9);
  if (!bad) lua_pushlstring(l, (char *)out, size);
  free(out);
  return bad ? 0 : 1;
}

// `data` (zlib or gzip, by its header) inflated, to free; NULL when it is not whole.
static char *inflated(const char *data, size_t n, size_t *size) {
  z_stream z = {0};
  z.next_in = (Bytef *)data;
  z.avail_in = n;
  if (inflateInit2(&z, 15 + 32)) return NULL;
  size_t room = n * 4 + 1024;
  char *out = malloc(room);
  int r;
  *size = 0;
  do {
    if (*size == room) out = realloc(out, room *= 2);
    z.next_out = (Bytef *)out + *size;
    z.avail_out = room - *size;
    r = inflate(&z, Z_NO_FLUSH);
    *size = room - z.avail_out;
  } while (r == Z_OK && (z.avail_in || !z.avail_out) && *size < (128u << 20));
  inflateEnd(&z);
  if (r == Z_STREAM_END) return out;
  free(out);
  return NULL;
}

static int n_inflate(lua_State *l) {
  size_t n, size;
  const char *data = luaL_checklstring(l, 1, &n);
  char *out = inflated(data, n, &size);
  if (!out) return 0;
  lua_pushlstring(l, out, size);
  free(out);
  return 1;
}

// LuaJIT's `bit`: 32 bits, signed answers.
static uint32_t bits(lua_State *l, int i) {
  double d = luaL_checknumber(l, i) + 6755399441055744.0;
  uint64_t u;
  memcpy(&u, &d, 8);
  return (uint32_t)u;
}
static int answer(lua_State *l, uint32_t v) {
  lua_pushnumber(l, (int32_t)v);
  return 1;
}
#define FOLD(name, op)                                          \
  static int name(lua_State *l) {                               \
    uint32_t v = bits(l, 1);                                    \
    for (int i = lua_gettop(l); i > 1; i--) v op bits(l, i);    \
    return answer(l, v);                                        \
  }
FOLD(b_band, &=)
FOLD(b_bor, |=)
FOLD(b_bxor, ^=)
static int b_tobit(lua_State *l) { return answer(l, bits(l, 1)); }
static int b_bnot(lua_State *l) { return answer(l, ~bits(l, 1)); }
static int b_lshift(lua_State *l) { return answer(l, bits(l, 1) << (bits(l, 2) & 31)); }
static int b_rshift(lua_State *l) { return answer(l, bits(l, 1) >> (bits(l, 2) & 31)); }
static int b_arshift(lua_State *l) { return answer(l, (int32_t)bits(l, 1) >> (bits(l, 2) & 31)); }
static int b_rol(lua_State *l) {
  uint32_t v = bits(l, 1), n = bits(l, 2) & 31;
  return answer(l, n ? v << n | v >> (32 - n) : v);
}
static int b_ror(lua_State *l) {
  uint32_t v = bits(l, 1), n = bits(l, 2) & 31;
  return answer(l, n ? v >> n | v << (32 - n) : v);
}
static int b_bswap(lua_State *l) { return answer(l, __builtin_bswap32(bits(l, 1))); }
static int b_tohex(lua_State *l) {
  uint32_t v = bits(l, 1);
  int n = lua_isnoneornil(l, 2) ? 8 : (int32_t)bits(l, 2);
  const char *digits = n < 0 ? "0123456789ABCDEF" : "0123456789abcdef";
  if (n < 0) n = -n;
  if (n > 8) n = 8;
  char out[8];
  for (int i = n; i--; v >>= 4) out[i] = digits[v & 15];
  lua_pushlstring(l, out, n);
  return 1;
}
static const luaL_Reg BIT[] = {{"tobit", b_tobit}, {"bnot", b_bnot}, {"band", b_band}, {"bor", b_bor}, {"bxor", b_bxor},
  {"lshift", b_lshift}, {"rshift", b_rshift}, {"arshift", b_arshift}, {"rol", b_rol}, {"ror", b_ror},
  {"bswap", b_bswap}, {"tohex", b_tohex}, {0, 0}};

// Lua 5.1's, which take a position outside the list: 5.2's raise an error.
static int t_insert(lua_State *l) {
  luaL_checktype(l, 1, LUA_TTABLE);
  int e = (int)lua_rawlen(l, 1) + 1, pos = e;
  if (lua_gettop(l) == 3) {
    pos = luaL_checkint(l, 2);
    if (pos > e) e = pos;
    for (int i = e; i > pos; i--) {
      lua_rawgeti(l, 1, i - 1);
      lua_rawseti(l, 1, i);
    }
  } else if (lua_gettop(l) != 2) {
    return luaL_error(l, "wrong number of arguments to 'insert'");
  }
  lua_rawseti(l, 1, pos);
  return 0;
}
static int t_remove(lua_State *l) {
  luaL_checktype(l, 1, LUA_TTABLE);
  int e = (int)lua_rawlen(l, 1), pos = luaL_optint(l, 2, e);
  if (!(1 <= pos && pos <= e)) return 0;
  lua_rawgeti(l, 1, pos);
  for (; pos < e; pos++) {
    lua_rawgeti(l, 1, pos + 1);
    lua_rawseti(l, 1, pos);
  }
  lua_pushnil(l);
  lua_rawseti(l, 1, e);
  return 1;
}

static const luaL_Reg NATIVE[] = {{"Read", n_read}, {"Compile", n_compile}, {"Write", n_write}, {"Remove", n_remove},
  {"Rename", n_rename}, {"MakeDir", n_mkdir}, {"List", n_list}, {"GetTime", n_now}, {"Log", n_log},
  {"Deflate", n_deflate}, {"Inflate", n_inflate}, {0, 0}};

// Lua's memory. POB makes millions of tables and strings, and Lua says how large what it frees was: blocks come from
// lists by their size, cut from larger pieces, which the C library's allocator is several times slower at. Sizes go by
// 8 bytes to 512, then by quarters of a power of two to 256 KB.
#define SMALL 512
#define LARGE (256 << 10)
#define PIECE (1 << 20)
static void *freed[64 + 1 + 40];
static char *piece, *piece_end;

static size_t class_of(size_t n, size_t *size) {
  if (n <= SMALL) {
    size_t c = (n + 7) / 8;
    *size = c * 8;
    return c;
  }
  int top = 31 - __builtin_clz((uint32_t)n - 1);
  size_t quarter = (size_t)1 << (top - 2), over = (n - 1 - ((size_t)1 << top)) / quarter;
  *size = ((size_t)1 << top) + (over + 1) * quarter;
  return 65 + (top - 9) * 4 + over;
}

static void *take(size_t n) {
  size_t size, c = class_of(n, &size);
  void *p = freed[c];
  if (p) {
    freed[c] = *(void **)p;
    return p;
  }
  if ((size_t)(piece_end - piece) < size) {
    // what is left of the last piece goes to the lists
    while (piece_end - piece >= 8) {
      size_t left = piece_end - piece;
      if (left > SMALL) left = SMALL;
      *(void **)piece = freed[left / 8];
      freed[left / 8] = piece;
      piece += left / 8 * 8;
    }
    piece = malloc(PIECE);
    if (!piece) {
      piece_end = NULL;
      return NULL;
    }
    piece_end = piece + PIECE;
  }
  p = piece;
  piece += size;
  return p;
}

static void give(void *p, size_t n) {
  size_t size, c = class_of(n, &size);
  *(void **)p = freed[c];
  freed[c] = p;
}

static void *memory(void *ud, void *p, size_t was, size_t n) {
  (void)ud;
  if (!p) was = 0;
  if (was > LARGE && n > LARGE) return realloc(p, n);
  if (was && n && was <= LARGE && n <= LARGE) {
    size_t a, b;
    if (class_of(was, &a) == class_of(n, &b)) return p;
  }
  void *out = NULL;
  if (n) {
    out = n > LARGE ? malloc(n) : take(n);
    if (!out) return NULL;
    if (was) memcpy(out, p, was < n ? was : n);
  }
  if (was > LARGE) free(p);
  else if (was) give(p, was);
  return out;
}

static int panic(lua_State *l) {
  const char *why = lua_tostring(l, -1);
  if (why) host_log(why, strlen(why));
  return 0;
}

static int traceback(lua_State *l) {
  luaL_traceback(l, l, lua_tostring(l, 1), 1);
  return 1;
}

EXPORT(alloc) void *pobt_alloc(size_t n) { return malloc(n); }
EXPORT(release) void pobt_release(void *p) { free(p); }

EXPORT(open) int pobt_open(void) {
  L = lua_newstate(memory, NULL);
  if (!L) return 0;
  lua_atpanic(L, panic);
  luaL_openlibs(L);
  luaL_newlib(L, BIT);
  lua_pushvalue(L, -1);
  lua_setglobal(L, "bit");
  luaL_getsubtable(L, LUA_REGISTRYINDEX, "_LOADED");
  lua_insert(L, -2);
  lua_setfield(L, -2, "bit");
  lua_getglobal(L, "table");
  lua_pushcfunction(L, t_insert);
  lua_setfield(L, -2, "insert");
  lua_pushcfunction(L, t_remove);
  lua_setfield(L, -2, "remove");
  luaL_newlib(L, NATIVE);
  lua_setglobal(L, "__web");
  lua_settop(L, 0);
  // POB makes a lot of small tables that live long: collecting less often is faster, for some memory.
  lua_gc(L, LUA_GCSETPAUSE, 200);
  return 1;
}

// Calls the global `fn` with two strings. What it answers (or, with 1 returned, the error) is read with `text` and
// `length` until the next call.
EXPORT(call) int pobt_call(const char *fn, size_t fn_len, const char *a, size_t a_len, const char *b, size_t b_len) {
  lua_settop(L, 0);
  lua_pushcfunction(L, traceback);
  lua_pushglobaltable(L);
  lua_pushlstring(L, fn, fn_len);
  lua_rawget(L, -2);
  lua_remove(L, -2);
  lua_pushlstring(L, a, a_len);
  lua_pushlstring(L, b, b_len);
  return lua_pcall(L, 2, 1, 1) ? 1 : 0;
}

// Runs a chunk.
EXPORT(run) int pobt_run(const char *code, size_t len, const char *name) {
  lua_settop(L, 0);
  lua_pushcfunction(L, traceback);
  if (luaL_loadbuffer(L, code, len, name)) return 1;
  return lua_pcall(L, 0, 1, 1) ? 1 : 0;
}

EXPORT(text) const char *pobt_text(void) { return lua_tostring(L, -1); }
EXPORT(length) size_t pobt_length(void) {
  size_t n = 0;
  lua_tolstring(L, -1, &n);
  return n;
}

// The page's own use of zlib, for a file POB opens while its Lua runs, where the browser's (asynchronous) is no use:
// the data inflated, to release, its size before it; NULL when it is not whole.
EXPORT(inflate) char *pobt_inflate(const char *data, size_t n) {
  size_t size;
  char *out = inflated(data, n, &size);
  if (!out) return NULL;
  char *p = malloc(size + 8);
  *(uint32_t *)p = size;
  memcpy(p + 8, out, size);
  free(out);
  return p;
}
