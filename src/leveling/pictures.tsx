// The Leveling tab's pictures, each beside the words it goes with: an area's medallion, a boss's face and what it deals
// and resists, what a quest or a point gives, an item. They are the game's own where they can be had (Path of Exile 2's
// from the player's client, campaign-art.ts; an item's from the official site, editor/art.tsx), else POBT's icon in the
// same place, so nothing moves and nothing is said by a picture alone.
import { effect, Image, type JSX, resource, Text, untracked, View } from "nsh";
import { t } from "nsh/i18n";
import { Pob } from "pobt/native";
import { Icon, type IconName } from "../ui";
import { artUrls } from "../editor/art";
import { tx } from "../market/data/i18n";
import { language } from "../editor/i18n";
import { artOf, dropArt, wantArt } from "./campaign-art";
import { type Campaign, type Lang, type Names, nameIn } from "./core/campaign";
import type { AreaMark, Facts, Point, Reward } from "./core/facts";
import { type Boss, type Damage, MARK_ART, type Named, pointArt, rewardArt, rewardItem } from "./core/pictured";
import { pictured } from "./store";

const lang = (): Lang => (language() ?? "en") as Lang;

/** POBT's icon of each mark. */
export const MARK_ICON: Record<AreaMark, IconName> = {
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
export const markName = (m: AreaMark) => tx(`leveling.marks.${m}`);

/** The first of `names` (campaign-art.ts) the client has, `size` points across; else `children`. */
export function Art(props: { names: (string | undefined)[]; size: number; class?: string; children?: JSX.Element }) {
  effect(() => {
    const names = props.names.filter((n) => n !== undefined);
    untracked(() => wantArt(names));
  });
  return (
    <If when={artOf(...props.names)} else={props.children}>
      {(src) => <Image src={src()} style={{ width: props.size, height: props.size, objectFit: "contain" }} class={`shrink-0 ${props.class ?? ""}`} onError={() => dropArt(src())} />}
    </If>
  );
}

/** POBT's icon in the square a picture would take. */
export const Stand = (props: { icon: IconName; size: number }) => (
  <View class="shrink-0 items-center justify-center rounded-sm border border-trim/60 bg-game-tip" style={{ width: props.size, height: props.size }}>
    <Icon name={props.icon} size={props.size >= 40 ? "lg" : props.size >= 26 ? "md" : "xs"} tone="primary" />
  </View>
);

/** An item's picture, by its English name; else `children`. */
export function ItemPicture(props: { game: Campaign["game"]; name: string; size: number; children?: JSX.Element }) {
  const picture = resource(
    () => artUrls([{ name: props.name, base: props.name }, { name: props.name }], props.game).find(Boolean) ?? "",
    (url) => (url ? Pob.artPicture(url) : Promise.resolve("")),
  );
  return (
    <If when={picture()} else={props.children}>
      {(src) => <Image src={src()} class="shrink-0" style={{ width: props.size, height: props.size, objectFit: "contain" }} />}
    </If>
  );
}

/** A mark's picture. */
export const MarkPicture = (props: { mark: AreaMark; size: number }) => (
  <Art names={[MARK_ART[props.mark]]} size={props.size}>
    <Stand icon={MARK_ICON[props.mark]} size={props.size} />
  </Art>
);

/** The picture of what a quest or a point gives: the item itself, else the game's of its kind. */
export function RewardPicture(props: { game: Campaign["game"]; reward: Reward; size: number }) {
  const kind = () => (
    <Art names={[rewardArt(props.reward)]} size={props.size} class="rounded-sm">
      <Stand icon={MARK_ICON[props.reward.kind]} size={props.size} />
    </Art>
  );
  return (
    <If when={rewardItem(props.reward)} else={kind()}>
      {(name) => (
        <ItemPicture game={props.game} name={name()} size={props.size}>
          {kind()}
        </ItemPicture>
      )}
    </If>
  );
}

/** A reward: its picture, its words. */
export const RewardLine = (props: { game: Campaign["game"]; reward: Reward; size?: number; class?: string }) => (
  <View class="shrink flex-row items-center gap-2">
    <RewardPicture game={props.game} reward={props.reward} size={props.size ?? 28} />
    <Text class={`shrink text-sm ${props.class ?? "text-foreground"}`}>{nameIn(props.reward.text, lang())}</Text>
  </View>
);

/** A point of the world map's own picture. */
export const PointPicture = (props: { act: string; point: Point; size: number }) => (
  <Art names={pointArt(props.act, props.point.icon)} size={props.size}>
    <Stand icon={/Boss|Monster/.test(props.point.icon) ? "skull" : /Chest|Bag|Treasure/.test(props.point.icon) ? "diamond" : "map-pin"} size={props.size} />
  </Art>
);

export const bossOf = (game: Campaign["game"], name: Names): Boss | undefined => pictured()[game]?.bosses[name.en];

/** A boss's face: its portrait on the world map, else the game's helm of a boss, crowned for the act's last; else
 * `children`. */
export const BossFace = (props: { boss: Boss | undefined; last?: boolean; size: number; children?: JSX.Element }) => (
  <Art names={[props.boss?.art && `act/${props.boss.art}`, props.last ? "map/ActBoss" : undefined, "map/Boss"]} size={props.size}>
    {props.children ?? <Stand icon="skull" size={props.size} />}
  </Art>
);

const Elements = (props: { label: string; kinds: Damage[]; class: string }) => (
  <View class="flex-row flex-wrap items-center gap-x-2.5 gap-y-1">
    <Text class={`text-xs font-semibold ${props.class}`}>{props.label}</Text>
    <Each of={props.kinds} key={(k) => k}>
      {(k) => (
        <View class="flex-row items-center gap-1">
          <If when={k() === "physical"} else={<Art names={[`passive/${k()}resistnode`]} size={20} class="rounded-full" />}>
            <Icon name="sword" size="md" tone="muted" />
          </If>
          <Text class="text-sm text-banner-foreground">{tx(`leveling.damage.${k()}`)}</Text>
        </View>
      )}
    </Each>
  </View>
);

/** A boss, its face, and what is known of the fight: what it deals (to dress against), what it is weak to and resists. */
export function BossPanel(props: { game: Campaign["game"]; name: Names; last?: boolean; size?: number }) {
  const boss = () => bossOf(props.game, props.name);
  return (
    <View class="flex-row items-center gap-3" testID="leveling-boss">
      <BossFace boss={boss()} last={props.last} size={props.size ?? 72} />
      <View class="flex-1 gap-1">
        <Text class="font-display text-base text-gold">{nameIn(props.name, lang())}</Text>
        <If when={props.last}>
          <Text class="text-xs text-banner-foreground">{t("leveling.lastBoss")}</Text>
        </If>
        <If when={boss()?.hits}>{(k) => <Elements label={t("leveling.deals")} kinds={k()} class="text-warning" />}</If>
        <If when={boss()?.weak}>{(k) => <Elements label={t("leveling.weak")} kinds={k()} class="text-positive" />}</If>
        <If when={boss()?.resists}>{(k) => <Elements label={t("leveling.resists")} kinds={k()} class="text-destructive" />}</If>
      </View>
    </View>
  );
}

/** Whether an area has its act's last boss. */
export const hasLast = (facts: Facts | undefined, id: string) => !!facts?.areas[id]?.points?.some((p) => p.icon === "ActBoss");

/** What kind of place an area is: what its medallion shows. */
export type AreaKind = "town" | "trial" | "boss" | "waypoint" | "plain";
export function areaKind(campaign: Campaign, facts: Facts | undefined, id: string): AreaKind {
  const [a, f] = [campaign.areas[id], facts?.areas[id]];
  return a.town ? "town" : f?.trial ? "trial" : f?.bosses?.length ? "boss" : a.wp ? "waypoint" : "plain";
}

const KIND_ICON: Record<AreaKind, IconName> = { town: "flag", trial: "crown", boss: "skull", waypoint: "route", plain: "map" };

/** An area's medallion, as the game's world map draws its kind: a town's house, a waypoint's whirl (lit once been
 * there), the face of the boss whose lair it is, a crown for a trial. */
export function Medallion(props: { campaign: Campaign; facts: Facts | undefined; id: string; visited?: boolean; size: number }) {
  const kind = () => areaKind(props.campaign, props.facts, props.id);
  const node = () => (kind() === "town" ? "Town" : kind() === "waypoint" ? (props.visited ? "WaypointVisited" : "Waypoint") : props.visited ? "Active" : "Plain");
  const face = () => Math.round(props.size * 0.86);
  const glyph = () => (props.size >= 48 ? "xl" : props.size >= 32 ? "md" : "xs");
  return (
    <View class="shrink-0 items-center justify-center" style={{ width: props.size, height: props.size }}>
      <Art names={[`node/${node()}`]} size={props.size} class="absolute inset-0">
        <View class={`absolute inset-0 rounded-full border-2 bg-linear-to-b from-muted to-game-tip ${props.visited ? "border-trim-hi" : "border-trim"}`} />
      </Art>
      <If when={kind() === "boss"} else={
        <If when={kind() === "trial" || !artOf(`node/${node()}`)}>
          <Icon name={KIND_ICON[kind()]} size={glyph()} tone="primary" />
        </If>
      }>
        <BossFace boss={bossOf(props.campaign.game, props.facts!.areas[props.id].bosses!.at(-1)!)} last={hasLast(props.facts, props.id)} size={face()}>
          <Icon name="skull" size={glyph()} tone="primary" />
        </BossFace>
      </If>
    </View>
  );
}

/** What a line of the guide names, pictured. */
export const NamedPicture = (props: { game: Campaign["game"]; named: Named; size: number }) => (
  <If when={"boss" in props.named ? props.named.boss : undefined} else={<ItemPicture game={props.game} name={(props.named as { item: string }).item} size={props.size} />}>
    {(name) => <BossFace boss={pictured()[props.game]?.bosses[name()]} size={props.size} />}
  </If>
);
