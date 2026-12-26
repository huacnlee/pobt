# Build guides

One JSON file per build, shown on the Leveling tab under **Build guide** and as a page of the website. A guide takes a new character from the first
area to later maps. It follows one build of one author, as they played it: nothing of another's is blended in, and what
the author does not say is left out.

How to choose a build, read its source, and bring the guides up to date each league is
[the build-guide skill](../.claude/skills/build-guide/SKILL.md), for Claude Code or to follow by hand.

| Here | What it is |
| --- | --- |
| `poe1/`, `poe2/` | The guides of each game, one file each and nothing else |
| `gem-notes/poe1.json`, `gem-notes/poe2.json` | What each gem does, in plain words |
| `terms.json` | The game's words a new player does not know, explained |

What the scripts make of them is in `src/leveling/data` (`builds-ref.json`, `builds-words.json`), with the campaign's data and
`now.json`: do not edit the first two by hand.

The scripts and tests below read Path of Building's files. Give them copies of its folders, never the ones you have
installed: some tests start it, and it applies a waiting update to the folder it runs in.

## Add one

1. Copy the guide nearest to yours to `guides/<game>/<class or ascendancy>-<skill>.json`. Its `id` is the folder and the
   name: `guides/poe1/juggernaut-boneshatter.json` is `poe1-juggernaut-boneshatter`, which is its page's address too.
2. Write it in your own words, in English and Simplified Chinese. Copy no article's text or pictures. Say in `credits`
   whose guide it is: the page shows it at its head, and a guide without credits does not pass. The passives of each
   stage (`tree`) come from the author's own file or Path of Building code: `bun .claude/skills/build-guide/tree-of.mjs`.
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

Path of Exile 2's own build planner reads builds from files (`.build`), and the app and the website give each guide of that
game as such files: the whole guide in one, everything in it with the levels it is shown at, and on the website each
chapter alone too. They are made from the guide's JSON (`src/leveling/core/planner-file.ts`), so there is nothing to write
or update for them; the game's ids of the passives come with step 4 (`keys` in `builds-ref.json`). The app writes them into
the player's `Documents\My Games\Path of Exile 2\BuildPlanner` and replaces only files it wrote, known by the mark in their
description. The game refuses a whole file for one id it does not know: `bun test src/leveling/core` checks each against the
game's data, and with `POB2_DIR` set reads each file back and compares it with the guide.

## Fields

