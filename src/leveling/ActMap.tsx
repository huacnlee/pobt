// The act's map: the way through the act as the story goes (core/act-route.ts), its areas one after another in rows
// that turn at the card's edge, in any width; what may be skipped under the area it is entered from. Each area shows its
// level against the character's, what is there, and whether the player has been, is, or goes next there; resting on it
// says the rest, pressing it opens its page. Above it, the painting the game loads the area shown with, where the
// player's client has it (campaign-art.ts).
import { Canvas, computed, effect, Image, type JSX, signal, Text, token, untracked, View } from "nsh";
import { t } from "nsh/i18n";
import { Badge, Card, Checkbox, HoverCard, Icon, IconButton, Popover, ProgressBar, Segmented, Select } from "../ui";
import { language } from "../editor/i18n";
import { actName, MARK_ICON, markName, rewardKinds, RewardTags } from "./Areas";
import { artOf, dropArt, wantArt } from "./campaign-art";
import { actRoute, layRoute, nextOf, type RouteLayout, type Side, type Spot, STATION, stationOf } from "./core/act-route";
import { type Campaign, type Lang, nameIn } from "./core/campaign";
import { type AreaMark, type Facts, marksOf, missedBefore, questsIn, REWARDS, type RewardKind, rewardsIn } from "./core/facts";
import { xpRating } from "./core/xp";
import { changeLevelingSettings, levelingSettings } from "./settings";

const lang = (): Lang => (language() ?? "en") as Lang;

/** The game's picture of a mark; one with none has POBT's icon. */
const MARK_ART: Partial<Record<AreaMark, string>> = {
  boss: "map/Boss",
  treasure: "map/Chest",
  passive: "reward/Book",
  gem: "reward/SkillGem",
  bonus: "reward/SpiritDraught",
  unlock: "reward/CraftingBench",
  item: "reward/Charms",
  currency: "reward/ArtificersOrb",
  gold: "reward/Gold",
};
const ACT_BOSS = "map/ActBoss";
/** What a player who left it behind may want to go back for: it stays with the character. */
const LASTING: AreaMark[] = ["passive", "bonus"];

/** The circle of an area, and where its middle is from the station's top. */
const CIRCLE = 40;
const MIDDLE = 24;
/** How far from a cell's edge a row's turn runs. */
const EDGE = 5;

