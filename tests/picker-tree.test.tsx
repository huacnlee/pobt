import { expect, test } from "nsh/test";
import { folderTree } from "../src/editor/BuildPicker";

const b = (subPath: string, name: string) => ({ subPath, name, path: `${subPath}${name}.xml`, usedAt: 0 });
const list = [b("", "Top"), b("Act/", "One"), b("Act/Deep/", "Two"), b("Maps/", "Three")];
const lines = (open: string[]) =>
  folderTree(list, (p) => open.includes(p)).map((x) => `${" ".repeat(x.depth)}${x.kind === "folder" ? `[${x.name} ${x.count}]` : x.entry.name}`);

// The Folders tree: in each folder its folders first, then its builds; a folder's builds counted all the way down;
// only opened folders show what they hold.
test("the Folders tree opens a folder in place", () => {
  expect(lines([])).toEqual(["[Act 2]", "[Maps 1]", "Top"]);
  expect(lines(["Act/"])).toEqual(["[Act 2]", " [Deep 1]", " One", "[Maps 1]", "Top"]);
  expect(lines(["Act/", "Act/Deep/"])).toEqual(["[Act 2]", " [Deep 1]", "  Two", " One", "[Maps 1]", "Top"]);
});
