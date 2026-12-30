// Whether POBT runs in a web page (web/): its screens leave out what a page cannot do (the accounts' characters, other
// sites' builds, AI agents on this computer, Path of Building's own install).
import { Pob } from "pobt/native";

export const ON_WEB = Pob.devEnv("POBT_WEB") === "1";

/** A build to start from (web/samples.json), with its build code. */
export type Sample = { id: string; ascendancy: string; skill: string; level: number; source: string; code: string };

/** What only the page has (web/app/native.ts). */
export const WEB = Pob as unknown as {
  /** Keeps `json`, the builds open in `game`, in the browser; and gives them back ("" for none). */
  keep(game: string, json: string): Promise<void>;
  kept(game: string): Promise<string>;
  /** The sample builds of `game`, as JSON (`Sample[]`). */
  samples(game: string): Promise<string>;
};

/** The page's address with a build in it, which opens it there: `#poe2/<build code>`, the part a browser sends to no
 * server. */
export const webLink = (game: "poe1" | "poe2", code: string): string => `${Pob.devEnv("POBT_WEB_PAGE")}#${game}/${code}`;

/** The build in the address the page was opened with: a code (`webLink`), or a sample's id (`#poe2/sample:<id>`, the
 * website's links). */
export function linkedBuild(): { game: "poe1" | "poe2"; code?: string; sample?: string } | null {
  const m = /#(poe[12])\/(?:sample:([\w-]+)|([\w=+/-]+))$/.exec(Pob.devEnv("POBT_WEB_LINK"));
  return m ? { game: m[1] as "poe1" | "poe2", sample: m[2], code: m[3] } : null;
}

/** The website this page is a part of, in `language`'s pages: where the desktop app is downloaded. A page served by
 * itself has the public one. */
export function website(language: string | null): string {
  const page = Pob.devEnv("POBT_WEB_PAGE");
  const site = /\/app\/$/.test(page) ? page.replace(/app\/$/, "") : "https://huacnlee.github.io/pobt/";
  return `${site}${language?.startsWith("zh") ? "zh-CN/" : ""}`;
}
