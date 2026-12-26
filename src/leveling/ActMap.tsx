// The act's map: the way through the act as the story goes (core/act-route.ts), a road over the act's own land, its
// areas one after another in rows that turn at the card's edge, in any width; what may be skipped hangs under the area
// it is entered from. The game's world map differs from one character to another, so this is its road, not its layout.
// Each area is the game's medallion of its kind, or the face of the boss whose lair it is, with its name, its level
// against the character's, its boss and what it gives in words; where the player is, goes next and passed by stand out.
// Resting on an area says the rest, pressing it opens its page.
import { Canvas, computed, effect, Image, type JSX, signal, Text, token, untracked, View } from "nsh";
import { t } from "nsh/i18n";
import { Badge, Checkbox, HoverCard, Icon, IconButton, Popover, ProgressBar, Segmented, Select } from "../ui";
import { language } from "../editor/i18n";
import { actName, rewardKinds } from "./Areas";
import { artOf, dropArt, wantArt } from "./campaign-art";
import { type ActPlan, type Lasting, layRoute, type RouteLayout, type Side, type Spot, STATION } from "./core/act-route";
import { type Campaign, type Lang, nameIn } from "./core/campaign";
import { type AreaMark, type Facts, marksOf, questsIn, REWARDS, type RewardKind, rewardsIn } from "./core/facts";
import { xpRating } from "./core/xp";
import { Art, BossPanel, hasLast, MarkPicture, markName, Medallion, RewardLine, RewardPicture } from "./pictures";
import { changeLevelingSettings, levelingSettings } from "./settings";

const lang = (): Lang => (language() ?? "en") as Lang;

/** An area's medallion, and where its middle is from the station's top: under the player's own mark. */
const MEDALLION = 64;
const MIDDLE = 46;
/** How far from a cell's edge a row's turn runs. */
const EDGE = 8;
/** The heights of what stands under a medallion. */
const HEAD = MIDDLE + MEDALLION / 2 + 10;
const NAME = 42;
const LINE = 34;
const ICONS = 32;
/** A boss's name takes one line, or two. */
const BOSS = 17;
const bossLines = (name: string) => ([...name].reduce((w, c) => w + (c > "\u2e7f" ? 12 : 6.2), 0) > STATION.width - 4 * EDGE - 12 ? 2 : 1);
/** The gifts a station has room for in words; the rest are in its card. */
const GIFTS = 2;

