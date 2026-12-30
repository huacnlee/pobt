// Path of Building's Lua takes the syntax LuaJIT adds to Lua (`x += 1`, `a?.b`, `a ?? b`, `c ? a : b`, `|x| -> x + 1`,
// `const`, `continue`, `!=`, `&&`, bit operators), which the page's Lua 5.2 does not: `plain(source)` writes it in Lua
// 5.2, each line where it was, so errors name POB's lines. What each means is as LuaJIT's lj_parse.c has it.

const KEYWORDS = new Set("and break do else elseif end false for function goto if in local nil not or repeat return then true until while".split(" "));
const TOKEN =
  /(\s+|--\[(=*)\[[^]*?(?:\]\2\]|$)|--[^\n]*)|([A-Za-z_\x80-\uffff][\w\x80-\uffff]*)|(0[xX][\da-fA-F.]+(?:[pP][+-]?\d+)?\w*|\.?\d[\d.]*(?:[eE][+-]?\d+)?\w*)|(\[(=*)\[[^]*?\]\6\]|"(?:\\\r\n|\\[^]|[^\\"\n])*"|'(?:\\\r\n|\\[^]|[^\\'\n])*')|(\.\.\.|\?\.|\?\?|~>>|<<|>>|&&|\|\||->|::|\.\.|[=~<>!]=|[^])/y;

function lex(source) {
  const out = [];
  let space = "";
  TOKEN.lastIndex = 0;
  for (let at = 0; at < source.length; at = TOKEN.lastIndex) {
    const m = TOKEN.exec(source);
    if (!m) throw new Error(`cannot read it at ${at}`);
    if (m[1] !== undefined) {
      space += m[1];
      continue;
    }
    const kind = m[3] !== undefined ? (KEYWORDS.has(m[3]) ? "key" : "name") : m[4] !== undefined ? "number" : m[5] !== undefined ? "string" : "op";
    out.push({ kind, text: m[0], space, at });
    space = "";
  }
  out.push({ kind: "eof", text: "", space, at: source.length });
  return out;
}

const BINARY = {
  "+": [10, 10], "-": [10, 10], "*": [11, 11], "/": [11, 11], "%": [11, 11], "^": [14, 13], "&": [6, 6], "|": [4, 4], "~": [5, 5],
  "<<": [7, 7], ">>": [7, 7], "~>>": [7, 7], "..": [9, 8], "==": [3, 3], "~=": [3, 3], "!=": [3, 3], "<": [3, 3], ">=": [3, 3],
  ">": [3, 3], "<=": [3, 3], and: [2, 2], "&&": [2, 2], or: [1, 1], "||": [1, 1], "??": [1, 1],
};
const RENAMED = { "!=": "~=", "&&": " and ", "||": " or " };
const BITS = { "&": "band", "|": "bor", "~": "bxor", "<<": "lshift", ">>": "rshift", "~>>": "arshift" };
const COMPOUND = new Set(["+", "-", "*", "/", "%", "..", "&", "|", "<<", ">>", "~>>"]);

/** Whether the tokens hold any of LuaJIT's additions. */
function extended(tokens) {
  return tokens.some((t, i) => {
    const next = tokens[i + 1];
    if (t.kind === "op") return ["?.", "??", "?", "!=", "!", "&&", "||", "->", "<<", ">>", "~>>", "&", "|", "~"].includes(t.text) || (next?.text === "=" && !next.space && COMPOUND.has(t.text));
    return t.kind === "name" && (t.text === "_ENV" || (t.text === "const" && next.kind === "name") || (t.text === "continue" && continues(tokens[i - 1], next)));
  });
}

function continues(before, next) {
  if (before && ["goto", "::", ".", ":", "local", "function", ","].includes(before.text)) return false;
  return next.kind === "eof" || next.kind === "name" || next.kind === "key" || next.text === ";" || next.text === "::";
}

class Parser {
  constructor(tokens) {
    this.t = tokens;
    this.i = 0;
    this.names = 0;
    this.loops = [];
    /** Whether `...` was read since it was last cleared: a function wrapped around it hands it on. */
    this.dots = false;
  }
  get tok() {
    return this.t[this.i];
  }
  is(text) {
    const t = this.tok;
    return t.text === text && t.kind !== "string" && t.kind !== "eof";
  }
  /** The next token as it is written, its space before it. */
  take(as) {
    const t = this.t[this.i++];
    return t.space + (as ?? t.text);
  }
  need(text, as) {
    if (!this.is(text)) this.fail(`'${text}' expected near '${this.tok.text}'`);
    return this.take(as);
  }
  name() {
    if (this.tok.kind !== "name") this.fail(`a name expected near '${this.tok.text}'`);
    // Lua 5.2 reads globals from a local of this name; LuaJIT, as Lua 5.1, has no such rule
    return this.tok.text === "_ENV" ? this.take("__ENV") : this.take();
  }
  fail(why) {
    throw Object.assign(new Error(why), { at: this.tok.at });
  }
  fresh() {
    return `__pobt${++this.names}`;
  }

