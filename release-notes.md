# Release notes

What changes for users in each version, newest first, written as we go: what is not released yet under "Unreleased";
a release renames that section to its version and date and starts a new one above it. The Chinese notes are
release-notes.zh-CN.md, with the same items; a GitHub release's notes are its version's section of both.

## Unreleased

- The home has a painting where the game is not installed too, as on macOS.

## 0.17.0 — 2027-01-01

- POBT has a new look, plain and dark, so that the game's own pictures stand out: the gear on the game's equipment panel, the
  skill gems, the items as the game draws them. The home opens on one of the game's paintings, with the build you used last
  to go on with; ‹ and › change the painting.
- The passive tree is drawn by the graphics card: dragging and zooming are smooth, and it stays sharp at every zoom. It
  keeps its middle as the window changes size.
- Passive tree: search with a count and a list of the matches, Enter for the next; right-click a passive for all that can be
  done with it; keep, name, copy and compare several trees.
- Items: the gear, the build's items and the details of the one chosen are on one page. Look through Path of Building's
  uniques and rare templates, ordered by what they do for your build; edit an item's modifiers, sockets and runes and see
  the change before you save it; drag items onto their slots; keep several item sets.
- Items (Path of Exile 2): what is in the sockets is drawn as it is, and each rune's own effect is listed under the item.
- Skills: a new page. Choose a gem and see what each would change in your build; drag gems and groups to order them.
- Party page: what other players' builds give yours (auras, curses, warcries, links), from their code or link.
- Configuration: your own modifiers, in groups you can name and switch off, each line marked if Path of Building reads it.
- Overview: resistances, the largest hit you survive of each damage type, the passives that make the build, and the numbers
  you choose to see.
- Keys for the build editor: save, undo, the open builds, the pages; Ctrl+/ lists them. POBT asks before it quits with
  unsaved builds.
- Builds open faster after the first time.
- Tencent: leagues show their English names when POBT is not in Chinese.
- Website: new pages for the features and the build guides, with pictures of the app. The wheel zooms a guide's passive tree.
- Fixed (macOS): a POBT downloaded in a browser was called damaged and did not open. macOS now asks about it as
  about any app that is not notarized: allow it in System Settings, Privacy & Security.
- Website: a Path of Exile 2 build guide is downloaded for the game's Build Planner chapter by chapter, by a larger button
  at the top of each chapter. The one file for the whole guide is gone: the game showed only the part for your level.
- Website, Permafrost Mercenary guide: from level 80 it now changes to an ignite build, Incendiary Shot with Oil Grenade, with
  its links, passive tree and gear. It takes the place of the Permafrost version for later maps.
- Website, Three-Trigger Deadeye guide: the last chapter now goes from level 93 to 98 with a finished Tornado Shot character, its
  links, passive tree and gear. It takes the place of the chapter for middle maps.
- Website: the build editor runs in the browser, for both games, with nothing to install. Builds are kept in the browser,
  unsaved changes too, a link can carry a whole build, and sixteen sample builds are there to try it with.
- Editor: drop a build's file on the window, an XML of Path of Building or a text file with a build code or link, to open it.
- Website: a build guide's passive tree moves and zooms without hitches.
- Editor: a build whose saved view of the passive tree shows none of its passives opens on the whole tree.
- Editor, the build's check: says when no skill is in use, and by how much Spirit is over in Path of Exile 2 (how much is
  reserved, of how much).

## 0.16.0 — 2026-12-26

- Fixed: one game's Path of Building could be replaced by the other game's. It happened when you switched games while
  Path of Building was loading, or imported a character of the other game with the build editor open. An update now
  only goes into the folder it was downloaded for, and one that belongs to the other game is thrown away. If a game's
  Path of Building already shows the other game's data, install it again; your builds are not touched by this.
- The classic Path of Building of one game and the build editor of the other no longer get in each other's way, and
  characters of either game import while both are open, without starting POBT again.
