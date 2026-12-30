// setjmp and longjmp over WebAssembly's exceptions, which Lua's errors are: what LLVM's -wasm-enable-sjlj calls. Zig's
// WASI libc leaves them out.
#include <stdint.h>

struct env {
  void *invocation;
  uint32_t label;
  struct { void *env; int val; } thrown;
};

void __wasm_setjmp(void *env, uint32_t label, void *invocation) {
  struct env *e = env;
  e->invocation = invocation;
  e->label = label;
}

uint32_t __wasm_setjmp_test(void *env, void *invocation) {
  struct env *e = env;
  return e->invocation == invocation ? e->label : 0;
}

void __wasm_longjmp(void *env, int val) {
  struct env *e = env;
  e->thrown.env = env;
  e->thrown.val = val ? val : 1;
  __builtin_wasm_throw(1, &e->thrown);
}
