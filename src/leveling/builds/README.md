# Build guides

One JSON file per build, shown on the Leveling tab under **Build guide**. A guide takes a new character from the first
area to later maps, for a league's start and for a character with currency to spend.

## Add one

1. Copy the guide nearest to yours to `<game>-<class or ascendancy>-<skill>.json`; the name without `.json` is its `id`.
2. Write it in your own words, in English and Simplified Chinese. Copy no article's text or pictures. Say in `credits`
   whose guides it is made from: the page shows them at its head, and a guide without credits does not pass.
3. List it in `src/leveling/build-choice.ts` (an import and an entry of `URLS`).
4. Run `bun scripts/leveling-builds.mjs "<Path of Building Community>" "<Path of Building Community-PoE2>"`: it looks up
   everything the guide names in Path of Building's data, writes `src/leveling/data/builds-ref.json` and lists what is
   wrong.
5. Run `BLESS=1 cargo test --lib guide_words` in `ext/pobt-native`: it writes the names in Simplified Chinese the website
   shows (`src/leveling/data/builds-words.json`) from the app's dictionary.
6. Run `bun test src/leveling/core` and `nsh test src/leveling/build-guide.test.tsx`.

Pictures, colours, gem levels, where each gem comes from, passives' stats, localized names and trade links are made from
the names: do not write them down. The types, each field described, are in `src/leveling/core/builds.ts`.

The website makes the guide's page in both languages, its preview picture, its entry in the index and in the sitemap from
the same file, with nothing to add there: `bun run test` in `website/` builds it and checks it. When a league starts,
run `bun scripts/guide-leagues.mjs` for the leagues its trade links open, and put the new version in
`src/leveling/data/now.json`: a guide whose `patch` is older then says that it is not checked for it, on the site and in the app.

## Fields

