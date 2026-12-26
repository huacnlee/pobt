// The characters of the accounts kept (accounts.ts, account.rs), as the build editor works with them: every account's of
// a game in one list, one opened as a build, or a build updated from its character (links.ts says whose it is). The
// sites are asked only on a press; a build is updated by reading its account's list, then the character, again.
import { signal } from "nsh";
import { Pob } from "pobt/native";
import { type Account, type AccountProgress, accountStrings, type Character, errorText, POE2_REALMS, sameAccount, watchJob } from "../accounts";
import { appSettings } from "../app-settings";
import { language } from "../editor/i18n";
import { build, type Game, importIntoBuild, openBuild, openBuilds, openFile } from "../editor/session";
import { tellMissing } from "../missing-items";
import { accountsWereChanged, onAccountsChanged } from "../pro/registry";
import { confirm, toast } from "../ui";
import { type Link, sameCharacter, setLink } from "./links";
import { ch } from "./strings";

/** A character and the account it is of. */
export interface Owned {
  account: Account;
  character: Character;
}

const readAccounts = (): Account[] => JSON.parse(Pob.accounts() || "[]");
const accounts = signal<Account[]>([]);
/** What is being read (`keyOf` a character, or an account's realm and name), and where that is, in words. */
export const reading = signal<{ what: string; step: string } | null>(null);

export const loadAccounts = () => accounts.set(readAccounts());
onAccountsChanged(loadAccounts);

const isPoe2 = (a: Account) => POE2_REALMS.includes(a.realm);

/** The accounts kept of a game. Reactive. */
export const accountsOf = (game: Game): Account[] => accounts().filter((a) => isPoe2(a) === (game === "poe2"));

/** Every account's characters of a game, the last played first (where the site says when), else as the sites list them. */
export const charactersOf = (game: Game): Owned[] =>
  accountsOf(game)
    .flatMap((account) => (account.characters ?? []).map((character) => ({ account, character })))
    .sort((a, b) => (b.character.lastLoginTime ?? 0) - (a.character.lastLoginTime ?? 0));

export const linkTo = (o: Owned): Link => ({ realm: o.account.realm, account: o.account.name, character: o.character.name });
export const keyOf = (o: Owned): string => `${o.account.realm}|${o.account.name || o.account.sessid}|${o.character.name}`;

/** Runs account job `kind`; fails with its error in the language in use. */
function job<T>(kind: "characters" | "export", what: string, account: Account, request: object): Promise<T> {
  return new Promise((resolve, reject) => {
    if (reading() || !Pob.accountStart(kind, JSON.stringify(request))) return reject(new Error(ch("busy")));
    reading.set({ what, step: "" });
    watchJob(
      Pob.accountProgress,
      (p: AccountProgress | null) => p?.state === "running" && reading.set({ what, step: accountStrings(language()).steps[p.step] ?? "" }),
      (p) => {
        reading.set(null);
        if (p.state === "failed") reject(new Error(errorText(accountStrings(language()), account.realm, p.error)));
        else resolve(p.result as T);
      },
    );
  });
}

/** Reads an account's characters from its site; the account as kept. */
export async function refreshAccount(account: Account, what = `${account.realm}|${account.name}`): Promise<Account> {
  const got = await job<Account>("characters", what, account, { account: { ...account, characters: undefined } });
  loadAccounts();
  // its POESESSID may let what asks the realm's trade site ask it again
  accountsWereChanged();
  return got;
}

export function forgetAccount(account: Account): void {
  Pob.saveAccounts(JSON.stringify(readAccounts().filter((a) => !sameAccount(a, account))));
  loadAccounts();
  accountsWereChanged();
}

/** The character made a build by Path of Building's own import: its code. */
export async function codeOf(o: Owned): Promise<string> {
  const dir = isPoe2(o.account) ? appSettings().poe2_dir : appSettings().poe1_dir;
  const r = await job<{ code: string; untranslated: number; missing?: string[] }>("export", keyOf(o), o.account, { account: o.account, character: o.character, pob_dir: dir ?? "" });
  tellMissing(accountStrings(language()), r.missing);
  if (r.untranslated > 0) toast(ch("untranslated", { n: r.untranslated }), "info");
  return r.code;
}

const openPath = () => openBuilds().list.find((b) => b.id === openBuilds().active)?.summary.path ?? null;

/** Opens the character as a build of its own, beside the builds open. */
export async function openCharacter(o: Owned): Promise<void> {
  const code = await codeOf(o);
  await openBuild(code, o.character.name);
  setLink(null, openBuilds().active, linkTo(o));
  toast(ch("opened", { name: o.character.name }), "success");
}

/** Brings the character into the build open, as a new loadout or in place of the one in use. */
export async function importCharacter(o: Owned, how: { mode: "add" | "replace"; name?: string; config: boolean }): Promise<void> {
  await importIntoBuild(await codeOf(o), how);
  setLink(openPath(), openBuilds().active, linkTo(o));
}

/** The character of `link` as its site has it now. */
async function latest(link: Link): Promise<Owned> {
  const account = accounts().find((a) => (a.characters ?? []).some((character) => sameCharacter(linkTo({ account: a, character }), link)));
  if (!account) throw new Error(ch("noAccount"));
  const got = await refreshAccount(account, `${account.realm}|${account.name || account.sessid}|${link.character}`);
  const character = got.characters?.find((c) => c.name === link.character);
  if (!character) throw new Error(ch("gone", { name: link.character }));
  return { account: got, character };
}

/** Updates the build open from its character: the loadout in use replaced, its configuration kept. Asks first when the
 * build has unsaved changes. False when the player keeps them. */
export async function updateOpenBuild(link: Link): Promise<boolean> {
  if (build.sidebar()?.summary.unsaved && !(await confirm({ title: ch("unsaved"), description: ch("unsavedBody"), action: ch("updateOpen"), destructive: true }))) return false;
  await importCharacter(await latest(link), { mode: "replace", config: false });
  toast(ch("updated", { name: link.character }), "success");
  return true;
}

/** Opens the build at `path`, made from the character, and updates it. */
export async function updateBuildAt(path: string, link: Link): Promise<void> {
  await openFile({ path, subPath: "", name: path.replace(/^.*[\\/]/, "").replace(/\.xml$/i, "") });
  await updateOpenBuild(link);
}

/** The character a WeGame share link shares, kept with its link. */
export async function addShared(url: string): Promise<Owned> {
  const account = await refreshAccount({ realm: "wegame", name: "", sessid: url.trim() });
  return { account, character: account.characters![0]! };
}
