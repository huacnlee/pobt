import { expect, open, test } from "nsh/test";
import { wheelAction } from "./pages/tree/wheel";

// Needs an installed Path of Building (the launcher's settings).
test("opens a build on the official Path of Building and shows its sidebar", async () => {
  const app = await open("./editor.fixture.tsx");
  await app.waitFor("text:Total Life", { timeout: 25000 });
  const texts = app.texts();
  console.log(texts.slice(0, 80).join(" | "));
  expect(texts).toContain("3,605");
  // The header's points line is POB's own ("118 / 123   8 / 8").
  expect(texts.some((t) => t.includes("118 / 123"))).toBe(true);
});


const WIDE = { width: 1400, height: 900, platform: "macos" } as const;

async function itemsPage() {
  const app = await open("./editor.fixture.tsx", WIDE);
  await app.waitFor("text:Total Life", { timeout: 25000 });
  await app.press("text:Items");
  await app.waitFor("label:Weapon 1: Empty", { timeout: 15000 });
  return app;
}

// Needs an installed Path of Building. A slot's item is changed in its drop-down, through POB's own slot control.
test("equips another item in a slot through POB's slot drop-down", async () => {
  const app = await itemsPage();
  await app.press("label:Weapon 1");
  await app.press("text:Woe Razor, Sabre");
  await app.waitFor("label:Weapon 1: Woe Razor, Sabre", { timeout: 15000 });
  // POB's sidebar: this build's skill needs another weapon
  await app.waitFor("text:No usable weapon equipped", { timeout: 15000 });
});

// Needs an installed Path of Building. POB's "Craft item..." window makes a rare of the first base; "Add to build" keeps it.
test("crafts an item in POB's craft window and adds it to the build", async () => {
  const app = await itemsPage();
  // the crafted rare is named "New Item", shown by its base alone: the list's count says it was added
  const items = () => Number(app.texts()[app.texts().indexOf("All items") + 1] ?? NaN);
  const before = items();
  expect(before).toBeGreaterThan(0);
  await app.press("text:Craft item...");
  await app.waitFor("text:Craft Item", { timeout: 10000 });
  await app.press("text:Create");
  await app.waitFor("text:Add to build", { timeout: 10000 });
  await app.press("text:Add to build");
  await app.waitUntil(() => items() === before + 1, { timeout: 15000 });
});

// Needs an installed Path of Building. POB's "Create custom..." window reads the item's text.
test("creates a custom item from its text and adds it to the build", async () => {
  const app = await itemsPage();
  await app.press("text:Create custom...");
  await app.waitFor("label:Item text", { timeout: 10000 });
  await app.type("label:Item text", "Doom Loop\nLeather Belt\n--------\n+40 to maximum Life");
  await app.waitUntil(() => app.enabled("text:Create"), { timeout: 10000 });
  await app.press("text:Create");
  await app.waitFor("text:Add to build", { timeout: 10000 });
  await app.press("text:Add to build");
  await app.waitUntil(() => app.texts().some((t) => t.startsWith("Doom Loop")), { timeout: 15000 });
});

// Needs an installed Path of Building. A unique is found on the market by its name, a gem by its own.
test("copies an item's and a gem's name for the game's market", async () => {
  const app = await itemsPage();
  await app.press("label:Copy the name, to find it on the game's market >> nth=0");
  await app.waitUntil(() => app.texts().some((t) => t.startsWith("Copied: ")), { timeout: 5000 });
  // Weapon 2 holds a rare, "Torment Mark, Lacquered Buckler": its name is made up, its base is what sells
  const copied = app.clipboard();
  expect(copied).toBe("Lacquered Buckler");
  expect(app.texts()).toContain("Copied: Lacquered Buckler");
  await app.press("text:Skills");
  await app.waitFor("label:Copy the name, to find it on the game's market", { timeout: 15000 });
  await app.press("label:Copy the name, to find it on the game's market >> nth=0");
  await app.waitUntil(() => app.clipboard() !== copied, { timeout: 5000 });
  expect(app.clipboard()?.length).toBeGreaterThan(0);
});

