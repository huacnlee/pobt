// The league a trade search goes to (src/editor/leagues.ts), on each realm's own list: run with `bun test src/market/core`.
import { describe, expect, test } from "bun:test";
import { currentLeague } from "../../../editor/leagues";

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
