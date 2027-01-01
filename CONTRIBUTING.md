# Contributing to POBT

## Translations

Translations live in `trs/<language>/` as two-column CSV files, `English,translation`. `{0}`, `{1}` or `#` stand
for the numbers of the text: `"+{0} to maximum Life",+{0} 最大生命`. The English must match what Path of Building
draws, without its colour codes (`^7`, `^xRRGGBB`). Press **Ctrl+Shift+T** in POBT to see the English of a screen.

They are not built into the app: the release puts the `trs` folder beside `POBT.exe`, where anyone can edit them
(an update of POBT replaces it). A development run reads the one in the source tree.

A change to `trs/` on main reaches installed POBTs without a release: the Translations workflow
(`.github/workflows/trs.yml`, `scripts/trs-bundle.mjs`) publishes each language as `trs-<language>.zip` on the `trs`
release, with `trs.json` saying when each last changed; the release writes the same dates into `trs/version.json`. A
running POBT compares the languages in use with it every six hours (`ext/pobt-native/src/trs_update.rs`), unpacks a
newer one into `%APPDATA%\pobt\trs` and reads that instead, at once. A development run (no `version.json`) never
updates.

## How it works

POBT changes no file of Path of Building. It runs POB's Lua on the LuaJIT POB ships (`lua51.dll`) and implements the
SimpleGraphic API POB is written against. POB ships its LuaJIT and native modules for Windows only: on macOS and Linux
POBT links its own LuaJIT and stands in for the modules POB uses (lcurl, lzip, lua-utf8).