- Support gem optimiser: a support that waits for something the configuration has off (Bleed IV while "Is the enemy
  Bleeding?" is off) is no longer swapped out for adding +0%. It is kept unless you untick it, and shows what it adds
  now and with the condition met. Supports Path of Building does not calculate say "value unknown". AI agents using
  POBT's MCP server are told the same.
- Items (Path of Exile 2), Runes: see what other runes and soul cores would do in the sockets of your equipped items,
  one by one and together, each calculated on your whole build. Empty sockets come first; attributes, Spirit,
  resistances and rune limits are kept; lower tiers that give the same and runes that wait for a condition are pointed
  out. Apply with a click, undo in one step.
- Passive tree, Respec: choose up to 20 points and a goal (more damage, more effective HP, or free points with nothing
  lost), and POBT finds which passives to refund and what to take instead, in an order the game accepts, applied as one
  change. Passives whose condition is off in the configuration are kept and listed. In Path of Exile 2 the other weapon
  set is checked too.
- Leveling (Path of Exile 2): the 1.0 campaign for every client. Acts 5 and 6 now show on the Tencent realm too, and the
  old interludes are gone everywhere.
  Areas, levels, ways between them and names in each language are the game's own, and an area the story brings you back
  to shows as visited and as where you are. Runs, notes and shared routes that name an old area still open.
- Passive tree, Plan points: the plan keeps your attribute requirements, reservations, skill costs and resistances (Keep
  requirements, on by default) and says which one stopped it. Path of Exile 2's attribute passives are taken as the
  attribute you lack, or the one that helps most. Each step shows its effective HP, and the whole plan is calculated
  once more on the finished tree.
- Overview, review: says when the main skill deals no damage while another skill does, with a button to make that one the
  main skill; in Path of Exile 2, also when the DPS counts Barrage's repeats in every use, and what it is without them.
- Price check: an item is searched as it opens, by instant buyout listings; Quick and Exact search it again in one press.
  Settings › Price check turns searching as it opens off.
- Price check: better first filters. A rare or magic item is searched by its type instead of its one base; a white base
  by its base, rarity and item level; a unique by what its mods can roll, its poorly rolled mods left out; an item that
  is not corrupted no longer mixes with corrupted ones. The free prefixes and suffixes can be searched too.
- Price check (Path of Exile 2): desecrated mods and runes are recognised; so are mod tiers in the Traditional Chinese
  client.
- Price check: the hotkey is held only while the game is in front, so it works as usual in your other programs.
- On Windows, POBT starts as administrator, so that the price check's hotkey works in Tencent's client. Windows asks
  each time; if you say no, everything but that hotkey works.
- Prices show the picture of their currency instead of c, div or ex.
- Market: prices by category at the left, a choice of the currency they are said in, a star on each row, and your
  watched items as a category of their own.
- Market: Stash shows every special stash tab of both games as the game draws it, with what one of each item is worth
  and each tab's dearest items.
- Market: Sales lists what you sold on the trade site by day, with the income in the currency you choose, and exports it
  as CSV.
- Leveling, My character: as you play, POBT looks at your character and says in a line what to improve, the most urgent
  first, with a button that takes you there: resistances now and after the act, a boss hit you would not survive, damage
  behind yourself an act ago, old gems, weapon and flasks, unspent passives, rewards left
  behind. Details has the rest, the reasons and the numbers. The overlay says it too, once a stage, never at an act's
  last boss; what is solved goes away by itself, with nothing to press.
- Leveling, My character: sign in to the character's account in POBT once, and it is read as you play (at a new act, a
  level, on leaving town; at most every 3 minutes, every 10 with a WeGame link). Before the first time, the page or the
  overlay says what will be read and lets you turn it off; the overlay never shows your account's name. A build code can be
  pasted instead. Advice from a character that is no longer up to date is withdrawn. Your open build is never changed.
- Leveling: with the overlay open and GitHub out of reach, the area maps no longer ask again without end.
- Website: build guides, in English and Chinese. Ten illustrated guides from the first area to maps, each after one
  author's own build and linked to it: the gems of each stage as linked sockets, the passive tree, the gear, which keys
  to press and what to have before going on. Rest on a name for what it is and does, press it to copy it, and search it
  on the trade site of your realm. Three-Trigger Deadeye, Holy Flame Totem Hierophant, Boneshatter Juggernaut, Poison
  Raging Spirits Necromancer and Cyclone Shockwave Slayer (Path of Exile); Ice Shot Deadeye, Permafrost Mercenary,
  Frost Wall Sorceress, Concussive Trap Shadow and Cyclone Duelist (Path of Exile 2).
- Tencent, Path of Exile 2: a trade search takes the mods of version 1.0, such as levels of trap skills, and their
  Chinese is Tencent's.
- Website: a Path of Exile 2 build guide can be downloaded for the game's own Build Planner, its passives, gems and gear
  by level, whole or a chapter alone. A stage whose author names no level is a file of its own.
