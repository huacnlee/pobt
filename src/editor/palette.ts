// The build editor's part of the command palette (src/palette): its commands (a new build, an import, save, save as,
// the translation check, each game's Path of Building), its pages (the groups' too, POBT Pro's among them), the builds
// of POB's builds folder (the most recent first), and what the build open holds: its passives (the notables and
// keystones of its tree, its ascendancy's), items, socket groups, configuration options and calculations, each leading
// to its page with it shown (goto.ts). Labels are in the language in use, their English names hidden keywords.
import { signal, untracked } from "nsh";
import { t } from "nsh/i18n";
import { openTab, pobConfiguring, translationCheck } from "../app-settings";
import { registerPaletteSource, type PaletteEntry } from "../palette/registry";
import { groupPages, type GroupKey } from "../pro/registry";
import { trCheckStrings } from "../trcheck";
import { openGroupPage, page, type PageKey, showEditorView } from "./BuildEditor";
import { className, everyBuild, loadEveryBuild } from "./BuildPicker";
import { plain } from "./ColoredText";
import { showTarget } from "./goto";
import { language, t as et, tr } from "./i18n";
import { itemTitle, readItems, type ItemsData } from "./pages/items/data";
import { type CalcsData, detailCell, label as calcLabel, statRows, targetKey } from "./pages/calcs/data";
import { groupTitle, readSkills, type SkillsView } from "./pages/skills/data";
import { buildModel, type Extra, loadGeometry, type AscShift, type TreeModel } from "./pages/tree/model";
import { byRecent } from "./recent/core";
import { loadOpened, opened } from "./recent/opened";
import { partyTab } from "./pages/Party";
import { saveNow, savingAs } from "./saving";
import { build, newBuild, openFile, pob, service } from "./session";
import { KEYS, pageKeys, shortcutsShown, shortcutsTitle } from "./Shortcuts";

type Words = (key: string, options?: Record<string, unknown>) => string;
const words = t as unknown as Words;
const group = (key: string) => words(`palette.groups.${key}`);

/** The Configuration tab as config.lua reads it: only what the palette needs. */
type ConfigData = { sections: { name: string; rows: { var?: string; label: string; shown: boolean }[] }[] };
type TreeRead = { key: string; alloc: number[]; granted: number[]; extra: Extra; ascShift?: AscShift | null; ascendancy: string; secondary: string };
type Tree = { model: TreeModel; alloc: Set<number>; ascendancies: Set<string> };

/** What the build open holds, read as the palette opens, for the build and calculation it was read at. */
type Held = { at: string; tree?: Tree; items?: ItemsData; skills?: SkillsView; config?: ConfigData; calcs?: CalcsData };
const held = signal<Held | null>(null);

/** The build open and its calculation, by its file (its name, for one never saved). */
const buildAt = () => {
  const s = build.sidebar()?.summary;
  return build.open() && s ? `${s.path ?? s.name}#${build.revision()}` : null;
};

const warn = (what: string) => (e: unknown) => console.warn(`palette: ${what}: ${String((e as Error)?.message ?? e)}`);

/** Reads what the build open holds, once per build and calculation; each part shows as it arrives. */
function load() {
  void loadOpened();
  if (service.state() === "ready") void loadEveryBuild();
  const at = untracked(buildAt);
  if (!at || untracked(held)?.at === at) return;
  held.set({ at });
  const keep = (part: Partial<Held>) => held()?.at === at && held.set({ ...held()!, ...part });
  void pob<TreeRead>("tree.read")
    .then(async (s) => {
      const model = buildModel(await loadGeometry(s.key), s.extra, s.ascShift);
      keep({ tree: { model, alloc: new Set([...s.alloc, ...s.granted]), ascendancies: new Set([s.ascendancy, s.secondary].filter(Boolean)) } });
    })
    .catch(warn("tree"));
  void readItems().then((items) => keep({ items }), warn("items"));
  void readSkills(1).then((skills) => keep({ skills }), warn("skills"));
  void pob<ConfigData>("config.read").then((config) => keep({ config }), warn("config"));
  void pob<CalcsData>("calcs.read").then((calcs) => keep({ calcs }), warn("calcs"));
}

/** Shows the build open in the POB tab, on `key`'s page. */
const showPage = (key: PageKey) => {
  openTab("pob");
  showEditorView("build");
  page.set(key);
};

