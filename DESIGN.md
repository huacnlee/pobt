# POBT design

POBT is a desktop interface of its own over the official Path of Building, which runs with no window
(ext/pobt-native/src/host/service.rs) and does every calculation: POBT shows POB's own numbers and text, never computes or
formats a game number. One look for every screen: one near-black ground, thin low lines, plain dark and compact controls,
so that what is the game's own (a painting, a class's illustration, the gear on the game's equipment panel, the gems, the
items and their tooltips) is what has colour and ornament. No ornament on panels: no gold frames, cut corners or lines down
the left of a chosen row (the whole row lights). The game's pictures are read from the player's own client as POBT runs and
drawn shapes stand in without one; none is shipped but the stash's (`assets/stash/`) and the home's one painting for where
there is no client, as on macOS (`assets/ui/home.webp`). The **market** (src/market/, a main tab) is POBT's own too: the
market of each game and realm (poe.ninja's, Tencent's from poecurrency.top) and the trades worth making in it, drawn
with the same controls as the build editor, under the same title bar.

**The title bar** is every screen's: POBT, then the main tabs (Home, POB, Market,
Price patch, Leveling, Atlas tree, POBT Pro's tools), the one shown lit with a rule under it; then the choices of the whole
app as dropdowns (the game, the market's realm and league, the language) and Pro. A tab shown once stays made, hidden while
another shows, so switching keeps where each was; nothing has a way back but the build editor's to its builds. The home lies
over one of the game's paintings, with the build used last to go on with.

## Targets

Desktop only (macOS, Windows, Linux), pointer and keyboard, window ≥ 960×640. Compact controls (28–32pt), dense
lists. Appearance is dark (`nsh.json`), the theme defines both.

## Tokens

Colours live in `theme.json` (shadcn `cssVars`), never in screens:

- Surfaces: `background`, `card`, `popover`, `sidebar`, `muted`, `accent`; lines `border`, `input`; focus `ring`.
- Text: `foreground`, `muted-foreground`, `primary` (near-white: what is chosen, the main action); `gold` (the
  brand, an ascendancy, keystones, Pro).
- Meaning: `warning`, `positive`, `negative`, `destructive`.
- Game roles: `gem-str|dex|int|white` (gem colours), `rarity-normal|magic|rare|unique`.
- Elements: `element-fire` red, `element-cold` a whitish ice, `element-lightning` blue, `element-chaos` violet.
- Fonts: `font-sans` (UI), `font-display` (Alegreya, with Noto Serif SC for Chinese: the home, page titles and names alone),
  `font-mono` (numbers, codes).
- Radius: `--radius` 6pt; rounded-full for pills and switches.
- The launcher's trim: `trim`, `trim-hi` (aged gold lines), `gold` and `jewel` (the rule's red jewel), for `src/ui/art.tsx`;
  `banner`, `banner-hi`, `banner-foreground`: the primary button's red banner; `chrome`: the solid title bar.
- The market: `up` / `down` (rises in red, falls in green, as Chinese markets show them; never colour alone: a sign
  and a trend icon go with them), `heat-up` / `heat-flat` / `heat-down` (the heat map), `chart-1…5` (series).
- The game's tooltip: `game-tip` (its near-black), `game-tip-edge` (its dark gold edge), for `GameTip`.
- Radius: `radius-sm` 4pt for small parts (options, check boxes), `radius` and `radius-lg` 6pt.

**Data colours.** Path of Building colours its own text (`^xRRGGBB`, stat label colours, damage types). Those are game
data and are drawn as given (ColoredText, the sidebar), POB's white shown as `foreground`.

## Components

`src/ui/` wraps `nsh/base`, and every screen but the launcher uses only it (a missing look becomes a variant there).
Its details are the market's (they came from it, refined from the build editor's first controls): a button shows a
spinner while busy, an icon button says what it does in a hint, an empty state carries the icon of what is missing,
a dialog has a line under its title, fields share one frame.

