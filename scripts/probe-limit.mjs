// Temporary: each test may take 150 s, as the first of a file waits for nshs to compile it.
import { readFileSync, writeFileSync } from "node:fs";
for (const f of process.argv.slice(2)) {
  let inTest = false;
  writeFileSync(f, readFileSync(f, "utf8").split("\n").map((l) => {
    if (/^\S/.test(l) && !l.startsWith("}")) inTest = /^(test|it)(\.\w+)?\(/.test(l);
    if (l !== "});" || !inTest) return l;
    inTest = false;
    return "}, 150000);";
  }).join("\n"));
}
