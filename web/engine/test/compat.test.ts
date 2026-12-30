import { expect, test } from "bun:test";
import { plain } from "../compat.mjs";
import { readFileSync } from "node:fs";
import { Engine, Files } from "../engine.mjs";

const wasm = new URL("../../../target/web-engine/engine.wasm", import.meta.url);
const module = new WebAssembly.Module(readFileSync(wasm));

/** What a chunk returns, run by the page's Lua. */
function run(code: string): string {
  const out = plain(code);
  expect(out.split("\n").length).toBe(code.split("\n").length);
  return new Engine(module, new Files()).run(`return tostring((function(...) ${out}\nend)(7, 8))`, "test");
}

const cases: [string, string, string][] = [
  ["leaves Lua as it is", "local a = 1 return a ~= 2", "true"],
  ["adds to a local", "local a = 1 a += 2 * 3 return a", "7"],
  ["takes the whole right side", "local a = 10 a -= 2 - 1 return a", "9"],
  ["joins", "local s = 'a' s ..= 'b' .. 'c' return s", "abc"],
  ["adds to a field by a key", "local t, k = { x = { 1 } }, 1 t.x[k] += 4 return t.x[1]", "5"],
  ["works a target out once", "local n, t = 0, { 5 } local function f() n += 1 return t end f()[1] *= 2 return n .. t[1]", "110"],
  ["ends a statement before the next", "local a, b = 1, 2 a += 1 b += 1 return a .. b", "23"],
  ["navigates to nil", "local t = {} return t.a?.b.c.d", "nil"],
  ["navigates to a value", "local t = { a = { b = 3 } } return t.a?.b", "3"],
  ["does not stop at false", "local t = false return pcall(|| -> t?.x)", "false"],
  ["navigates to an index", "local t return t?.[1]", "nil"],
  ["navigates to a method", "local s = 'AB' return s?.:lower()", "ab"],
  ["navigates past a method", "local s return s?.:lower():upper()", "nil"],
  ["calls a method there is", "local t = { f = function(self, a) return self.v + a end, v = 1 } return t:f?.(2)", "3"],
  ["calls no method there is not", "local t = {} return t:f?.(2)", "nil"],
  ["navigates in an operator", "local t = { a = {} } return t.a?.b == nil and not t.c?.d", "true"],
  ["navigates with varargs", "local t = { f = function(...) return select('#', ...) end } return t?.f(...)", "2"],
  ["navigates in a statement", "local n, t = 0 t?.f() local u = { f = function() n = 5 end } u?.f() return n", "5"],
  ["navigates to assign", "local t, u = nil, {} t?.x = 1 u?.x = 2 return u.x", "2"],
  ["coalesces nil alone", "local a, b = nil, false return tostring(a ?? 1) .. tostring(b ?? 1)", "1false"],
  ["chooses", "local a = 3 return a > 2 ? 'y' : 'n'", "y"],
  ["chooses in a chain", "local a = 1 return a > 2 ? 'x' : a > 0 ? 'y' : 'z'", "y"],
  ["chooses a false", "return tostring(true ? false : 1)", "false"],
  ["continues", "local n = 0 for i = 1, 10 do if i % 2 == 0 then continue end local x = i n += x end return n", "25"],
  ["continues before a return", "for i = 1, 3 do if i < 3 then continue end return i end", "3"],
  ["continues the inner loop", "local n = 0 for i = 1, 3 do for j = 1, 3 do if j == 2 then continue end n += 1 end end return n", "6"],
  ["keeps a label called continue", "local n = 0 for i = 1, 3 do if i == 2 then goto continue end n = n + 1 ::continue:: end return n", "2"],
  ["makes short functions", "local f, g, h = |a, b| -> a * b, x -> x + 1, || -> 4 return f(2, 3) + g(1) + h()", "12"],
  ["makes a short function in a table", "local t = { f = |_, k| -> k .. '!', 1 } return t.f(0, 'a') .. t[1]", "a!1"],
  ["makes a short function of statements", "local f = |a| -> do local b = a return b end return f(5)", "5"],
  ["reads constants", "const a, b = 1, 2 return a + b", "3"],
  ["keeps the names it takes no words from", "local const, continue = 1, 2 return const + continue", "3"],
  ["reads other operators", "local a = 1 return !(a != 1) && (nil || true)", "true"],
  ["works on bits", "return (5 & 4 | 3 ~ 1) + (1 << 4) + (~0)", "21"],
  ["takes _ENV for a name", "local s = tostring local _ENV = nil return s(_ENV) .. type(print)", "nilfunction"],
  ["leaves strings and comments", "local s = 'a += 1 ?. ??' -- b += 1\n--[[ c ?. d ]] local n = 1 n += 1 return s .. n", "a += 1 ?. ??2"],
];
for (const [name, code, answer] of cases) test(name, () => expect(run(code)).toBe(answer));
