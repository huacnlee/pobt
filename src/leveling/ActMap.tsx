// The act's map: the way through the act as the story goes (core/act-route.ts), a road over the act's own land, its
// areas one after another in rows that turn at the card's edge, in any width; what may be skipped hangs under the area
// it is entered from. The game's world map differs from one character to another, so this is its road, not its layout.
// Each area is its picture (the game's medallion of its kind, or the face of the boss whose lair it is), its name, and one
// mark at most: where the player is, where they go next, a reward passed by. What is behind them is dimmed. Resting on an
// area says the rest, pressing it opens its page.
import { Canvas, computed, effect, Image, signal, Text, token, untracked, View } from "nsh";
import { t } from "nsh/i18n";
import { Badge, HoverCard, Icon, Segmented } from "../ui";
import { language } from "../editor/i18n";
import { actName, rewardKinds } from "./Areas";
import { artOf, dropArt, wantArt } from "./campaign-art";
import { type ActPlan, layRoute, type RouteLayout, type Side, type Spot, STATION } from "./core/act-route";
import { type Campaign, type Lang, nameIn } from "./core/campaign";
import { type Facts, questsIn, rewardsIn } from "./core/facts";
import { xpRating } from "./core/xp";
import { Art, BossPanel, hasLast, Medallion, RewardLine } from "./pictures";

const lang = (): Lang => (language() ?? "en") as Lang;

/** An area's medallion, and where its middle is from the station's top: under the player's own mark. */
const MEDALLION = 64;
const MIDDLE = 46;
/** How far from a cell's edge a row's turn runs. */
const EDGE = 8;
/** The heights of what stands above a station's name, and of the name. */
const HEAD = MIDDLE + MEDALLION / 2 + 6;
const NAME = 42;
const TALL = HEAD + NAME;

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

/** How an area stands for this player, the first that holds: where they are, where to go next, passed by though it
 * gives what stays with the character, been to, or none of them. */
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
  level: number | null;
  onPress: () => void;
}

/** The act chosen: its land, its plate, its map. */
export function ActCard(props: MapProps) {
  const entry = () => props.campaign.acts.find((a) => a.act === props.act);
  const areas = () => entry()?.areas ?? [];
  const name = (id: string) => nameIn(props.campaign.areas[id].name, lang());
  const route = () => props.plan?.route;
  const room = signal(0);
  const laid = computed(() => (route() && room() ? layRoute(route()!, room(), () => TALL) : null));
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
    <View class={wide() ? "flex-1 items-start" : "items-center"}>
      <Segmented label={t("leveling.acts")} items={props.acts.map((a) => ({ value: a, label: a }))} value={props.act} onChange={props.onAct} />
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
            <Choose />
          </>}>
            <Choose />
            <Plate />
            <View class="flex-1" />
          </If>
        </View>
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
                          <StationArea at={at()} width={l().cell - 4 * EDGE} />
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
      </View>
    </View>
  );
}

/** The road between the stations: gold as far as the player has been, red where they go next. */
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
          cx.strokeStyle = token("game-tip");
          cx.lineWidth = 11;
          path();
          const color = been ? token("primary") : props.here === i - 1 ? token("banner-hi") : token("trim");
          cx.strokeStyle = color;
          cx.fillStyle = color;
          cx.lineWidth = been || props.here === i - 1 ? 5 : 3;
          path();
          // which way it goes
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
  ]
    .filter(Boolean)
    .join(", ");
};

/** A name's plate by how the area stands. */
const PLATE: Record<Standing, { box: string; text: string }> = {
  here: { box: "border-gold bg-primary", text: "font-bold text-primary-foreground" },
  next: { box: "border-trim-hi bg-banner", text: "font-bold text-banner-foreground" },
  missed: { box: "border-warning bg-game-tip", text: "font-semibold text-banner-foreground" },
  been: { box: "border-transparent bg-game-tip/90", text: "text-banner-foreground" },
  ahead: { box: "border-transparent bg-game-tip/90", text: "text-banner-foreground" },
};
const RING: Record<Standing, string> = { here: "border-4 border-gold", next: "border-4 border-banner-hi animate-pulse motion-reduce:animate-none", missed: "border-[3px] border-warning", been: "", ahead: "" };

/** What is behind the player steps back. */
const DIM: Record<Standing, string> = { here: "", next: "", missed: "", been: "opacity-50 group-hover:opacity-100", ahead: "" };

