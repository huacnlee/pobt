// Reads the tables Path of Building writes its data as (`return { … }`: Data/Gems.lua, TreeData/<version>/tree.lua):
// strings, numbers, true, false, nil and tables of them; a table with only `[1]`, `[2]`… or bare values is an array.

/** The table a Lua file returns; `text` its whole content. */
export function luaTable(text) {
  let i = text.indexOf("return");
  if (i < 0) throw new Error("no return in the Lua file");
  i += 6;
  const fail = (what) => {
    throw new Error(`Lua table: ${what} at ${i}: ${JSON.stringify(text.slice(i, i + 40))}`);
  };
  const space = () => {
    for (;;) {
      while (/\s/.test(text[i] ?? "")) i++;
      if (!text.startsWith("--", i)) return;
      i = text.indexOf("\n", i);
      if (i < 0) i = text.length;
    }
  };
  const string = () => {
    const quote = text[i++];
    let out = "";
    while (text[i] !== quote) {
      if (i >= text.length) fail("a string not closed");
      if (text[i] !== "\\") {
        out += text[i++];
        continue;
      }
      const c = text[i + 1];
      if (c === "r" && text[i + 2] === "\n") fail("an escape not known");
      out += c === "n" ? "\n" : c === "t" ? "\t" : c === "r" ? "\r" : c;
      i += 2;
    }
    i++;
    return out;
  };
  const value = () => {
    space();
    const c = text[i];
    if (c === "{") return table();
    if (c === '"' || c === "'") return string();
    const word = /^(?:true|false|nil|-?(?:0x[\da-fA-F]+|[\d.]+(?:[eE][+-]?\d+)?))/.exec(text.slice(i, i + 40))?.[0];
    if (!word) fail("a value not known");
    i += word.length;
    return word === "true" ? true : word === "false" ? false : word === "nil" ? null : Number(word);
  };
  const table = () => {
    i++;
    const out = new Map();
    let next = 1;
    for (;;) {
      space();
      if (text[i] === "}") break;
      const name = /^([A-Za-z_]\w*)\s*=(?!=)/.exec(text.slice(i, i + 200));
      if (name) {
        i += name[0].length;
        out.set(name[1], value());
      } else if (text[i] === "[") {
        i++;
        const key = value();
        space();
        if (text[i++] !== "]") fail("a key not closed");
        space();
        if (text[i++] !== "=") fail("a key with no value");
        out.set(key, value());
      } else out.set(next++, value());
      space();
      if (text[i] === "," || text[i] === ";") i++;
      else if (text[i] !== "}") fail("a comma missing");
    }
    i++;
    const keys = [...out.keys()];
    return keys.length && keys.every((k, n) => k === n + 1) ? [...out.values()] : Object.fromEntries(out);
  };
  return value();
}