/** A mark, as the game draws it where its picture is here. */
function MarkIcon(props: { mark: AreaMark; art?: string; size: number }) {
  const name = () => props.art ?? MARK_ART[props.mark];
  return (
    <If when={artOf(name())} else={<Icon name={MARK_ICON[props.mark]} size="xs" tone="muted" />}>
      {(src) => <Image src={src()} style={{ width: props.size, height: props.size, objectFit: "contain" }} class="rounded-sm" onError={() => dropArt(name()!)} />}
    </If>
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

interface MapProps {
  campaign: Campaign;
  facts: Facts | undefined;
  act: string;
  acts: string[];
  /** The character's level, once the log says one. */
  level: number | null;
  here: string | undefined;
  shown: string | undefined;
  visited: ReadonlySet<string>;
  onAct: (act: string) => void;
  onArea: (id: string) => void;
}

/** What the map says of an area for this player. */
interface Look {
  here: boolean;
  shown: boolean;
  visited: boolean;
  next: boolean;
  optional: boolean;
  /** Passed by: the way to where they are goes through it, or it gives what stays with the character. */
  missed: boolean;
  /** Too high for the character by the experience penalty. */
  high: boolean;
}

/** The act chosen: its map, its areas to press or to choose by name. */
export function ActCard(props: MapProps) {
  const entry = () => props.campaign.acts.find((a) => a.act === props.act);
  const areas = () => entry()?.areas ?? [];
  const missions = () => entry()?.missions ?? [];
  const name = (id: string) => nameIn(props.campaign.areas[id].name, lang());
  const route = computed(() => (props.facts ? actRoute(props.campaign, props.facts, props.act) : null));
  const room = signal(0);
  const laid = computed(() => (route() && room() ? layRoute(route()!, room()) : null));
  const marks = (id: string) => (props.facts ? marksOf(props.facts, id, rewardKinds()) : []);
  const at = computed(() => stationOf(route() ?? [], props.here));
  const next = computed(() => nextOf(route() ?? [], props.here, props.visited));
  const missed = computed(() => {
    const out = new Set<string>();
    if (at() < 0 || !props.facts) return out;
    for (const id of missedBefore(props.campaign, props.facts, areas(), props.here!, new Set([...props.visited, props.here!]))) out.add(id);
    for (const s of route()!.slice(0, at() + 1))
      for (const { id } of [s, ...s.sides]) if (id !== props.here && !props.visited.has(id) && marks(id).some((m) => LASTING.includes(m))) out.add(id);
    return out;
  });
  const look = (id: string, optional = false): Look => {
    const visited = props.visited.has(id);
    const { level, town } = props.campaign.areas[id];
    return { here: props.here === id, shown: props.shown === id, visited, next: next() === id, optional, missed: missed().has(id), high: !visited && !town && props.level !== null && xpRating(props.level, level) === "high" };
  };
  // the painting of the area shown, when it is of this act; else of the act's first
  const painted = () => (props.shown && (areas().includes(props.shown) || missions().includes(props.shown)) ? props.shown : areas()[0]);
  const painting = () => {
    const art = props.campaign.areas[painted()]?.art;
    return art && `painting/${art}`;
  };
  // only Path of Exile 2's data names its paintings: its client is the one read
  effect(() => {
    const art = painting();
    if (props.campaign.game === "poe2") untracked(() => wantArt([...Object.values(MARK_ART), ACT_BOSS, ...(art ? [art] : [])]));
  });
  const been = () => areas().filter((id) => props.visited.has(id)).length;
  const shownMarks = () => (["boss", "treasure", ...REWARDS] as AreaMark[]).filter((k) => [...areas(), ...missions()].some((id) => marks(id).includes(k)));
  const area = (id: string, optional?: boolean): OnMap => ({ campaign: props.campaign, facts: props.facts!, id, name: name(id), look: look(id, optional), marks: marks(id), level: props.level, onPress: () => props.onArea(id) });
  return (
    <Card title={t("leveling.actMap")} bodyClass="p-0" testID="leveling-act" actions={<RewardChoice />}>
      <View class="min-h-32 justify-end overflow-hidden border-b border-border bg-game-tip">
        <If when={artOf(painting())}>
          {(src) => (
            <View class="absolute inset-0" testID="act-painting">
              <Image src={src()} class="absolute inset-0" style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "50% 45%" }} onError={() => dropArt(painting()!)} />
              <View class="absolute inset-0" style={{ backgroundImage: "linear-gradient(90deg, rgba(0,0,0,0.75), rgba(0,0,0,0.25) 55%, rgba(0,0,0,0.6))" }} />
            </View>
          )}
        </If>
        <View class="flex-row flex-wrap items-end justify-between gap-x-6 gap-y-2 p-4">
          <View class="min-w-48 gap-1.5">
            <Text class="font-display text-2xl text-gold">{actName(props.act)}</Text>
            <Text class="text-xs text-banner-foreground">{t("leveling.been", { n: been(), all: areas().length })}</Text>
            <View class="w-48">
              <ProgressBar value={areas().length ? been() / areas().length : 0} accessibilityLabel={t("leveling.been", { n: been(), all: areas().length })} />
            </View>
          </View>
          <If when={next()}>
            {(id) => (
              <View role="button" accessibilityLabel={`${t("leveling.next")}: ${name(id())}`} onPress={() => props.onArea(id())} testID="act-next" class="cursor-pointer flex-row items-center gap-2 rounded-sm border border-game-tip-edge bg-game-tip px-3 py-1.5 hover:border-trim-hi focus-visible:ring-2 focus-visible:ring-ring">
                <Text class="text-xs text-banner-foreground">{t("leveling.next")}</Text>
                <Text class="text-sm font-semibold text-gold">{name(id())}</Text>
              </View>
            )}
          </If>
        </View>
      </View>
      <View class="gap-3 p-4">
        <View class="flex-row flex-wrap items-center gap-3">
          <Segmented label={t("leveling.acts")} items={props.acts.map((a) => ({ value: a, label: a }))} value={props.act} onChange={props.onAct} />
          <View class="w-64">
            <Select
              label={t("leveling.area")}
              placeholder={t("leveling.area")}
              options={[...areas(), ...missions()].map((id) => ({ value: id, title: name(id) }))}
              value={props.shown && [...areas(), ...missions()].includes(props.shown) ? props.shown : null}
              onChange={props.onArea}
            />
          </View>
        </View>
        <View onLayout={(e) => room.set(Math.floor(e.bounds.size.width))}>
          <If when={route()} else={<Text class="text-sm text-muted-foreground">{t("leveling.noActMap")}</Text>}>
            <If when={laid()}>
              {(l) => (
                <View style={{ height: l().height }} testID="act-map">
                  <Way layout={l()} visited={props.visited} here={at()} />
                  <Each of={l().spots} key={(s) => s.id}>
                    {(s) => {
                      const at = computed(() => area(s().id));
                      return (
                        <View class="absolute items-center" style={{ left: s().col * l().cell, top: s().top, width: l().cell }}>
                          <StationArea at={at()} width={l().cell} />
                          <Each of={s().sides} key={(x: Side) => x.id}>
                            {(x) => <SideArea at={() => area(x().id, true)} style={{ width: l().cell - 4 * EDGE, height: STATION.side, paddingLeft: Math.min(x().depth, 3) * 8 }} />}
                          </Each>
                        </View>
                      );
                    }}
                  </Each>
                </View>
              )}
            </If>
          </If>
        </View>
        <If when={missions().length && props.facts}>
          <View class="gap-1.5 border-t border-border pt-3" testID="act-missions">
            <Text class="text-xs font-semibold text-muted-foreground">{t("leveling.missions")}</Text>
            <View class="flex-row flex-wrap gap-2">
              <Each of={missions()} key={(id) => id}>
                {(id) => <SideArea at={() => area(id())} style={{ height: STATION.side }} />}
              </Each>
            </View>
          </View>
        </If>
        <If when={route()}>
          <View class="flex-row flex-wrap items-center gap-x-3 gap-y-1">
            <Key label={t("leveling.here")}><View class="size-3 rounded-full bg-primary" /></Key>
            <Key label={t("leveling.visited")}><View class="size-3 rounded-full border-2 border-primary/60 bg-accent" /></Key>
            <Key label={t("leveling.missed")}><View class="size-3 rounded-full border-2 border-warning" /></Key>
            <Key label={t("leveling.optional")}><View class="h-3 w-4 rounded-sm border border-dashed border-border" /></Key>
            <Key label={t("leveling.fromTown")}><View class="h-0 w-4 border-t-2 border-dashed border-border" /></Key>
            <Key label={t("leveling.town")}><Icon name="flag" size="xs" tone="muted" /></Key>
            <Key label={t("leveling.waypoint")}><Icon name="route" size="xs" tone="muted" /></Key>
            <Each of={shownMarks()} key={(k) => k}>
              {(k) => <Key label={markName(k())}><MarkIcon mark={k()} size={16} /></Key>}
            </Each>
          </View>
        </If>
      </View>
    </Card>
  );
}

