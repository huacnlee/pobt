// The league a trade search goes to (src/editor/leagues.ts), on each realm's own list, and the one locked to in the title
// bar: run with `bun test src/market/core`.
import { describe, expect, test } from "bun:test";
import { chosenLeague, currentLeague, followedLeague, tencentLeagueIn } from "../../../editor/leagues";

describe("currentLeague", () => {
  test("Tencent's site: its own league ids, not the official site's", () => {
    // as poe.game.qq.com/api/trade/data/leagues lists them
    const tencent = ["S31赛季（专家）", "S31赛季", "S31赛季（无情）", "永久", "永久（专家）"].map((id) => ({ id, text: id }));
    expect(currentLeague(tencent)).toBe("S31赛季");
    // ruthless (无情) is not the current league either
    expect(currentLeague(["S31赛季（无情）", "S31赛季"].map((id) => ({ id, text: id })))).toBe("S31赛季");
    const poe2 = ["周年庆巅峰挑战（专家）", "周年庆巅峰挑战", "永久"].map((id) => ({ id, text: id }));
    expect(currentLeague(poe2)).toBe("周年庆巅峰挑战");
  });

  test("the official site: the challenge league, not hardcore, ruthless or Standard", () => {
    const official = ["Standard", "Hardcore", "Keepers", "Hardcore Keepers", "Ruthless Keepers"].map((id) => ({ id, text: id }));
    expect(currentLeague(official)).toBe("Keepers");
  });
});

describe("chosenLeague", () => {
  const official = ["Standard", "Hardcore", "Keepers", "Hardcore Keepers"].map((id) => ({ id, text: id }));

  test("none locked: the current league", () => {
    expect(chosenLeague(official, null)).toEqual({ league: "Keepers", locked: false, missing: null });
  });

  test("locked: that league, Standard or hardcore as well, while the site lists it", () => {
    expect(chosenLeague(official, "Standard")).toEqual({ league: "Standard", locked: true, missing: null });
    expect(chosenLeague(official, "Hardcore Keepers")).toEqual({ league: "Hardcore Keepers", locked: true, missing: null });
  });

  test("a league locked to that has ended is said, never swapped for the current one", () => {
    expect(chosenLeague(official, "Mercenaries")).toEqual({ league: null, locked: true, missing: "Mercenaries" });
  });

  test("a site not reached keeps the lock", () => {
    expect(chosenLeague([], "Standard")).toEqual({ league: "Standard", locked: true, missing: null });
    expect(chosenLeague([], null)).toEqual({ league: null, locked: false, missing: null });
  });
});

describe("followedLeague", () => {
  const official = ["Standard", "Keepers", "Hardcore Keepers"].map((id) => ({ id, text: id }));

  test("the character's league; one not traded is said; a character not known leaves the current one, said so", () => {
    expect(followedLeague(official, { name: "A", league: "Hardcore Keepers" })).toMatchObject({ league: "Hardcore Keepers", character: "A", unknown: false });
    expect(followedLeague(official, { name: "A", league: "SSF Keepers" })).toMatchObject({ league: null, missing: "SSF Keepers" });
    expect(followedLeague([], { name: "A", league: "Standard" })).toMatchObject({ league: "Standard", missing: null });
    expect(followedLeague(official, { error: "login" })).toMatchObject({ league: "Keepers", unknown: true, character: null });
  });
});

test("Tencent's league names in another language's words", () => {
  const w = { season: (n: string) => `S${n} League`, standard: "Standard", ruthless: "Ruthless", hardcore: "Hardcore" };
  expect(tencentLeagueIn("S31赛季", w)).toBe("S31 League");
  expect(tencentLeagueIn("S31赛季（专家）", w)).toBe("S31 League (Hardcore)");
  expect(tencentLeagueIn("S31赛季（无情专家）", w)).toBe("S31 League (Ruthless Hardcore)");
  expect(tencentLeagueIn("永久（无情）", w)).toBe("Standard (Ruthless)");
  expect(tencentLeagueIn("Keepers", w)).toBe("Keepers");
  const named = { ...w, named: (zh: string) => (zh === "瓦尔克拉斯征服者" ? "Conquerors of Wraeclast" : undefined) };
  expect(tencentLeagueIn("瓦尔克拉斯征服者", named)).toBe("Conquerors of Wraeclast");
  expect(tencentLeagueIn("瓦尔克拉斯征服者（专家）", named)).toBe("Conquerors of Wraeclast (Hardcore)");
  expect(tencentLeagueIn("新赛季", named)).toBe("新赛季");
});
