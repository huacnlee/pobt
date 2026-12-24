// A WeGame share link of a Path of Exile 2 character (Tencent's realm) as a build code: the account jobs the launcher's
// Characters page runs on it (ext/pobt-native/src/account.rs, wegame.rs), the shared character's list then its export
// as Path of Building makes it, on the Path of Building of Path of Exile 2 the app has.
import { Pob } from "pobt/native";
import { type Account, accountStrings, errorText, watchJob } from "../accounts";
import { appSettings } from "../app-settings";
import { tellMissing } from "../missing-items";
import { language } from "./i18n";

/** Whether `text` is a WeGame share link (`…/helper/poe2/#/share/<code>`). */
export const isWeGameShare = (text: string) => /^https?:\/\/[^/]*wegame\.com\.cn\/.*#\/share\/[A-Za-z0-9_-]{16,}/i.test(text.trim());

/** Runs account job `kind` and answers its result, or fails with its error in the language in use. */
function job<T>(kind: string, request: unknown): Promise<T> {
  return new Promise((resolve, reject) => {
    // another account job runs (the launcher's Characters page): "busy", for the caller to say so
    if (!Pob.accountStart(kind, JSON.stringify(request))) return reject(new Error("busy"));
    watchJob(
      Pob.accountProgress,
      () => {},
      (p) => (p.state === "failed" ? reject(new Error(errorText(accountStrings(language()), "wegame", p.error))) : resolve(p.result as T)),
    );
  });
}

/** The build code of the character a WeGame share link shares. */
export async function codeOfWeGameShare(url: string): Promise<string> {
  const account = await job<Account>("characters", { account: { realm: "wegame", name: "", sessid: url.trim() } });
  const character = account.characters?.[0];
  if (!character) throw new Error(errorText(accountStrings(language()), "wegame", "shareExpired"));
  const r = await job<{ code: string; missing?: string[] }>("export", { account, character, pob_dir: appSettings().poe2_dir ?? "" });
  tellMissing(accountStrings(language()), r.missing);
  return r.code;
}
