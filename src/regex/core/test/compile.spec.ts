import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { compile, finds, SEARCH_LIMIT } from "../compile";
import { type ClientLanguage, clientPool, type Game, lineSamples, type Pool, TRS_FOLDER } from "../pool";

// The fixtures are Path of Building's pools of a few bases with their lines in each client's words, as
// ext/pobt-native/tests/regex_pool.rs writes them (REGEX_FIXTURES=1) from the dictionaries of trs/.
type Fixture = { game: Game; pool: Pool; words: Record<string, Record<string, string | null>> };
const fixture = (name: string): Fixture => JSON.parse(readFileSync(`${import.meta.dir}/fixtures/${name}.json`, "utf8"));
const FIXTURES = ["poe1-two-stone-ring", "poe1-vaal-regalia", "poe1-cobalt-jewel", "poe2-sapphire-ring"];
const LANGUAGES: ClientLanguage[] = ["en", "zh-CN", "zh-TW", "ko"];

const poolOf = (f: Fixture, language: ClientLanguage) => clientPool(f.pool, f.game, language, (en) => f.words[TRS_FOLDER[language]]?.[en]);

for (const name of FIXTURES) {
  for (const language of LANGUAGES) {
    test(`${name} in ${language}: each mod's regex finds every tier of it, and no other line it was not warned of`, () => {
      const pool = poolOf(fixture(name), language);
      let clean = 0;
      for (const f of pool.families.filter((x) => !x.missing)) {
        const out = compile(pool, [{ family: f.id }], "all");
        const part = out.parts[0]!;
        for (const tier of f.tiers) {
          // the item shows each of the tier's lines: the search finds it by one of them
          for (const lo of [0, 1]) expect(finds(out.query, tier.map((l) => lineSamples(l)[lo] ?? lineSamples(l)[0]!))).toBe(true);
        }
        for (const other of pool.families.filter((x) => x.id !== f.id && !part.collisions.includes(x.id))) {
          for (const tier of other.tiers) for (const line of tier) for (const s of lineSamples(line)) expect([out.query, s, finds(out.query, [s])]).toEqual([out.query, s, false]);
        }
        if (!part.noise) for (const n of pool.noise) expect(finds(out.query, [n])).toBe(false);
        if (!part.collisions.length && !part.noise) clean++;
      }
      // most mods are told apart
      expect(clean / pool.families.length).toBeGreaterThan(name.includes("regalia") ? 0.45 : 0.7);
    });
  }
}

test("short fragments in each language", () => {
  const f = fixture("poe1-two-stone-ring");
  const life = f.pool.families.find((x) => x.group === "IncreasedLife")!;
  for (const language of LANGUAGES) {
    const pool = poolOf(f, language);
    const out = compile(pool, [{ family: life.id }], "all");
    expect(out.parts[0]!.collisions).toEqual([]);
    expect(out.query.length).toBeLessThanOrEqual(12);
  }
  expect(compile(poolOf(f, "zh-CN"), [{ family: life.id }], "all").query).toMatch(/生|命|最/);
  expect(compile(poolOf(f, "ko"), [{ family: life.id }], "all").query).toMatch(/[\uac00-\ud7af]/);
});

test("a least value: the tiers from it up, not those below", () => {
  for (const name of ["poe1-two-stone-ring", "poe2-sapphire-ring"]) {
    const f = fixture(name);
    const life = f.pool.families.find((x) => x.group === "IncreasedLife")!;
    for (const language of LANGUAGES) {
      const pool = poolOf(f, language);
      const fam = pool.families.find((x) => x.id === life.id)!;
      const out = compile(pool, [{ family: life.id, min: 80 }], "all");
      expect(out.parts[0]!.collisions).toEqual([]);
      for (const v of [79, 80, 81, 99, 100, 114, 150, 1000]) {
        const line = fam.tiers[0]![0]!.replace(/\(\d+-\d+\)/, String(v));
        expect([language, out.query, line, finds(out.query, [line])]).toEqual([language, out.query, line, v >= 80]);
      }
      for (const v of [5, 8, 45, 70, 79]) expect(finds(out.query, [fam.tiers[0]![0]!.replace(/\(\d+-\d+\)/, String(v))])).toBe(false);
      if (f.game === "poe2") {
        // Path of Exile 2's items may show the range after the value
        expect(finds(out.query, [fam.tiers[0]![0]!.replace(/\((\d+)-(\d+)\)/, "112($1-$2)")])).toBe(true);
        expect(finds(out.query, [fam.tiers[3]![0]!.replace(/\((\d+)-(\d+)\)/, "70($1-$2)")])).toBe(false);
      }
    }
  }
});

test("a least value with decimals", () => {
  const f = fixture("poe1-two-stone-ring");
  const regen = f.pool.families.find((x) => x.tiers[0]!.lines[0]!.startsWith("Regenerate"))!;
  for (const language of LANGUAGES) {
    const pool = poolOf(f, language);
    const fam = pool.families.find((x) => x.id === regen.id)!;
    if (fam.missing) continue;
    const out = compile(pool, [{ family: regen.id, min: 32.5 }], "all");
    for (const v of [32.4, 32.5, 33, 48.1, 64, 120.5, 9.9, 3.2, 31]) {
      const line = fam.tiers[0]![0]!.replace(/\([\d.]+-[\d.]+\)/, String(v));
      expect([language, out.query, line, finds(out.query, [line])]).toEqual([language, out.query, line, v >= 32.5]);
    }
  }
});

test("several mods: all of them, or any; within the game's limit", () => {
  const f = fixture("poe1-two-stone-ring");
  const groups = ["IncreasedLife", "FireResistance", "ColdResistance", "LightningResistance", "ChaosResistance", "IncreasedAttackSpeed"];
  const ids = groups.map((g) => f.pool.families.find((x) => x.group === g)?.id).filter((x): x is string => !!x);
  expect(ids.length).toBeGreaterThanOrEqual(5);
  for (const language of LANGUAGES) {
    const pool = poolOf(f, language);
    const all = compile(pool, ids.map((family) => ({ family, min: null })), "all");
    const any = compile(pool, ids.map((family) => ({ family })), "any");
    expect(all.length).toBeLessThan(SEARCH_LIMIT);
    expect(any.query.startsWith('"') && any.query.endsWith('"') && any.query.split('"').length === 3).toBe(true);
    const lines = ids.map((id) => pool.families.find((x) => x.id === id)!.tiers[0]![0]!);
    const samples = lines.map((l) => lineSamples(l)[0]!);
    expect(finds(all.query, samples)).toBe(true);
    expect(finds(all.query, samples.slice(1))).toBe(false);
    for (const s of samples) expect(finds(any.query, [s])).toBe(true);
    expect(finds(any.query, pool.noise)).toBe(false);
  }
});

test("a mod the client's words do not have is said so, and left out", () => {
  const f = fixture("poe1-two-stone-ring");
  const rarity = f.pool.families.find((x) => x.tiers[0]!.lines[0]!.includes("Item Rarity"))!;
  const pool = poolOf(f, "zh-TW");
  const life = f.pool.families.find((x) => x.group === "IncreasedLife")!;
  const out = compile(pool, [{ family: rarity.id }, { family: life.id }], "all");
  expect(out.parts[0]!.missing).toBe(f.words["zh-rTW"]![rarity.tiers[0]!.lines[0]!] === null);
  expect(out.query.split('"').length).toBe(out.parts[0]!.missing ? 3 : 5);
});