const Key = (props: { label: string; children?: JSX.Element }) => (
  <View class="flex-row items-center gap-1">
    {props.children}
    <Text class="text-[11px] text-muted-foreground">{props.label}</Text>
  </View>
);

/** The way between the stations: whole where one is walked to from the other, broken where the player goes back to the
 * town or a waypoint first; gold as far as they have been. */
function Way(props: { layout: RouteLayout; visited: ReadonlySet<string>; here: number }) {
  return (
    <Canvas
      class="absolute inset-0"
      draw={(cx) => {
        const { spots, cell } = props.layout;
        const x = (s: Spot) => (s.col + 0.5) * cell;
        const y = (s: Spot) => s.top + MIDDLE;
        cx.lineWidth = 2;
        for (let i = 1; i < spots.length; i++) {
          const [a, b] = [spots[i - 1], spots[i]];
          const been = props.visited.has(a.id) && props.visited.has(b.id);
          const color = been ? token("primary") : props.here === i - 1 ? token("trim-hi") : token("border");
          cx.strokeStyle = color;
          cx.fillStyle = color;
          cx.setLineDash(b.linked ? [] : [5, 5]);
          cx.beginPath();
          cx.moveTo(x(a), y(a));
          if (a.row === b.row) {
            cx.lineTo(x(b), y(b));
            cx.stroke();
          } else {
            // round the end of the row, clear of what is under the area
            const edge = a.row % 2 ? a.col * cell + EDGE : (a.col + 1) * cell - EDGE;
            cx.lineTo(edge, y(a));
            cx.lineTo(edge, y(b));
            cx.lineTo(x(b), y(b));
            cx.stroke();
          }
          // which way it goes
          cx.setLineDash([]);
          cx.beginPath();
          if (a.row === b.row) {
            const d = b.col > a.col ? 1 : -1;
            const mid = (x(a) + x(b)) / 2;
            cx.moveTo(mid + 5 * d, y(a));
            cx.lineTo(mid - 4 * d, y(a) - 5);
            cx.lineTo(mid - 4 * d, y(a) + 5);
          } else {
            const edge = a.row % 2 ? a.col * cell + EDGE : (a.col + 1) * cell - EDGE;
            const mid = (y(a) + y(b)) / 2;
            cx.moveTo(edge, mid + 5);
            cx.lineTo(edge - 5, mid - 4);
            cx.lineTo(edge + 5, mid - 4);
          }
          cx.fill();
        }
      }}
    />
  );
}