- Leveling (Path of Exile 2): the guide is updated to 1.0. Acts 1 to 4 have the new routes, and Acts 5 and 6 have full
  steps, layouts and tips. Quest items, bosses, areas and rewards have the names your client
  shows, in every language.
- Leveling: a new page that looks like the game and answers at a glance: where you are, what to do here, where to go
  next. Your area's boss, a level that does not fit and a permanent reward you missed show only when they matter. It all
  follows the game's log: there is nothing to tick.
- Leveling: a map of each act, over the act's own land: the way through it as the story goes, in rows that fit the
  window, with where you are, what is next, and what is behind you dimmed. An optional area with a permanent reward
  comes before the story goes on. Rest on an area for its level, bosses, quests
  and rewards; press it for its page. Bosses, areas and rewards have their pictures; with a Path of Exile 2 client on the
  computer these are the game's own (its files are only read).
- Leveling: an item or gem named in the guide has its picture, and a card that copies its name with one press.
- Leveling: an area's layout pictures are cut to the map itself, the way in marked, with the usual marks explained
  beside them.
- Leveling: write your own notes on areas, keep them in route presets to share or import, and choose which rewards to
  show.
- Leveling: the overlay shows the next area, the permanent rewards here or missed, and your note, and on Windows can show
  only over the game.
- Filters: choose where your item filter comes from. NeverSink now comes in its styles too (15 for Path of Exile, 8 for
  Path of Exile 2). poe2filter.com and poe1filter.com open from the page with the steps to follow, and any `.filter`
  file you have can be imported; an imported filter does not update itself. Installed filters can be removed.
- POBT Pro: Craft. Choose an item, paste it or take it from your build, tick the modifiers you want, and see the
  cheapest way to make it, with its average cost, its odds and each step, and other ways beside it.
- POBT Pro: Reforge shows, for any item you wear, which modifier to replace first and what each one is worth in damage,
  survival and resistances; press Craft to see how to replace it.
- POBT Pro: Stash counts your own items (only what you have shows; turn that off to see the rest, dark), what each
  tab and all of it is worth, and what changed between two readings. A tab once read is kept, so later readings take
  much less time, and one the site makes wait goes on by itself.
- Once signed in to Tencent, the realm menu and the sign-in window say so, with the account's name.
- Calls to the game sites are tried again by themselves when the connection breaks, and a failure says so plainly.
- POBT Pro, Rare designer: for a character still levelling, says whether to buy now or wait a few levels for a better
  tier to become wearable.
- POBT Pro, Price check: with a build of the same game open in the editor, the window shows how much the item would
  change its DPS and effective HP if equipped, and in which slot (English, Tencent's Chinese, and Path of Exile's
  Traditional Chinese).
- POBT Pro, Price check: an estimate with its likely range and how far to trust it, Broader and Crafting base searches,
  and a listing's mods on hover.
- Path of Exile 2's passive tree takes about 900 MB less memory and opens two to three times as fast; on a PC with 4 GB,
  opening a build no longer runs out of memory. The first time you open the tree after this update, its pictures are
  prepared again.
- Your characters are part of the build editor. The build list has My characters: press one to open it as a build, and
  press again later to update that build from the game, its configuration kept. A build made from a character has Update
  character in its header, and Import offers your characters beside a code or a link. The Import characters tab is gone;
  the home's entry leads to the list.
- Importing from Tencent: Path of Exile's characters need only your Tencent sign-in. For Path of Exile 2, a WeGame share
  link on the clipboard is filled in for you, and is needed once for each character.
- Sign in to Tencent in POBT, with no POESESSID to copy: press Sign in to Tencent as you add characters (or in the realm
  menu), then sign in by QQ or WeChat on Tencent's own page in the window that opens. It closes by itself
  once you are in. POBT reads only that site's sign-in, keeps it on your computer and sends it to that site alone.
  Entering the POESESSID by hand still works, and is the way on macOS and Linux.
- Campaign overlay: it moves by any point of it, the maps to choose among, the notes and the buttons included, which held it
  in place before. A click still chooses the map.
- Undo and redo put the whole build back as it was: jewels in the tree's sockets, the skills your items grant, the main
  skill, cluster jewel passives and a bloodline ascendancy. The first undo after opening a build no longer empties the
  tree's jewel sockets.
- Saving, copying or undoing a Path of Exile 2 build no longer raises the values of runes on items with "increased
  effect of Socketed Augment Items" a little more each time.
- The minion you chose for a skill is no longer replaced while Path of Building ranks gems for it, and skills granted by
  an unnamed rare item keep their settings when the build is saved.
