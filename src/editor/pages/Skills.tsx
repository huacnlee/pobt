// The Skills page of POBT's build editor: Path of Building's Skills tab (Classes/SkillsTab.lua) as the game shows a
// character's skills. On the left the skill sets and the socket groups (skills/GroupList.tsx); on the right the group
// chosen, its skill's gem in its setting, its supports in a rail (skills/Board.tsx), then the group's settings. Every
// value and number is POB's own (its controls' text, its labels, its tooltips; read by service/skills.lua), and every
// change goes through the Skills tab, so POB's rules apply; each is one step of the build's history.
import { Clipboard, type ContextMenuEvent, computed, effect, Keyboard, keymap, resource, Scroll, signal, untracked, View } from "nsh";
import { ContextMenu } from "../../ui/context-menu";
import { Button, Empty, later, toast } from "../../ui";
import { buildOverlay } from "../../pro/registry";
import { language, t, tr } from "../i18n";
import { page } from "../BuildEditor";
import { onTarget } from "../goto";
import { build, change, pob } from "../session";
import { Board, GroupSettings } from "./skills/Board";
import { arr, type Dragged, type Gem, gemChoices, type Group, groupTitle, type Numbers, readNumbers, readSkills, s } from "./skills/data";
import { GemPicker, type Socket } from "./skills/GemPicker";
import { GemOptimiser } from "./skills/Gems";
import { GroupRow, GroupsHead, SkillSets } from "./skills/GroupList";
import { MinionLibrary } from "./skills/Spectres";

const KEYS = { add: "mod+n", copy: "mod+shift+c", paste: "mod+shift+v", duplicate: "mod+d" } as const;

