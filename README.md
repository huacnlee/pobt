<p align="center"><img src="icon.png" width="128" height="128" alt="POBT"></p>

<h1 align="center">POBT</h1>

<p align="center">
  <b>Path of Building, in your language.</b><br>
  English | <a href="README.zh-CN.md">简体中文</a> · <a href="https://huacnlee.github.io/pobt/">Website</a>
</p>

<p align="center"><img src="website/public/screenshots/launcher.webp" alt="The POBT launcher" width="800"></p>

<p align="center">
  <img src="website/public/screenshots/tree-en.webp" alt="The passive tree" width="49%">
  <img src="website/public/screenshots/skills-en.webp" alt="Skills" width="49%">
  <img src="website/public/screenshots/items-en.webp" alt="Items" width="49%">
  <img src="website/public/screenshots/calcs-en.webp" alt="Calcs" width="49%">
</p>

POBT runs the [Path of Building Community](https://pathofbuilding.community/) you already have — for Path of Exile
and Path of Exile 2 — with its whole interface translated: skills, items, passives and calculations. Simplified
Chinese, Traditional Chinese and Korean are included.

- Your Path of Building files are never modified; your builds stay where they are.
- Press **Ctrl+Shift+T** at any time to switch to English and back.
- Press **Ctrl+Shift+P** or **Ctrl+K** (Cmd on macOS) for the command palette: one search over the tabs, the commands, your saved builds and, in a build open, its passives (in your language or in English), items, skills, configuration and calculations.
- The translations are plain CSV files in the `trs` folder beside `POBT.exe`: edit them to fix one or add your own (an update of POBT replaces the folder, so keep a copy of your changes).
- POBT updates itself when a new version is out, and its translations in between: a fix to them reaches you within a few hours, with no new version, in POBT's settings folder (`%APPDATA%\pobt\trs`), which it then reads instead of the `trs` beside `POBT.exe`.
- Path of Building's own updates (its game data and calculations) come as in Path of Building: once it has downloaded one, the build list shows **Update Path of Building**.
- **One bar for everything**: the title bar's tabs (Home, POB, Market, Price patch, Leveling, Atlas tree) switch at any time, each kept as it was; the game (Path of Exile or Path of Exile 2), the market's realm and the language are chosen there, for the whole app.
- **Your characters as builds**: opened from your account in the build list, and updated from the game with one press: see below.
- **Popular builds**: the build list's **Popular** shows what a league plays most, from [poe.ninja](https://poe.ninja/builds) (each class and skill's share and trend). One opens its characters on poe.ninja's own pages in a window of POBT's; on a character's page, **Open in POBT** opens its build in the editor. poe.ninja's builds search and characters are for its own site, so POBT only shows its pages, as a browser does: the page asks for them, and a script of POBT's passes on the Path of Building code of the character it shows.
- **AI build analysis**: in the build editor's **Analysis** tab, have the AI already on your computer, Claude Code or Codex, rate the open build by damage, defence, recovery, ailments, utility and gear, with what to change first. POBT sends it no account and keeps no key: the agent runs as you signed it in.
- **The build editor's tools**: an Overview, node power and timeless jewels on the tree, a support gem optimiser, and scenes of configuration. See below.
- **Network proxy**: on the launcher, how POBT reaches poe.ninja, the trade sites and its downloads: **Automatic (system proxy)** (the proxy Clash, v2rayN and the like set), **None**, or **Manual** (`http://` or `socks5://` and an address). A change takes effect when POBT starts again.

