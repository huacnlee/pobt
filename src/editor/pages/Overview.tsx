// The build editor's first tab: the build at a glance, as Path of Building calculates it (service/overview.lua). Its
// header (class, level, main skill, POB's headline numbers as its sidebar formats them), what POB's data points out
// (a weapon set unused, an empty jewel socket, a resistance under its cap, points to spend, POB's own warnings), the
// gear, skills and keystones linking to their pages, and sharing: the build code, or POB's own Share to a site.
import { type JSX, resource, Scroll, signal, View } from "nsh";
import { Badge, Button, Card, Empty, ErrorState, Icon, Skeleton, Text } from "../../ui";
import { page, type PageKey } from "../BuildEditor";
import { ColoredText, plain } from "../ColoredText";
import { t, tr } from "../i18n";
import { build } from "../session";
import { GameArt, GemIcon } from "../art";
import { RefHover } from "../RefHover";
import { ItemHover } from "./items/ItemHover";
import { RARITY_TEXT } from "./items/ItemTip";
import { PassiveHover } from "../PassiveHover";
import { itemTitle, rarityOf, setWeaponSet } from "./items/data";
import { type Hint, type Overview, readOverview, type Stat } from "./overview/data";

const fill = (text: string, ...args: (string | number)[]) => args.reduce<string>((s, a, i) => s.replace(`{${i}}`, String(a)), text);

export function OverviewPage() {
  const bump = signal(0);
  const data = resource(
    // read while the page shows: POB recalculates on every change elsewhere too
    () => page() === "overview" && build.open() && `${build.revision()}:${bump()}`,
    () => readOverview(),
  );
  return (
    <If when={build.open()} else={<Empty class="flex-1" title={t("noBuild")} />}>
      <If when={!data.error()} else={<ErrorState message={String((data.error() as Error)?.message ?? data.error())} onRetry={() => bump.update((n) => n + 1)} />}>
        <If when={data()} else={<Loading />}>
          {(o) => (
            <Scroll class="flex-1" scrollbar>
              <View class="gap-4 p-4">
                <Head o={o()} />
                <Hints o={o()} />
                <View class="flex-row gap-4">
                  <Gear o={o()} />
                  <Skills o={o()} />
                  <Keystones o={o()} />
                </View>
              </View>
            </Scroll>
          )}
        </If>
      </If>
    </If>
  );
}

function Loading() {
  return (
    <View class="gap-4 p-4">
      <Skeleton class="h-28" />
      <Skeleton class="h-20" />
      <Skeleton class="h-48" />
    </View>
  );
}

/** A number of POB's: its label (translated), its value as POB formats it. */
function Tile(props: { s: Stat; big?: boolean }) {
  return (
    <View class="min-w-32 gap-0.5 rounded-(--radius) border border-border bg-background/40 px-3 py-2">
      <ColoredText text={`${props.s.color ?? "^7"}${tr(props.s.label)}`} raw class="text-xs truncate" />
      <ColoredText text={props.s.value} raw class={`font-mono ${props.big ? "text-xl" : "text-base"}`} />
    </View>
  );
}

function Head(props: { o: Overview }) {
  const sum = () => build.sidebar()?.summary;
  const cls = () => {
    const s = sum();
    return tr(s?.ascendClassName && s.ascendClassName !== "None" ? s.ascendClassName : (s?.className ?? ""));
  };
  return (
    <Card>
      <View class="gap-3">
        <View class="flex-row items-baseline gap-3">
          <Text variant="display" tone="primary" class="truncate tracking-widest">
            {sum()?.name ?? ""}
          </Text>
          <Text tone="muted" class="truncate">{`${cls()} · ${t("level")} ${sum()?.level ?? ""}`}</Text>
          <View class="flex-1" />
          <If when={props.o.points}>
            <ColoredText text={props.o.points} raw class="shrink-0 font-mono text-xs" />
          </If>
        </View>
        <If when={props.o.mainSkill.group || props.o.mainSkill.skill}>
          <View class="flex-row items-center gap-2">
            <Text variant="caption" tone="muted">
              {t("ovMainSkill")}
            </Text>
            <Text class="truncate">{tr(props.o.mainSkill.group || props.o.mainSkill.skill)}</Text>
            <If when={props.o.mainSkill.skill && props.o.mainSkill.skill !== props.o.mainSkill.group}>
              <Badge label={tr(props.o.mainSkill.skill)} tone="primary" />
            </If>
          </View>
        </If>
        <View class="flex-row flex-wrap gap-2">
          <Each of={props.o.headline} key={(s) => s.stat}>
            {(s) => <Tile s={s()} big />}
          </Each>
          <Each of={props.o.defence} key={(s) => s.stat}>
            {(s) => <Tile s={s()} />}
          </Each>
        </View>
        <View class="flex-row flex-wrap gap-2">
          <Each of={props.o.resists} key={(s) => s.stat}>
            {(s) => <Tile s={s()} />}
          </Each>
        </View>
      </View>
    </Card>
  );
}

