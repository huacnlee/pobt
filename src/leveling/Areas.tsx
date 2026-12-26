// The act's map and what is in an area (data/facts-<game>.json): the map drawn from where the act's areas lead
// (core/facts.ts `actMap`), each area marked with what is there, pressed to see its page; and on the page its bosses,
// its quests with what they give, where it leads, what to do there later, and the player's own note.
import { Canvas, computed, Scroll, signal, Text, token, View } from "nsh";
import { t } from "nsh/i18n";
import { Badge, Card, Checkbox, Icon, IconButton, type IconName, Popover, Segmented, Select, TextArea } from "../ui";
import { language } from "../editor/i18n";
import { tx } from "../market/data/i18n";
import { type Campaign, type Lang, nameIn } from "./core/campaign";
import { actMap, type AreaMark, areaLinks, type Facts, marksOf, missedBefore, type Node, questsIn, questsOfAct, type Reward, REWARDS, type RewardKind, rewardsIn } from "./core/facts";
import { type GuideFile, laterGuides, textIn } from "./core/guide";
import { GuideText } from "./GuideText";
import { noteOn, presetUsed, setNote } from "./presets";
import { changeLevelingSettings, levelingSettings } from "./settings";

const lang = (): Lang => (language() ?? "en") as Lang;

/** An act's name: "Act 3", Path of Exile 2's interludes "Interlude 1". */
export const actName = (act: string) => (act.startsWith("I") ? t("leveling.interlude", { n: act.slice(1) }) : t("leveling.act", { act }));

const MARK_ICON: Record<AreaMark, IconName> = {
  boss: "skull",
  treasure: "diamond",
  passive: "star",
  gem: "gem",
  bonus: "sparkles",
  trial: "crown",
  unlock: "lock",
  item: "shield",
  currency: "scale",
  gold: "wallet",
  recipe: "hammer",
};
const markName = (m: AreaMark) => tx(`leveling.marks.${m}`);

const kinds = () => new Set<string>(levelingSettings().rewards);

/** An area's name, a way to its page. */
export function AreaLink(props: { campaign: Campaign; id: string; onArea: (id: string) => void }) {
  return (
    <View role="link" onPress={() => props.onArea(props.id)} accessibilityLabel={nameIn(props.campaign.areas[props.id].name, lang())} class="cursor-pointer rounded-sm hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring">
      <Text class="text-sm text-primary underline">{nameIn(props.campaign.areas[props.id].name, lang())}</Text>
    </View>
  );
}

/** What something gives, each a tag, of the kinds the player asks for. */
export function RewardTags(props: { rewards: Reward[] }) {
  return (
    <Each of={props.rewards.filter((r) => kinds().has(r.kind))}>
      {(r) => <Badge label={nameIn(r().text, lang())} icon={MARK_ICON[r().kind]} tone="up" />}
    </Each>
  );
}

/** The kinds of reward to show, chosen in a popover; its button lit when some are left out. */
function RewardChoice() {
  const all = () => levelingSettings().rewards;
  const set = (kind: RewardKind, on: boolean) => changeLevelingSettings({ rewards: REWARDS.filter((k) => (k === kind ? on : all().includes(k))) });
  return (
    <Popover trigger={<IconButton icon="filter" size="sm" label={t("leveling.rewards")} selected={all().length < REWARDS.length} testID="leveling-rewards" />} align="end" class="w-60 p-2">
      <Text class="px-2 pb-1 text-xs font-medium text-muted-foreground">{t("leveling.rewards")}</Text>
      <Each of={[...REWARDS]} key={(k) => k}>
        {(k) => (
          <Checkbox label={markName(k())} checked={all().includes(k())} onChange={(on) => set(k(), on)}>
            <View class="flex-row items-center gap-2">
              <Icon name={MARK_ICON[k()]} size="sm" tone="primary" />
              <Text class="text-sm text-foreground">{markName(k())}</Text>
            </View>
          </Checkbox>
        )}
      </Each>
    </Popover>
  );
}

/** An area's cell on the map: how wide at least, how tall, and where its circle's middle is from its top. */
const CELL = { width: 92, height: 88, middle: 18 };