// Needs an installed Path of Building. The AI analysis, the Analysis tab after Notes (its only page, with no strip of
// pages): a build with no report yet asks for one (or for an AI to be installed); no AI is run.
test("shows the AI analysis under the Analysis tab, after Notes", async () => {
  const app = await open("./editor.fixture.tsx", WIDE);
  await app.waitFor("text:Total Life", { timeout: 25000 });
  const texts = app.texts();
  expect(texts.indexOf("Analysis")).toBe(texts.indexOf("Notes") + 1);
  await app.press("text:Analysis");
  await app.waitUntil(() => app.texts().some((t) => t.startsWith("Press Analyse") || t === "No AI found"), { timeout: 10000 });
});

// Panning moves the view's animated values only: the tree is not recorded again (NSH pans the recording, by its tiles).
test("tree_draw_does_not_rerun_on_pan", async () => {
  const app = await open("./tree.fixture.tsx", { width: 1000, height: 700 });
  await app.waitUntil(() => app.texts().some((t) => /^draws [1-9]/.test(t)), { timeout: 10000 });
  await app.wait(300);
  const before = app.texts().find((t) => t.startsWith("draws "));
  await app.press("text:Pan");
  await app.waitFor("text:pans 50", { timeout: 5000 });
  await app.wait(300);
  expect(app.texts().find((t) => t.startsWith("draws "))).toBe(before);
});

// NSH draws a canvas from tiles only when its drawing is save → translate(pan) → scale(zoom) → … → restore, with nothing
// painting before the translate and at least 512 operations after it (nsh_core::canvas::tiles::MIN_TILED_OPS). nsh/test
// shows no recorded operations, so the fixture spies on the calls the tree makes on its context.
test("tree_drawing_is_shaped_for_tiles", async () => {
  const app = await open("./tree.fixture.tsx", { width: 1000, height: 700 });
  await app.waitUntil(() => app.texts().some((t) => t.startsWith("shape ")), { timeout: 10000 });
  const shape = app.texts().find((t) => t.startsWith("shape "))!;
  const m = /^shape (.*) before (\d+) after (\d+)$/.exec(shape);
  expect(m?.[1]).toBe("save|translate(slot,slot)|scale(zoom)|…|restore");
  expect(Number(m?.[2])).toBe(0);
  expect(Number(m?.[3])).toBeGreaterThanOrEqual(512);
});

// PoE2's weapon set passives are drawn in their set's colour, as POB draws them: the connector between the set's two
// allocated nodes (and the one to the main tree's node next to them), then a soft halo and a solid ring round each.
test("tree_weapon_set_passives_in_their_colour", async () => {
  const app = await open("./tree.fixture.tsx", { width: 1000, height: 700 });
  await app.waitUntil(() => app.texts().some((t) => /^draws [1-9]/.test(t)), { timeout: 10000 });
  await app.press("text:Sets");
  await app.waitFor("text:sets strokes 3", { timeout: 5000 });
  // still in the shape NSH's tiles need
  const shape = app.texts().find((t) => t.startsWith("shape "))!;
  expect(shape).toMatch(/^shape save\|translate\(slot,slot\)\|scale\(zoom\)\|…\|restore /);
});

// A trackpad's two-finger scroll zooms the tree, as the classic one does; nsh/test cannot send a wheel, so the mapping is tested.
test("trackpad_scroll_zooms_tree", async () => {
  const pixel = (y: number) => wheelAction({ deltaMode: "pixels", delta: { x: 30, y } });
  const near = (got: number, want: number) => expect(Math.abs(got - want)).toBeLessThan(0.001);
  // A level (1.2×) per 90 px, as the classic tree's.
  near(pixel(-90).zoom, 1.2);
  near(pixel(90).zoom, 1 / 1.2);
  near(pixel(-180).zoom, 1.44);
  // A mouse wheel: 1.15× a notch.
  near(wheelAction({ deltaMode: "lines", delta: { x: 0, y: -3 } }).zoom, Math.pow(1.15, 3));
  near(wheelAction({ deltaMode: "lines", delta: { x: 0, y: 3 } }).zoom, Math.pow(1.15, -3));
  for (const y of [-50, 0, 50]) expect(Object.keys(pixel(y))).toEqual(["zoom"]);
});