- Respec, Runes, support gems that wait for a condition and Configuration sets all read a build's damage the same way:
  Full DPS when it has one, a minion's when the character deals none, and with bleeding, ignite and poison for skills
  shown by their average hit.
- Numbers shown after a change are the finished calculation, also when the change takes Path of Building two passes (a
  level that goes up with the points spent).
- With less motion asked for in the system's settings (Windows: Animation effects off), the moving backdrop of the home
  and the build list stays still.

## 0.15.10 — 2026-12-25

- Item filters load in the game version you have installed: NeverSink's newest filter names items that Tencent's client
  does not have yet, and the game then refused the whole filter ("BaseType ... no exact match"). POBT now leaves out the
  names your installed games lack; they come back once the game is updated. Press Update all on the Filters page, then
  reload the filter in the game.
- Import from WeGame (Path of Exile 2): items on many bases, such as the Adorned Coat (华丽外套), and uniques such as
  The Flame of Hope (希望之火) no longer go missing, and a Runeforged base is no longer taken for its plain one. A base
  new in the game also needs a Path of Building 2 that knows it (0.28.1 for the Adorned Coat).
- Path of Building updates itself: an update it has downloaded goes in when POBT starts, instead of waiting for a button.
  One downloaded while POBT runs shows across the top of the build editor, with its version, to apply at once or later.
- App menu › Update Path of Building: checks, downloads and puts in the updates of both games' Path of Building at once.
- Updating Path of Building keeps the builds you have open, with their unsaved changes.
- Import from WeGame (Path of Exile 2): an amulet's anointment (配置 …) is no longer lost.
- Characters of one game import while the build editor has the other game's builds open: no more "restart POBT to
  export".
- Price check (Path of Exile 2, Tencent): 194 mods the game words otherwise than the trade site, such as poison
  duration, are recognised.
- Importing a character says in a toast which items were left out because your Path of Building does not know them yet.
- POBT Pro, Alternatives, Gems: see more supports than the first few; rank them by damage, damage and effective HP
  together, effective HP or price; each shows its picture, its effective HP and what else it changes, with the full gem
  tooltip on hover.

## 0.15.9 — 2026-12-23

### Command palette
- Press Ctrl+Shift+P or Ctrl+K (Cmd on macOS) anywhere for one search over everything: the main tabs, the game, the
  language, new, open and save, the build editor's pages, your saved builds (the most recent first), and in a build
  open its passives (by their name in your language or in English), items, skill groups, configuration options and
  calculations. Up and Down choose, Enter goes there (the tree centred on the passive, the item's slot chosen, the
  option or the calculation found), Esc closes.
- In the build editor, Ctrl+Shift+T shows it in English and back, as it does in the classic Path of Building.

### Build editor
- PoE2's passive tree zooms in as far as Path of Building 2's does (zoom level 20, PoE1's stays at 12), so its
  small nodes can be seen up close.
- Plan points on the Tree page: give a number of points and a stat, and POBT proposes the passives to take, one step
  at a time, each weighed by Path of Building with the steps before it taken: the passive, the nodes on the way, the
  points, the gain and the total. The plan shows on the tree; Apply allocates it, or the steps up to the one chosen, as
  one change. Path of Exile and Path of Exile 2.
- The support gem optimiser has a Whole link mode: it searches every support of the group together (each slot tried
  with every support while the others hold the best found so far, over two passes) and shows each slot before and
  after with what it gains, the value, EHP and costs, and the best few links to choose from; applying one changes the
  gems in a single undoable step. Supports can be kept, a minimum gain and a cost limit set; a change is kept only if
  attributes, reservations and costs stay payable and Path of Building's rules allow it (no awakened gem with its plain
  one, Path of Exile 2's lineage limit and gem families). The build is left as it was until a link is applied.
- Items has a Stash search: choose a base and the mods you want on it (and, if you like, the least value of each), and
  POBT writes the shortest regex for the game's stash and vendor search that finds every tier of those mods and none of
  the base's other mods, in the words of the game client you play (English, Tencent's Simplified Chinese, Traditional
  Chinese, Korean), with its length against the game's 250 characters and a Copy button. All of the mods, or any of
  them; a mod that cannot be told from another says which.
- The editor's Trade tab is named Gear.
- Undo and redo in the build editor (the arrows in its header, Ctrl+Z, Ctrl+Shift+Z or Ctrl+Y): every change to the
  build (passives, items, gems, configuration, trying on) is a step, up to the last 100; opening a build starts afresh.