/** The act chosen: its map, its areas to press or to choose by name. */
export function ActCard(props: {
  campaign: Campaign;
  facts: Facts | undefined;
  act: string;
  acts: string[];
  here: string | undefined;
  shown: string | undefined;
  visited: string[];
  onAct: (act: string) => void;
  onArea: (id: string) => void;
}) {
  const areas = () => props.campaign.acts.find((a) => a.act === props.act)?.areas ?? [];
  const map = computed(() => (props.facts ? actMap(props.facts, areas()) : null));
  const room = signal(0);
  const name = (id: string) => nameIn(props.campaign.areas[id].name, lang());
  const wide = () => Math.max(CELL.width, Math.floor(room() / (map()?.cols ?? 1)));
  return (
    <Card title={t("leveling.actMap")} bodyClass="p-4 gap-3" testID="leveling-act" actions={<RewardChoice />}>
      <View class="flex-row flex-wrap items-center gap-3">
        <Segmented label={t("leveling.acts")} items={props.acts.map((a) => ({ value: a, label: a.startsWith("I") ? actName(a) : a }))} value={props.act} onChange={props.onAct} />
        <View class="w-64">
          <Select
            label={t("leveling.area")}
            placeholder={t("leveling.area")}
            options={areas().map((id) => ({ value: id, title: name(id) }))}
            value={props.shown && areas().includes(props.shown) ? props.shown : null}
            onChange={props.onArea}
          />
        </View>
      </View>
      <View onLayout={(e) => room.set(e.bounds.size.width)}>
        <If when={map()} else={<Text class="text-sm text-muted-foreground">{t("leveling.noActMap")}</Text>}>
          {(m) => (
            <Scroll horizontal>
              <View style={{ width: wide() * m().cols, height: CELL.height * m().rows }} testID="act-map">
                <Canvas
                  class="absolute inset-0"
                  draw={(cx) => {
                    const at = new Map(m().nodes.map((n) => [n.id, { x: (n.col + 0.5) * wide(), y: n.row * CELL.height + CELL.middle }]));
                    cx.lineWidth = 2;
                    for (const [a, b] of m().edges) {
                      const [from, to] = [at.get(a)!, at.get(b)!];
                      const been = props.visited.includes(a) && props.visited.includes(b);
                      cx.strokeStyle = been ? token("primary") : token("border");
                      cx.beginPath();
                      cx.moveTo(from.x, from.y);
                      // a turn in the way is made between two cells, off the names
                      if (from.x !== to.x && from.y !== to.y) {
                        if (m().down) {
                          const y = Math.max(from.y, to.y) - CELL.middle;
                          cx.lineTo(from.x, y);
                          cx.lineTo(to.x, y);
                        } else {
                          const x = (from.x + to.x) / 2;
                          cx.lineTo(x, from.y);
                          cx.lineTo(x, to.y);
                        }
                      }
                      cx.lineTo(to.x, to.y);
                      cx.stroke();
                    }
                  }}
                />
                <Each of={m().nodes} key={(n) => n.id}>
                  {(n) => <MapArea node={n()} width={wide()} name={name(n().id)} campaign={props.campaign} facts={props.facts!} here={props.here === n().id} shown={props.shown === n().id} visited={props.visited.includes(n().id)} onPress={() => props.onArea(n().id)} />}
                </Each>
              </View>
            </Scroll>
          )}
        </If>
      </View>
      <If when={map()}>
        <View class="flex-row flex-wrap gap-x-3 gap-y-1">
          <Legend icon="map-pin" label={t("leveling.here")} />
          <Legend icon="flag" label={t("leveling.town")} />
          <Legend icon="route" label={t("leveling.waypoint")} />
          <Each of={(["boss", "treasure", ...REWARDS] as AreaMark[]).filter((k) => areas().some((id) => marksOf(props.facts!, id, kinds()).includes(k)))} key={(k) => k}>
            {(k) => <Legend icon={MARK_ICON[k()]} label={markName(k())} />}
          </Each>
        </View>
      </If>
    </Card>
  );
}

const Legend = (props: { icon: IconName; label: string }) => (
  <View class="flex-row items-center gap-1">
    <Icon name={props.icon} size="xs" tone="muted" />
    <Text class="text-[11px] text-muted-foreground">{props.label}</Text>
  </View>
);