| Component | Look |
| --- | --- |
| `Button` | 26pt, `sm` with `text-xs`. `primary`: lit, for the screen's action; `default` / `outline`: bordered `secondary`; `ghost`; `destructive`. An `icon` (and `trailingIcon`); `busy` turns a Spinner in its place; `selected` keeps a toggle lit; `tooltip` for one with only an icon |
| `ButtonGroup` | A few actions of one kind as icon buttons in one 28pt frame (`secondary`, a rule between them), each named by its hint; a toolbar for the keyboard (Tab enters, arrows move) |
| `IconButton`, `Hint`, `TooltipBubble` | 28pt (`sm` 24pt) square ghost with a 14pt icon, its label its hint; hints are a popover box after 500 ms, POPUP |
| `Tabs`, `Segmented` | Tabs: 36pt, each tab 4pt under the top (its hover wash never meets the bar above), a rule under them, a 2pt `primary` underline sliding to the chosen one. Segmented: 28pt, a `muted` groove, the chosen pill `background` with a border, sliding. An item's `icon` (12pt, gold) goes before its name: a crown marks a POBT Pro page the account does not open |
| `Card`, `Section`, `Separator`, `Badge` | Card: rounded, bordered `card`; with a `title`, a 36pt title row a shade lighter (`muted`) with a rule: the title left; `count`, the fold's chevron and `actions` right; no ornament. `bodyClass` pads it (`p-3`). Section: a small muted group label over its content. Badge: a 20pt pill, its tone at 15% fill and 40% edge (`neutral`, `primary`, `warning`, `destructive`, `up`, `down`), with an optional icon |
| `Row` | `min-h-8`, `rounded-sm`, hover `accent/60`, pressed `accent`, selected a `primary` tint (10%); `choose` chooses as the pointer goes down (a list's selection) |
| `Input`, `TextArea`, `NumberField`, `Field`, `FieldRow` | 28pt, `border-input` on `background`, the border `ring` while focused; an input may start with an icon; a number's steppers stacked at its right end. Field: label above, hint or error under; FieldRow: label left, control right |
| `Select`, `Menu` | A 28pt field; its popup opens 4pt below, never over it, as wide, `rounded-sm` options, the chosen one `primary`; searchable, grouped, or drawn by the caller |
| `Switch`, `Checkbox`, `Slider` | 20×36 track turning `primary`; a 16pt box with its label (`hideLabel` in a table's cell); a 6pt track with a 14pt thumb |
| `Modal`, `confirm` | 480pt (`class` for wider), `popover` with a border, a title and an optional line under it, actions at the end, `overlay` behind; all of it fades in. `confirm` asks before what cannot be undone |
| `CommandPalette` | 640pt, the popover box near the window's top over `overlay`, fading in; a search field with its icon and a rule under it, rows under small muted headings, the one highlighted `accent` with its label `primary`, a muted line and the keys beside it at the right; how to use it in the footer |
| `Toaster`, `toast` | Bottom right, at most 380pt, a `trim-hi` edge (red for an error), square, a ringed check / cross / i; 3.5 s, an error 6 s; there only while one shows, so it takes no presses meant for what is under it |
| `Empty`, `ErrorState`, `Skeleton` | A title, a muted line, the trim-coloured icon of what is missing above; an error with Retry; placeholders breathing slowly |
| `Accordion` | Cards whose header washes like a Row, the chevron turning, the body springing open (`reveal`) |
| `ProgressBar`, `Spinner` | 6pt round track, `primary` fill; a ring turning once in 800 ms |
| `Text` | display, title, heading, body, label, caption, mono × default, muted, primary, warning, positive, negative, up, down, destructive |
| `Icon` | Lucide's (nsh-icon), by name, in a tone, 12 / 14 / 16 / 20 / 32pt |
| `HoverCard`, `Popover`, `Peek` | Path of Building's tooltips beside the pointer; a panel opened by a press; a card lined up with a canvas's spot. HoverCard's and `Hint`'s `game` variant draw no box: their content is the game's (below) |
| `GameTip`, `GameTipPanel` | The game's own tooltip: `game-tip` near-black with a `game-tip-edge` gold edge, under POB's header art of the item's rarity (Assets/itemsheader*: ends kept, middle stretched) with the name in the display face; its lines centred in it (`TipLines game`), a `GameRule` (gold, fading to both ends) between its parts, an item's picture at its foot; a panel of the same box beside it (an item's stat comparison) |
| `Backdrop`, `Rule`, `Framed`, `Jewel` | The launcher's art: the gate dimmed, the gold rule with its jewel, the double trim, the jewel alone |

**A build guide** (`src/leveling/BuildGuide.tsx`, its parts in `build-parts.tsx`; not in the app yet, read on the website) reads as an article, not as cards: a
`Framed` head (the ascendancy's art at 216pt, the name in the display face at `text-4xl`, the promise in gold, its skills at 56pt,
three facts), then a Segmented of its stages with a pin on the player's, and the one thing to do next in a gold frame. A
stage opens with its part of the passive tree (the way it adds in `primary`, what is had in `trim`, the rest `border`,
the passives it names as pictures), then parts titled in the display face, gold with no box around them, in two columns that wrap to
one: gems as sockets edged in their colour (a skill square, a support round) joined by a `trim-hi` bar, a gold dot on a
new one; the gear on an equipment sheet of 92pt places, what the stage asks for edged gold and the rest dimmed; the keys
to press as 56pt keys. Every thing a text names has its picture (22pt) in the line, its name in the game's colour, and
says what it is as the pointer rests. Whole setup is one card over the stage, for who knows the rest.

**My character** (`src/leveling/CheckUp.tsx`): a Card between where the player is and the act's map. At rest it is read at
a glance: one line in 16pt with an icon (all good, or how many things to improve) and the most urgent of them, its 40pt
picture in its tone and the gems or items it is about, what to do in a sentence, and its button. No number, reason or
source there. Three things join it only when needed: before an account is first read by itself, a `primary` box that says
which and why, with Start now and Turn off automatic checks; with nothing read yet, how to connect; one line in `warning`
when the character read is behind the one played. Details, a press away, has every thing to do with its reason muted under
it, snooze and put away (never needed: what is solved goes by itself), then how the character stands: a bar for each
resistance in its damage type's colour (`gem-str`, `gem-int`, `warning`, `chart-3`), its value over its cap and what the
act's end makes of it, a 2pt mark where the guide wants it by its stage's end, the numbers beside; last its age, the switch
of the automatic checks and what the calculation leaves out. In the overlay the sentence alone, for 45 s after going into an area, once a stage, never
where one goes for an act's last boss; before the first read, what is about to be read, never with an account's name.

**The Leveling page** is Path of Exile at first sight: the game's own pictures (Pictures, below), each beside the words
it goes with, on `game-tip`, light text over it (`banner-foreground`, `gold`). Never a picture alone, nor a bare outline
icon where the game has a picture; without a client POBT's icon takes the same place, so nothing moves.

- **At first sight** it says where the player is, where to go next and what to do, no more. What is of use only at times
  shows only then: a boss's fight in its area, a level too high or too low, a permanent reward passed by. All else is in
  a hover card or a `Fold`. Nothing is for the player to tick: progress is the log's. Colour says a state; words are in
  one light colour.
- **One order** (`Act.way` in `data/poe2.json`, `core/act-route.ts`): the map, the list of areas and the next area are
  the same way; an optional area with a permanent reward is on it, before what its door's area goes on to. The steps in
  the head leave out where to go: the next box says it, and how to get there when it is not walked to.
- **Its head** (`Now.tsx`): over the painting the game loads the area with, darkened under the words: the area (72pt
  medallion, a 30pt name) and what to do; its boss, what it hits with and is weak to (the rest in its card); and next, a
  `banner` box, the page's one main action. Rewards passed by stand under them, `warning`.
- **The act's map** (`ActMap.tsx`): the act's land as its ground, the act's carved plate as its title, then the way through
  the act: 64pt medallions of the game's world map (a town, a waypoint, the face of the boss whose lair it is), one after
  another in rows that turn at the card's edge, each going on under the end of the last, so any width is used and nothing
  scrolls sideways. A station is its picture, its name (14pt, two lines) and one mark at most; its card has the rest.
- **The road**: on a dark bed, `primary` where the player went, `banner-hi` to the next, `trim` ahead.
- **How an area stands** is said in a word or a mark, never by colour alone: here, the player's figure and a filled
  `primary` name; next, a pulsing `banner-hi` ring (still under reduced motion) and its tag; a reward missed, `warning`
  and its tag; been to, dimmed. Missed is only said when the log has the character from its first area. What may be
  skipped is a 44pt dashed row under the area it is entered from.
- **The act's areas and rewards** (`RouteCard.tsx`): in a `Fold` at the end: 48pt rows, a 40pt medallion, the name, its
  boss, its level, what it gives for good; a league's missions after them.
- **A skill's or an item's name** in a text has its picture beside it and, as the pointer rests, a `NameCard`: the
  picture, what is known of it, and one press that copies the name.

**Items and passives.** Wherever an item or a passive is named (a list, a slot, a breakdown's source, the overview),
pointing at it shows it as the game draws it: an item's `ItemHover` (its card, and beside it what it changes for the
build: POB's stat comparison, each stat's change in percent and in value, better green, worse red), a passive's
`PassiveHover` (POB's node tooltip). A stat of the sidebar shows how POB makes it (its calculation, every source summed
into it, each source's own card when pointed at), pinned by a press. A breakdown reads in layers: the calculation as
steps (the operation in a column, the result under a rule), then the modifiers grouped by where they come from. The
Calcs page keeps its sections to a width read at a glance (at most four columns), a navigator of POB's groups on the
left, and a pressed cell's breakdown in a panel on the right.

**The overview** (`pages/Overview.tsx`). Its head lies beside the illustration of the build's ascendancy, a circle fading
into the ground: the name in the display face, the main skill, the resistances by the game's icons of them, then the numbers
the user chose. Under it the skills, each with its supports as round sockets in a row (`SupportLine`), and the build's check;
beside it, or below on a narrow window, the gear, the largest hit survived of each type and the passives.

**The gear** (`pages/items/Equipment.tsx`) is the game's own equipment panel (`src/ui/game/GearBoard.tsx`), the items whole in
their slots with their sockets and what is in them; jewels in a bag under it. Weapon sets are tabs I / II over the weapons.

**The passive tree** is recorded once and drawn by the GPU (`tree_gpu.rs`), so a pan or a zoom draws nothing again. Its tools
are small bars over its edges.

**Selection.** Every text that is not a control is selected and copied as a web page's (a drag, a double click for a
word, a triple click for a paragraph, Ctrl+C, the right-click menu): each page, the sidebar, the market's pages, the
atlas's panels, the launcher's overlays, a dialog's body and a pinned hover card is a `selectable` view. The controls
of `src/ui/` (buttons, tabs, rows, menus, fields, switches, check boxes, accordion headers) and the launcher's are
`select-none`, so a press works as before and a copy has no control's words. A drag in a selectable view selects, so
what is dragged (the tree and atlas canvases, a slider, the build list) stays out of one: the page around a slider
marks its other parts selectable itself.

**Pictures.** The passive tree draws Path of Building's own art (TreeData). Items and gems, which POB has no art for,
show the game's pictures (`src/editor/art.tsx`: RePoE's lists lead a name to its art, the picture is the official
site's), at a fixed size so rows never move when one loads. The market's items show the pictures poe.ninja names
(`src/market/ui/ItemArt.tsx`), downloaded once into its cache: 32pt in lists, 40pt on opportunities, 64pt on an item.
The Leveling page's medallions, faces, land, plates and paintings are Path of Exile 2's own, read from the player's
client into the cache (`Pob.levelingArt`, asked for through `campaign-art.ts`); none is shipped, and POBT's icons stand
in where there is no client, or the client has no such picture (the land of Acts 5 and 6, the faces of the bosses of
Acts 4 to 6: the game's helm of a boss there).
The illustrations of classes and ascendancies are those in the player's own Path of Building (`overview.portrait`,
`overview.lineup`); without one (Path of Exile's Scion before her ascendancy) the panel is plain.


## POBT Pro

Pro is shown where it helps, never in the way: no pop-up on a page, no nag after one is closed.

- **Its screen** (src/pro/Pro.tsx, words in src/pro/offer.ts): the launcher's look (the gate behind, `PANEL`s, gold
  names in the display face). A product page: "POBT PRO" with a crown, the headline and the promise in a line, the realms; then Pro's
  features in four groups (an icon in a trimmed square, the group's name, what it gets you in a line, its features in
  two columns, each named as its page is); then the free POBT beside Pro (a check, a dash, or how much). At the side
  the offer (the price and its terms exactly as the Pro server's /buy charges them, **Buy Pro** in brass opening /buy in
  the browser, **Try it on demo data** dark when Pro's code has a demo) and the account (sign in or register, who is
  signed in and until when, the package). With Pro: a thank-you in the headline's place, "Your Pro includes" over the
  features, and no offer or comparison.
- **The title bar**: a quiet `ghost` "Pro" button with a crown on every screen but Pro's own: the pages are where Pro is shown.
- **The build editor**: a Pro page the account does not open has a crown before its name in the group's strip, and a
  group whose every page is such, on its tab too. Its locked panel and its demo banner say in a line what Pro opens
  on that page, with **Sign in** (signed out), **About Pro** (its screen) and **Buy Pro** (/buy).

## Motion

Tokens (`src/ui/motion.ts`): instant 120, fast 180, base 240, slow 360, slower 500 ms; ease-out; press scale 0.97;
WASH (colours, 120), PRESS (120 × 0.97), FADE (opacity, 240), GROW (360), POPUP (180, from `opacity-0 scale-95`).
Everything has `motion-reduce:` off.

### Motion inventory: build editor

| Change | Tool | Tokens |
| --- | --- | --- |
| Button / tab / row hover, press | colour transition; press scale | WASH 120, PRESS 120 × 0.97 |
| Page tab selected | Tabs indicator slides natively (spring) | built in; instant with reduced motion |
| Page content switch | opacity fade of the shown page | FADE 240 |
| Select / Menu popup | grows from its trigger, fades | POPUP 180, scale 95% → 100% |
| Switch thumb | translate + colour | 180 |
| Data loading bar | width grows with the stages | GROW 360 |
| Calculating | "Calculating" label appears in the header (no spinner flash under 1 s) | — |
| Sidebar values after a change | swap in place (numbers must not move) | none, by design |
| Build list ↔ build | the view swaps; the build's pages keep their state while mounted | — |
| Switch between open builds (the header's build name) | popover of the open builds; the page shown stays, the header says "Opening <name>" until POB has it, then its numbers swap in place | POPUP 180 |
| Select popup | opens below its trigger on every desktop (`cover` off) | POPUP 180 |
| Tree pan and zoom | animated values, redrawn natively (no transition) | — |
| Tree hover tooltip | Peek beside the hovered node, in the window's layer (never clipped); fade only | opacity 120 |
| Tree search highlight | appears at once | none, by design |
| Calcs section collapse | chevron rotates 90°; rows appear at once | fast 180 |
| Hover cards (items, gems, options, calcs cells) | HoverCard beside the pointer after a rest (150 ms; calcs 300 ms); POB is asked as the pointer arrives and the card waits for it (≤ 600 ms), so it shows at its final size; fade only | opacity 120 |
| Calcs breakdown pinned (press) | popover beside the cell, flips side when it must; Escape closes | POPUP 180 |
| Calcs wide table | scrolls sideways; its right fade shows while more is hidden | FADE 240 |
| POB recalculating (calcs) | the page dims | FADE 240 |
| Item and gem pictures | appear when loaded, in a box of fixed size | none |
| Copy a name for the market (items' rows and slots, gems) | a small icon button at the row's end; a Toast says what was copied | 240 |

### The market

Under POBT's solid title bar (back to where it was opened from; the market's state at its end), its sections are the
build editor's page tabs: Market (opened first, the dearest items first), Prices, Opportunities, Watchlist, Stash, Ledger, Sales, Settings. A page has the build
editor's header (48pt, `card`, the title semibold) and ends, where it shows prices, on the line saying they
change and that POBT is not affiliated with Grinding Gear Games.

**Numbers first**: prices, profits and changes in tabular figures, right-aligned, the currency's picture after them
(`Price`, `Amount` of `src/market/ui/Price.tsx`; words only inside a sentence).
**The stash as the game draws it**: the game's own backgrounds, slot frames and tab icons (`assets/stash/`), each slot
where its tables put it, its tab's pages along the top. With no stash read a slot shows what one is worth, and a line
says so. With one read, a slot held is bright, how many at its upper left and the stack's worth at its lower right; one
that is not is dark (20%) and says no price. What a filter or a search leaves out fades (25%) in its place and never
moves; an item without a price says so in its hint. Beside it, the tab's worth and its dearest.
**Only what is known**: the trade site tells what was sold, so Sales says income, and no spending or profit.
**No promises**: every opportunity has its risk; the exact quote is the game's. **Everything for everyone**: no
account, no locks.

| Change | Tool | Tokens |
| --- | --- | --- |
| Market updating (title bar) | Spinner; "Updating the market… 12/45" counts in place; Refresh disabled; when done the age shows | instant |
| A failed update | the kept market stays; the status says how old it is, in `warning` | none |
| Opportunity cards, first time | rise 8pt and fade in, 50 ms apart, the first 10 only | slower |
| Filters (all / dips / cycles / risk) | Segmented slides; the list is replaced, no entrance | base |
| First load, nothing kept | skeletons breathe, then the content fades in | base |
| Cycle card open | Accordion springs open, chevron turns 180° | fast |
| Cycle ring (`CycleRing`) | the faint orbit, then each trade's arc drawn in order, its head and labels fading in as it arrives; the closing arc in `up` | slow per arc, base |
| A step checked (opportunity) | the check scales in, the step goes muted; "Write in the ledger" fades to full | fast, base |
| Heat map | tiles grow from their centre the first time, then move in place; hover dims the others | slower, base |
| Price chart | the line draws left to right, volumes rise one after another; the crosshair follows the pointer | slower |
| Watchlist star | the old icon shrinks out, the new grows in | base |
| A row removed (watchlist, ledger) | LayoutAnimation, the others close up | base |
| A trade added | rises 8pt and fades in at the top | slow |
| Filter's threshold slider | follows the pointer 1:1, its value in place | none |
| Done, saved, installed, cleared | Toast | 240 |

With reduced motion all of it is instant: no wave, the skeletons still, the ring drawn whole.

## Language

Everything Path of Building says goes through `tr()` (the trs dictionaries, shared with the Lua POB). POBT's own words
are `t()` keys in `src/editor/i18n.ts`, in every language the launcher offers. The shared controls' and the
market's words are `t()` keys of `nsh/i18n` in `locales/` (English and Chinese; another language falls back to
English), shown in the launcher's language. Item names come from poe.ninja in English; in simplified Chinese they are
Tencent's (`src/market/data/names.zh-CN.json`, by `scripts/tencent-names.ts`). The market's words: Opportunity
机会, Dip 低吸, Arbitrage cycle 套利环, Watchlist 自选, Ledger 账本, Alert 提醒, Liquidity 流动性.