// Needs an installed Path of Building. "Show Node Power" on the Tree page: POB's calculation runs a step a request, the
// editor answers in between (another page and back, the tree kept as it was drawn), and the heat map and the report
// are there once it is done. The heat map tints every node not allocated, each in its own colour: as a composite
// operation a node, the Windows canvas chained them into an effect a node and the window froze, then overflowed its
// stack (tree_heat_map_draws_without_composites).
test("tree_node_power_stays_responsive", async () => {
  const app = await open("./editor.fixture.tsx", WIDE);
  await app.waitFor("text:Total Life", { timeout: 25000 });
  await app.press("text:Tree");
  await app.waitFor("label:Show Node Power", { timeout: 15000 });
  const started = Date.now();
  await app.press("label:Show Node Power");
  await app.waitFor("text:Hide Power Report", { timeout: 5000 });
  // the other pages answer while POB calculates, and the tree is as it was on coming back
  await app.press("text:Items");
  await app.waitFor("label:Weapon 1: Empty", { timeout: 5000 });
  await app.press("text:Tree");
  await app.waitFor("label:Show Node Power", { timeout: 5000 });
  // POB's first stat, "Offence/Defence", has a heat map and no report
  await app.waitUntil(() => app.texts().some((t) => t.endsWith("not supported.  Select a specific stat from the dropdown.")), { timeout: 15000 });
  await app.waitUntil(() => !app.texts().some((t) => t.startsWith("Building Power Report")), { timeout: 15000 });
  expect(Date.now() - started).toBeLessThan(20000);
});

// The heat map's tints are POB's SetDrawColor: the base art multiplied by the colour, made by the host, with no composite
// operation in the recording (each one, on Windows, an effect over all that was drawn before it). Its art is the
// launcher's Path of Building's: without one, only the recording is looked at.
test("tree_heat_map_draws_without_composites", async () => {
  const app = await open("./tree.fixture.tsx", { width: 1000, height: 700 });
  await app.waitUntil(() => app.texts().some((t) => /^draws [1-9]/.test(t)), { timeout: 10000 });
  await app.press("text:Heat");
  await app.waitUntil(() => app.texts().some((t) => /^(no art )?heat /.test(t)), { timeout: 10000 });
  if (app.texts().some((t) => t.startsWith("no art "))) {
    expect(app.texts()).toContain("no art heat composites 0 tinted 0");
    return;
  }
  await app.waitFor("text:heat composites 0 tinted 1600", { timeout: 15000 });
});

// Needs an installed Path of Building. The Calcs page: its navigator lists POB's sections by group; a cell pressed opens
// its breakdown in the panel at the side, its modifiers by source, and Close shuts it.
test("calcs_breakdown_opens_at_the_side", async () => {
  const app = await open("./editor.fixture.tsx", WIDE);
  await app.waitFor("text:Total Life", { timeout: 25000 });
  await app.press("text:Calcs");
  await app.waitFor("text:Damage", { timeout: 15000 });
  await app.waitFor("text:Defence", { timeout: 15000 });
  await app.press("label:Total Base >> nth=0");
  await app.waitFor("text:Close", { timeout: 15000 });
  // its modifiers by source: POB's kinds of source as headings, an item under "Item"
  await app.waitFor("text:Item", { timeout: 10000 });
  await app.waitFor("text:Tree", { timeout: 10000 });
  await app.press("text:Close");
  await app.waitUntil(() => !app.texts().includes("Close"), { timeout: 5000 });
});

// A socketed jewel is drawn on its socket in its own art (tree.lua `named`: on PoE2 1_0 trees, an earlier tree's
// jewel-sockets art), over the socket's frame.
test("tree_socketed_jewel_drawn", async () => {
  const app = await open("./tree.fixture.tsx", { width: 1000, height: 700 });
  await app.waitUntil(() => app.texts().some((t) => /^draws [1-9]/.test(t)), { timeout: 10000 });
  await app.press("text:Jewel");
  await app.waitFor("text:jewels drawn 1", { timeout: 10000 });
});