const EDITOR_PAGES: { key: PageKey; label: () => string; en: string }[] = [
  { key: "overview", label: () => et("overviewTab"), en: "Overview" },
  { key: "tree", label: () => tr("Tree"), en: "Tree Passives" },
  { key: "skills", label: () => tr("Skills"), en: "Skills Gems" },
  { key: "items", label: () => tr("Items"), en: "Items" },
  { key: "calcs", label: () => tr("Calcs"), en: "Calcs Calculations" },
  { key: "config", label: () => tr("Configuration"), en: "Configuration" },
  { key: "party", label: partyTab, en: "Party auras curses support" },
  { key: "notes", label: () => tr("Notes"), en: "Notes" },
];

const GROUPS: { key: GroupKey; label: () => string; en: string }[] = [
  { key: "analysis", label: () => et("tabInsights"), en: "Analysis" },
  { key: "trade", label: () => et("tabTrade"), en: "Trade" },
  { key: "compare", label: () => et("tabCompare"), en: "Compare" },
];

function commands(): PaletteEntry[] {
  if (service.state() !== "ready") return [];
  const g = group("commands");
  const list: PaletteEntry[] = [
    { id: "editor:new", group: g, label: words("palette.newBuild"), keywords: ["new build create"], run: () => (openTab("pob"), showEditorView("build"), newBuild()) },
    { id: "editor:import", group: g, label: et("importCode"), keywords: ["import build code paste pobb.in poe.ninja"], run: () => (openTab("pob"), showEditorView("import")) },
    { id: "editor:builds", group: g, label: words("palette.openBuild"), keywords: ["open builds list folder"], run: () => (openTab("pob"), showEditorView("list")) },
    { id: "editor:configure", group: g, label: et("pobConfigure"), keywords: ["configure path of building install folder"], run: () => (openTab("pob"), pobConfiguring.set(true)) },
  ];
  if (build.open()) {
    const path = build.sidebar()?.summary.path;
    list.push(
      {
        id: "editor:save",
        group: g,
        label: et("save"),
        keywords: ["save build"],
        shortcut: KEYS.save,
        // one never saved is named in the bar's dialog, which the build must show for
        run: () => (path || showPage(page()), saveNow()),
      },
      { id: "editor:saveAs", group: g, label: et("saveAs"), keywords: ["save as copy"], shortcut: KEYS.saveAs, run: () => (showPage(page()), savingAs.set(true)) },
    );
    list.push({ id: "editor:shortcuts", group: g, label: shortcutsTitle(), keywords: ["keyboard shortcuts keys hotkeys"], shortcut: KEYS.list, run: () => (showPage(page()), shortcutsShown.set(true)) });
    if (language()) list.push({ id: "editor:trcheck", group: g, label: trCheckStrings(language()).open, keywords: ["translation check"], run: () => (showPage(page()), translationCheck.set(true)) });
  }
  return list;
}

function pages(): PaletteEntry[] {
  if (!build.open()) return [];
  const g = group("editor");
  const list: PaletteEntry[] = EDITOR_PAGES.map((p, i) => ({ id: `page:${p.key}`, group: g, label: p.label(), keywords: [p.en], shortcut: pageKeys(i), run: () => showPage(p.key) }));
  for (const x of GROUPS) {
    for (const p of groupPages(x.key)) {
      list.push({ id: `page:${x.key}:${p.key}`, group: g, label: `${x.label()} · ${p.label()}`, keywords: [x.en, p.key], run: () => (showPage(x.key), openGroupPage(x.key, p.key)) });
    }
  }
  return list;
}

function builds(): PaletteEntry[] {
  if (service.state() !== "ready") return [];
  const g = group("builds");
  return byRecent(everyBuild(), opened()).map((e) => ({
    id: `build:${e.path}`,
    group: g,
    label: e.name ?? e.path,
    detail: [className(e), e.level ? `${et("level")} ${e.level}` : "", e.subPath.replace(/\/$/, "")].filter(Boolean).join(" · "),
    keywords: [e.subPath, e.className ?? "", e.ascendClassName ?? ""],
    run: async () => {
      openTab("pob");
      showEditorView("build");
      await openFile(e);
    },
  }));
}