/** An area as the map shows it. */
interface OnMap {
  campaign: Campaign;
  facts: Facts;
  id: string;
  name: string;
  look: Look;
  marks: AreaMark[];
  level: number | null;
  onPress: () => void;
}

/** What a reader says of an area on the map. */
const labelOf = (p: OnMap) => {
  const area = p.campaign.areas[p.id];
  return [
    p.name,
    p.look.here && t("leveling.here"),
    p.look.visited && !p.look.here && t("leveling.visited"),
    p.look.next && t("leveling.next"),
    p.look.missed && t("leveling.missed"),
    p.look.optional && t("leveling.optional"),
    area.town ? t("leveling.town") : t("leveling.areaLevel", { level: area.level }),
    area.wp && t("leveling.waypoint"),
    ...p.marks.map(markName),
  ]
    .filter(Boolean)
    .join(", ");
};

/** The game's crowned head for the act's last boss. */
const markArt = (p: OnMap, mark: AreaMark) => (mark === "boss" && p.facts.areas[p.id]?.points?.some((x) => x.icon === "ActBoss") ? ACT_BOSS : undefined);

/** An area of the way: its circle with its level (a pin where the player is, a town's flag), its name, what is there. */
function StationArea(props: { at: OnMap; width: number }) {
  const area = () => props.at.campaign.areas[props.at.id];
  const circle = () =>
    props.at.look.here ? "border-primary bg-primary" : props.at.look.missed ? "border-warning bg-card" : props.at.look.next ? "border-trim-hi bg-card" : props.at.look.visited ? "border-primary/60 bg-accent" : "border-border bg-card";
  return (
    <HoverCard cardClass="w-80" content={() => <AreaCard at={props.at} />}>
      <View
        role="button"
        accessibilityLabel={labelOf(props.at)}
        accessibilityState={{ selected: props.at.look.shown }}
        onPress={props.at.onPress}
        testID={`act-area-${props.at.id}`}
        class="group cursor-pointer items-center gap-0.5 rounded-sm focus-visible:ring-2 focus-visible:ring-ring"
        style={{ width: props.width - 4 * EDGE, height: STATION.height, paddingTop: MIDDLE - CIRCLE / 2 }}
      >
        <View class={`items-center justify-center rounded-full border-2 group-hover:border-trim-hi ${circle()}`} style={{ width: CIRCLE, height: CIRCLE }}>
          <If when={props.at.look.here || area().town} else={<Text class={`font-mono text-sm tabular-nums ${props.at.look.high ? "text-warning" : props.at.look.visited ? "text-muted-foreground" : "text-foreground"}`}>{String(area().level)}</Text>}>
            <Icon name={props.at.look.here ? "map-pin" : "flag"} size="md" tone={props.at.look.here ? "on-primary" : "primary"} />
          </If>
        </View>
        <If when={area().wp && !props.at.look.here}>
          <View class="absolute rounded-full bg-card p-0.5" style={{ top: MIDDLE + 6, left: props.width / 2 - 2 * EDGE + 8 }}>
            <Icon name="route" size="xs" tone={props.at.look.visited ? "primary" : "muted"} />
          </View>
        </If>
        <If when={props.at.look.next}>
          <View class="absolute top-0 rounded-sm bg-primary px-1" style={{ left: props.width / 2 - 2 * EDGE + 14 }}>
            <Text class="text-[10px] font-semibold text-primary-foreground">{t("leveling.next")}</Text>
          </View>
        </If>
        <View class={`max-w-full rounded-sm px-1 ${props.at.look.shown ? "bg-accent" : ""}`}>
          <Text class={`line-clamp-2 text-center text-xs leading-[14px] ${props.at.look.here || props.at.look.shown ? "font-semibold text-primary" : props.at.look.visited ? "text-muted-foreground" : "text-foreground"}`}>{props.at.name}</Text>
        </View>
        <If when={props.at.marks.length}>
          <View class="flex-row items-center gap-0.5">
            <Each of={props.at.marks.slice(0, 5)} key={(k) => k}>
              {(k) => <MarkIcon mark={k()} art={markArt(props.at, k())} size={18} />}
            </Each>
          </View>
        </If>
      </View>
    </HoverCard>
  );
}

