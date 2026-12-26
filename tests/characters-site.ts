// The accounts' sites, stood in for inside the app: their calls answer at once, which a test's own stand-ins (promises)
// cannot. One character, Exile, a level higher each time its account is read; made the builds folder's One.
import { rename, writeFile } from "fs/promises";
import { Storage } from "nsh";
import { Pob } from "pobt/native";
import { FOLDER } from "./folder";

const folder = await Storage.getItem(FOLDER);
/** What was asked of the sites, in order: a file, for the test to read. */
const ASKED = `${folder}/asked.json`;
const asked: string[] = [];
let written = Promise.resolve();
/** Writes `ASKED` anew, one write after another and each put in place whole: the test reads it as they go on. */
const note = (what: string) => {
  asked.push(what);
  const json = JSON.stringify(asked);
  written = written.then(() => writeFile(`${ASKED}.new`, json)).then(() => rename(`${ASKED}.new`, ASKED));
};

const site = Pob as unknown as Record<string, unknown>;
let kept: Record<string, unknown>[] = [];
let level = 89;
let last = "";

const read = (account: Record<string, unknown>) => {
  level += 1;
  return { ...account, characters: [{ name: "Exile", class: "Shadow", level, league: "Standard" }] };
};

site.accounts = () => JSON.stringify(kept);
site.saveAccounts = (json: string) => {
  kept = JSON.parse(json);
};
site.priceSession = () => false;
site.accountStart = (kind: string, json: string) => {
  const { account, character } = JSON.parse(json);
  note(kind === "export" ? `export ${character.name} ${character.level}` : `characters ${account.name}`);
  let result: unknown;
  if (kind === "export") result = { code: Pob.readBuildFile(`${folder}/builds/One.xml`), untranslated: 0, missing: [] };
  else {
    kept = [read(account)];
    result = kept[0];
  }
  last = JSON.stringify({ kind, state: "done", step: "", error: "", result });
  return true;
};
site.accountProgress = () => last;

/** An account kept already, its Exile at level 90. */
export function keepAccount() {
  kept = [read({ realm: "pc", name: "Me#1234", sessid: "" })];
}