/** An area on the map: its circle (where the player is, a town, a waypoint), its name, the marks of what is there. */
function MapArea(props: { node: Node; width: number; name: string; campaign: Campaign; facts: Facts; here: boolean; shown: boolean; visited: boolean; onPress: () => void }) {
  const area = () => props.campaign.areas[props.node.id];
  const icon = (): IconName | null => (props.here ? "map-pin" : area().town ? "flag" : area().wp ? "route" : null);
  const marks = () => marksOf(props.facts, props.node.id, kinds());
  const label = () =>
    [props.name, props.here && t("leveling.here"), props.visited && !props.here && t("leveling.visited"), area().town && t("leveling.town"), area().wp && t("leveling.waypoint"), ...marks().map(markName)].filter(Boolean).join(", ");
  return (
    <View
      role="button"
      accessibilityLabel={label()}
      accessibilityState={{ selected: props.shown }}
      onPress={props.onPress}
      testID={`act-area-${props.node.id}`}
      class="group absolute cursor-pointer items-center gap-0.5 rounded-sm focus-visible:ring-2 focus-visible:ring-ring"
      style={{ left: props.node.col * props.width, top: props.node.row * CELL.height, width: props.width, height: CELL.height - 4, paddingTop: CELL.middle - 14 }}
    >
      <View class={`size-7 items-center justify-center rounded-full border-2 ${props.here ? "border-primary bg-primary" : props.shown ? "border-primary bg-accent" : props.visited ? "border-primary/60 bg-card" : "border-border bg-card"}`}>
        <If when={icon()}>{(i) => <Icon name={i()} size="sm" tone={props.here ? "on-primary" : props.visited || area().town ? "primary" : "muted"} />}</If>
      </View>
      <View class={`max-w-full rounded-sm px-1 ${props.shown ? "bg-accent" : "bg-card"}`}>
        <Text class={`line-clamp-2 text-center text-[11px] leading-[13px] ${props.here || props.shown ? "font-semibold text-primary" : props.visited ? "text-muted-foreground" : "text-foreground"}`}>{props.name}</Text>
      </View>
      <If when={marks().length}>
        <View class="flex-row gap-0.5 bg-card">
          <Each of={marks()} key={(k) => k}>
            {(k) => <Icon name={MARK_ICON[k()]} size="xs" tone="muted" />}
          </Each>
        </View>
      </If>
    </View>
  );
}

/** The areas before `id` the player has not been to, each a way to it. */
export function NotBeen(props: { campaign: Campaign; facts: Facts; id: string; visited: string[]; onArea: (id: string) => void }) {
  const missed = () => missedBefore(props.campaign, props.facts, props.campaign.acts.find((a) => a.areas.includes(props.id))?.areas ?? [], props.id, new Set([...props.visited, props.id]));
  return (
    <If when={missed().length}>
      <View class="flex-row flex-wrap items-center gap-x-3 gap-y-1 rounded-sm bg-warning/15 px-2 py-1.5" testID="leveling-missed">
        <Text class="text-sm text-warning">{t("leveling.notBeen")}</Text>
        <Each of={missed()} key={(id) => id}>
          {(id) => <AreaLink campaign={props.campaign} id={id()} onArea={props.onArea} />}
        </Each>
      </View>
    </If>
  );
}

const Heading = (props: { text: string }) => <Text class="text-xs font-semibold text-primary">{props.text}</Text>;

/** What the guide says to do in an area later, each part headed by what comes before it. */
export function LaterSteps(props: { campaign: Campaign; file: GuideFile; id: string; now: string; onArea: (id: string) => void }) {
  const act = () => props.campaign.areas[props.id]?.act;
  const links = computed(() => areaLinks(props.campaign, act()));
  const list = () => laterGuides(props.file, props.id, act(), act() ? presetUsed(props.campaign.game).routes[act()!] : undefined).filter((l) => textIn(l.text, lang()) !== props.now);
  return (
    <Each of={list()}>
      {(l) => (
        <View class="gap-1" testID="leveling-later">
          <View class="flex-row flex-wrap items-center gap-2 border-t border-border pt-2">
            <Text class="text-xs font-semibold text-muted-foreground">
              {l().visit ? t("leveling.laterVisit", { n: l().visit! }) : l().areas.length ? t("leveling.laterArea") : t("leveling.laterSpeaker", { name: l().speakers.map((s) => s[lang()] ?? s.en ?? "").join(", ") })}
            </Text>
            <Each of={l().areas} key={(id) => id}>
              {(id) => <AreaLink campaign={props.campaign} id={id()} onArea={props.onArea} />}
            </Each>
          </View>
          <GuideText text={textIn(l().text, lang())} link={links()} onArea={props.onArea} />
        </View>
      )}
    </Each>
  );
}