  /** `body` (statements that return) as a call in an expression; `args` read `...` of the function it is in. */
  inline(body, one, dots) {
    const call = dots ? `(function(...) ${body} end)(...)` : `(function() ${body} end)()`;
    return one ? `(${call})` : call;
  }
  /** What `read` gives, and whether it read `...`. */
  tracked(read) {
    const was = this.dots;
    this.dots = false;
    const out = read();
    const dots = this.dots;
    this.dots = was || dots;
    return [out, dots];
  }

  // Statements

  block() {
    let out = "";
    while (this.tok.kind !== "eof" && !["end", "else", "elseif", "until"].some((k) => this.is(k))) out += this.statement();
    return out;
  }
  loop(repeat) {
    const loop = { label: null };
    this.loops.push(loop);
    const body = this.block();
    this.loops.pop();
    if (!loop.label) return body;
    // in a block of its own: a label must come after a `return`, and out of the scope of the loop's locals
    return repeat ? `${body} ::${loop.label}::` : ` do${body} end ::${loop.label}::`;
  }
  statement() {
    const t = this.tok;
    if (t.kind === "key") {
      switch (t.text) {
        case "if": {
          let out = this.take() + this.expr() + this.need("then") + this.block();
          while (this.is("elseif")) out += this.take() + this.expr() + this.need("then") + this.block();
          if (this.is("else")) out += this.take() + this.block();
          return out + this.need("end");
        }
        case "while":
          return this.take() + this.expr() + this.need("do") + this.loop() + this.need("end");
        case "do":
          return this.take() + this.block() + this.need("end");
        case "for": {
          let out = this.take() + this.name();
          while (this.is(",")) out += this.take() + this.name();
          out += this.is("=") ? this.take() : this.need("in");
          return out + this.list() + this.need("do") + this.loop() + this.need("end");
        }
        case "repeat":
          return this.take() + this.loop(true) + this.need("until") + this.expr();
        case "function": {
          let out = this.take() + this.name();
          while (this.is(".") || this.is(":")) out += this.take() + this.name();
          return out + this.body();
        }
        case "local":
          return this.local(this.take());
        case "return": {
          let out = this.take();
          if (this.tok.kind !== "eof" && !["end", "else", "elseif", "until", ";"].some((k) => this.is(k))) out += this.list();
          return this.is(";") ? out + this.take() : out;
        }
        case "break":
          return this.take();
        case "goto":
          return this.take() + this.name();
      }
      this.fail(`unexpected '${t.text}'`);
    }
    if (this.is(";")) return this.take();
    if (this.is("::")) return this.take() + this.name() + this.need("::");
    const next = this.t[this.i + 1];
    if (t.kind === "name" && t.text === "const" && (next.kind === "name" || next.text === "function")) return this.local(this.take("local"));
    if (t.kind === "name" && t.text === "continue" && continues(null, next)) {
      const loop = this.loops.at(-1);
      if (!loop) this.fail("'continue' outside a loop");
      loop.label ??= this.fresh();
      return this.take(`goto ${loop.label}`);
    }
    return this.assignment();
  }
  local(word) {
    if (this.is("function")) return word + this.take() + this.name() + this.body();
    let out = word + this.name();
    while (this.is(",")) out += this.take() + this.name();
    return this.is("=") ? out + this.take() + this.list() : out;
  }
  assignment() {
    const target = this.primary(false);
    const { tok } = this;
    const after = this.t[this.i + 1];
    // `a += b`, and `a ~= b`, which as a statement is xor
    const xor = this.is("~=");
    if (xor || (tok.kind === "op" && COMPOUND.has(tok.text) && after.text === "=" && !after.space)) {
      const op = xor ? "~" : tok.text;
      const space = this.tok.space;
      this.i += xor ? 1 : 2;
      const value = this.expr();
      return this.navigated(target, (to) => {
        const set = (place) => (BITS[op] ? `${place}${space}= bit.${BITS[op]}(${place.trim()},${value})` : `${place}${space}= ${place.trim()} ${op} (${value})`);
        const last = to.at(-1);
        // each part of what it changes is worked out once
        if (to.length === 1 || !last.key) return set(to.map((p) => p.text).join(""));
        const head = to.slice(0, -1).map((p) => p.text).join("");
        if (/^\s*[\w.]+$/.test(head) && /^\s*(\.\s*\w+|\[\s*(\w+|"[^"\\]*")\s*\])$/.test(last.text)) return set(head + last.text);
        const [t, k] = [this.fresh(), this.fresh()];
        return `${/^\s*/.exec(head)[0]}do local ${t}, ${k} = ${head.trimStart()}, ${last.key} ${set(`${t}[${k}]`)} end`;
      });
    }
    if (this.is("=") || this.is(",")) {
      let more = "";
      while (this.is(",")) more += this.take() + this.primary(false).map((p) => p.text).join("");
      const rest = more + this.need("=") + this.list();
      return this.navigated(target, (to) => to.map((p) => p.text).join("") + rest);
    }
    if (!target.at(-1).call) this.fail(`syntax error near '${this.tok.text}'`);
    return this.navigated(target, (to) => to.map((p) => p.text).join(""));
  }
  /** The statement `write` makes of a target, skipped where a `?.` in it finds nil. */
  navigated(parts, write) {
    const from = parts.findIndex((p) => p.nav);
    if (from < 0) return write(parts);
    const t = this.fresh();
    const head = parts.slice(0, from).map((p) => p.text).join("");
    const { method } = parts[from];
    const space = /^\s*/.exec(head)[0];
    if (method) {
      const m = this.fresh();
      const call = [{ text: `${m}` }, { ...parts[from], nav: false, text: method.args(t) }, ...parts.slice(from + 1)];
      return `${space}do local ${t} = ${head.trimStart()} local ${m} = ${t}.${method.name} if ${m} ~= nil then ${this.navigated(call, write)} end end`;
    }
    const rest = [{ text: t }, { ...parts[from], nav: false }, ...parts.slice(from + 1)];
    return `${space}do local ${t} = ${head.trimStart()} if ${t} ~= nil then ${this.navigated(rest, write)} end end`;
  }

  // Functions

  body() {
    const params = this.params("(", ")");
    const [was, loops] = [this.dots, this.loops];
    this.loops = [];
    const out = params + this.block() + this.need("end");
    [this.dots, this.loops] = [was, loops];
    return out;
  }
  params(open, close) {
    let out = this.need(open, "(");
    while (!this.is(close)) {
      out += this.is("...") ? this.take() : this.name();
      if (!this.is(",")) break;
      out += this.take();
    }
    return out + this.need(close, ")");
  }
  short(noColon) {
    let head;
    const space = this.tok.space;
    if (this.tok.kind === "name") head = `(${this.take().trimStart()})`;
    else if (this.is("||")) head = this.take("()").trimStart();
    else head = this.params("|", "|").trimStart();
    const [was, loops] = [this.dots, this.loops];
    this.loops = [];
    let out = `${space}function${head}${this.need("->", "")}`;
    if (this.is("do")) out += this.take("") + this.block() + this.need("end");
    else out += ` return${this.expr(noColon)} end`;
    [this.dots, this.loops] = [was, loops];
    return out;
  }

  // Expressions

  list() {
    let out = this.expr();
    while (this.is(",")) out += this.take() + this.expr();
    return out;
  }
  expr(noColon = false) {
    const [cond, d1] = this.tracked(() => this.binary(0, noColon));
    if (!this.is("?")) return cond;
    const [rest, d2] = this.tracked(() => {
      this.take();
      const yes = this.expr(true);
      const gap = this.need(":", "");
      return `${yes} end${gap} return${this.spaced(this.expr())}`;
    });
    return ` ${this.inline(`if ${cond} then return ${rest}`, true, d1 || d2)}`;
  }
  spaced(text) {
    return /^\s/.test(text) ? text : ` ${text}`;
  }
  binary(limit, noColon) {
    let [left, dots] = this.tracked(() => this.unary(noColon));
    for (;;) {
      const t = this.tok;
      const p = t.kind === "op" || t.text === "and" || t.text === "or" ? BINARY[t.text] : undefined;
      if (!p || t.kind === "string" || p[0] <= limit) return left;
      // `a += b` is no operator of an expression: the statement before it ended
      const op = t.text;
      const word = this.take(BITS[op] || op === "??" ? "" : (RENAMED[op] ?? op));
      const [right, more] = this.tracked(() => this.binary(p[1], noColon));
      if (BITS[op]) left = ` bit.${BITS[op]}(${left},${word}${right})`;
      else if (op === "??") {
        const v = this.fresh();
        left = ` ${this.inline(`local ${v} = ${left} if ${v} ~= nil then return ${v} end${word} return${this.spaced(right)}`, true, dots || more)}`;
      } else left += word + right;
      dots ||= more;
    }
  }
  unary(noColon) {
    if (this.is("not") || this.is("-") || this.is("#")) return this.take() + this.binary(12, noColon);
    if (this.is("!")) return this.take("not ") + this.binary(12, noColon);
    if (this.is("~")) return `${this.take(" bit.bnot(")}${this.binary(12, noColon)})`;
    return this.simple(noColon);
  }
  simple(noColon) {
    const t = this.tok;
    if (t.kind === "number" || t.kind === "string" || ["nil", "true", "false"].includes(t.text)) return this.take();
    if (this.is("...")) {
      this.dots = true;
      return this.take();
    }
    if (this.is("{")) return this.table();
    if (this.is("function")) return this.take() + this.body();
    if (this.is("|") || this.is("||") || (t.kind === "name" && this.t[this.i + 1].text === "->")) return this.short(noColon);
    const [parts, dots] = this.tracked(() => this.primary(noColon));
    if (!parts.some((p) => p.nav)) return parts.map((p) => p.text).join("");
    // `a?.b.c`: nil when a is nil, whatever follows
    let steps = "";
    let now = parts[0].text;
    for (const p of parts.slice(1)) {
      if (!p.nav) {
        now += p.text;
        continue;
      }
      const v = this.fresh();
      steps += `local ${v} =${this.spaced(now)} `;
      if (p.method) {
        const m = this.fresh();
        steps += `local ${m} = ${v}.${p.method.name} if ${m} == nil then return nil end `;
        now = m + p.method.args(v);
      } else {
        steps += `if ${v} == nil then return nil end `;
        now = v + p.text;
      }
    }
    return ` ${this.inline(`${steps}return ${now}`, false, dots)}`;
  }
  table() {
    let out = this.need("{");
    while (!this.is("}")) {
      if (this.is("[")) out += this.take() + this.expr() + this.need("]") + this.need("=") + this.expr();
      else if (this.tok.kind === "name" && this.t[this.i + 1].text === "=" && this.t[this.i + 1].kind === "op") out += this.take() + this.take() + this.expr();
      else out += this.expr();
      if (!this.is(",") && !this.is(";")) break;
      out += this.take();
    }
    return out + this.need("}");
  }
  args() {
    if (this.tok.kind === "string") return this.take();
    if (this.is("{")) return this.table();
    let out = this.need("(");
    if (!this.is(")")) out += this.list();
    return out + this.need(")");
  }
  /** A name or `( )` and what follows it, in parts: each `{ text, nav: after "?.", key: of an index, call }`. */
  primary(noColon) {
    const parts = [];
    if (this.is("(")) parts.push({ text: this.take() + this.expr() + this.need(")") });
    else parts.push({ text: this.name() });
    for (;;) {
      let nav = false;
      let gap = "";
      if (this.is("?.")) {
        nav = true;
        gap = this.take("");
      }
      if (this.is("[")) {
        const open = this.take();
        const key = this.expr();
        parts.push({ nav, key, text: `${gap}${open}${key}${this.need("]")}` });
      } else if (this.is(":")) {
        if (noColon) {
          if (nav) this.fail("syntax error near ':'");
          return parts;
        }
        const colon = this.take();
        const method = this.name();
        if (this.is("?.")) {
          const g = this.take("");
          const args = this.args();
          const hand = (o) => `${g}${args.replace(/^(\s*)\(\s*(\))?/, (_, s, none) => `${s}(${o}${none ? ")" : ", "}`)}`;
          if (!/^\s*\(/.test(args)) this.fail("'(' expected");
          parts.push({ nav: true, call: true, text: "", method: { name: method.trim(), args: hand } });
        } else parts.push({ nav, call: true, text: `${gap}${colon}${method}${this.args()}` });
      } else if (this.is("(") || this.is("{") || this.tok.kind === "string") parts.push({ nav, call: true, text: gap + this.args() });
      else if (nav || this.is(".")) {
        const dot = nav ? `${gap}.` : this.take();
        const name = this.name();
        parts.push({ nav, key: `"${name.trim()}"`, text: dot + name });
      } else return parts;
    }
  }
}

/** `source`, Lua as LuaJIT reads it, in Lua 5.2; the same text when it takes nothing of LuaJIT's. */
export function plain(source, file = "Lua") {
  // most files need no reading: data, and code with none of it
  if (!/[-+*/%.&|<>]=|\?|!|&|\||->|<<|>>|\bconst\b|\bcontinue\b|~[^=]|\b_ENV\b/.test(source)) return source;
  const first = /^#[^\n]*/.exec(source)?.[0] ?? "";
  const code = first ? `--${source.slice(Math.min(2, first.length))}` : source;
  const tokens = lex(code);
  if (!extended(tokens)) return source;
  const p = new Parser(tokens);
  try {
    const out = p.block();
    if (p.tok.kind !== "eof") p.fail(`unexpected '${p.tok.text}'`);
    return out + p.tok.space;
  } catch (e) {
    const line = code.slice(0, e.at ?? 0).split("\n").length;
    throw new Error(`${file}:${line}: ${e.message}`);
  }
}
