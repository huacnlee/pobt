# Release notes

What changes for users in each version, newest first, written as we go: what is not released yet under "Unreleased";
a release renames that section to its version and date and starts a new one above it. The Chinese notes are
release-notes.zh-CN.md, with the same items; a GitHub release's notes are its version's section of both.

## Unreleased

### Market
- Path of Exile 2's runes, soul cores, essences, omens, gems and the rest of its exchange show their pictures again
  (poe.ninja now serves them from its own host).

### Title bar
- The game, realm and league sit together in one framed group, the league shown by its name alone; the language is a
  globe, and a menu open is lit.
- A new app menu at the bar's end: share POBT on Twitter, MCP, and POBT's website. The POBT logo no longer opens the
  website, so dragging the window by it cannot open it by mistake.
- On a narrow window, Pro shows as its icon alone, so the bar's choices fit.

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
