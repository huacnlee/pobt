// Items a character's import left out, not known to POBT or to this Path of Building (ext/pobt-native/src/export.lua):
// said in a toast, as the build made without them looks whole.
import type { AccountStrings } from "./accounts";
import { toast } from "./ui";

export function tellMissing(s: AccountStrings, names: string[] | undefined) {
  if (names?.length) toast(s.missing(names), "error");
}