- **Copy for the market**: every item and gem of a build has a copy button for its name as the game writes it (a unique's name, another item's base, a gem's name; Tencent's names in Simplified Chinese), to paste into the game's trade search.
- **Atlas tree** (Path of Exile): a tab of its own, the Atlas passive tree with the official site's art, in your language: click a node to allocate the way to it, search, see the stats added up; import a link of pathofexile.com (or Tencent's, Taiwan's, Kakao's site, which poeplanner and other planners read and write too) and export one.
- **Market** (Path of Exile and Path of Exile 2, the official realm and Tencent's): the prices dearest first and their search, what the market is doing, each item's history, the trades worth making, a watchlist with alerts and a ledger of your trades. See below.
- **Price check** (in the Market tab): point at an item in the game and press a hotkey (Ctrl+D, once turned on), or just copy it: the cheapest live listings of the realm's trade site show in a small window over the game, with the search's filters (its mods, links, levels) to change and search again. See below.
- **Price patch** (Path of Exile and Path of Exile 2): a tab of its own, today's prices written into the game's own item names, so the game shows them on the ground, in tooltips and in the stash (`Divine Orb ‹172C›`). See below.
- **Filters** (Path of Exile and Path of Exile 2): a tab of its own for the game's item filters. NeverSink's seven strictness levels are installed together and kept up to date, in its default look or one of its styles; or import a `.filter` file of your own, such as one saved from [poe2filter.com](https://poe2filter.com/presets) or [poe1filter.com](https://poe1filter.com/presets) (an imported filter does not update itself). Item names your installed game does not have yet are left out, so the game loads the filter.
- **Leveling** (Path of Exile and Path of Exile 2, the official clients and Tencent's): a tab of its own that follows your way through the campaign from the game's log, as you play: the area you are in and the experience it gives you, the time of each act against your best run, the act's route, and where the open build's gems are got. See below.

<p align="center"><img src="website/public/screenshots/ai-en.webp" alt="AI build analysis" width="800"></p>

## Import characters

The build list's **My characters** shows the characters of your accounts, each with the build made from it. Press one to
open it as a build, or to update its build; in an open build, **Update character** does the same, and **Import** brings
in one of your characters as well as a code or a link.

- **Path of Exile**: the official site's realms (PC, Xbox, PlayStation): the account name, and its POESESSID for a
  private profile. Tencent's realm: signed in to by QQ or WeChat in a window of POBT's (Windows), or its POESESSID. Tencent's Chinese items go back to English first.
- **Path of Exile 2**: the official site's characters once signed in to pathofexile.com in the browser, as Path of
  Building 2 does. Tencent's, by a WeGame share link: in WeGame's Path of Exile 2 helper, open the character's data and
  press Share (一键分享).

## Market

The **Market** tab shows the market of the game and the realm chosen on the title bar: its prices, the dearest first
(of a kind, or found by name), what it is doing (a heat map, movers, anomalies, each item's price and history), and, for
Path of Exile 1's official realm, what is worth buying and selling now (opportunities: dips and arbitrage cycles on the
Currency Exchange, each with its risk and its steps). In Chinese, items are named as on Tencent's servers.

- The official realm's prices (Kakao's are the same market) come from [poe.ninja](https://poe.ninja)'s public API:
  the current league and its overview pages, and for Path of Exile 1 about 25 items' days of trades, which only it has
  (the other markets have no opportunities). Tencent's come from [poecurrency.top](https://poecurrency.top), read
  from Tencent's own exchange every hour; what it has no price of (uniques, most of all) is taken from the official
  realm's, converted by the divine and shown with `~`: a reference, not Tencent's price. Path of Exile 2's prices are
  in exalted orbs. Everything is computed on your computer; there is no server and no account.
- It asks at most once an hour, one page at a time, and only while POBT is open and the market has been opened once;
  a page fetched in the last 50 minutes is never asked for again, an older one conditionally. Offline, it shows the
  market it kept and how old it is.
- What it keeps (prices, 60 days of history, poe.ninja's answers, item pictures) is in POBT's data folder; the
  market's Settings page shows where and how much, and clears it.
- Prices change all the time: the game's live price is what counts, and the opportunities are estimates, not promises.

## Price check

The Market tab's **Price check**: turn on its hotkey (Ctrl+D, any
keys you like) and press it pointing at an item in the game; POBT copies it as you would (the game's own Ctrl+C) and
shows its price in a small window over the game. Or have it price every item you copy. The text is read in English,
Tencent's Simplified Chinese, Traditional Chinese and Korean.

- Prices are the live listings of the trade site of the game and realm chosen in the title bar (the official site,
  Tencent's, Garena's, Kakao's): a unique by its name and base, a gem by
  its level and quality, a rare by its type and its mods (read as the site's stats, at nine tenths of their rolls),
  with links, item level and corrupted as filters. The window lists them to tick, untick and change, and searches again;
  it shows the cheapest listings, each in its own currency with how many ask it, and opens the search on the site.
  Currency and cards are priced by the site's bulk exchange. Tencent's site needs you signed in to it, as the
  characters do.
- An item is searched as it opens, by the filters it opens with (instant buyout listings first); Quick and Exact search
  it again at once, and searching as it opens can be turned off.
- Tencent's client runs as administrator, and Windows keeps a program's keys from a program above it: so on Windows an
  installed POBT starts as administrator too, and Windows asks each time. Say no, or use an account that is not an
  administrator, and all but the hotkey works: copy the item yourself with the clipboard watched. What POBT opens (your
  browser, an AI command line) then runs as administrator with it.
- Both are off until turned on. The hotkey is held only while the game is in front.

## Price patch

The **Price patch** tab writes prices into the item names of a game installed on this computer, as
[poe2_price](https://github.com/weixiao030/poe2_price) does: currency, cards, fragments and the like by their price,
uniques by the version listed most, in the largest unit an item is worth one of (`0.14C`, `172C`, `2.6D`; in Path of
Exile 2, `E` for exalted orbs). It finds the games installed in the usual places (Steam, the standalone client,
WeGame) and takes any other folder.

- Each client is priced by its own market: Tencent's from [poecurrency.top](https://poecurrency.top) (with `~` before
  a price borrowed from the official realm's), the others from poe.ninja. Choose what to label: items and uniques, or
  one of them.
- Close the game first. Patch again for newer prices; an update or a repair of the game puts its names back.
- Only the game's index and a bundle of POBT's own are written: the index as it was is kept in POBT's folder, and
  Restore writes it back. Changing the game's files is not something Grinding Gear Games or Tencent endorse: use it at
  your own risk.

## Leveling

The **Leveling** tab follows the campaign as you play, from the game's log (`logs/Client.txt` beside the game), to show
where you are and how to go on. It finds the games installed in the usual places (Steam, the standalone client,
Tencent's WeGame), or takes a log you add when none is found; with several, each is a tab.

- **Now**: the area you are in, its act and level, the visit it is, a town or a waypoint.
- **Guide**: a guide to the area (English, Simplified Chinese in Tencent's words, Traditional
  Chinese, Korean): what to do, which way to go, how to tell the layout from where you start, tips; by your visit of
  the area (the first, the second…), how far you are (an area reached, a boss met), and the route chosen of Act 3 and
  Act 8.
- **Map**: the layouts an area may have (the game picks one): what the map looks like at the start, to tell your layout
  by, then the whole layout with its exits and waypoint. Press one to see it big.
- **At a glance**: where you are, what to do here, whether your level is right for it, the boss with what it deals, resists
  and is weak to, and where to go next.
- **Act map**: the way through the act as the story goes, in rows that fit the window: where you are, have been and go
  next, what you missed, and under the area it is entered from, what may be skipped. Each area shows its level (marked
  when too high for you), a waypoint, its boss and the rewards you choose to see (passive points, gems, permanent
  bonuses, ascendancy trials, crafting recipes…); rest on one for its bosses, quests and rewards. A whole line is walked,
  a broken one starts from an earlier area or a waypoint. What the act gives for good (passive points, resistances, life,
  Spirit) stands above it, with the area of each. The league's missions of Path of Exile 2 are apart, under it. With a
  Path of Exile 2 client on the computer the page shows the game's own pictures, read from its files and never changed.
  Press an area, or choose it by name, for its page.
- **An area's page**: the guide above, for any area; what to do there later, under what comes before it ("After going
  into The Submerged Passage", "On visit 2"); its quests, the optional ones tagged, with what each gives; its bosses,
  the points of Path of Exile 2's world map, its crafting recipe, and where it leads. The names of areas are ways to
  their pages; the areas before it you have not been to are said first. A town lists its act's quests.
- **Build guide**: choose a class and a build, then a league's start or a character with currency, and read one guide
  from the first area to maps: each stage's gems as linked sockets with where each new one comes from, the part of the
  passive tree to take, the gear on an equipment sheet and when to change it, what to do in which area, what to have
  before going on (resistances, spell suppression, mana…) and what characters die of; then the keys to press, why the
  build is made this way and what to get first. It opens at the stage your character is at with the one thing to do
  next, the areas it names lead to their pages, steps can be ticked, and a word of the game explains itself as the
  pointer rests on it. **Whole setup** puts a stage on one screen and copies its gem links, its gear with the trade
  links, or the whole guide as a Path of Building code. Gems and gear open on the trade site of the realm in the title
  bar. Its head says whose guides it is made from and opens them. Three builds so far: a Three-Trigger Deadeye (Path of
  Exile), an Ice Shot Deadeye and a Permafrost Mercenary (Path of Exile 2). [How to add
  one](src/leveling/builds/README.md).
- **My character**: as you play, how your character stands for where it is, in a line: all good, or what to improve, the
  most urgent first with a button that takes you there. **Details** has the rest, the reasons and the numbers (resistances
  now and after the act, a boss's hit, damage beside your build guide's), calculated by Path of Building apart from the
  build you have open. It reads the character from the account you signed in to in POBT, at a new act, a level and on
  leaving town, and says so before the first time; or paste a build code. The overlay reminds you too.
- **Your note** on an area, shown in the overlay too, and **Route presets**: each keeps your notes and the routes
  chosen, copied as text to share, and added from one pasted.
- **Route**: each act's areas in the order you meet them, where you are and have been, and their levels.
- **Overlay**: a small see-through window over the game with the area, its short guide and direction, what the area
  gives, your note, and its map (folded away when you want), to glance at while you run; on Windows, only over the
  game if you ask (hidden while another program is in front of it). **Speak the guide** reads each area's short guide
  aloud as you go in, with the system's voice of your language.
- **Labyrinth** (Path of Exile): the day's layout of a difficulty from [poelab](https://www.poelab.com). **Open poelab's
  lab layout** shows poelab's page of the day's lab in a window of POBT's, as it is on poelab.com (its ads too): the
  page's compass file (the `.json` linked under the layout) is taken from the page itself, as you would download it, and
  the window closes. A compass file you downloaded can be opened or dropped on the card, or its JSON pasted. While you
  run it, the room you are in is drawn large, on the page and in the overlay (in place of the area's map): its doors
  where the compass puts them (north-east, west…), each with the room it leads to and what is in that room, the door on
  the shortest way to Izaro green and tagged, and "Next: the north-east door, to …" said over it. The rooms' own shapes
  are not drawn: no picture of them is free to use, so a room is a box with its doors on its sides. Under it, the whole
  layout: each room named in your language (Tencent's Chinese of that difficulty), keys, golden and silver doors,
  darkshrines, Argus and traps as icons, the trials and Izaro, the way to Izaro, where you are and have been. A layout
  of another difficulty than the one you run is said to be, with the right one a press away. The log names each room the
  game makes by its area's id, on every client and in every language; the game's name of it (data/labyrinth.json, from
  the game's files) is the compass's, and of the rooms of that name, it is the one beside the room you came from (the
  one gone back to by its seed). When it cannot tell, press the room you are in. A layout is kept until the day changes
  (midnight UTC). Please support poelab: keep its site open while you run the lab, with your ad blocker off.

Areas are known by their ids (`Generating level 12 area "1_1_7_1"`), the same in every client and language, so
Tencent's clients work as the others do; names show in your language (Tencent's in Simplified Chinese). This tab
only reads, on this computer: the log, and its pictures from a Path of Exile 2 client. It opens the client's files to
read only, waits a minute after the client last changed (an update), and never writes to the campaign's or any other
file of the game. It never touches the running game or its memory, and sends nothing anywhere. The areas come from [exile-leveling](https://github.com/HeartofPhos/exile-leveling) (Path of Exile) and the game's own files (Path of
Exile 2), Path of Exile's names in each language from [poedb](https://poedb.tw); the quests, rewards, bosses and ways between
areas from poedb and [poe2db](https://poe2db.tw) (`scripts/leveling-facts.mjs`).

## The build editor

Besides Path of Building's own pages, the build editor has these. Every number on them is Path of Building's, calculated
on the open build; POBT only places them.

- **Overview**: the build at a glance (class, level, main skill, Path of Building's headline numbers), what its data
  points out (an unused weapon set, an empty jewel socket, a resistance under its cap, points to spend, Path of
  Building's warnings), the gear, skills and keystones, and sharing: the build code, or Path of Building's Share to a
  site.
- **Tree**: Path of Building's **Show Node Power** (the heat map, its report of the nodes worth most, and **Compare:**
  with another tree of the build), and its timeless jewel tool (Path of Exile only): what a jewel, conqueror and seed
  do in a socket, and its weighted search of the seeds, each result with its trade search.
- **Skills**: **Optimise supports** tries every support that can link to a group's skill, added or in place of one,
  ranked by what it adds; **Minions** lists the spectres (Path of Exile 2's beasts for a companion) or a skill's
  minions by what each gives the build.
- **Config**: **Scenes** are Path of Building's config sets: switch, make, copy and delete them, start one from a
  preset (Training dummy, Mapping, Boss, Pinnacle boss, Uber pinnacle boss), copy one as JSON and import it, and
  **Compare scenes**, the build calculated in each.
- **Analysis**: the AI analysis of the build as it is now (see above).

Where a build is to be chosen, the build list has **Recent** (every build, the last written or opened first) and
**Folders** (as Path of Building's build list keeps them), and a search.

## MCP: your builds for AI agents

POBT serves your builds to an AI agent on your machine (Claude Code, Codex, Cursor, …) over the
[Model Context Protocol](https://modelcontextprotocol.io), at `http://127.0.0.1:49271/mcp` (Streamable HTTP, this
machine only), from the start. **MCP** on the title bar opens its guide: the address, each client's command or
configuration (Claude Code and Codex added in one press), a test with curl, and a switch to turn it off. For Claude
Code:

```sh
claude mcp add --transport http pobt http://127.0.0.1:49271/mcp
```

Other clients take the same address as an HTTP server; one that only starts stdio servers (Claude Desktop) can reach it
through `npx -y mcp-remote http://127.0.0.1:49271/mcp`. The agent works on the build open in the build editor, with
Path of Building's own calculations, and every change it makes shows there at once:

- **Read**: the build digested for analysis, POB's computed stats, the Calcs tab and its breakdowns, skills, items,
  the tree, the configuration and its scenes, the notes.
- **Change**: open, create and save builds; add socket groups and gems, equip items (tried first, with POB's
  comparison), allocate nodes and masteries, set the configuration and the notes.
- **Optimise**: Path of Building's node power, the support gem search and the config scenes compared.
- **Keep builds**: list, rename, copy, move and delete builds and folders; import an account's characters again into
  their builds, keeping each build's notes and configuration.

Prompts (`analyze_build`, `optimize_build`, `update_character_builds`) start these jobs; the open build is also a
resource (`pobt://build/digest`, `pobt://build/code`).

## POBT Pro

POBT Pro is an add-on to POBT for trading and for taking a build further apart: the trade sites' items tried on the
build through a browser extension, gear-up lists, alternatives and uniques for a slot, weighted market searches and
prices in your realm; damage multipliers, skill depth, affix values, a defence lab and an extended AI analysis; ladder
matches, gap diagnosis and several builds compared. It runs on the POBT you have, installed from **Pro** on the title bar
by signing in to a Pro account. Everything above stays free.

## Two interfaces: classic Lua and redrawn in NSH

POBT has had two interfaces.

**The classic interface (POBT 0.1–0.4).** POBT started as a translator for Path of Building's own window. Path of
Building is written in Lua and draws its interface through a small graphics runtime. POBT replaced that runtime with
its own program, ran the same Lua code, and translated every string on its way to the screen. The layout, controls and
fonts stayed Path of Building's.

<p align="center"><img src="website/public/screenshots/classic-zh.webp" alt="The classic interface: Path of Building's own Lua screens, translated" width="800"></p>

**The new interface (POBT 0.5 and later).** The build screens are now drawn entirely in
[Native Shell](https://nsh.dev): the passive tree, skills, items, calculations, configuration and notes, with real
text, inputs, menus and scrolling instead of a translated bitmap UI. Path of Building's Lua code still does every
calculation: it runs with no window behind the screens, so the numbers stay exact and follow each update of Path of
Building. The build list reads Path of Building's builds folder and saving writes the same file, so both see every
build.

The classic window is still there: check **Classic PoB** on the home, and the POB tab shows it.

## Performance

POBT can stand in for Path of Building's own program: it runs Path of Building's code with its own program in place
of `Path of Building.exe` and its graphics runtime. Measured on the same PC with the same build open on the passive
tree:

| | POBT 0.2.0 | Path of Building 2.68.1 |
| --- | ---: | ---: |
| Start to the build on screen | **2.70 s** | 3.38 s |
| Start to the build list | **1.51 s** | 1.87 s |
| CPU while idle | **8.0% of a core** | 46.4% of a core |
| Private memory | **893 MB** | 1,011 MB |
| Peak private memory while loading | **1,007 MB** | 1,507 MB |
| Working set | 725 MB | **517 MB** |
| Native files to run it | 50 MB (20 MB zipped) | **28 MB** (11 MB zipped) |

How it was measured:

- **Version**: the official POBT 0.2.0 release download.
- **Runs**: medians of 5 warm runs.
- **Machine**: i7-13700KF, 32 GB of memory, RTX 3060 Ti, Windows 11.
- **Windows**: both windows were 1600×1000 and in front.
- **POBT**: showing Chinese.
- **Startup**: ends when the screen shows Path of Building. For POBT it adds the time to its launcher and the time
  from **Start** to Path of Building on screen.
- **CPU and memory**: taken over 30 s once the build was open and loading had settled. CPU is the process's average
  over those 30 s.
- **Native files**: everything native each needs to run. For Path of Building: its exe, all its DLLs (graphics,
  C++ runtime, Lua and its modules) and `SimpleGraphic` with its fonts. For POBT: its program and the 5 Lua DLLs of
  Path of Building it loads. The Lua code and data both use, and POBT's translations, are not counted.
- **Working set**: POBT keeps the passive tree's images in memory where Path of Building keeps them in video memory
  (POBT uses half the video memory), and the translations take about 45 MB. Most of it is idle: trimmed, both take
  back about 70 MB.

## Download

**[Download POBT for Windows (.zip)](https://github.com/huacnlee/pobt/releases/latest/download/pobt-windows-x86_64.zip)**

1. Unpack the zip anywhere (right-click → Extract All).
2. Run `POBT.exe`. Windows may warn about a new program: choose **More info**, then **Run anyway**.
3. POBT finds Path of Building on its own; if it does not, choose its folder, or press **Install** to download it from its GitHub release.
4. Pick the game and the language, then **Start**.

Or install it with PowerShell, which adds Start menu and desktop shortcuts and updates POBT when run again:

```powershell
irm https://huacnlee.github.io/pobt/install.ps1 | iex
```

On macOS (Apple silicon) or Linux (x86_64, arm64), install or update it with:

```bash
curl -fsSL https://huacnlee.github.io/pobt/install.sh | bash
```

It verifies the checksum, puts `POBT.app` in Applications on macOS, and on Linux installs to `~/.local/share/pobt` with a `pobt` command and an app launcher entry.

## Requirements

- 64-bit Windows 10 or 11
- [Path of Building Community](https://pathofbuilding.community/) for Path of Exile 1, 2 or both

## Questions

**Path of Building updated — does POBT keep up?** Yes: POBT runs the Path of Building you have installed, so update
Path of Building as usual.

**A translation is wrong or missing.** Translations are CSV files in [`trs/`](trs); issues and pull requests are
welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Credits

- [Path of Building Community](https://github.com/PathOfBuildingCommunity/PathOfBuilding), the planner POBT runs.
- [PoeCharm2](https://github.com/Chuanhsing/PoeCharm2), whose contributors wrote the translations ([`trs/SOURCE.md`](trs/SOURCE.md)).
- [Native Shell](https://nsh.dev), the framework POBT is built with.
- [poenavi](https://github.com/buri34/poenavi) (MIT, by Buri), whose guide the Leveling tab shows, translated; [Exile
  UI](https://github.com/Lailloken/Exile-UI) (MIT, by Lailloken), its maps of the areas' layouts;
  [poelab](https://www.poelab.com), whose daily Labyrinth layouts it draws, from the compass file you load;
  [exile-leveling](https://github.com/HeartofPhos/exile-leveling) (MIT), its campaign's areas, quests and gems.
- [Awakened PoE Trade](https://github.com/SnosMe/awakened-poe-trade) (MIT, by SnosMe): parts of the price check.

Path of Exile is a trademark of Grinding Gear Games. POBT is not affiliated with Grinding Gear Games or the Path of
Building Community. POBT is licensed under the [Apache License 2.0](LICENSE).