| Field | What it holds |
| --- | --- |
| `format`, `id`, `game` | `1`, the file's name, `poe1` or `poe2` |
| `patch`, `checked` | The game version it was checked for, and the day |
| `credits` | Required. Whose guides it is made from, the one it follows most first: `author`, `title`, `link`, and a `note` of what is from it; `updated`, if the source says when. A page that only settled an odd fact need not be listed |
| `class`, `ascendancy`, `icon` | In English; `icon` is the gem that stands for the build |
| `name`, `promise`, `summary`, `suits` | What it is called, the build in one line, how it works in two sentences, who it is for |
| `facts` | A sentence each: `difficulty`, `cost`, `online` (when it comes together) |
| `ours` | Optional, English, not shown: each fact and choice that is ours and no source's |
| `tags` | The same on its card: `difficulty` (`easy`, `medium`, `hard`), `cost` (`low`, `medium`, `high`; `later`: cheap through the campaign, dear to finish), `keys` (how many buttons are pressed) |
| `why` | Why it is built this way: `what` was chosen, and `because` |
| `strengths`, `weaknesses` | A line each |
| `rotation` | What is pressed: `when`, `gems`, `how` |
| `mechanics` | How the skills work together: what one forgets between leagues |
| `ascend` | Ascendancy passives in order: `names`, `when`, `why`, the `stage` by whose end they are taken, what is refunded for them (`drop`) |
| `variants` | What `start` (a league's start) and `rich` (with currency) mean for this build |
| `compare` | The two variants side by side: `what`, `start`, `rich` |
| `first` | What to get first, in order |
| `stages` | See below |
| `unverified` | What you could not check, said to the reader |

A stage has an `id`, a `name`, the levels it runs `from` and `to`, its `acts` (none: maps) and a `goal`, then:

| Field | What it holds |
| --- | --- |
| `links` | `gems` linked together (the skill first, or in Path of Exile a trigger support), their `role`; `why` these supports and how to use it; `set`: Path of Exile 2's weapon set; `optional` |
| `passives` | `names` of notables and keystones to head for, and `why`; `set`: only in this weapon set of Path of Exile 2 (its `drop` is of that set too); `anoint` for one an amulet is anointed with; `drop`: those taken before and refunded now; `masteries`: Path of Exile's, each `of` a notable of its group, with the effect's `stat` as the tree words it and a `text`. The way to them through the tree, and its picture, are made from the names. A name is the one the guide's class sees; of two passives of one name the nearer to its start is meant |
| `gear` | In the order to get it: the page numbers the pieces so. Where it is worn (`at`, places of the equipment: `weapon`, `body`…), a `slot`'s name, what to `want`; `why` it is worth getting; `set`: only in this weapon set; `when` to change it; `instead`: what to do without it, always with a unique; `uniques` and `bases` by name; `search`: a trade category, `stats` as `type\|text` of the trade site's list, and how many of them at least |
| `steps` | What to do, each with an `id` that stays the same (the reader's ticks are kept by it) |
| `spike` | What makes the character much stronger in this stage |
| `ready` | What to `have` `before` which boss or door |
| `main` | The skill that does the damage: `clear` for packs, and `boss` where it is another; one entry for both variants or one each. One that leads no link of the stage goes in the first link's sockets. Leave it out where you cannot tell |
| `targets` | Only what a source says: resistances, life, energy shield, `suppress` (spell suppression), `mana` (not reserved), `manaUses` (the same, in uses of the main skill), `accuracyOverLife`, damage, with the `source`. They hold until a later stage says another: say each once |
| `sample` | A character its author shared, as Path of Building reckons it: `by` (an author of the credits), `link`, `level`, `life`, `dps`, and a `note`. An example, not a target |
| `wrong` | A common `problem` and its `fix`; `kills` for what characters die of |

An entry of these takes `"only": "start"` or `"only": "rich"` when it is one variant's; else it shows in both.

A text is `{ "en": …, "zh-rCN": … }`. In it, name things as `{gem:Ice Shot}`, `{passive:Multishot}`,
`{unique:Goldrim}`, `{base:Spine Bow}` or `{area:1_1_2}` (an id of `data/<game>.json`): they show in the game's own
words with their picture, an area as a way to its page. A word a new player does not know is `{term:freeze}`, explained in
`src/leveling/data/terms.json`; each gem a guide uses has a line in plain words in `src/leveling/data/gem-notes.json`. Both languages must name the same things.

## Rules the test checks

- It has credits, each with an author, a title and a link.
- Every name is in the game's data; every text is in both languages.
- Each stage starts at the level the one before ends at, from 1; every act has a stage; maps have at least two.
- No gem, unique or base before its level. At a league's start, no Path of Exile gem before the act in which a quest gives
  it to the class or a vendor sells it.
- A link has at most six gems, none twice, and one skill; a Path of Exile character has 24 sockets.
- The way to the passives takes no more points than a character of the stage has.
- A unique says what to do without it.
- Each stage has links, passives, gear, steps and common problems in both variants.

The test cannot tell whether a build is good. Leave out what you do not know, and put what you judged yourself under
`unverified`.

## The website's pictures and leagues

The website shows the game's icons and passive tree. After a guide or the game's tree changed, make them again and commit
them; the site does not build with one missing or a tree behind its guide:

```sh
POB_DIR=… POB2_DIR=… bun scripts/guide-pictures.mjs
```

Each names a copy of an installed Path of Building, never the one you play with: Path of Building applies a waiting update
to its folder as it starts, and asks for the next. A copy whose `manifest.xml` has neither `platform` nor `branch` on its
`<Version>` does neither.

A page draws the passive tree itself, with the editor's own code (`src/editor/pages/tree`: `layout.ts`, `view.ts`,
`paint.ts`, `detail.ts`), from `game/<game>/tree`, which all guides of a game share: `tree.json` (where everything is),
`words.<language>.json` (the passives' names and stats) and the tree's images laid out on sheets by where they are drawn
(`scripts/guide-tree.mjs`), each at its size, a half and a quarter, and all of them small in `mini.webp`. A page loads the
small ones when the tree comes near the screen, then the sheets it draws. `<guide>.webp` is the one picture of a guide's
way that shows until then, and with no script.

They are all in `website/public/game`. Without that folder the pages draw their own marks.

The leagues the trade links open are in `website/src/lib/leagues.json`, by `bun scripts/guide-leagues.mjs`; the site's tests
fail when they were read more than 90 days ago. The website's workflow reads them again before each build.
