// The game's own pictures for the screens' ground and windows (`Pob.gameArt`, campaign_art.rs): read from the player's
// client and kept in the cache; POBT ships none. What asks for one draws its own look until it is there, and for good
// where there is no client.
import { signal } from "nsh";
import { Pob } from "pobt/native";

export type ArtGame = "poe1" | "poe2";

/** The paintings POBT's screens use (the games' loading screens), and whose client has each: these and no others. */
const PAINTINGS = {
  TownFire: "poe2",
  TrialOfSekhemas: "poe2",
  Cocoon: "poe2",
  CarverVillageLoadingScreen: "poe2",
  AbyssalLoadingScreen: "poe2",
  Act5Town: "poe2",
  Act4Trade: "poe2",
  AtlasLoadingScreen: "poe2",
  ZanaInfluence: "poe1",
  SanctumVaults: "poe1",
  SanctumArchives: "poe1",
  KiracMapping: "poe1",
  Incursion: "poe1",
  Hideout: "poe1",
  AbyssBossRoom: "poe1",
} as const satisfies Record<string, ArtGame>;
export type Painting = keyof typeof PAINTINGS;

const files = signal<Record<string, string>>({});
const asked = new Set<string>();
let queued: Record<ArtGame, string[]> = { poe1: [], poe2: [] };
let waiting = false;

/** The file of the client of `game`'s picture `name` ("scene/Act4", "ui/SkillPanel/SkillPanelExpandGem"), once it is
 * there; it is asked for as it is first wanted. Tracked. */
export function gameArt(game: ArtGame, name: string): string | undefined {
  const key = `${game}:${name}`;
  if (!asked.has(key)) {
    asked.add(key);
    queued[game].push(name);
    if (!waiting) {
      waiting = true;
      setTimeout(ask, 0);
    }
  }
  return files()[key] || undefined;
}

/** Whether `name` was asked for and no client here has it. Tracked. */
export const artMissing = (game: ArtGame, name: string) => files()[`${game}:${name}`] === "";

function ask() {
  waiting = false;
  const now = queued;
  queued = { poe1: [], poe2: [] };
  for (const game of ["poe1", "poe2"] as const) {
    if (!now[game].length) continue;
    void Promise.resolve()
      .then(() => Pob.gameArt(JSON.stringify(now[game]), game))
      .catch(() => "")
      .then((answer) => {
        const found = JSON.parse(answer || "{}") as Record<string, string>;
        // "" for what no client here has
        files.set({ ...files(), ...Object.fromEntries(now[game].map((name) => [`${game}:${name}`, found[name] || ""])) });
      });
  }
}

/** A piece of the game's windows, from Path of Exile 2's client, which has both games'. */
export const windowArt = (name: string) => gameArt("poe2", `ui/${name}`);

/** What the game draws in an item's socket for what is set in it (a rune, a soul core, an idol), by its English name. */
export const socketArt = (name: string) => gameArt("poe2", `socket/${name}`);


/** A painting's file, once it is there: as large as it is, or small for a card. Tracked. */
export const paintingArt = (name: Painting, size: "scene" | "card" = "scene") => gameArt(PAINTINGS[name], `${size}/${name}`);

/** Whether no client here has the painting. Tracked. */
export const paintingMissing = (name: Painting) => artMissing(PAINTINGS[name], `scene/${name}`);