/** What is in an area: its quests (a town: its act's) and what they give, its bosses, points and recipes, where it
 * leads. */
export function AreaFactsList(props: { campaign: Campaign; facts: Facts; id: string; onArea: (id: string) => void }) {
  const f = () => props.facts.areas[props.id];
  const area = () => props.campaign.areas[props.id];
  const quests = () => (area().town ? questsOfAct(props.facts, area().act) : questsIn(props.facts, props.id).map((q) => ({ ...q, areas: [] as string[] })));
  // a boss is said once, by its name; a point that gives something always shows
  const points = () => {
    const seen = new Set(f()?.bosses?.map((b) => b.en));
    return (f()?.points ?? []).filter((p) => p.gives.length || (!seen.has(p.name.en) && seen.add(p.name.en)));
  };
  return (
    <View class="gap-3">
      <If when={quests().length}>
        <View class="gap-1.5" testID="leveling-quests">
          <Heading text={area().town ? t("leveling.actQuests") : t("leveling.quests")} />
          <Each of={quests()} key={(q) => q.key}>
            {(q) => (
              <View class="flex-row flex-wrap items-center gap-x-2 gap-y-1">
                <Text class="text-sm text-foreground">{nameIn(q().name, lang())}</Text>
                <Each of={q().areas} key={(id) => id}>
                  {(id) => <AreaLink campaign={props.campaign} id={id()} onArea={props.onArea} />}
                </Each>
                <If when={q().optional}>
                  <Badge label={t("leveling.optional")} />
                </If>
                <RewardTags rewards={q().rewards ?? []} />
              </View>
            )}
          </Each>
        </View>
      </If>
      <If when={f()?.bosses?.length}>
        <View class="gap-1">
          <Heading text={t("leveling.bosses")} />
          <Text class="text-sm text-foreground">{f()!.bosses!.map((b) => nameIn(b, lang())).join(" · ")}</Text>
        </View>
      </If>
      <If when={points().length}>
        <View class="gap-1.5">
          <Heading text={t("leveling.points")} />
          <View class="flex-row flex-wrap items-center gap-x-4 gap-y-1">
            <Each of={points()}>
              {(p) => (
                <View class="flex-row flex-wrap items-center gap-2">
                  <Text class="text-sm text-foreground">{nameIn(p().name, lang())}</Text>
                  <RewardTags rewards={p().gives} />
                </View>
              )}
            </Each>
          </View>
        </View>
      </If>
      <If when={f()?.recipes?.length && kinds().has("recipe")}>
        <View class="gap-1.5">
          <Heading text={t("leveling.recipe")} />
          <View class="flex-row flex-wrap gap-2">
            <RewardTags rewards={rewardsIn(props.facts, props.id, new Set(["recipe"]))} />
          </View>
        </View>
      </If>
      <If when={f()?.to.length}>
        <View class="gap-1">
          <Heading text={t("leveling.leadsTo")} />
          <View class="flex-row flex-wrap gap-x-4 gap-y-1">
            <Each of={f()!.to} key={(id) => id}>
              {(id) => <AreaLink campaign={props.campaign} id={id()} onArea={props.onArea} />}
            </Each>
          </View>
        </View>
      </If>
    </View>
  );
}

/** The player's own note on an area, kept as it is typed. */
export function AreaNote(props: { campaign: Campaign; id: string }) {
  return (
    <View class="gap-1" testID="leveling-note">
      <Heading text={t("leveling.note")} />
      <TextArea value={noteOn(props.campaign.game, props.id)} onChange={(v) => setNote(props.campaign.game, props.id, v)} placeholder={t("leveling.noteHint")} accessibilityLabel={t("leveling.note")} class="min-h-14" />
    </View>
  );
}