| File | What it does |
| --- | --- |
| `ext/pobt-native/src/host.rs` | Runs POB on its own thread: SimpleGraphic's functions (`DrawImage`, `DrawString`, `LaunchSubScript`, …), its callbacks, sub scripts, and the frames it draws |
| `ext/pobt-native/src/prelude.lua` | The Lua half of the API: image handles, file searches, modules, `PCall` |
| `ext/pobt-native/src/subscript.lua` | What POB's sub scripts (its update check, its downloads) run in: the folder of the POB that started them, and an end with it |
| `ext/pobt-native/src/demo.lua` | A few of POB's edit boxes on their own, for the tests and to try typing by hand |
| `ext/pobt-native/src/lua.rs` | A small binding to LuaJIT: `lua51.dll`, loaded at run time so POB's native modules share the VM; elsewhere the one linked in |
| `ext/pobt-native/src/modules.rs`, `modules.lua` | Outside Windows, stand-ins for POB's native modules: lcurl (over `ureq`), lzip and lua-utf8 |
| `ext/pobt-native/src/translate.rs` | The dictionary: exact matches and number templates, colour codes kept |
| `ext/pobt-native/src/text.rs` | Colour escapes, measuring and laying out text with Segoe UI, Microsoft YaHei UI and Consolas |
| `ext/pobt-native/src/images.rs`, `dds.rs` | Images for the canvas: tinted copies, art slices, POB2's `.dds.zst` textures |
| `ext/pobt-native/src/lib.rs` | The `PobCanvas` component (an NSH canvas, mouse and keys) and the `Pob` module |
| `ext/pobt-native/src/trs.rs`, `trs_update.rs` | The translations: the `trs` folder beside the program, or a newer copy of a language the `trs` release brought |
| `ext/pobt-native/src/install.rs`, `loading.rs` | Installing Path of Building from its release, and applying the updates it downloads itself (its Lua and data, its runtime); how far it has loaded |
| `ext/pobt-native/src/account.rs`, `export.lua` | Characters from an account on Path of Exile's site or Tencent's (with its `POESESSID`), made builds by POB's own Import tab on a POB with no window (`host::export`) |
| `ext/pobt-native/src/oauth.rs` | Signing in to Path of Exile 2's API (OAuth, as Path of Building 2 does) for its characters |
| `ext/pobt-native/src/signin.rs`, `src/SessionDialog.tsx` | Signing in to Tencent's site for its `POESESSID`: the realm chosen, then the site's own sign-in in a private WebView2 window, whose cookie of that host alone is read once signed in, checked and kept (`account.rs`); entered by hand elsewhere |
| `ext/pobt-native/src/wegame.rs` | Tencent's Path of Exile 2 characters, from a WeGame share link, back in English (names by their art, mods by `trs/zh-rCN/tencent-poe2`) |
| `ext/pobt-native/src/ai.rs`, `src/analysis.ts`, `src/AnalysisView.tsx` | A build analysed by Claude Code or Codex found on the PATH: the build boiled down (POB's stats, skills, items, tree, configuration), given to the agent on stdin with no tools; its JSON report by dimension, kept beside the build (`<name>.ai.json`); the build editor's Analysis page (`src/editor/pages/Analysis.tsx`). a request with none of POBT Pro's options gets this plain analysis; with them (the skill, depth and focuses chosen, the engine's analyses), `ai.rs` asks for POBT Pro's full one, and keeps a history and translates |
| `ext/pobt-native/src/reverse.rs` | The dictionary the other way: Tencent's Chinese items back to the English POB reads |
| `ext/pobt-native/src/names.rs`, `trade_stats.rs` | Names and mod texts as Tencent's trade sites write them, for searches there: `trs/zh-rCN/tencent` and `tencent-poe2` (`game.csv`, `stats.csv`) |
| `ext/pobt-native/src/host/service.rs`, `service/*.lua` | The official POB with no window behind the build editor: each request runs one operation of a service module on the build it holds; the build's pages, the overview (`overview`), the tree's node power and timeless jewels (`power`, `timeless`; node power in chunks on a pool of more POBs with no window, each on its own thread, started when first wanted and stopped when idle: `pool`, `host/pool.rs`, `POBT_POOL`), the support optimiser and minion library (`gems`, `minions`), the runes measured on the equipped items (`runes`), respec advice (`respec`) and config scenes (`configsets`); more modules can be given at run time (`Pob.serviceRegister`: POBT Pro's); the tests in `ext/pobt-native/tests` drive them on a real POB |
| `ext/pobt-native/src/bridge.rs`, `prices.rs` | Native parts POBT Pro uses: the browser extension's bridge (an HTTP server on `127.0.0.1:49270`, started by `Pob.bridgeStart`), an account's stash (`accountStash`, `tradeListed`), and prices in a realm (poe.ninja's, and Kakao's, Tencent's and Garena's trade sites' own, within their rate limits) |
| `ext/pobt-native/src/mcp.rs`, `service/mcp.lua` | POBT as an MCP server for AI agents (Streamable HTTP on `127.0.0.1:49271/mcp`, on unless turned off in its guide, the title bar's MCP: `src/McpDialog.tsx`, `Settings::mcp`): its tools read and change the build the editor holds through the service's operations (`service/mcp.lua` boils the build down for an agent), keep the builds folder, and import characters again (`account.rs`), keeping a replaced build's notes and configuration; `src/editor/session.ts` (`followMcp`) shows each change in the editor; the tests drive every tool on a real POB (`POB_DIR`, `POBT_TEST_BUILD`) |
| `ext/pobt-native/src/proxy.rs` | The launcher's Network proxy: the system's proxy (or the one entered) made the process's, for NSH's `fetch` and POBT's own requests |
| `src/Launcher.tsx`, `src/app-settings.ts`, `src/gate.ts`, `src/accounts.ts` | The app (`App.tsx` mounts it): the title bar's main tabs (Home, POB, Market, Price patch, Atlas tree, POBT Pro's tools), each kept made once shown, and the choices of the whole app beside them (the game, the market's realm and league (`src/editor/market-realm.ts`), the language: `app-settings.ts`); the home (the launcher: its backdrop shader, the Path of Building installs, the update check), the Characters page |
| `src/ui/` | The controls every screen but the launcher is drawn with (DESIGN.md "Components") |
| `src/palette/` | The command palette (Ctrl+Shift+P, Ctrl+K; `Palette.tsx`): its search, with no NSH in it (`core.ts`, `bun test src/palette`), over the entries each part registers (`registry.ts`): the app's (`app.ts`: the main tabs, the bar's choices and menus, Ctrl+Shift+T), the build editor's (`src/editor/palette.ts`: its commands and pages, the builds, the build open's passives, items, skills, options and calculations, each shown on its page by `src/editor/goto.ts`) and POBT Pro's (`registerPaletteSource`, through `src/pro/registry.ts`) |
| `src/editor/` | The build editor: `session.ts` holds the build in the service, the others open kept beside it (`open/core.ts`: each as service.lua `closed` gave it, its unsaved changes and all; `bun test src/editor/open`) and switched to from the header (`OpenBuilds.tsx`), `BuildEditor.tsx` and `pages/` draw it; Overview, the Tree's node power and timeless jewels (`pages/tree/`), the Skills' optimiser and minions (`pages/skills/`), Config's scenes (`pages/config/`), the groups of tools (`pages/Group.tsx`: Analysis, Trade, Compare, their pages registered, a group with none hidden); `BuildPicker.tsx` (Recent and Folders), `market-realm.ts` (the market the timeless jewels' trade links follow) |
| `src/characters/` | The accounts' characters in the build editor: the build list's My characters (`CharacterList.tsx`, `AddCharacters.tsx`), what opens one as a build or updates a build from it (`store.ts`), and which character a build was made from (`links.ts`, kept by the build's file and following its renames and moves) |
| `src/editor/ninja/` | The build list's Popular: poe.ninja's build index (`data/build-index-state`, the most played classes and skills of each league) read in `core.ts` with no NSH in it (`bun test src/editor/ninja`); its builds pages shown in a window of POBT's (`NinjaBuilds.tsx`), where `CHARACTER_SCRIPT`, run before the page's own scripts, finds the Path of Building code in the character the page fetched (or copies) and posts it, for Open in POBT. POBT never asks poe.ninja's protected builds search or characters itself. Its classes and leagues in Simplified Chinese are each game's own (`data/names-zh-CN.ts`, from Tencent's clients by `bun scripts/ninja-names.mjs "<流放之路 folder>" "<流放之路：降临 folder>"` when a league comes out) |
| `src/pro/` | Where POBT Pro plugs in: `registry.ts` (the groups' pages, the tools shown as main tabs, the launcher's entries, the editor's header, the Items page's market search, another build shown inside the build's pages (`registerBuildOverlay`: the tree, items, calcs, sidebar, skills, configuration), hooks), `index.tsx` (`registerPro`, a no-op here: POBT Pro's private repository puts its own), `Pro.tsx`, `account.ts` and `config.ts` (the Tools menu's and launcher's POBT Pro: what it is, signing in to a Pro account (email and password) on the Pro server, and its install as a signed package from the `pro-v<version>` release of this repository) |
| `src/atlas/`, `scripts/atlas-data.mjs` | The Atlas tree (its main tab, Path of Exile 1's): `core/` places the tree, finds the way to a node, reads and writes the official sites' links, adds up the stats, with no NSH in it (`bun test src/atlas/core`); `data/atlas.json` is the tree of Grinding Gear Games' export, and `trs/<language>/atlas/atlas.csv` its words on Tencent's, Taiwan's and Kakao's sites, both written by `node scripts/atlas-data.mjs` when a league changes the tree; `POBT_ATLAS=1 nsh run` opens it at once |
| `ext/pobt-native/src/patch/`, `src/patch/` | The price patch (its main tab): the game's bundles (`bundle.rs`: read with `oozextract`, written in Oodle's uncompressed blocks), their index (`index.rs`), `Content.ggpk` (`ggpk.rs`) and tables (`dat.rs`); prices matched to `BaseItemTypes` and `Words` and written, the index kept to restore (`apply.rs`); `src/patch/core.ts` makes a market's prices labels (`bun test src/patch`), `store.ts` takes each client's own market's (`engine.ts` `marketPricesOf`), `PatchView.tsx` shows it |
| `src/leveling/`, `ext/pobt-native/src/leveling.rs`, `scripts/leveling-*.mjs` | The Leveling tab (its main tab): the game's log (`logs/Client.txt`) found beside the games the price patch finds (`leveling.rs`, which reads only the lines with a mark of `core/log.ts`'s, from where it last read), `core/` reads its lines (the areas by their ids, levels and deaths in the client's words), makes runs and their acts' times of them, the experience penalty and the gems' sources, with no NSH in it (`bun test src/leveling/core`); `store.ts` follows each log every second; `data/<game>.json` is the campaign, by `bun scripts/leveling-data.mjs poe1` (exile-leveling's areas, quests and gems; poedb's names in each language) or `bun scripts/leveling-data.mjs poe2 "<流放之路：降临 folder>"` (the game's own tables: the acts, each one's areas by its world map, their levels, ways and names, from the official client's files on the patch servers and, in Simplified Chinese, Tencent's client's) when a league changes it: no act or area is named in the code, an area under several ids is one place (`of`, `placeOf`), a league's missions are apart (`missions`), and an area the campaign no longer has stays by its name, marked `gone`, for the logs, notes and presets that have it; `data/guide-<game>.json` is poenavi's guide (`core/guide.ts` picks an area's by visit, flags and route) translated, by `bun scripts/leveling-guides.mjs extract|merge poe1|poe2 <poenavi folder> <work folder> "<流放之路：降临 folder>"` (the texts not translated yet in chunks with their glossary, then merged with their translations), then `bun scripts/leveling-poe2-guide.mjs` for the areas of Path of Exile 2 poenavi's guide lacks (Act 5's town, the endgame's refuge: their bosses, quest steps and rewards, world map points and connections from poe2db, in each language); the areas' maps are Exile UI's pictures of their layouts, as its own overlay gets them (`layouts.ts`: its `layouts` and `layouts_2` branches on GitHub, through the GitHub mirror when it is on, kept in `cache/layouts/<game>/` and fetched again when its version file changes), a tree to tell the layout by (`core/layouts.ts`: what the map looks like where the player comes in, then further in, down to the whole layout); `data/facts-<game>.json` is what is in each area (where it leads, its bosses, its quests and what they give, its world map points and recipes, in each language), by `bun scripts/leveling-facts.mjs poe1|poe2 [folder to keep the pages in]` from poedb, poe2db and exile-leveling, after the scripts above, then `bun scripts/leveling-rewards.mjs "<流放之路：降临 folder>"` and `bun scripts/leveling-names.mjs "<流放之路：降临 folder>"` (the rewards of Path of Exile 2, and the names in its guide, as the game's own tables say them in each language; an act's order, `way` and `via` in `data/poe2.json`, is kept by hand as the guide goes, and `core/test/way.spec.ts` holds the guide, the order and the next area to each other); `data/bosses-poe2.json` is Path of Exile 2's bosses (their faces on the world map, what they deal as the guide says, what they resist and are weak to by the game's tables) and the items its guide names, by `bun scripts/leveling-bosses.mjs "<流放之路：降临 folder>"`, run last (`scripts/poe2-tables.mjs` reads the game's tables for both scripts); `core/facts.ts` finds the areas a guide names, `core/pictured.ts` the bosses and items, and says which picture a reward has; `core/act-route.ts` makes an act's way of it (the story's areas in order, what is known to be optional aside) and lays it in a width, and says what is next, missed and given for good; `Now.tsx` is the page's head, `ActMap.tsx` the map, `RouteCard.tsx` the list, with the pictures of `pictures.tsx`: the game's own pictures where a Path of Exile 2 client is found (`campaign-art.ts`, `ext/pobt-native/src/campaign_art.rs`: read only, kept in `cache/campaign/` until the client changes); `Areas.tsx` draws an area's page, `core/presets.ts` and `presets.ts` keep the player's notes and routes, `RoutePresets.tsx` shares them; `Guide.tsx` draws the guide, the layouts' maps and the overlay (its own window) |
| `src/leveling/{watch.ts,CheckUp.tsx,core/watch.ts}`, `ext/pobt-native/src/{watch,pace}.rs`, `host/watch.rs`, `service/watch.lua` | The Leveling tab's checks of the character being played (My character). `core/watch.ts`, with no NSH in it, says when its account is asked (`dueWhy`), what is wrong (`findingsOf`: every threshold is the guide's, Path of Building's or the game data's; nothing is judged without one), in what order and which is said when; `watch.ts` asks, keeps and says; `Pob.watchCharacter` finds the account that has the character the log names, asks its site within its limits (`pace.rs`: the headers' and Retry-After's, never signing in by itself), and calculates it in a process of its own at the lowest priority (`host/watch.rs`: POBT's program with `POBT_WATCH` set, before its window), so the build open is never touched and the editor never waits; with a guide, also, for each main skill the guide's stage marks (`main`), the links worn with it and the guide's way through the tree, refunds and masteries counted, on the character's items, without the gems whose attributes, reservation or cost Path of Building says it cannot meet (`watch.fit`). No account is asked by itself before the player was told for 15 seconds: by the page, which names it, or by the overlay with the game in front, which never does (`notice`, `Pob.watchAccounts`). What a snapshot says is withdrawn at the next level or act when nothing newer comes of itself (`outdated`). The guide chosen joins by `guide-source.ts`; its `targets` hold by a stage's end and are judged only where it states them. The tests' snapshots are Path of Building's: `WATCH_FIXTURES=1 cargo test --test watch` writes them again |
| `guides/`, `src/leveling/BuildGuide.tsx`, `build-parts.tsx`, `scripts/leveling-builds.mjs`, `ext/pobt-native/src/tree_icons.rs` | The build guides, shown on the website; the app's page of them (`BuildGuide.tsx`, by `build-guide.fixture.tsx` alone) is in no tab yet: one JSON file per build, its format and how to add one in `guides/README.md`; `core/builds.ts` has its types, its checks (`faultsOf`, run on every guide by `bun test src/leveling/core`), the stage a character is at and the trade searches; `data/builds-ref.json` is what Path of Building's data says of all the guides name, by `bun scripts/leveling-builds.mjs "<Path of Building Community>" "<Path of Building Community-PoE2>"` when a guide names something new or a league changes the data; `build-choice.ts` lists the guides and keeps what the player chose; `guides/terms.json` and `guides/gem-notes/` explain the game's words and each gem in plain ones; `core/guide-page.ts` (no NSH) says what a stage's page is made of (the part of the tree, the equipment sheet, the Path of Building code, which `ext/pobt-native/tests/guide_code*.rs` open in it); `BuildGuide.tsx` draws them of the parts in `build-parts.tsx`; `tree_icons.rs` cuts the passives' pictures and the ascendancies' out of the installed Path of Building's tree art |
| `src/pricecheck/` | The price check (the Market tab's section): an item's text as the game copies it read (`core/item.ts`, English, Tencent's Chinese, Traditional Chinese, Korean), its mods as the trade site's stats (`core/stats.ts`, from Path of Building's `Data/TradeSiteStats.lua` and Tencent's words, `Pob.tradeSiteStats`), its search's filters and its listings (`core/price.ts`; `bun test src/pricecheck/core`); `store.ts` holds the hotkey (NSH's `GlobalShortcut`, the copy by `Pob.priceCopy`), the clipboard watched and the live searches (`Pob.tradeSearch`, `Pob.tradeBulk`: `prices.rs`, paced by the sites' rate limits), `PriceCheck.tsx` the page and the window over the game; a copied item's names and mods in the English Path of Building reads (`Pob.itemEnglish`) are for POBT Pro, which tries the item on the build open (`registerPriceCheck`) |
| `src/regex/`, `ext/pobt-native/src/service/regex.lua`, `mod_texts.rs` | The Items page's stash search (`src/editor/pages/items/StashRegex.tsx`): a regex for the game's stash and vendor search box finding a base's chosen mods, every tier of them (and from a least value up), and none of its other mods; `core/` works it out with no NSH in it (`bun test src/regex/core`), from the mods Path of Building rolls on the base (`regex.pool`) in the words of the game client played (`mod_texts.rs`: Tencent's for Simplified Chinese, the dictionaries for the others); its fixtures are the pools `tests/regex_pool.rs` writes with `REGEX_FIXTURES=1` |
| `src/market/` | The market (its main tab), of the game and realm chosen (`data/source.ts`): `core/` computes (poe.ninja's pages parsed, Path of Exile 2's and poecurrency.top's in `sources.ts` with Tencent's gaps borrowed, rows, opportunities and cycles, the overview) with no NSH in it; `data/` fetches, keeps and schedules (`engine.ts`); `pages/` and `ui/` show it; its words are `locales/`. Its Stash (`pages/Stash.tsx`, `core/stash.ts`) lays each game's special stash tabs out from `data/stash-<game>.json`, the game's own tables, written by `bun scripts/stash-layouts.mjs` when a league comes out, on the game's own art (`assets/stash/`, `bun scripts/stash-art.mjs`); its Sales (`pages/Sales.tsx`, `core/sales.ts`, `data/sales.ts`) are the account's trade history (`Pob.tradeHistory`, with the `POESESSID` kept), merged into `sales/<realm>/<league>.json` as the site lists only the latest |

## Developing

You need Windows, Rust and the [nsh CLI](https://nsh.dev/docs/installation), and Path of Building Community installed.
The nsh CLI must be the version of `nsh-core` in `ext/pobt-native/Cargo.lock` (0.12.0, from crates.io);
`scripts/setup-nsh.sh` installs it in `.nsh/cli`. CI and the releases use NSH's nightly instead, and the releases run on
nshs (`nsh package --nshs`), until nshs is released. It also takes an `nsh-core` from NSH's `nightly` tag, and
installs the CLI of the commit `Cargo.lock` locks it to.

```sh
nsh run                       # the app, rebuilt as you edit
nsh check                     # cargo check, then type checks App.tsx
nsh test                      # the TSX tests headless (run from the root, so the runner has the crates and the theme)
bun test src/market/core      # the market's computations
bun test src/editor/open      # the builds open in the editor
bun test src/regex/core       # the stash search's regex
cargo test --lib --manifest-path ext/pobt-native/Cargo.toml  # the Rust tests (dictionary, installs)
nsh package --target windows  # POBT.zip
```

A test that opens the whole app (`App.tsx`) gives its options through `safe` (`tests/safe.ts`): the native side is real,
and the app updates the installed item filters as it starts, which would be your own.

The tests of POB's Lua (the prelude, POB's edit boxes with input methods, Chinese text and translations) need a
Path of Building and skip without one: set `POB_DIR` to its folder, as CI does with its latest portable release
(`node scripts/fetch-pob.mjs <tag> <dir>` fetches the 17 MB of it they need).
They drive `ext/pobt-native/src/demo.lua`, a few of POB's edit boxes on their own, which you can also try by hand:
start a development run with `POBT_DEMO=1` and play a game, and the demo opens in place of Path of Building.

```sh
POB_DIR="C:/Path of Building Community" cargo test --lib --manifest-path ext/pobt-native/Cargo.toml
POBT_DEMO=1 nsh run
```

Only POBT itself, started as an app, finds your Path of Building, updates it and saves your settings. Any other process
(`cargo test`, `nsh test`, a script running a test's program) runs on the Path of Building `POB_DIR` and `POB2_DIR`
name and on no other, and never checks for its update nor puts one in (`settings.rs`). What POBT keeps of yours (accounts,
reports, downloaded translations) it does not see either: it has an empty folder of its own. Name a copy:
Path of Building writes its own files where it runs. A test of updates makes its own copy in the temporary folder
(`settings::update_copy`, `ext/pobt-native/tests/update_folder.rs`). `nsh run` does not update Path of Building either,
unless `POBT_POB_UPDATES` is set.

The golden builds guard POBT's numbers: each game's corpus (`ext/pobt-native/tests/golden/corpus/<game>`, public
builds, `sources.json` says whose) is opened through the service's own `open` on a real Path of Building, and each
build's main skill, about fifty of POB's numbers (DPS, life, energy shield, effective HP, maximum hits, resistances,
costs, a minion's), its sidebar warnings, the Overview's headline and hints are compared with
`ext/pobt-native/tests/golden/<game>.json`, made on the POB version it names (one build per line). A number that
moved by more than a millionth, anything else that changed, a build that no longer opens, fails the run, with a
report of what moved and by how much in `target/tmp/golden/<game>.txt` (the run itself beside it). A game without its
folder is skipped.

```sh
export POB_DIR="C:/Path of Building Community" POB2_DIR="C:/Path of Building Community-PoE2"
bun scripts/golden.mjs                # compare both games (check poe1 / check poe2: one)
bun scripts/golden.mjs accept         # take this run as the baselines, on the POB versions in those folders
bun scripts/fetch-pob.mjs v2.69.1 <dir> --builds          # a POB release that opens builds, as CI fetches it
bun scripts/fetch-pob.mjs latest <dir> --builds --poe2    # what users run now, Path of Building for Path of Exile 2's
```

The same builds check what must hold whatever the build is (`ext/pobt-native/tests/invariants.rs`): saved over and over,
or saved and opened again, a build is the same and calculates the same; an item taken off, a passive refunded or a gem
turned off is one step, and undone, redone and undone again gives back every number POB calculates. A new kind of change
to the build belongs there. What a build's damage is read from is `service/damage.lua`'s alone: choose the stat once, of
the build as it is, and read every output compared with it by that stat.

```sh
cargo test --test invariants --manifest-path ext/pobt-native/Cargo.toml   # INVARIANTS_GAME=poe1, INVARIANTS_PART=0/3: a part
```

CI compares on the POB version each baseline names (`bun scripts/golden.mjs version poe1`), so a change of POBT's is
all that moves a number there: accept a change it makes on purpose. The nightly Golden workflow
(`.github/workflows/golden.yml`) compares the same baselines with the POB users run now. POB updates itself from the
`manifest.xml` of its master branch, which can name a version that has no release (0.28.1 for Path of Exile 2):
`scripts/fetch-pob.mjs` then fetches the latest release and puts the files changed since over it, which it calls
`v0.28.0+<commit of master>`. When the nightly run moves numbers it fails with the report: fix what is POBT's, then
accept on that POB, fetched with `latest` and `--builds`. The baseline names it, commit and all, and CI fetches the same
files from then on; a POB of your own that updated itself names only its version, which CI finds only if it was released.
The fetched POB has no timeless jewels' seeds, so a build with a timeless jewel is left out of the corpus.

The build editor also runs in a browser (`web/`, [its README](web/README.md)): the same `src/editor` and service Lua, on
Path of Building in a Web Worker. A change to `service/*.lua` or to POB's calls is checked there too, by
`node web/engine/golden.mjs poe1 "$POB_DIR"`.

The website is in `website/` (Astro, Bun): `bun install && bun run dev`; `bun run test` builds it and checks the pages.
Its build guides (`/guides/`) are made from the app's own files in `src/leveling` (`website/src/lib/guides.ts`), so a guide
added there is a page more.

The market's Chinese item names (`src/market/data/names.zh-CN.json`) are Tencent's, made by
`bun scripts/tencent-names.ts`. Tencent's Path of Exile items, mods and gems (`trs/zh-rCN/tencent/game.csv`) are made
by `bun scripts/tencent-game.mjs`; its Path of Exile 2 uniques, bases and gems, which searches on Tencent's trade site
are named by (`trs/zh-rCN/tencent-poe2/game.csv`), by `bun scripts/tencent-poe2-names.mjs "<流放之路：降临 folder>"`,
from Tencent's client: it reads the English and Chinese of the same rows of its data, and keeps what Tencent's trade
site lists. A search POBT opens on Tencent's Path of Exile site names its uniques, bases and gems as that site lists
them (`trs/zh-rCN/tencent/names.csv`) and leaves out the stats neither of Tencent's sites lists
(`stat-ids.csv` beside each), both made by `bun scripts/tencent-trade.mjs` when a league comes out.
The names of the timeless jewels' passives that neither Tencent's files nor POB's translation have
(`trs/zh-rCN/tree_legion.csv`, `trs/zh-rTW/tree_legion.csv`) are the game clients' own, from poedb's Timeless Jewel
page, made by `bun scripts/legion-names.mjs` when a league adds some.
The words of the passive tree that the other files lack (a league's new passives and bloodlines:
`trs/<language>/tree_official.csv`) are the realm's own, from its site's passive tree page (Tencent's, Garena's,
Kakao's), joined to Grinding Gear Games' English export by each passive's id; `bun scripts/tree-names.mjs` makes them
when a league changes the tree. Path of Exile 2's (`trs/<language>/tree_poe2.csv`) are its clients' own, from
poe2db's passive tree data by each passive's id: `bun scripts/tree-names-poe2.mjs [version]` when a version changes the
tree (Simplified Chinese: Tencent's once its client has the version, until then the Traditional made Simplified by
`scripts/hans.swift` on macOS). A magic item's name ("Alchemist's Diamond Flask of Incision") is put together from its
affixes' names around its base's, as the game's format for the language puts them (`trs/<language>/item_names.csv`,
which also holds the bases the other files lack): `bun scripts/magic-names.mjs ["<流放之路：降临 folder>"]` reads
the English, Traditional Chinese and Korean from the official client on Grinding Gear Games' patch server, and for
`zh-rCN` the affixes the dictionary words and Tencent's format, from its Path of Exile 2 client (the official client
has no Simplified Chinese).

The art in `assets/ui` and `icon.png` is drawn by scripts (`bun add @resvg/resvg-js` first): `bun scripts/ui-art.mjs` (the plaques), `bun scripts/title-art.mjs <Cinzel.ttf>` (the title) and `bun scripts/icon-art.mjs <Cinzel.ttf>` (the icon), with [Cinzel](https://github.com/google/fonts/tree/main/ofl/cinzel). `assets/ui/home.webp` is not drawn: it is the game's own loading screen `TownFire`, the home's painting where no client is found (`src/ui/game/LivingScene.tsx`).

## Releasing

1. Bump `version` in `nsh.json` and `Cargo.toml`; in release-notes.md and release-notes.zh-CN.md, rename the
   "Unreleased" section to `## X.Y.Z — <date>` and start an empty one above it; push it to `main`. The release's
   notes on GitHub are that section of both files (the workflow stops without them).
2. Publish POBT Pro for that commit, from its private repository (its README's "Releasing"), with the same NSH
   nightly and `--nshs` as POBT's own release: the release `pro-vX.Y.Z`. Do both before the next nightly: a package
   made for another engine, or by another NSH commit (its `engine.json`), stops the release. Publish Pro again as its
   next iteration then, and run all the jobs of the release again the same day (not only the failed ones: one
   nightly must package every platform).
3. Push a tag `vX.Y.Z` on that commit. The Release workflow's first job (`pro`) checks that `pro-vX.Y.Z` is there
   and matches (`scripts/pro-engine.mjs`);
   then it packages Windows, macOS and Linux, each with that Pro package, writes the updater's `latest.json` and its
   signature, and publishes the GitHub release; installed apps update from it. Each build's number is its version's
   times 1000 (0.8.1: 801000).

A tagged release never ships without POBT Pro: if Pro is not published, the release stops; run it again once Pro is
there. Run by hand, the workflow builds without Pro when there is none, or none that matches, and says so.

The Release workflow never builds POBT Pro (its code is private): it downloads what POBT Pro's repository published on
`pro-vX.Y.Z` (the package, its manifest and the manifest's signature), checks that the manifest names that package
and its hash and a build of that version (801001 to 801999 for 0.8.1), and puts the three files in `pro/` beside the
program (`Contents/Resources/pro` in the macOS bundle). At its first start the app serves that folder on 127.0.0.1
(`Pob.proPreset`, `ext/pobt-native/src/preset.rs`) and installs the package through NSH's updater as it installs a
download (`checkForPackage` with that URL, then `downloadPackage`: the manifest's signature against `publicKey`, the
package's against `packages.roots`), then starts again into it (`src/pro/Pro.tsx`): NSH has no way to ship a package
inside the app, and runs only one in the app's data folder.

The app trusts two keys, in `nsh.json`'s `"updater"`, made once with `nsh keygen` and kept offline:

- `publicKey`: the update key's `.pub` (`nsh keygen keys/update`). It signs `latest.json`: its `.secret`'s text is
  the repository's secret `NSH_UPDATE_KEY`.
- `packages.roots`: a root key's `.pub` (`nsh keygen keys/root`), which certifies the release keys that sign POBT Pro's
  packages (`nsh certify`). `"source": "runtime"` lets the app check the Pro package's manifest on its own release
  (`src/pro/config.ts`).

Until they are set (`REPLACE_WITH_…`), the Release workflow stops. The `.secret` files never go in the repository.

POBT Pro's packages are published from its private repository as releases of this one, `pro-v<version>`: prereleases,
never "latest", so POBT's own updates never take them, and their tags are not the Release workflow's (`v*`). Every
installed POBT runs the Pro package, signed in or not: its pages show on a demo build until the account has Pro.

`installer/` makes the installer for Windows, `pobt-windows-x86_64-setup.exe`, with the latest
[NSH Setup](https://github.com/huacnlee/nsh-setup): `setup.iss` is its script, and `theme.json` and the icons its look.
The workflow installs and removes it on Windows before it is published. It needs no administrator, and installs where
`install.ps1` does, so either one updates the other.

## Commits and pull requests

Submit **one pull request that does one thing**, and keep the diff as small as practical. Pull requests are squash
merged, so the title becomes the commit on `main` and GitHub appends its number.

Commit subjects and pull request titles name the area first, then say what changed as an imperative sentence:

```
<area>: <What the change does>
```

- The area is the part of POBT the change is about, in lower case: `canvas` (drawing POB's frames), `input` (mouse
  and keys), `text`, `images`, `host` (the SimpleGraphic API and POB's thread), `translate` (the dictionary), `trs`
  (the translations), `install` (installing and updating Path of Building), `updates` (POBT's own updates),
  `launcher`, `website`, `scripts`, `ci`, `docs`. Name one area only: when a change spans several, name the part it
  is mostly about.
- The sentence starts with a capital letter, uses the imperative mood, has no trailing period and fits in about 72
  characters with its area. It says what the change does for a user of POBT, not which files moved:
  `input: Zoom the passive tree in when the wheel scrolls up`, not `input: Update lib.rs`.
- Do not use conventional prefixes (`fix:`, `feat:`, `chore:`).
- The body (optional for small changes) explains why, wrapped at 72 columns: the problem, the approach and what it
  costs.
- No `Co-Authored-By` trailers for AI assistants (Claude or another): the commit is its author's, whatever tool
  helped write it. The same goes for "Generated with" lines in a pull request's description.

A pull request's description follows the template: what it changes and why, screenshots before and after for a
change you can see, and how you tested it (`nsh check`, the Rust tests, and a run of the app for anything visible).

Examples:

```
input: Zoom the passive tree in when the wheel scrolls up
text: Set POB's text on whole device pixels
trs: Translate the Calcs tab's section headers
install: Resume a Path of Building download that was cut off
```
