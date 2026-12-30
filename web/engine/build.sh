#!/usr/bin/env bash
# Builds web/engine/engine.c with Lua 5.2 and zlib to WebAssembly: `web/engine/build.sh <out.wasm>`. Needs Zig (its `cc`
# has WASI's libc) as `zig` or $ZIG; Lua's and zlib's sources are those of the crates lua-src and libz-sys.
set -euo pipefail
cd "$(dirname "$0")"
native() { if command -v cygpath >/dev/null; then cygpath -m "$1"; else echo "$1"; fi; }
crates="${CARGO_HOME:-$HOME/.cargo}/registry/src"
lua="${LUA_SRC:-$(ls -d "$crates"/*/lua-src-55*/lua-5.2.4 2>/dev/null | tail -1)}"
zlib="${ZLIB_SRC:-$(ls -d "$crates"/*/libz-sys-1.1.*/src/zlib 2>/dev/null | tail -1)}"
[ -d "$lua" ] && [ -d "$zlib" ] || { echo "no Lua 5.2 or zlib sources: LUA_SRC, ZLIB_SRC" >&2; exit 1; }
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
# LuaJIT's string.format("%d") writes an infinity ("inf") where Lua's raises an error: POB's breakdowns do it.
awk '/case .d.: case .i.: \{/ && !done { inside = 1 }
  inside && /luaL_argcheck/ { print "          if (!(-1 < diff && diff < 1)) { nb = sprintf(buff, \"%.0f\", n); break; }"; getline; inside = 0; done = 1; next }
  { print } END { if (!done) exit 1 }' "$lua/lstrlib.c" > "$work/lstrlib.c"
sources=("$(native "$work/lstrlib.c")")
for f in "$lua"/*.c; do
  case "${f##*/}" in lua.c | luac.c | liolib.c | lstrlib.c) ;; *) sources+=("$(native "$f")") ;; esac
done
for f in inflate inffast inftrees deflate trees adler32 crc32 zutil compress; do sources+=("$(native "$zlib/$f.c")"); done
mkdir -p "$(dirname "$1")"
"${ZIG:-zig}" cc -target wasm32-wasi -O3 -mexec-model=reactor -include wasi.h \
  -mexception-handling -mllvm -wasm-enable-sjlj \
  -DLUA_COMPAT_ALL "-Dluai_makeseed()=0" -D_WASI_EMULATED_SIGNAL -D_WASI_EMULATED_PROCESS_CLOCKS \
  -I"$(native "$lua")" -I"$(native "$zlib")" engine.c setjmp.c "${sources[@]}" \
  -lwasi-emulated-signal -lwasi-emulated-process-clocks -Wl,-z,stack-size=8388608 -s -o "$(native "$1")"