/** One hint: what POB's data shows, and what to do about it when POBT can do it. */
function HintRow(props: { h: Hint }) {
  const busy = signal(false);
  const h = props.h;
  return (
    <View class="min-h-8 flex-row items-center gap-2 px-2">
      <Icon name="info" size="sm" tone="warning" />
      <If when={h.kind === "weaponSet" ? h : undefined}>
        {(w) => (
          <>
            <Text class="flex-1">{fill(t("ovWeaponSet"), w().set, w().from)}</Text>
            <Button
              label={fill(t("ovSwitchSet"), w().set)}
              icon="repeat"
              size="sm"
              busy={busy()}
              disabled={build.busy()}
              onPress={async () => {
                busy.set(true);
                await setWeaponSet(w().set);
                busy.set(false);
              }}
            />
          </>
        )}
      </If>
      <If when={h.kind === "jewelSockets" ? h : undefined}>
        {(j) => (
          <>
            <Text class="flex-1">{fill(t("ovJewelSockets"), j().count)}</Text>
            <Button label={tr("Tree")} size="sm" variant="ghost" trailingIcon="arrow-right" onPress={() => page.set("tree")} />
          </>
        )}
      </If>
      <If when={h.kind === "resist" ? h : undefined}>
        {(r) => (
          <View class="flex-1 flex-row items-baseline gap-2">
            <Text>{tr(r().label)}</Text>
            <ColoredText text={r().value} raw class="font-mono" />
            <Text tone="muted">{fill(t("ovResistUnder"), plain(r().max))}</Text>
          </View>
        )}
      </If>
      <If when={h.kind === "points" ? h : undefined}>
        {(p) => (
          <>
            <Text class="flex-1">{t("ovPoints")}</Text>
            <ColoredText text={p().points} raw class="font-mono text-xs" />
            <Button label={tr("Tree")} size="sm" variant="ghost" trailingIcon="arrow-right" onPress={() => page.set("tree")} />
          </>
        )}
      </If>
      <If when={h.kind === "noSupports" ? h : undefined}>
        {(n) => (
          <>
            <Text class="flex-1">{fill(t("ovNoSupports"), tr(n().skill))}</Text>
            <Button label={tr("Skills")} size="sm" variant="ghost" trailingIcon="arrow-right" onPress={() => page.set("skills")} />
          </>
        )}
      </If>
    </View>
  );
}

function Hints(props: { o: Overview }) {
  const warnings = () => build.sidebar()?.warnings ?? [];
  return (
    <Card title={t("ovHints")} bodyClass="p-1">
      <If when={props.o.hints.length + warnings().length > 0} else={<Text tone="muted" variant="caption" class="p-2">{t("ovNoHints")}</Text>}>
        <View>
          <Each of={props.o.hints}>{(h) => <HintRow h={h()} />}</Each>
          <Each of={warnings()}>
            {(w) => (
              <View class="min-h-8 flex-row items-center gap-2 px-2">
                <Icon name="triangle-alert" size="sm" tone="warning" />
                <Text tone="warning" class="flex-1">
                  {tr(plain(w()))}
                </Text>
              </View>
            )}
          </Each>
        </View>
      </If>
    </Card>
  );
}

/** A card of the at-a-glance row: its title leads to its page. */
function Glance(props: { title: string; to: PageKey; children: JSX.Element }) {
  return (
    <Card
      title={props.title}
      class="flex-1"
      bodyClass="p-1"
      actions={<Button label={t("open")} size="sm" variant="ghost" trailingIcon="arrow-right" onPress={() => page.set(props.to)} />}
    >
      {props.children}
    </Card>
  );
}

function None() {
  return (
    <Text tone="muted" variant="caption" class="p-2">
      {t("ovNone")}
    </Text>
  );
}

function Gear(props: { o: Overview }) {
  return (
    <Glance title={t("ovGear")} to="items">
      <If when={props.o.gear.length} else={<None />}>
        <View>
          <Each of={props.o.gear} key={(g) => g.slot}>
            {(g) => (
              <ItemHover id={g().id} rarity={rarityOf(g().rarity)} slot={g().slot} class="min-h-7 flex-row items-center gap-2 px-2">
                <Text variant="caption" tone="muted" class="w-20 truncate">
                  {tr(g().label)}
                </Text>
                <GameArt name={g().title ?? g().name} base={g().base} unique={rarityOf(g().rarity) === "unique"} size={22} />
                <Text class={`flex-1 text-sm truncate ${RARITY_TEXT[rarityOf(g().rarity)]}`}>{itemTitle(g())}</Text>
              </ItemHover>
            )}
          </Each>
        </View>
      </If>
    </Glance>
  );
}

function Skills(props: { o: Overview }) {
  return (
    <Glance title={tr("Skills")} to="skills">
      <If when={props.o.skills.length} else={<None />}>
        <View>
          <Each of={props.o.skills} key={(s) => s.index}>
            {(s) => (
              // the gem's card, as the Skills page's and the breakdowns' gems have it
              <RefHover of={s().skill ? { kind: "skill", id: s().skill! } : undefined} class="min-h-7 flex-row items-center gap-2 px-2 hover:bg-accent/60">
                <View style={{ opacity: s().enabled ? 1 : 0.5 }}>
                  <GemIcon name={s().gem} art={s().gemArt} size={22} />
                </View>
                <Text class="flex-1 text-sm truncate" tone={s().enabled ? "default" : "muted"}>
                  {tr(s().name)}
                </Text>
                <If when={s().main}>
                  <Badge label={t("ovMainMark")} tone="primary" />
                </If>
              </RefHover>
            )}
          </Each>
        </View>
      </If>
    </Glance>
  );
}

function Keystones(props: { o: Overview }) {
  return (
    <Glance title={t("ovKeystones")} to="tree">
      <If when={props.o.keystones.length} else={<None />}>
        <View>
          <Each of={props.o.keystones} key={(k) => k.id}>
            {(k) => (
              <PassiveHover id={k().id} name={k().name} class="min-h-7 flex-row items-center px-2">
                <Text class="text-sm truncate">{tr(k().name)}</Text>
              </PassiveHover>
            )}
          </Each>
        </View>
      </If>
    </Glance>
  );
}