/** The kinds of reward to show, chosen in a popover; its button lit when some are left out. */
export function RewardChoice() {
  const all = () => levelingSettings().rewards;
  const set = (kind: RewardKind, on: boolean) => changeLevelingSettings({ rewards: REWARDS.filter((k) => (k === kind ? on : all().includes(k))) });
  return (
    <Popover trigger={<IconButton icon="filter" size="sm" label={t("leveling.rewards")} selected={all().length < REWARDS.length} testID="leveling-rewards" />} align="end" class="w-60 p-2">
      <Text class="px-2 pb-1 text-xs font-medium text-muted-foreground">{t("leveling.rewards")}</Text>
      <Each of={[...REWARDS]} key={(k) => k}>
        {(k) => (
          <Checkbox label={markName(k())} checked={all().includes(k())} onChange={(on) => set(k(), on)}>
            <View class="flex-row items-center gap-2">
              <MarkPicture mark={k()} size={24} />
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
  /** The act chosen, for this player. */
  plan: ActPlan | undefined;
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

/** How an area stands for this player, the first that holds: where they are, where to go next, passed by though it was
 * on the way or gives what stays with the character, been to, or none of them. */
export type Standing = "here" | "next" | "missed" | "been" | "ahead";
export const standing = (plan: ActPlan | undefined, id: string, here: string | undefined, visited: ReadonlySet<string>): Standing =>
  id === here ? "here" : plan?.next === id ? "next" : plan?.missed.has(id) ? "missed" : visited.has(id) ? "been" : "ahead";
export const standingName: Record<Standing, () => string | null> = {
  here: () => t("leveling.here"),
  next: () => t("leveling.next"),
  missed: () => t("leveling.missed"),
  been: () => t("leveling.visited"),
  ahead: () => null,
};

/** An area as the map shows it. */
interface OnMap {
  campaign: Campaign;
  facts: Facts;
  id: string;
  name: string;
  standing: Standing;
  shown: boolean;
  visited: boolean;
  optional: boolean;
  /** Too high for the character by the experience penalty. */
  high: boolean;
  marks: AreaMark[];
  /** What it gives that stays with the character. */
  gifts: Lasting[];
  level: number | null;
  onPress: () => void;
}

/** The act chosen: its land and plate, what it still gives, its map; its areas to press or to choose by name. */
export function ActCard(props: MapProps) {
  const entry = () => props.campaign.acts.find((a) => a.act === props.act);
  const areas = () => entry()?.areas ?? [];
  const missions = () => entry()?.missions ?? [];
  const name = (id: string) => nameIn(props.campaign.areas[id].name, lang());
  const route = () => props.plan?.route;
  const marks = (id: string) => (props.facts ? marksOf(props.facts, id, rewardKinds()) : []);
  const lasting = () => (props.plan?.lasting ?? []).filter((l) => rewardKinds().has(l.reward.kind));
  const gifts = (id: string) => lasting().filter((l) => l.area === id);
  // what a station says under its name, and so how tall it is
  const others = (id: string) => marks(id).filter((m) => m !== "boss" && !gifts(id).some((l) => l.reward.kind === m));
  const boss = (id: string) => {
    const b = props.facts?.areas[id]?.bosses?.at(-1);
    return b && nameIn(b, lang());
  };
  const tall = (id: string) => HEAD + NAME + (boss(id) ? bossLines(boss(id)!) * BOSS + 2 : 0) + Math.min(gifts(id).length, GIFTS) * LINE + (others(id).length ? ICONS : 0);
  const room = signal(0);
  const laid = computed(() => (route() && room() ? layRoute(route()!, room(), tall) : null));
  const area = (id: string, optional = false): OnMap => {
    const { level, town } = props.campaign.areas[id];
    return {
      campaign: props.campaign,
      facts: props.facts!,
      id,
      name: name(id),
      standing: standing(props.plan, id, props.here, props.visited),
      shown: props.shown === id,
      visited: props.visited.has(id),
      optional,
      high: !props.visited.has(id) && !town && props.level !== null && xpRating(props.level, level) === "high",
      marks: marks(id),
      gifts: gifts(id),
      level: props.level,
      onPress: () => props.onArea(id),
    };
  };
  // the act's land; one that has no picture of it, the painting of its first area outside the town
  const poe2 = () => props.campaign.game === "poe2";
  const land = () => (poe2() ? [`land/${props.act}`, ...areas().slice(0, 2).reverse().map((id) => props.campaign.areas[id].art && `painting/${props.campaign.areas[id].art}`)] : []);
  const plate = () => (poe2() ? `plate/${props.act}` : undefined);
  effect(() => {
    const names = [...land(), plate()].filter((n) => n !== undefined);
    untracked(() => wantArt(names));
  });
  const wide = () => room() >= 1040;
  const been = () => areas().filter((id) => props.visited.has(id)).length;
  const about = () => (entry()?.about ? nameIn(entry()!.about, lang()) : "");
  const Plate = () => (
    <View class="items-center justify-center" style={{ width: 480, height: artOf(plate()) ? 168 : 96 }} testID="act-plate">
      <If
        when={artOf(plate())}
        else={
          <View class="items-center gap-1">
            <Text class="font-display text-3xl text-gold">{actName(props.act)}</Text>
            <Text class="max-w-[440px] text-center text-sm text-banner-foreground">{about()}</Text>
          </View>
        }
      >
        {(src) => (
          <>
            <Image src={src()} class="absolute" style={{ top: 0, left: 0, width: 480, height: 176 }} onError={() => dropArt(src())} />
            <View class="absolute items-center justify-center" style={{ top: 57, left: 150, width: 180, height: 24 }}>
              <Text class="font-display text-lg leading-6 text-gold">{actName(props.act)}</Text>
            </View>
            <View class="absolute items-center justify-center" style={{ top: 85, left: 60, width: 360, height: 34 }}>
              <Text class="line-clamp-2 text-center text-xs leading-4 text-banner-foreground">{about()}</Text>
            </View>
          </>
        )}
      </If>
    </View>
  );
  const Choose = () => (
    <View class="min-w-64 max-w-sm flex-1 gap-2">
      <Segmented label={t("leveling.acts")} items={props.acts.map((a) => ({ value: a, label: a }))} value={props.act} onChange={props.onAct} />
      <Select
        label={t("leveling.area")}
        placeholder={t("leveling.area")}
        options={[...areas(), ...missions()].map((id) => ({ value: id, title: name(id) }))}
        value={props.shown && [...areas(), ...missions()].includes(props.shown) ? props.shown : null}
        onChange={props.onArea}
      />
    </View>
  );
  const Far = () => (
    <View class="min-w-64 max-w-sm flex-1 gap-2">
      <View class="flex-row items-center justify-between gap-2">
        <Text class={`flex-1 text-banner-foreground ${props.plan?.followed ? "text-sm font-semibold" : "text-xs"}`}>{props.plan?.followed ? t("leveling.been", { n: been(), all: areas().length }) : t("leveling.notFollowed")}</Text>
        <RewardChoice />
      </View>
      <If when={props.plan?.followed}>
        <ProgressBar value={areas().length ? been() / areas().length : 0} accessibilityLabel={t("leveling.been", { n: been(), all: areas().length })} />
      </If>
    </View>
  );
  return (
    <View class="overflow-hidden rounded-(--radius) border border-trim bg-game-tip" testID="leveling-act">
      <If when={artOf(...land())} else={<View class="absolute inset-0 bg-linear-to-b from-muted to-game-tip" />}>
        {(src) => (
          <View class="absolute inset-0" testID="act-land">
            <Image src={src()} class="absolute inset-0" style={{ width: "100%", height: "100%", objectFit: "cover", opacity: 0.75 }} onError={() => dropArt(src())} />
            <View class="absolute inset-0" style={{ backgroundImage: "linear-gradient(180deg, rgba(5,4,4,0.86), rgba(5,4,4,0.42) 220px, rgba(5,4,4,0.42) 75%, rgba(5,4,4,0.8))" }} />
          </View>
        )}
      </If>
      <View class="gap-4 p-5">
        <View class={`items-center justify-between gap-4 ${wide() ? "flex-row" : ""}`}>
          <If when={wide()} else={<>
            <Plate />
            <View class="flex-row flex-wrap justify-between gap-4 self-stretch">
              <Choose />
              <Far />
            </View>
          </>}>
            <Choose />
            <Plate />
            <Far />
          </If>
        </View>
        <Gifts lasting={lasting()} campaign={props.campaign} visited={props.visited} here={props.here} missed={props.plan?.missed ?? new Set()} followed={props.plan?.followed ?? false} onArea={props.onArea} />
        <View onLayout={(e) => room.set(Math.floor(e.bounds.size.width))}>
          <If when={route()} else={<Text class="text-sm text-banner-foreground">{t("leveling.noActMap")}</Text>}>
            <If when={laid()}>
              {(l) => (
                <View style={{ height: l().height }} testID="act-map">
                  <Road layout={l()} visited={props.visited} here={props.plan!.at} />
                  <Each of={l().spots} key={(s) => s.id}>
                    {(s) => {
                      const at = computed(() => area(s().id));
                      return (
                        <View class="absolute items-center" style={{ left: s().col * l().cell, top: s().top, width: l().cell }}>
                          <StationArea at={at()} width={l().cell - 4 * EDGE} height={tall(s().id)} others={others(s().id)} />
                          <Each of={s().sides} key={(x: Side) => x.id}>
                            {(x) => (
                              <View style={{ width: l().cell - 4 * EDGE, height: STATION.side, paddingLeft: Math.min(x().depth, 2) * 8 }}>
                                <AreaChip at={area(x().id, true)} />
                              </View>
                            )}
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
          <View class="gap-2" testID="act-missions">
            <Text class="text-sm font-semibold text-gold">{t("leveling.missions")}</Text>
            <View class="flex-row flex-wrap gap-2">
              <Each of={missions()} key={(id) => id}>
                {(id) => (
                  <View class="w-52">
                    <AreaChip at={area(id())} />
                  </View>
                )}
              </Each>
            </View>
          </View>
        </If>
        <If when={route()}>
          <View class="flex-row flex-wrap items-center gap-x-5 gap-y-1 border-t border-trim/50 pt-3">
            <Key label={t("leveling.onTheWay")}><View class="h-1 w-6 rounded-full bg-primary" /></Key>
            <Key label={t("leveling.ahead")}><View class="h-0.5 w-6 rounded-full bg-trim" /></Key>
            <Key label={t("leveling.fromTown")}><View class="h-0 w-6 border-t-2 border-dashed border-trim-hi" /></Key>
            <Key label={t("leveling.waypoint")}><Art names={["node/WaypointVisited"]} size={22}><Icon name="route" size="sm" tone="primary" /></Art></Key>
            <Key label={t("leveling.optional")}><View class="h-4 w-6 rounded-sm border border-dashed border-trim-hi" /></Key>
            <Each of={(["treasure", ...REWARDS] as AreaMark[]).filter((k) => [...areas(), ...missions()].some((id) => marks(id).includes(k)))} key={(k) => k}>
              {(k) => <Key label={markName(k())}><MarkPicture mark={k()} size={22} /></Key>}
            </Each>
          </View>
        </If>
      </View>
    </View>
  );
}

const Key = (props: { label: string; children?: JSX.Element }) => (
  <View class="flex-row items-center gap-1.5">
    {props.children}
    <Text class="text-xs text-banner-foreground">{props.label}</Text>
  </View>
);

/** What the act gives that stays with the character, each with where; those of areas not been to first in sight, those
 * passed by marked. Whether it was taken, the log does not say: an area been to is ticked, no more. */
function Gifts(props: { lasting: Lasting[]; campaign: Campaign; visited: ReadonlySet<string>; here: string | undefined; missed: ReadonlySet<string>; followed: boolean; onArea: (id: string) => void }) {
  const left = () => props.lasting.filter((l) => !props.visited.has(l.area)).length;
  return (
    <If when={props.lasting.length}>
      <View class="gap-2" testID="act-gifts">
        <View class="flex-row flex-wrap items-baseline gap-x-3">
          <Text class="font-display text-base text-gold">{t("leveling.gifts")}</Text>
          <If when={props.followed}>
            <Text class="text-sm text-banner-foreground">{left() ? t("leveling.giftsLeft", { n: left(), all: props.lasting.length }) : t("leveling.giftsBeen")}</Text>
          </If>
        </View>
        <View class="flex-row flex-wrap gap-2">
          <Each of={props.lasting}>
            {(l) => {
              const been = () => props.visited.has(l().area) && l().area !== props.here;
              const missed = () => props.missed.has(l().area);
              const where = () => nameIn(props.campaign.areas[l().area].name, lang());
              return (
                <View
                  role="button"
                  accessibilityLabel={[nameIn(l().reward.text, lang()), where(), missed() && t("leveling.missed"), been() && t("leveling.visited")].filter(Boolean).join(", ")}
                  onPress={() => props.onArea(l().area)}
                  class={`min-w-56 max-w-80 flex-1 cursor-pointer flex-row items-center gap-2.5 rounded-sm border bg-game-tip/90 px-2 py-1.5 transition-colors duration-120 hover:border-trim-hi focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none ${missed() ? "border-warning" : been() ? "border-trim/50 opacity-70" : "border-trim"}`}
                >
                  <RewardPicture game={props.campaign.game} reward={l().reward} size={36} />
                  <View class="flex-1">
                    <Text class="line-clamp-2 text-sm font-semibold leading-[18px] text-banner-foreground">{nameIn(l().reward.text, lang())}</Text>
                    <Text class={`truncate text-xs ${missed() ? "text-warning" : "text-gold"}`}>{missed() ? `${t("leveling.missed")} · ${where()}` : where()}</Text>
                  </View>
                  <If when={been()}>
                    <Icon name="check" size="sm" tone="primary" label={t("leveling.visited")} />
                  </If>
                </View>
              );
            }}
          </Each>
        </View>
      </View>
    </If>
  );
}

/** The road between the stations: whole where one is walked to from the other, broken where the player goes back to the
 * town or a waypoint first; gold as far as they have been, red where they go next. */
function Road(props: { layout: RouteLayout; visited: ReadonlySet<string>; here: number }) {
  return (
    <Canvas
      class="absolute inset-0"
      draw={(cx) => {
        const { spots, cell } = props.layout;
        const x = (s: Spot) => (s.col + 0.5) * cell;
        const y = (s: Spot) => s.top + MIDDLE;
        for (let i = 1; i < spots.length; i++) {
          const [a, b] = [spots[i - 1], spots[i]];
          const been = props.visited.has(a.id) && props.visited.has(b.id);
          const edge = a.row % 2 ? a.col * cell + EDGE : (a.col + 1) * cell - EDGE;
          const path = () => {
            cx.beginPath();
            cx.moveTo(x(a), y(a));
            if (a.row !== b.row) {
              // round the end of the row, clear of what is under the area
              cx.lineTo(edge, y(a));
              cx.lineTo(edge, y(b));
            }
            cx.lineTo(x(b), y(b));
            cx.stroke();
          };
          // the road's bed, then the road
          cx.setLineDash([]);
          cx.strokeStyle = token("game-tip");
          cx.lineWidth = 11;
          path();
          const color = been ? token("primary") : props.here === i - 1 ? token("banner-hi") : token("trim");
          cx.strokeStyle = color;
          cx.fillStyle = color;
          cx.lineWidth = been || props.here === i - 1 ? 5 : 3;
          cx.setLineDash(b.linked ? [] : [9, 7]);
          path();
          // which way it goes
          cx.setLineDash([]);
          cx.beginPath();
          if (a.row === b.row) {
            const d = b.col > a.col ? 1 : -1;
            const mid = (x(a) + x(b)) / 2;
            cx.moveTo(mid + 9 * d, y(a));
            cx.lineTo(mid - 6 * d, y(a) - 9);
            cx.lineTo(mid - 6 * d, y(a) + 9);
          } else {
            const mid = (y(a) + y(b)) / 2;
            cx.moveTo(edge, mid + 9);
            cx.lineTo(edge - 7, mid - 6);
            cx.lineTo(edge + 7, mid - 6);
          }
          cx.fill();
        }
      }}
    />
  );
}

/** What a reader says of an area on the map. */
const labelOf = (p: OnMap) => {
  const area = p.campaign.areas[p.id];
  return [
    p.name,
    standingName[p.standing](),
    p.optional && t("leveling.optional"),
    area.town ? t("leveling.town") : t("leveling.areaLevel", { level: area.level }),
    area.wp && t("leveling.waypoint"),
    ...p.marks.map(markName),
  ]
    .filter(Boolean)
    .join(", ");
};

/** A name's plate by how the area stands. */
const PLATE: Record<Standing, { box: string; text: string }> = {
  here: { box: "border-gold bg-primary", text: "font-bold text-primary-foreground" },
  next: { box: "border-trim-hi bg-banner", text: "font-bold text-banner-foreground" },
  missed: { box: "border-warning bg-game-tip", text: "font-semibold text-warning" },
  been: { box: "border-trim/60 bg-game-tip/90", text: "text-banner-foreground/80" },
  ahead: { box: "border-trim bg-game-tip/90", text: "text-banner-foreground" },
};
const RING: Record<Standing, string> = { here: "border-4 border-gold", next: "border-4 border-banner-hi animate-pulse motion-reduce:animate-none", missed: "border-[3px] border-warning", been: "", ahead: "" };

/** How an area stands, over its medallion: the player's own figure where they are, a word where they go next or left. */
function Flag(props: { standing: Standing }) {
  return (
    <If when={props.standing === "here"} else={
      <If when={props.standing === "next" || props.standing === "missed"}>
        <View class={`rounded-sm px-1.5 ${props.standing === "next" ? "bg-banner-hi" : "bg-warning"}`}>
          <Text class={`text-xs font-bold leading-[18px] ${props.standing === "next" ? "text-banner-foreground" : "text-primary-foreground"}`}>{standingName[props.standing]()}</Text>
        </View>
      </If>
    }>
      <Art names={["node/Player"]} size={44}>
        <View class="size-7 items-center justify-center rounded-full bg-primary">
          <Icon name="map-pin" size="md" tone="on-primary" />
        </View>
      </Art>
    </If>
  );
}

/** An area's level, warned of when it is too high for the character. */
const Level = (props: { at: OnMap }) => (
  <View class={`rounded-full border bg-game-tip px-1.5 ${props.at.high ? "border-warning" : "border-trim-hi"}`}>
    <Text class={`font-mono text-xs font-bold leading-[18px] tabular-nums ${props.at.high ? "text-warning" : "text-gold"}`}>{String(props.at.campaign.areas[props.at.id].level)}</Text>
  </View>
);

/** An area of the way: its medallion with its level, its name, its boss, what it gives. */
function StationArea(props: { at: OnMap; width: number; height: number; others: AreaMark[] }) {
  const area = () => props.at.campaign.areas[props.at.id];
  const boss = () => props.at.facts.areas[props.at.id]?.bosses?.at(-1);
  const middle = () => props.width / 2;
  return (
    <HoverCard cardClass="w-96" content={() => <AreaCard at={props.at} />}>
      <View
        role="button"
        accessibilityLabel={labelOf(props.at)}
        accessibilityState={{ selected: props.at.shown }}
        onPress={props.at.onPress}
        testID={`act-area-${props.at.id}`}
        class="group cursor-pointer items-center rounded-sm focus-visible:ring-2 focus-visible:ring-ring"
        style={{ width: props.width, height: props.height, paddingTop: MIDDLE - MEDALLION / 2 }}
      >
        <View class="items-center justify-center rounded-full transition-transform duration-120 ease-out group-hover:scale-110 motion-reduce:transition-none" style={{ width: MEDALLION, height: MEDALLION }}>
          <View class="absolute inset-1 rounded-full bg-game-tip" />
          <Medallion campaign={props.at.campaign} facts={props.at.facts} id={props.at.id} visited={props.at.visited} size={MEDALLION} />
          <View class={`absolute rounded-full ${RING[props.at.standing]}`} style={{ top: -3, left: -3, right: -3, bottom: -3 }} />
        </View>
        <View class="absolute" style={{ top: 0, left: middle() + 10 }}>
          <Flag standing={props.at.standing} />
        </View>
        <If when={area().wp && !area().town}>
          <View class="absolute" style={{ top: MIDDLE + 6, left: middle() - MEDALLION / 2 - 10 }}>
            <Art names={[props.at.visited ? "node/WaypointVisited" : "node/Waypoint"]} size={28}>
              <View class="rounded-full border border-trim bg-game-tip p-1">
                <Icon name="route" size="xs" tone={props.at.visited ? "primary" : "muted"} />
              </View>
            </Art>
          </View>
        </If>
        <If when={!area().town}>
          <View class="absolute" style={{ top: MIDDLE + MEDALLION / 2 - 12, left: middle() - 20, width: 40, alignItems: "center" }}>
            <Level at={props.at} />
          </View>
        </If>
        <View class="justify-center" style={{ height: NAME, marginTop: HEAD - MIDDLE - MEDALLION / 2 }}>
          <View class={`max-w-full rounded-sm border px-1.5 py-px group-hover:border-trim-hi ${PLATE[props.at.standing].box} ${props.at.shown ? "ring-2 ring-ring" : ""}`}>
            <Text class={`line-clamp-2 text-center text-sm leading-[18px] ${PLATE[props.at.standing].text}`}>{props.at.name}</Text>
          </View>
        </View>
        <If when={boss()}>
          {(b) => (
            <View class="max-w-full rounded-sm bg-game-tip/80 px-1">
              <Text class="line-clamp-2 text-center text-xs leading-[17px] text-banner-foreground">{nameIn(b(), lang())}</Text>
            </View>
          )}
        </If>
        <Each of={props.at.gifts.slice(0, GIFTS)}>
          {(l) => (
            <View class="max-w-full flex-row items-center gap-1 rounded-sm bg-game-tip/80 pr-1" style={{ height: LINE - 2, marginTop: 2 }}>
              <RewardPicture game={props.at.campaign.game} reward={l().reward} size={28} />
              <Text class="line-clamp-2 shrink text-xs font-semibold leading-[15px] text-gold">{nameIn(l().reward.text, lang())}</Text>
            </View>
          )}
        </Each>
        <If when={props.others.length}>
          <View class="flex-row items-center gap-1" style={{ height: ICONS - 2, marginTop: 2 }}>
            <Each of={props.others.slice(0, 4)} key={(k) => k}>
              {(k) => <MarkPicture mark={k()} size={26} />}
            </Each>
          </View>
        </If>
      </View>
    </HoverCard>
  );
}

/** An area off the way (one that may be skipped, a league's mission): its medallion, its name, its level. */
function AreaChip(props: { at: OnMap }) {
  const edge = () => (props.at.standing === "ahead" ? "border-dashed border-trim-hi/70 bg-game-tip/90" : PLATE[props.at.standing].box);
  return (
    <HoverCard cardClass="w-96" content={() => <AreaCard at={props.at} />}>
      <View
        role="button"
        accessibilityLabel={labelOf(props.at)}
        accessibilityState={{ selected: props.at.shown }}
        onPress={props.at.onPress}
        testID={`act-area-${props.at.id}`}
        class={`h-11 cursor-pointer flex-row items-center gap-1.5 rounded-sm border px-1 transition-colors duration-120 hover:border-trim-hi focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none ${edge()} ${props.at.shown ? "ring-2 ring-ring" : ""}`}
      >
        <Medallion campaign={props.at.campaign} facts={props.at.facts} id={props.at.id} visited={props.at.visited} size={34} />
        <Text class={`line-clamp-2 flex-1 text-xs leading-[15px] ${PLATE[props.at.standing].text}`}>{props.at.name}</Text>
        <If when={props.at.gifts[0]} else={
          <Text class={`font-mono text-xs font-bold tabular-nums ${props.at.high ? "text-warning" : props.at.standing === "here" ? "text-primary-foreground" : "text-gold"}`}>{String(props.at.campaign.areas[props.at.id].level)}</Text>
        }>
          {(l) => <RewardPicture game={props.at.campaign.game} reward={l().reward} size={24} />}
        </If>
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
  return (
    <View class="gap-3 py-1" testID="act-area-card">
      <View class="flex-row items-center gap-3">
        <Medallion campaign={props.at.campaign} facts={props.at.facts} id={props.at.id} visited={props.at.visited} size={52} />
        <View class="flex-1 gap-1">
          <Text class="font-display text-lg text-gold">{props.at.name}</Text>
          <View class="flex-row flex-wrap items-center gap-1.5">
            <If when={standingName[props.at.standing]()}>{(s) => <Badge label={s()} tone={props.at.standing === "missed" ? "warning" : "primary"} />}</If>
            <If when={!area().town}>
              <Badge label={t("leveling.areaLevel", { level: area().level })} tone={props.at.high ? "warning" : "neutral"} />
            </If>
            <If when={props.at.optional}><Badge label={t("leveling.optional")} /></If>
            <If when={area().town}><Badge label={t("leveling.town")} icon="flag" /></If>
            <If when={area().wp}><Badge label={t("leveling.waypoint")} icon="route" /></If>
          </View>
        </View>
      </View>
      <If when={props.at.high}>
        <Text class="text-sm text-warning">{t("leveling.tooHigh", { level: props.at.level ?? 0 })}</Text>
      </If>
      <Each of={bosses()}>
        {(b) => <BossPanel game={props.at.campaign.game} name={b()} last={hasLast(props.at.facts, props.at.id) && b() === bosses().at(-1)} size={56} />}
      </Each>
      <If when={quests().length}>
        <View class="gap-0.5">
          <Text class="text-sm font-semibold text-primary">{t("leveling.quests")}</Text>
          <Text class="text-sm text-popover-foreground">{quests().map((q) => nameIn(q.name, lang())).join(" · ")}</Text>
        </View>
      </If>
      <Each of={gives()}>{(r) => <RewardLine game={props.at.campaign.game} reward={r()} class="text-popover-foreground" />}</Each>
    </View>
  );
}