/** How an area stands, over its medallion: the player's own figure where they are, a word where they go next or left. */
function Flag(props: { standing: Standing }) {
  return (
    <If when={props.standing === "here"} else={
      <If when={props.standing === "next" || props.standing === "missed"}>
        <View class={`rounded-sm px-1.5 ${props.standing === "next" ? "bg-banner-hi" : "bg-warning"}`}>
          <Text class={`whitespace-nowrap text-xs font-bold leading-[18px] ${props.standing === "next" ? "text-banner-foreground" : "text-primary-foreground"}`}>{standingName[props.standing]()}</Text>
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

/** An area of the way: its medallion, its name. */
function StationArea(props: { at: OnMap; width: number }) {
  return (
    <HoverCard cardClass="w-96" content={() => <AreaCard at={props.at} />}>
      <View
        role="button"
        accessibilityLabel={labelOf(props.at)}
        accessibilityState={{ selected: props.at.shown }}
        onPress={props.at.onPress}
        testID={`act-area-${props.at.id}`}
        class="group cursor-pointer items-center rounded-sm focus-visible:ring-2 focus-visible:ring-ring"
        style={{ width: props.width, height: TALL, paddingTop: MIDDLE - MEDALLION / 2 }}
      >
        <View class="items-center justify-center rounded-full transition-transform duration-120 ease-out group-hover:scale-110 motion-reduce:transition-none" style={{ width: MEDALLION, height: MEDALLION }}>
          <View class="absolute inset-1 rounded-full bg-game-tip" />
          <View class={DIM[props.at.standing]}>
            <Medallion campaign={props.at.campaign} facts={props.at.facts} id={props.at.id} visited={props.at.visited} size={MEDALLION} />
          </View>
          <View class={`absolute rounded-full ${RING[props.at.standing]}`} style={{ top: -3, left: -3, right: -3, bottom: -3 }} />
        </View>
        <View class="absolute" style={{ top: 0, left: props.width / 2 + 10 }}>
          <Flag standing={props.at.standing} />
        </View>
        <View class="justify-start" style={{ height: NAME, marginTop: HEAD - MIDDLE - MEDALLION / 2 }}>
          <View class={`max-w-full rounded-sm border px-1.5 py-px group-hover:border-trim-hi ${PLATE[props.at.standing].box} ${props.at.shown && props.at.standing !== "here" ? "ring-2 ring-ring" : ""}`}>
            <Text class={`line-clamp-2 text-center text-sm leading-[18px] ${PLATE[props.at.standing].text} ${DIM[props.at.standing]}`}>{props.at.name}</Text>
          </View>
        </View>
      </View>
    </HoverCard>
  );
}

/** An area off the way, which may be skipped: its medallion, its name. */
function AreaChip(props: { at: OnMap }) {
  const edge = () => (props.at.standing === "ahead" ? "border-dashed border-trim/70 bg-game-tip/90" : PLATE[props.at.standing].box);
  return (
    <HoverCard cardClass="w-96" content={() => <AreaCard at={props.at} />}>
      <View
        role="button"
        accessibilityLabel={labelOf(props.at)}
        accessibilityState={{ selected: props.at.shown }}
        onPress={props.at.onPress}
        testID={`act-area-${props.at.id}`}
        class={`group h-11 cursor-pointer flex-row items-center gap-1.5 rounded-sm border px-1 transition-colors duration-120 hover:border-trim-hi focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none ${edge()} ${props.at.shown ? "ring-2 ring-ring" : ""}`}
      >
        <View class={DIM[props.at.standing]}>
          <Medallion campaign={props.at.campaign} facts={props.at.facts} id={props.at.id} visited={props.at.visited} size={34} />
        </View>
        <Text class={`line-clamp-2 flex-1 text-xs leading-[15px] ${PLATE[props.at.standing].text} ${DIM[props.at.standing]}`}>{props.at.name}</Text>
        <If when={props.at.standing === "missed"}>
          <Text class="text-xs font-semibold text-warning">{t("leveling.missed")}</Text>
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
          <Text class="font-display text-lg text-popover-foreground">{props.at.name}</Text>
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
          <Text class="text-sm text-popover-foreground/70">{t("leveling.quests")}</Text>
          <Text class="text-sm text-popover-foreground">{quests().map((q) => nameIn(q.name, lang())).join(" · ")}</Text>
        </View>
      </If>
      <Each of={gives()}>{(r) => <RewardLine game={props.at.campaign.game} reward={r()} plain class="text-popover-foreground" />}</Each>
    </View>
  );
}