- The Skills page lists the main skill first.
- Path of Exile 2 in Simplified Chinese: magic items' names (a flask's "of the Sylvan", a charm's "of the
  Plentiful"), runes, soul cores and the newest uniques and bases are in Tencent's words, read from its client and its
  trade site; names the site lists no more keep their words.
- The Calcs page gives offence and defence as many columns as keep the tallest one shortest, rather than a fixed
  split that left columns half empty; its scrollbar is at the page's edge.
- On the Items page an empty slot shows a faint drawing of what goes there (a helmet, a ring, a flask…).
- The app menu has Check for updates and Quit, and the AI translation check (it was in the build editor's tools).
- The scrollbar of the MCP dialog is at the dialog's edge.
- The release notes dialog is larger: the versions are listed at the left, the one chosen beside them in larger text.
- Primary buttons (Save, Close and the like) are gold trim rather than red, so they no longer outshine the page.
- The Overview has a build review: what is wrong with the build, worst first (high, medium, low), each with what to do
  and a button to the page it is done on: resistances under their cap, passive and ascendancy points against the
  level, a main skill with few supports or disabled, supports that do nothing, gems and items the level cannot use,
  costs the build cannot pay and Path of Building's other warnings, empty gear, flask and charm slots, boots without
  movement speed, no pantheon, a small life and energy shield pool, and keystones working against the build (Chaos
  Inoculation with energy shield bypass or Righteous Fire, Hollow Palm Technique with a weapon, Ghost Dance). A finding
  can be ignored for that build, and shown again. AI agents read it too, in the MCP overview.
- The builds chosen in Compare with are kept in Recent, first, marked “Compared”, so the one compared yesterday is at
  hand again.
- Choosing a build (Compare with, and every other build picker) shows Folders as a tree: a folder opens and closes in
  place, shows how many builds it holds, and the ones opened are remembered; a search opens every folder with a match.
- A rare whose name is only a placeholder ("Item", as some tools write one, or "New Item") is called by its base, as
  Cobalt Jewel, rather than "Item · Cobalt Jewel".
- On a narrow window the header's parts narrow (the loadout and Compare with choices down to a minimum) rather than
  drawing over each other.
- Dialogs and menus are darker, closer to the page they open over.
- Path of Exile: the tree's node power and the support gem ranking calculate faster (about 1.4 to 1.7 times on a build
  with skills counted in Full DPS), with the same numbers.
- The tree's node power calculates on several cores: up to four more Paths of Building with no window (half the
  cores, a few hundred MB each) start with the first node power shown and stop after two minutes unused; the heat map
  and the report are the same, about 2 to 4 times sooner. `POBT_POOL=0` calculates on one core as before,
  `POBT_POOL=<n>` on n more.
- Path of Exile: node power no longer gives a passive another one's score when the two have the same stats but count
  differently: one inside a radius jewel's radius and one outside, a tattoo and an ordinary passive, a notable and a
  small passive.
- A build Path of Building cannot open (one of a tree version it does not have) no longer stops every build opened
  after it from opening until POBT is restarted.
- A Path of Building that fails to start (its main script cannot load) now shows as failed, with its reason, rather
  than as ready with nothing working.

### POBT Pro
- Rare designer (Gear): for a gear slot, Path of Building designs the best rare you can craft on its base (or another
  base, at an item level) from the mods that base can roll, shows what it adds against your current item, and turns it
  into a weighted market search on your realm. Path of Exile and Path of Exile 2; your build is not changed.
- Gear up follows the build chosen in Compare with at the top right, like every other page, and no longer has its own
  choice of a reference or its recent ones.
- Gear up ranks the reference's gear by what each piece gives your damage, with its survival and its price; their
  jewels are weighed the same way (in your socket, or on their tree when you have not taken that socket). A row's
  Details opens a dialog: the item, its gains, its search and cheaper alternatives. Items show their pictures; their
  mods are in the card on hover. The gear, the jewels and the gems are tabs, one at a time, centred on a wide window.
  Their tree is no longer listed.
- Gear up keeps the last list of each reference: it shows at once as the page opens, and is made again in the
  background when your build has changed.
- The market search of an item (its weighted search, the uniques for its slot) no longer flickers while the page
  behind it updates, and its list shows every name and column; its dialog is as tall as what it shows. In Gear up's
  details it opens in place, under the cheaper alternatives, rather than in a second dialog.