function passives(tree: Tree): PaletteEntry[] {
  const g = group("passives");
  const list: PaletteEntry[] = [];
  for (const n of tree.model.nodes) {
    if ((n.kind !== "notable" && n.kind !== "keystone") || !n.name) continue;
    if (n.ascendancy && !tree.ascendancies.has(n.ascendancy)) continue;
    const kind = words(n.kind === "keystone" ? "palette.keystone" : "palette.notable");
    list.push({
      id: `node:${n.id}`,
      group: g,
      label: tr(n.name),
      detail: tree.alloc.has(n.id) ? `${kind} · ${words("palette.allocated")}` : kind,
      keywords: [n.name],
      run: () => (showPage("tree"), showTarget({ page: "tree", node: n.id })),
    });
  }
  // the build's own first
  return list.sort((a, b) => Number(tree.alloc.has(Number(b.id.slice(5)))) - Number(tree.alloc.has(Number(a.id.slice(5)))));
}

function items(d: ItemsData): PaletteEntry[] {
  const g = group("items");
  const slotLabel = (x: ItemsData["slots"][number]) => (x.parent ? `${tr(x.parent)} ${tr(x.label)}` : tr(x.label));
  return d.items.map((it) => {
    const slot = d.slots.find((x) => x.itemId === it.id);
    return {
      id: `item:${it.id}`,
      group: g,
      label: itemTitle(it),
      detail: slot ? slotLabel(slot) : it.base ? tr(it.base) : undefined,
      keywords: [it.title ?? "", it.name, it.base ?? "", slot?.label ?? ""],
      run: () => (showPage("items"), showTarget(slot ? { page: "items", slot: slot.name } : { page: "items", item: it.id })),
    };
  });
}

function skills(v: SkillsView): PaletteEntry[] {
  const g = group("skills");
  return v.groups.map((x, i) => ({
    id: `skill:${i + 1}`,
    group: g,
    label: groupTitle(x),
    detail: x.slot ? tr(x.slot) : x.source ? tr(x.source) : undefined,
    keywords: [x.displayLabel, x.label, x.source ?? ""],
    run: () => (showPage("skills"), showTarget({ page: "skills", group: i + 1 })),
  }));
}

const stripColon = (s: string) => s.replace(/\s*[:：]\s*$/, "");

function config(d: ConfigData): PaletteEntry[] {
  const g = group("config");
  const list: PaletteEntry[] = [];
  for (const s of d.sections) {
    for (const r of s.rows) {
      if (!r.var) continue;
      const en = stripColon(plain(r.label));
      if (!en) continue;
      list.push({
        id: `config:${r.var}`,
        group: g,
        label: stripColon(plain(tr(r.label))) || en,
        detail: tr(s.name),
        keywords: [en, r.var],
        run: () => (showPage("config"), showTarget({ page: "config", var: r.var!, label: en, shown: r.shown })),
      });
    }
  }
  return list;
}

function calcs(d: CalcsData): PaletteEntry[] {
  const g = group("calcs");
  const list: PaletteEntry[] = [];
  const seen = new Set<string>();
  // the skill selection (the first section) apart, as the page has it; only the sections POB shows
  d.sections.forEach((section, i) => {
    if (i === 0 || !section.enabled) return;
    const where = tr(calcLabel(section.subsections[0]?.label));
    section.subsections.forEach((sub, j) => {
      for (const r of statRows(sub)) {
        const en = calcLabel(r.label);
        if (!en || seen.has(`${i}:${en}`)) continue;
        seen.add(`${i}:${en}`);
        const cell = detailCell(r);
        const key = cell ? targetKey({ section: i + 1, sub: j + 1, row: r.row, col: cell.col }) : undefined;
        list.push({
          id: `calc:${i + 1}:${en}`,
          group: g,
          label: tr(en),
          detail: where,
          keywords: [en],
          run: () => (showPage("calcs"), showTarget({ page: "calcs", label: en, key })),
        });
      }
    });
  });
  return list;
}

/** What the build open holds, for the build open now (none while another's is read). */
function content(): PaletteEntry[] {
  const h = held();
  if (!h || h.at !== buildAt()) return [];
  return [
    ...(h.tree ? passives(h.tree) : []),
    ...(h.items ? items(h.items) : []),
    ...(h.skills ? skills(h.skills) : []),
    ...(h.config ? config(h.config) : []),
    ...(h.calcs ? calcs(h.calcs) : []),
  ];
}

/** Registers the build editor's sources: from the app's root, once. */
export function registerEditorPalette() {
  registerPaletteSource({
    id: "editor",
    order: 20,
    entries: () => [...commands(), ...pages()],
    idle: (g) => (g === group("editor") ? 7 : 4),
  });
  registerPaletteSource({ id: "builds", order: 30, entries: builds, load, idle: () => 6 });
  registerPaletteSource({ id: "build", order: 40, entries: content });
}