// Needs an installed Path of Building. The header: the build's loadouts (POB's) in its middle, a new one made
// as a copy of the one in use; Share opens its dialog with the build code to copy; Import into this build keeps the
// configuration in use unless told otherwise.
test("header_versions_and_share", async () => {
  const app = await open("./editor.fixture.tsx", WIDE);
  await app.waitFor("text:Total Life", { timeout: 25000 });
  await app.waitFor("label:New loadout", { timeout: 10000 });
  await app.press("label:New loadout");
  await app.waitFor("text:Start as a copy of the loadout in use", { timeout: 5000 });
  await app.type("label:Name", "Endgame");
  await app.press("text:New loadout");
  await app.waitUntil(() => !app.texts().includes("Start as a copy of the loadout in use"), { timeout: 15000 });
  // (this build's tree is an older version's, whose copies POB does not pair into loadouts: the loadouts stay there
  // to choose and add from, whatever POB lists; loadouts_poe2.rs checks the list itself)
  await app.waitFor("label:New loadout", { timeout: 15000 });
  await app.press("label:Share");
  await app.waitFor("text:Copy build code", { timeout: 5000 });
  await app.press("text:Close");
  // importing into it: in place of the loadout in use by default, its configuration not taken unless ticked
  await app.press("text:Import");
  await app.waitFor("text:The configuration in use stays (enemy, buffs, conditions…).", { timeout: 5000 });
  await app.waitFor("text:Replace the loadout in use", { timeout: 5000 });
});

// Needs an installed Path of Building. A support that adds nothing says what it waits for, in the ranking and, for the
// group's own, beside "Keep" in the whole link's search.
test("the support optimiser says which supports wait for a condition Config has off", async () => {
  const app = await open("./editor.fixture.tsx", WIDE);
  await app.waitFor("text:Total Life", { timeout: 25000 });
  await app.press("text:Skills");
  await app.waitFor("text:Optimise supports", { timeout: 15000 });
  // a group that deals damage: one with none has no share to add
  await app.press("text:Herald of Agony, Wither");
  await app.press("text:Optimise supports");
  await app.waitUntil(() => app.texts().some((t) => /^Now .+%, .+% with: ./.test(t)), { timeout: 30000 });
  await app.press("text:Whole link");
  await app.waitFor("text:Optimise link", { timeout: 15000 });
  expect(app.texts().some((t) => t.includes("is kept unless you untick it"))).toBe(true);
  await app.press("text:Optimise link");
  await app.waitFor("text:Discard", { timeout: 60000 });
});

// Planning points and the respec take turns beside the tree; the respec of the test build is searched on the real Path of
// Building, shown, and applied as one change.
test("tree_respec_searches_and_applies", async () => {
  const app = await open("./editor.fixture.tsx", WIDE);
  await app.waitFor("text:Total Life", { timeout: 25000 });
  await app.press("text:Tree");
  await app.waitFor("label:Respec", { timeout: 15000 });
  await app.press("label:Plan points");
  await app.waitFor("text:Keep requirements", { timeout: 5000 });
  await app.press("label:Respec");
  await app.waitFor("text:Choose a goal and a number of points, then Search", { timeout: 5000 });
  expect(app.texts()).not.toContain("Keep requirements");
  await app.press("text:Search");
  await app.waitFor("text:Refund, in this order", { timeout: 60000 });
  expect(app.texts()).toContain("Everything that changes");
  await app.press("text:Apply");
  await app.waitFor("text:Respec applied to the tree", { timeout: 15000 });
});

// Needs an installed Path of Building. A build's file dropped on the window opens beside the build open.
test("opens a build's file dropped on the editor", async () => {
  const app = await open("./editor.fixture.tsx", WIDE);
  await app.waitFor("text:Total Life", { timeout: 25000 });
  // the test's own folder (its URL is asset:/… or file:///…), as a file manager drags a file from it
  const file = `file:///${new URL("./testdata/dropped.xml", import.meta.url).href.replace(/^[a-z]+:\/*/, "")}`;
  await app.dropFiles("text:Total Life", [file]);
  await app.waitUntil(() => app.texts().some((t) => t.includes("107 / 123")), { timeout: 30000 });
});

test("a press on a match, an item or the tree ends typing, so the page's keys work", async () => {
  const app = await open("./typing.fixture.tsx", { width: 700, height: 700 });
  const pressed = async (field: string, target: string, keys: number) => {
    await app.type(field, "no");
    const typed = app.value(field);
    await app.press(target);
    await app.keyboard.press("f");
    await app.waitFor(`text:/^keys ${keys} /`);
    expect(app.value(field)).toBe(typed);
  };
  await pressed("label:Search passive nodes", "role:list >> Node 1", 1);
  await pressed("label:Search items", "id:item", 2);
  await pressed("label:Search items", "label:Passive tree", 3);
});