- Gear up's details are compact (the item, its gains, price and search in one row), the cheaper uniques and the cheaper
  rare's market search in two tabs.
- Unique picks: the slots take two lines each, with the best gain beside each slot; the table has bigger pictures, no
  value per divine, and fits the page; every slot's best says how many slots are tried so far.
- The editor's header no longer repeats the market's realm: the title bar's realm is the one used.
- Gear up lists under an item what it holds to buy, in the table's columns: the jewels in its sockets (with their
  picture and card) and, in Path of Exile 2, its runes, soul cores and talismans with their price, how many and their
  search; one you already have there says so. The total counts each of them.
- The trade link is no longer on the home page; it is in the Tools menu and the editor's Gear group.
- Gear (the Trade group) is now four tabs: Gear up, Gear, Skills and, last, the trade link. Gear joins Unique picks and
  Alternatives in one page: every slot, the jewel sockets with them, shows its item's picture in the slot list; a
  slot's uniques show what each does to your DPS and your EHP apart, the share of your item's gain it keeps and what it
  saves on its price, and the slot's rares' weighted market search under them. Skills weighs every skill group, each
  on its own as it is chosen from the list (the main one marked), and finds the supports that can take each support's
  place at once, without a press. The main skill is listed first.
- A price no longer has an icon beside it: its tooltip (where it came from, how many listings, how old) is on the price.
- Gear up, Gear and the cheaper alternatives name the metric their gain is in (DPS, EHP); a gem's alternatives have
  column heads (how, to, the skill's DPS, change, price, difference) and say “saves” or “costs more” in words.
- The gap diagnosis's own build choice starts on the build chosen in Compare with at the top right, and follows it.
- Your build is blue and the one compared with red, everywhere a comparison is shown: the gap diagnosis, the overlay on
  the tree, calcs and configuration pages, the one-click upgrade and several builds compared. Their column heads say
  “Yours” and “Theirs” rather than build names that did not fit; bars beside a block no longer have round corners.
- The one-click upgrade's steps are a table, a row each (the item's picture and name, DPS, EHP, max hit, cost, Details
  and Try it on); the rest of a step is in its Details dialog. Its overview shows each value in its marker's colour.
- Several builds compared: the best of each row is green; a part of another build has two small buttons (weigh it on
  your build, try it on) rather than two labelled ones under it.
- The gap diagnosis, the one-click upgrade, Gear up and Gear are at most 1600 wide, centred on a wide window; a gear
  slot's “Take it” button sits under the slot's name. Tables keep their column heads at the top as they scroll.

## 0.15.8 — 2026-12-22

### Market
- An item pressed in the market (prices, heat map, movers, anomalies) shows its detail at the right, beside the list:
  drag its edge to resize it, close it from its header, press another item to open it again.
- The market's tabs switch at once, without sliding, each kept as it was left.
- The status bar says "Prices for reference only" at its right; the whole note shows on hover.
- The heat map fills the window's height, and its View chart can be pressed: the item last pointed at stays above it.
- Path of Exile 2's runes, soul cores, essences, omens, gems and the rest of its exchange show their pictures again
  (poe.ninja now serves them from its own host).
- Tencent's market shows the pictures of its own currency (the Mirror of Kalandra, Hinekora's Lock…), taken from the
  official realm's poe.ninja.
- Fixed: right after the start, the market page could show another market's old prices (Tencent's showing the
  official realm's of weeks before).
- An item picture that could not be downloaded (offline) is downloaded and kept the next time it shows, rather than
  read from the network every time.
- Path of Exile 2's categories are named in the interface's language (Unique armour, Soul core…) rather than as
  poe.ninja's ids (UniqueArmours).
- In simplified Chinese, the game's item and gem pictures download from Tencent's CDN (the official one's when it
  fails); in other languages from the official CDN.
- A market kept from before is made again at its next update, so its pictures fill in even when poe.ninja's prices
  have not changed.

### Title bar
- The game, realm and league sit together in one group, the league shown by its name alone; the language is a
  globe, and a menu open is lit.
- A new app menu at the bar's end: share POBT on Twitter, MCP, and POBT's website. The POBT logo no longer opens the
  website, so dragging the window by it cannot open it by mistake.
- On a narrow window, Pro shows as its icon alone, so the bar's choices fit. Pro is in red.
- The tabs are Home, POB, Market and Import character, in the bar's own face; the price patch, filters, leveling, the
  Atlas tree and Pro's tools are in a Tools menu, which shows the one open.