export function SkillsPage() {
  const here = () => build.open() && page() === "skills";
  // The group to show (1-based); POB keeps it in range and answers with the one it shows.
  const wanted = signal(1);
  // Bumped after each change: a change that needs no recalculation (an option, a label) leaves the revision as it was.
  const changes = signal(0);
  const view = resource(
    // read only while the page is shown: POB builds every gem's tooltip for it
    () => (here() ? { revision: build.revision(), changes: changes(), group: wanted() } : null),
    ({ group }) => readSkills(group),
  );
  const bump = () => changes.update((n) => n + 1);
  // the gem of the group chosen on the rail, which Delete takes out (0: none)
  const gem = signal(0);
  // Delete takes the group out only after a press in the list: a gem taken out leaves nothing chosen, and the next
  // Delete must not take its group
  const onList = signal(false);
  const show = (i: number) => {
    Keyboard.dismiss(); // the page's keys (copy, paste, delete) are then the group's, not a field's
    gem.set(0);
    onList.set(true);
    wanted.set(i);
  };
  // a socket group chosen in the command palette
  onTarget("skills", (target) => show(target.group));

  const groups = (): Group[] => arr(view()?.groups);
  const detail = () => view()?.detail ?? null;
  const shown = () => detail()?.index ?? 0;
  const group = (): Group | undefined => groups()[shown() - 1];
  const gems = (): Gem[] => arr(detail()?.gems);
  const isMain = () => !!view() && view()!.main === shown();

  // Each group's skill in numbers, by its place, with the calculation they came from: the shown group's, and those of
  // the main skill and the groups in Full DPS (a calculation each, so the others only once they are shown).
  const numbers = signal<Map<number, { revision: number; n: Numbers }>>(new Map());
  let asking = 0;
  effect(() => {
    const v = view();
    const revision = build.revision();
    const id = ++asking;
    if (!here() || !v?.detail) return;
    const wants = [shown(), v.main, ...groups().flatMap((g, i) => (g.includeInFullDPS && g.enabled ? [i + 1] : []))];
    const list = [...new Set(wants)].filter((i) => groups()[i - 1]?.activeGem);
    later(async () => {
      for (const i of list) {
        if (id !== asking) return;
        if (numbers().get(i)?.revision === revision) continue;
        try {
          const n = await readNumbers(i);
          if (id === asking) numbers.set(new Map([...numbers(), [i, { revision, n }]]));
        } catch {
          // a skill POB cannot calculate has no numbers
        }
      }
    });
  });

  /** A change to the build through POB's Skills tab (`{ group }` added unless given), then a recalculation. */
  const edit = (op: string, args: Record<string, unknown> = {}) => change(`skills.${op}`, { group: shown(), ...args }).then(bump);
  /** A change that moves groups: `next` is shown after it, and no number stays by a group's old place. */
  const rearrange = async (op: string, args: Record<string, unknown>, next?: number) => {
    gem.set(0);
    await change(`skills.${op}`, args);
    numbers.set(new Map());
    if (next !== undefined) wanted.set(next);
    bump();
  };

  // --- groups
  const addGroup = () => rearrange("newGroup", {}, groups().length + 1);
  const removeGroup = async (i: number) => {
    if (!i || groups()[i - 1]?.source) return;
    await rearrange("deleteGroup", { group: i }, i < shown() ? shown() - 1 : i === shown() ? Math.max(1, i - 1) : undefined);
    toast(s("deleted"));
  };
  const duplicateGroup = (i: number) => {
    if (i && !groups()[i - 1]?.source) void rearrange("duplicateGroup", { group: i }, i + 1);
  };
  const copyGroup = async (i: number) => {
    if (!i) return;
    const { text } = await pob<{ text: string }>("skills.copyGroup", { group: i });
    await Clipboard.writeText(text);
    toast(s("copied"));
  };
  const pasteGroup = async () => {
    const text = await Clipboard.readText();
    // a gem's line as POB writes it: "Name 20/20 1"
    if (!/\S \d+\/\d+/.test(text)) return toast(s("pasteNone"), "error");
    await rearrange("pasteGroup", { text }, groups().length + 1);
  };
  /** Moves a group to place `to`; the one shown stays the one shown. */
  const moveGroup = (from: number, to: number) => {
    if (to < 1 || to > groups().length || to === from) return;
    const at = shown();
    const next = at === from ? to : from < at && at <= to ? at - 1 : to <= at && at < from ? at + 1 : at;
    void rearrange("moveGroup", { from, to }, next);
  };
  const dropOnGroup = (d: Dragged, i: number, after: boolean) => {
    if (d.gem) return void rearrange("moveGem", { group: d.group, gem: d.gem, to: i });
    const to = after ? i + 1 : i;
    moveGroup(d.group, d.group < to ? to - 1 : to);
  };

  // --- gems
  const choose = (j: number) => {
    Keyboard.dismiss();
    onList.set(false);
    gem.set(j);
  };
  const removeGem = (j: number) => {
    if (!gems()[j - 1] || gems()[j - 1]!.fixed) return;
    gem.set(0);
    void edit("removeGem", { gem: j });
  };
  /** A gem moved within the shown group, before gem `at` (none: last). */
  const dropGem = (d: Dragged, at?: number) => {
    if (d.gem) void rearrange("moveGem", { group: d.group, gem: d.gem, to: shown(), at });
  };
  const picking = signal<Socket | null>(null);
  const pick = (j: number | undefined, want: Socket["want"]) => picking.set({ group: shown(), gem: j, want, current: j ? gems()[j - 1]?.id : undefined });

  // the support gem optimiser (on this group) and the minion library
  const optimising = signal<number | null>(null);
  const minions = signal(false);

  // --- the right-click menus
  const groupMenu = (i: number, e: ContextMenuEvent) => {
    const g = groups()[i - 1];
    if (!g) return;
    show(i);
    const own = !g.source;
    void ContextMenu.popup(
      [
        view()?.main !== i && { label: s("setMain"), onSelect: () => void edit("setMain", { group: i }) },
        { label: g.enabled ? s("disable") : s("enable"), onSelect: () => void edit("setEnabled", { group: i, on: !g.enabled }) },
        { label: g.includeInFullDPS ? s("dropFullDps") : s("addFullDps"), onSelect: () => void edit("setFullDPS", { group: i, on: !g.includeInFullDPS }) },
        { type: "separator" as const },
        i > 1 && { label: s("moveUp"), onSelect: () => moveGroup(i, i - 1) },
        i < groups().length && { label: s("moveDown"), onSelect: () => moveGroup(i, i + 1) },
        { type: "separator" as const },
        own && { label: s("duplicate"), onSelect: () => duplicateGroup(i) },
        { label: s("copyGroup"), onSelect: () => void copyGroup(i) },
        { label: s("pasteGroup"), onSelect: () => void pasteGroup() },
        own && { type: "separator" as const },
        own && { label: s("deleteGroup"), onSelect: () => void removeGroup(i) },
      ],
      e.pagePosition,
    );
  };
  const gemMenu = (j: number, e: ContextMenuEvent) => {
    const g = gems()[j - 1];
    if (!g) return;
    choose(j);
    const from = shown();
    void ContextMenu.popup(
      [
        !g.fixed && { label: s("changeGem"), onSelect: () => pick(j, g.support ? "support" : "skill") },
        { label: g.enabled ? s("disable") : s("enable"), onSelect: () => void edit("setGemEnabled", { gem: j, value: !g.enabled }) },
        !g.fixed && { type: "separator" as const },
        !g.fixed && j > 1 && !gems()[j - 2]?.fixed && { label: s("moveLeft"), onSelect: () => dropGem({ group: from, gem: j }, j - 1) },
        !g.fixed && j < gems().length && { label: s("moveRight"), onSelect: () => dropGem({ group: from, gem: j }, j + 2) },
        !g.fixed && {
          label: s("moveTo"),
          submenu: [
            ...groups().flatMap((other, i) =>
              i + 1 === from ? [] : [{ label: groupTitle(other), onSelect: () => void rearrange("moveGem", { group: from, gem: j, to: i + 1 }) }],
            ),
            { type: "separator" as const },
            { label: s("aNewGroup"), onSelect: () => void rearrange("moveGem", { group: from, gem: j, new: true }) },
          ],
        },
        !g.fixed && { type: "separator" as const },
        !g.fixed && { label: s("removeGem"), onSelect: () => removeGem(j) },
      ],
      e.pagePosition,
    );
  };

  // the page's keys, while it shows with nothing open over it; a text field keeps its own
  effect(() => {
    if (!here() || picking() || optimising() !== null || minions()) return;
    return keymap.bind(
      {
        [KEYS.add]: () => void addGroup(),
        [KEYS.copy]: () => void copyGroup(untracked(shown)),
        [KEYS.paste]: () => void pasteGroup(),
        [KEYS.duplicate]: () => duplicateGroup(untracked(shown)),
        delete: () => untracked(() => {
          if (gem()) removeGem(gem());
          else if (onList()) void removeGroup(shown());
        }),
      },
      { when: "notEditing" },
    );
  });

  // PoE1's imbued support: what POB's selector offers for the group
  const imbuedChoices = resource(
    () => (here() && detail()?.imbued?.shown && detail()?.imbued?.enabled ? { revision: build.revision(), group: shown() } : null),
    ({ group }) => gemChoices(group, true),
  );
  const imbuedItems = computed(() => {
    language();
    return arr(imbuedChoices()).map((g) => ({ value: g.id, title: tr(g.name) }));
  });
  const imbuedValue = () => arr(imbuedChoices()).find((g) => g.name === detail()?.imbued?.text)?.id ?? null;

  return (
    <If when={build.open()} else={<Empty class="flex-1" title={t("noBuild")} />}>
      <View class="flex-1 flex-row">
        <View class="w-[360px] shrink-0 border-r border-border bg-background">
          <SkillSets
            sets={arr(view()?.sets)}
            active={view()?.activeSet ?? 1}
            onChoose={(index) => void rearrange("setSkillSet", { index }, 1)}
            act={(op, args) => void rearrange(op, args, op === "renameSkillSet" ? undefined : 1)}
          />
          <GroupsHead
            options={view()?.options}
            onOptions={bump}
            onNew={() => void addGroup()}
            onPaste={() => void pasteGroup()}
            onDropGem={(d) => void rearrange("moveGem", { group: d.group, gem: d.gem, new: true })}
            newKey={keymap.label(KEYS.add)}
            pasteKey={keymap.label(KEYS.paste)}
          />
          <Scroll class="flex-1">
            <View class="gap-1 p-2">
              <If when={view() && groups().length === 0}>
                <Empty icon="gem" title={s("noGroups")} />
              </If>
              <Each of={groups().map((_, i) => i + 1)}>
                {(i) => (
                  <If when={groups()[i() - 1]}>
                    {(g) => (
                      <GroupRow
                        group={g()}
                        index={i()}
                        main={view()?.main === i()}
                        shown={shown() === i()}
                        weaponSetCount={view()?.weaponSetCount}
                        numbers={numbers().get(i())?.n}
                        onChoose={() => show(i())}
                        onMenu={(e) => groupMenu(i(), e)}
                        onDrop={(d, after) => dropOnGroup(d, i(), after)}
                      />
                    )}
                  </If>
                )}
              </Each>
            </View>
          </Scroll>
        </View>

        <Scroll class="flex-1">
          <If when={detail() && group()} else={<Empty icon="gem" class="flex-1" title={s("noGroup")} description={view() && groups().length === 0 ? s("noGroups") : undefined} />}>
            <View class="max-w-[1200px] gap-6 p-5">
              <Board
                group={group()!}
                worn={group()?.slot ? view()?.worn?.[group()!.slot!] : undefined}
                onGroup={show}
                detail={detail()!}
                main={isMain()}
                weaponSetCount={view()?.weaponSetCount}
                numbers={numbers().get(shown())?.n ?? (group()?.activeGem ? undefined : { head: null, stats: [] })}
                stale={build.busy() || (numbers().get(shown())?.revision ?? build.revision()) !== build.revision()}
                chosen={gem()}
                act={{ edit: (op, args) => void edit(op, args), pick, choose, menu: gemMenu, drop: dropGem }}
                onMain={isMain() ? undefined : () => void edit("setMain")}
                tools={
                  group()?.source
                    ? []
                    : [
                        { icon: "copy", label: `${s("duplicate")} (${keymap.label(KEYS.duplicate)})`, onPress: () => duplicateGroup(shown()) },
                        { icon: "trash", label: s("deleteGroup"), onPress: () => void removeGroup(shown()) },
                      ]
                }
                railActions={
                  <View class="flex-row items-center gap-1.5">
                    <If when={detail()?.minion}>
                      <Button variant="ghost" icon="skull" label={t("spectreButton")} onPress={() => minions.set(true)} />
                    </If>
                    {/* POB's own list of supports for a granted skill is not one the optimiser searches */}
                    <If when={!group()?.source}>
                      <Button icon="sparkles" label={t("gemOptButton")} disabled={!group()?.activeGem} onPress={() => optimising.set(shown())} />
                    </If>
                  </View>
                }
              />

              {/* the other build shown beside this one (src/pro/registry.ts): its group of the same skill */}
              <If when={buildOverlay()?.skillsGroup}>{(part) => part()(shown())}</If>

              <GroupSettings detail={detail()!} edit={(op, args) => void edit(op, args)} imbued={{ items: imbuedItems(), value: imbuedValue() }} />
            </View>
          </If>
        </Scroll>
      </View>
      <GemPicker
        socket={picking()}
        onClose={() => picking.set(null)}
        onPick={(id) => {
          const at = picking();
          picking.set(null);
          if (at && id !== at.current) void edit("setGem", { group: at.group, gem: at.gem, id });
        }}
      />
      <GemOptimiser group={optimising()} onClose={() => optimising.set(null)} onApplied={bump} />
      <MinionLibrary open={minions()} group={shown()} onClose={() => minions.set(false)} onApplied={bump} />
    </If>
  );
}