| Field | What it holds |
| --- | --- |
| `format`, `id`, `game` | `1`; the folder and the file's name, `poe1-juggernaut-boneshatter`; the folder, `poe1` or `poe2` |
| `patch`, `checked` | The game version it was checked for, and the day |
| `credits` | Required. Whose guide it is: `author`, `title`, `link`; optional, a `note` of what is from it, and `updated`, if the source says when. A page that only settled an odd fact need not be listed |
| `next` | Optional: the guide its author sends the reader to after this one, `author`, `title`, `link`; shown at the end of the last stage |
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
| `variants` | What `start` (a league's start) means for this build, and `rich` (with currency) only where the author gives one. Without `rich` the page has no choice of them, and nothing takes `only` |
| `compare` | With `rich` only: the two variants side by side, `what`, `start`, `rich` |
| `first` | What to get first, in order; may be empty where the author gives none |
| `stages` | See below |
| `unverified` | What you could not check, said to the reader |

A stage has an `id`, a `name`, the levels it runs `from` and `to`, its `acts` (none: maps) and a `goal`, then:

| Field | What it holds |
| --- | --- |
| `links` | `gems` linked together (the skill first, or in Path of Exile a trigger support), their `role`; `why` these supports and how to use it; `set`: Path of Exile 2's weapon set; `optional` |
| `passives` | `names` of notables and keystones to head for, and `why`; `set`: only in this weapon set of Path of Exile 2 (its `drop` is of that set too); `anoint` for one an amulet is anointed with; `drop`: those taken before and refunded now; `masteries`: Path of Exile's, each `of` a notable of its group, with the effect's `stat` as the tree words it and a `text`. With a `tree` each is taken in this very stage, or was before and is named again for its mastery: an effect in place of the one it had, or one refunded (the mastery is no more in the `tree`). The list may be empty. A name is the one the guide's class sees; of two passives of one name the one in the author's `tree` is meant, else the nearer to its start |
| `tree` | Every passive the author has by the stage's end, by its id in the tree: all of them, not what is new: those the stage before had, then its own in the order the author takes them, which the page numbers them by. Not the class's start, nor the ascendancy's. The way, what is refunded, the points and the picture come from what differs between a stage and the next. A list of ids, or `nodes` with `sets` (Path of Exile 2: what each of the two weapon sets has alone), `attributes` (`str`, `dex`, `int`: the passives that attribute was chosen in), `apart` (those of `nodes` and `sets` a jewel or an item gives with no way to them), `unordered` (the source does not say in which order this stage's are taken: the page has no numbers) and `note` (a text shown with the points, as where all of them go into a cluster jewel). The passives a cluster jewel adds (ids from 65536) stay in it: they count as points and are not drawn. Path of Exile's masteries are in it, their effect in `masteries`. Every stage has one or none has: a guide without is given the shortest way to its `names`, and step 4 says that it is not the author's. A guide whose author's tree cannot be had has neither `tree` nor `passives` in any stage: the page links to the author's in their place |
| `when` | Optional, for a stage of maps whose author says no levels: when to change over to it, a few words. The page has it in place of the levels, and `from` and `to` only keep the order. Path of Exile 2's build planner gets such a stage as a file of its own |
| `gear` | In the order to get it: the page numbers the pieces so, unless the stage has `gearUnordered`, for an author who gives no order. Where it is worn (`at`, places of the equipment: `weapon`, `body`…), a `slot`'s name, what to `want`; `why` it is worth getting; `set`: only in this weapon set; `when` to change it; `instead`: what to do without it, always with a unique unless the author does not say; `uniques` and `bases` by name; `search`: a trade category, `stats` as `type\|text` of the trade site's list, and how many of them at least |
| `steps` | What to do, each with an `id` that stays the same (the reader's ticks are kept by it) |
| `spike` | What makes the character much stronger in this stage |
| `ready` | What to `have` `before` which boss or door. Leave out what the author does not say: `before`, or all of it |
| `main` | The skill that does the damage: `clear` for packs, and `boss` where it is another; one entry for both variants or one each. One that leads no link of the stage goes in the first link's sockets. Leave it out where you cannot tell |
| `targets` | Only what a source says: resistances, life, energy shield, `suppress` (spell suppression), `mana` (not reserved), `manaUses` (the same, in uses of the main skill), `accuracyOverLife`, damage, with the `source`. They hold until a later stage says another: say each once |
| `sample` | A character its author shared, as Path of Building reckons it: `by` (an author of the credits), `link`, `level`, `life`, `dps`, and a `note`. An example, not a target |
| `wrong` | A common `problem` and its `fix`; `kills` for what characters die of. May be left out |

Where the guide has a `rich`, an entry of these takes `"only": "start"` or `"only": "rich"` when it is one variant's; else it
shows in both.

A text is `{ "en": …, "zh-rCN": … }`. In it, name things as `{gem:Ice Shot}`, `{passive:Multishot}`,
`{unique:Goldrim}`, `{base:Spine Bow}` or `{area:1_1_2}` (an id of `data/<game>.json`): they show in the game's own
words with their picture, an area as a way to its page. A word a new player does not know is `{term:freeze}`, explained in
`terms.json`; each gem a guide uses has a line in plain words in `gem-notes/<game>.json`. Both languages must name the same things.

## Rules the test checks

- It has credits, each with an author, a title and a link.
- Every name is in the game's data; every text is in both languages.
- Each stage starts at the level the one before ends at, from 1; every act has a stage; maps have
  one too, unless the author ends with the campaign: the last stage then says so, and `next` where they go on.
- No gem, unique or base before its level. A Path of Exile gem used before the act in which a quest gives
  it to the class or a vendor sells it is only noted: the author bought it.
- A link has at most six gems, none twice, and one skill; a Path of Exile character has 24 sockets, and those of the
  rings, amulet and belt of the stage (an Unset Ring, a Stygian Vise).
- The passives take no more points than a character of the stage has, those of a weapon set no more than it can have.
- An author's `tree` is one: every passive is in the game's, each is reached from the start (or is in `apart`), the `names`
  are taken in that stage and the `drop`s gone, and every mastery in it has its effect said.
- Without a `tree`, a unique says what to do without it, and each stage has links, passives, gear, steps, common problems
  and what to have before going on, in each variant. With its author's `tree`, or with no passives at all, a guide has what the author says: only links
  are asked of a stage, and what is left out is not shown.

Step 4 also prints notes, which stop nothing: a guide with no `tree`, how many passives are cluster jewels', a gem had
before the game offers it, and what a `tree` takes or refunds that the text does
not name. Name it, or leave it if the author gives no reason; never make one up.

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