- Tencent's leagues are named in the interface's language (S31 League, Standard (Hardcore)…), and Tencent's POESESSID
  is in the realm menu only with Tencent chosen.
- The price patch follows the title bar's game and realm: it shows that client's folder (its tabs only when several
  folders are of it), not every folder added.
- The note on where prices come from moved from the foot of each market page and the price patch into the status bar.
- The home's choices (classic Path of Building, the GitHub mirror, the proxy and what it amounts to) are in the status
  bar under it; the FPS switch is in the app menu; the title has more room under the title bar.
- A status bar at the window's foot: the market's league, how old its prices are and Refresh (moved from the title
  bar), and the update and version on every screen.

- The app menu has the release notes: each version's changes, in the app.

### Filters
- The Chinese drop sounds are offered in a Chinese interface only; in another language the filters keep NeverSink's
  own sounds, updates included. The list of filters no longer marks filter 2.

### Build editor
- Pointing at a stat in the sidebar or the Calcs page shows its breakdown in the game's tooltip look, as the passive
  tree's: the stat's name on the header band. A pinned stat stays lit in the sidebar, and the line pointed at is always lit.
- Tables in a breakdown line up: numbers right-aligned under their headers, names sharing the rest of the width.
- The breakdowns' words are translated in Chinese (Maximum hit taken, effective health, ailments, leech and the rest of
  Path of Building's newer text).
- Transfigured gems (Frostblink of Wintry Blast and the like) show their picture on the Skills page.
- The overview's gear and skills show their pictures; a skill shows its gem's card when pointed at.
- The passive tree's and the atlas's zoom buttons are one slim bar of icons; dragging the map shows a closed hand.
- A stat's breakdown reads more cleanly: a result's words ("casts per second", "Energy Shield (0 remaining)") sit
  beside its number rather than wrapped in the numbers' column, the parts are ruled apart rather than boxed, and each
  source's value lines up with its group's count.
- The build name's menu searches: type to filter the recent builds or the folders and open one, or switch to a build
  already open. It is the same picker as Compare's.
- A passive's card shows where it is on the tree, on a small map.

### POBT Pro
- Damage multipliers is made again around what to do next: what the DPS is made of (the hit, culling, each
  ailment) in a ring; where another 10% goes furthest (more, increased, speed, crit, penetration, the enemy's damage
  taken), Path of Building calculating each, with what it says ("increased damage is already diluted"); the formula
  of each part, each term pointed at for its biggest sources and pressed for all of them in a side panel, each in its
  item's, passive's or gem's card; and the items, passives, gems and buffs the damage rests on, with their share.
  The 0–200% strength sliders are gone.
- The multipliers' numbers are right where they read wrong: a range's minimum and maximum are one source, the game's
  own base values are no longer listed as sources, every source is weighed (not only the first 60), and the enemy's
  term is your curses, exposure, penetration and damage taken.
