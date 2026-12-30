// Whether POBT runs in a web page (web/): its screens leave out what a page cannot do (the accounts' characters, other
// sites' builds, AI agents on this computer, Path of Building's own install).
import { Pob } from "pobt/native";

export const ON_WEB = Pob.devEnv("POBT_WEB") === "1";

/** The page's address with a build in it, which opens it there: `#poe2/<build code>`, the part a browser sends to no
 * server. */
export const webLink = (game: "poe1" | "poe2", code: string): string => `${Pob.devEnv("POBT_WEB_PAGE")}#${game}/${code}`;

/** The build in the address the page was opened with (`webLink`). */
export function linkedBuild(): { game: "poe1" | "poe2"; code: string } | null {
  const m = /#(poe[12])\/([\w=+/-]+)$/.exec(Pob.devEnv("POBT_WEB_LINK"));
  return m ? { game: m[1] as "poe1" | "poe2", code: m[2]! } : null;
}
