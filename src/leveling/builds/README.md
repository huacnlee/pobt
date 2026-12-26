# Build guides

One JSON file per build, shown on the Leveling tab under **Build guide**. A guide takes a new character from the first
area to later maps, for a league's start and for a character with currency to spend.

## Add one

1. Copy the guide nearest to yours to `<game>-<class or ascendancy>-<skill>.json`; the name without `.json` is its `id`.
2. Write it in your own words, in English and Simplified Chinese. Copy no article's text or pictures.
3. List it in `src/leveling/build-choice.ts` (an import and an entry of `URLS`).
4. Run `bun scripts/leveling-builds.mjs "<Path of Building Community>" "<Path of Building Community-PoE2>"`: it looks up
   everything the guide names in Path of Building's data, writes `src/leveling/data/builds-ref.json` and lists what is
   wrong.
5. Run `bun test src/leveling/core` and `nsh test src/leveling/build-guide.test.tsx`.

Pictures, colours, gem levels, where each gem comes from, passives' stats, localized names and trade links are made from
the names: do not write them down. The types, each field described, are in `src/leveling/core/builds.ts`.

## Fields

| Field | What it holds |
| --- | --- |
| `format`, `id`, `game` | `1`, the file's name, `poe1` or `poe2` |
| `patch`, `checked` | The game version it was checked for, and the day |
| `class`, `ascendancy`, `icon` | In English; `icon` is the gem that stands for the build |
| `name`, `summary`, `suits` | What it is called, how it works in two sentences, who it is for |
| `strengths`, `weaknesses` | A line each |
| `rotation` | What is pressed: `when`, `gems`, `how` |
| `mechanics` | How the skills work together: what one forgets between leagues |
| `ascend` | Ascendancy passives in order: `names`, `when`, `why` |
| `variants` | What `start` (a league's start) and `rich` (with currency) mean for this build |
| `stages` | See below |
| `unverified` | What you could not check, said to the reader |

A stage has an `id`, a `name`, the levels it runs `from` and `to`, its `acts` (none: maps) and a `goal`, then:

| Field | What it holds |
| --- | --- |
| `links` | `gems` linked together (the skill first, or in Path of Exile a trigger support), their `role`; `set`: Path of Exile 2's weapon set; `optional` |
| `passives` | `names` of notables and keystones to head for, and `why` |
| `gear` | A `slot`, what to `want`; `uniques` and `bases` by name; `search`: a trade category, `stats` as `type\|text` of the trade site's list, and how many of them at least |
| `steps` | What to do, each with an `id` that stays the same (the reader's ticks are kept by it) |
| `wrong` | A common `problem` and its `fix` |

An entry of these takes `"only": "start"` or `"only": "rich"` when it is one variant's; else it shows in both.

A text is `{ "en": …, "zh-rCN": … }`. In it, name things as `{gem:Ice Shot}`, `{passive:Multishot}`,
`{unique:Goldrim}`, `{base:Spine Bow}` or `{area:1_1_2}` (an id of `data/<game>.json`): they show in the game's own
words, an area as a way to its page. Both languages must name the same things.

## Rules the test checks

- Every name is in the game's data; every text is in both languages.
- Each stage starts at the level the one before ends at, from 1; every act has a stage; maps have at least two.
- No gem, unique or base before its level. At a league's start, no Path of Exile gem before the act in which a quest gives
  it to the class or a vendor sells it.
- A link has at most six gems, none twice, and one skill; a Path of Exile character has 24 sockets.
- Each stage has links, passives, gear, steps and common problems in both variants.

The test cannot tell whether a build is good. Leave out what you do not know, and put what you judged yourself under
`unverified`.