- Affixes: item rarity, beside DPS, EHP, life and energy shield.
- Path of Exile 2 has a demo build, and a stronger one the Gap page compares it with in one press.
- Damage multipliers' formula is Path of Building's own steps (its Calcs tab's): base damage, increased, more,
  conversion and extra, hit multipliers (double and triple damage, lucky hits), crits, the enemy and the rate, each the
  next step over the one before, so they multiply exactly to the skill's DPS; "Other" is left with only what it names
  (the skill's DPS multiplier, chance to hit). Crits count what applies to crits alone.
- Skill depth is made again as Path of Building's steps: each damage type from its base through conversion, increased,
  more and the enemy to its hit, then crits, rate and DPS, each step opened for its sources and POB's own lines. The
  try panel's lines show beside each step, before and after.
- A try panel on the right of the whole analysis, for damage and defence, kept across its pages; the DPS sits above
  every page, and every page follows the sidebar's main skill (none picks its own, Affixes included).
- Path of Exile 2: base damage lists the weapon, rings and gloves again (their added damage was missing).
- Minion builds: tried lines reach the minion; the defence try is always your own.
- The analysis' panels fold away from their title, to leave room for what is below them.

## 0.15.7 — 2026-12-20

### Market
- Path of Exile 2's market counts in Exalted Orbs throughout: the heat map, alerts, ledger and charts show that unit
  in place of chaos, and the Exalted Orb itself no longer has a cost to sell taken off.
- The price of a Divine Orb is found when a page counts in exalted or chaos, or leaves the divine out.
- Trying again after an update that failed halfway takes in the prices it had fetched.

### Build editor
- A copy of a configuration can have a character level of its own (1–100): switching configurations switches the level,
  and the comparison counts each at its own.

### Price check
- Copying the same item again checks it again.
- The item shows at once, while the leagues load; an older check no longer takes the place of a newer one, and the
  window of an earlier check no longer closes the next.
- The league in the title bar can follow the character you play on an account of the Characters page (Path of Exile's
  official and Tencent's, Path of Exile 2's official). A league the trade site has no market for is said, never
  replaced by another.

### Title bar
- In a narrow window the market's state keeps its place and nothing overlaps: the league shows by its name alone, and
  the tabs scroll.

## 0.15.6 — 2026-12-19

### Passive tree (PoE2)
- Socketed jewels show on the tree again on the 1.0 tree: regular and unique jewels in their own art.
- Jewel radius rings at PoE2's distance; From Nothing's rings at its keystones.
- Connections that curve (an orbit between nodes of different groups) are drawn as the game draws them, so the
  weapon-set paths follow the tree's own lines.
- Weapon-set passives: a translucent halo and ring in the set's colour, and a translucent path.
- "Allocate to: Main tree / I / II" switches as soon as it is pressed.
- The build's ascendancy is shown inside the class portrait at the tree's centre, as in the game.

### Items and gems
- Item tooltips in the game's look: the rarity's header art with the name on it, the item's lines under it.
- Hovering an item shows, beside its card, what it changes for the build: each stat's change in percent and in
  value, better in green, worse in red. The Items page shows the same for the chosen item, with more room for it.
- Gem tooltips in the game's look, with lines no longer broken twice or pushed off centre.
- Passives and items have a hover card wherever they are listed (overview, node power, breakdown sources).
- Skills: the supports of a skill granted by an item or a passive can be changed and added to, as in Path of Building.

### Calculations
- Every stat in the sidebar shows how it is made when pointed at (its calculation and every item, passive and other
  source summed into it); a press keeps it open.
- Calcs page: a navigator of its sections (damage, resources, defence), sections kept to a width that reads at a
  glance, taller striped rows; a pressed value opens its breakdown in a panel at the side, as steps and then its
  modifiers grouped by where they come from.

### Loadouts
- The editor's header has the build's loadouts (Path of Building's), for a character's stages: campaign,
  early maps, endgame… Each has its own passive tree, skills, items and configuration. Switch between them, add one
  (empty or a copy of the one in use), rename or delete them.
- Import into the open build (beside its loadouts): a build code, a link or a WeGame share link (Tencent's Path of
  Exile 2), as a new loadout or as an update of the one in use. The configuration in use stays unless you choose to
  take the imported one.

### Sharing and the in-game build planner (PoE2)
- Sharing and the build planner moved to the header's tools (with the translation check and Save as), each in a dialog.
- Build planner: keep the game's build planner up to date. With it on, the build is written to Path of Exile 2's
  BuildPlanner folder after every change (no dialog), so the game shows the new passives, jewels, skills and items.
  The dialog shows the file and opens its folder.
- A build with gems this Path of Building no longer knows is no longer an error: the dialog names those gems, to
  replace on the Skills page.

### Cards
- An item's, a gem's or a passive's card has a thicker frame in its title's colour, as in the game; a long card
  scrolls inside its frame instead of being cut off.
- The passive tree's tooltip is drawn as the game's card.
- In a breakdown, an item, passive or gem among the sources shows its full card when pointed at.

### Price check
- An item copied from the official client in Traditional Chinese is priced on the official trade site (the realm in
  the title bar): it stays in Traditional Chinese in the price check, and is searched by its English name, base and
  mods (#61).
- The league beside the realm in the title bar: the current league, or lock Standard, hardcore or another league and
  the price check and trade searches use it, kept across restarts. The price window shows the realm, the league and
  whether it is locked; a locked league that has ended is said rather than swapped for the current one (#65).

### Fixes
- Back on the home, pressing Start (or anything else there) no longer reaches the POB tab hidden under it: no more
  passives allocated, item slots opened or class changes asked for by mistake (#62).
- Windows: the title bar's MCP and Pro no longer run under the minimize, maximize and close buttons in a narrow
  window: the market's state is cut short first (whole on hover), and the tabs scroll sideways when they don't fit
  (#64).

### POBT Pro
- Compare: the two builds read as a diff, yours in blue and theirs in amber: stats with the difference in value and
  percent, the passives only one tree has, and each gear slot's mods marked the same, changed or only theirs.