/** An area off the way, in its place. */
function SideArea(props: { at: () => OnMap; style: { width?: number; height: number; paddingLeft?: number } }) {
  const at = computed(() => props.at());
  return (
    <View style={props.style}>
      <AreaChip at={at()} />
    </View>
  );
}

/** An area off the way (one that may be skipped, a league's mission): a small tag with its level and what is there. */
function AreaChip(props: { at: OnMap }) {
  const edge = () => (props.at.look.here ? "border-primary bg-primary/20" : props.at.look.missed ? "border-warning" : props.at.look.visited ? "border-primary/60 bg-accent" : "border-dashed border-border");
  return (
    <HoverCard cardClass="w-80" content={() => <AreaCard at={props.at} />}>
      <View
        role="button"
        accessibilityLabel={labelOf(props.at)}
        accessibilityState={{ selected: props.at.look.shown }}
        onPress={props.at.onPress}
        testID={`act-area-${props.at.id}`}
        class={`h-[22px] cursor-pointer flex-row items-center gap-1 rounded-sm border px-1.5 hover:border-trim-hi focus-visible:ring-2 focus-visible:ring-ring ${edge()}`}
      >
        <If when={props.at.look.here} else={<Text class={`font-mono text-[10px] tabular-nums ${props.at.look.high ? "text-warning" : "text-muted-foreground"}`}>{String(props.at.campaign.areas[props.at.id].level)}</Text>}>
          <Icon name="map-pin" size="xs" tone="primary" />
        </If>
        <Text class={`shrink truncate text-[11px] ${props.at.look.here || props.at.look.shown ? "font-semibold text-primary" : props.at.look.visited ? "text-muted-foreground" : "text-foreground"}`}>{props.at.name}</Text>
        <Each of={props.at.marks.slice(0, 2)} key={(k) => k}>
          {(k) => <MarkIcon mark={k()} art={markArt(props.at, k())} size={14} />}
        </Each>
      </View>
    </HoverCard>
  );
}

/** What resting on an area says: how it stands for the player, its bosses, its quests and all it gives. */
function AreaCard(props: { at: OnMap }) {
  const area = () => props.at.campaign.areas[props.at.id];
  const bosses = () => props.at.facts.areas[props.at.id]?.bosses ?? [];
  const quests = () => questsIn(props.at.facts, props.at.id);
  const gives = () => rewardsIn(props.at.facts, props.at.id, rewardKinds());
  const status = () => (props.at.look.here ? t("leveling.here") : props.at.look.next ? t("leveling.next") : props.at.look.missed ? t("leveling.missed") : props.at.look.visited ? t("leveling.visited") : null);
  return (
    <View class="gap-2 py-1" testID="act-area-card">
      <Text class="font-display text-base text-primary">{props.at.name}</Text>
      <View class="flex-row flex-wrap items-center gap-1.5">
        <If when={status()}>{(s) => <Badge label={s()} tone={props.at.look.missed ? "warning" : "primary"} />}</If>
        <If when={!area().town}>
          <Badge label={t("leveling.areaLevel", { level: area().level })} tone={props.at.look.high ? "warning" : "neutral"} />
        </If>
        <If when={props.at.look.optional}><Badge label={t("leveling.optional")} /></If>
        <If when={area().town}><Badge label={t("leveling.town")} icon="flag" /></If>
        <If when={area().wp}><Badge label={t("leveling.waypoint")} icon="route" /></If>
      </View>
      <If when={props.at.look.high}>
        <Text class="text-xs text-warning">{t("leveling.tooHigh", { level: props.at.level ?? 0 })}</Text>
      </If>
      <If when={bosses().length}>
        <View class="gap-0.5">
          <Text class="text-xs font-semibold text-muted-foreground">{t("leveling.bosses")}</Text>
          <Text class="text-sm text-popover-foreground">{bosses().map((b) => nameIn(b, lang())).join(" · ")}</Text>
        </View>
      </If>
      <If when={quests().length}>
        <View class="gap-0.5">
          <Text class="text-xs font-semibold text-muted-foreground">{t("leveling.quests")}</Text>
          <Text class="text-sm text-popover-foreground">{quests().map((q) => nameIn(q.name, lang())).join(" · ")}</Text>
        </View>
      </If>
      <If when={gives().length}>
        <View class="flex-row flex-wrap gap-1.5">
          <RewardTags rewards={gives()} />
        </View>
      </If>
    </View>
  );
}
