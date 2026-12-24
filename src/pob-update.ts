// Updating both games' Path of Building from the app menu, at once: the one the build editor runs by itself (service.lua
// `pobUpdate`), the other by ext/pobt-native/src/pob_update.rs. Each is checked, downloaded and put in; a toast says how
// each went.
import { signal } from "nsh";
import { Pob } from "pobt/native";
import { t } from "./editor/i18n";
import { updatePob } from "./editor/PobUpdateNotice";
import { fetchPobUpdate, pobUpdate, service } from "./editor/session";
import { toast } from "./ui";

type Game = "poe1" | "poe2";
type Progress = { state: "checking" | "downloading" | "latest" | "updated" | "ready" | "failed"; version: string; next: string; done: number; total: number; error: string };
type Outcome = Pick<Progress, "state" | "version" | "next" | "error">;

const NAMES: Record<Game, string> = { poe1: "PoE1", poe2: "PoE2" };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** How far each game's update is, while one runs ("37/120"; "" while it checks); null when none does. */
export const pobUpdating = signal<Partial<Record<Game, string>> | null>(null);

async function running(progress: (text: string) => void): Promise<Outcome> {
  const u = await fetchPobUpdate((text) => progress(text.replace(/^\D+/, "")));
  const { version, next = "" } = u;
  if (!u.available) return { state: u.error ? "failed" : "latest", version, next, error: u.error };
  // put away: it stays downloaded, and goes in at the next start
  if (!(await updatePob())) return { state: "ready", version, next, error: "" };
  const error = pobUpdate.error();
  return { state: error ? "failed" : "updated", version, next, error };
}

/** The game's whose Path of Building does not run; null when it has none. */
async function other(game: Game, progress: (text: string) => void): Promise<Outcome | null> {
  if (Pob.pobUpdateStart(game) === "none") return null;
  for (;;) {
    const text = Pob.pobUpdateProgress(game);
    if (!text) return null;
    const p = JSON.parse(text) as Progress;
    if (p.state !== "checking" && p.state !== "downloading") return p;
    progress(p.total ? `${p.done}/${p.total}` : "");
    await wait(300);
  }
}

async function one(game: Game): Promise<void> {
  const progress = (text: string) => pobUpdating.set({ ...pobUpdating(), [game]: text });
  progress("");
  let r: Outcome | null;
  try {
    while (service.game() === game && service.state() === "loading") await wait(200);
    r = await (service.game() === game && service.state() === "ready" ? running(progress) : other(game, progress));
  } catch (e) {
    r = { state: "failed", version: "", next: "", error: String((e as Error).message ?? e) };
  }
  const { [game]: _, ...rest } = pobUpdating() ?? {};
  pobUpdating.set(rest);
  if (!r) return;
  const say = { latest: "pobGameLatest", updated: "pobGameUpdated", ready: "pobGameReady", failed: "pobGameFailed" } as const;
  if (r.state === "failed") console.error(`updating Path of Building (${game}): ${r.error}`);
  const text = t(say[r.state as keyof typeof say]).replace("{game}", NAMES[game]).replace("{from}", r.version).replace("{to}", r.next || r.version);
  toast(text, r.state === "failed" ? "error" : r.state === "ready" ? "info" : "success");
}

/** Updates the Path of Building of both games. */
export async function updatePobs(): Promise<void> {
  if (pobUpdating()) return;
  pobUpdating.set({});
  try {
    await Promise.all([one("poe1"), one("poe2")]);
  } finally {
    pobUpdating.set(null);
  }
}

/** The app menu's entry: what it does, the version ready for it, or how far it is. */
export function pobUpdateLabel(): string {
  const now = pobUpdating();
  if (now) return [t("pobUpdateBusy"), ...Object.entries(now).filter(([, p]) => p).map(([g, p]) => `${NAMES[g as Game]} ${p}`)].join("  ");
  const next = pobUpdate.state()?.available && pobUpdate.state()?.next;
  return next ? `${t("pobUpdateApply")}  ${next}` : t("pobUpdateApply");
}
