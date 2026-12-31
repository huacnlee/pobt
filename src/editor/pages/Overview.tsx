// The build editor's first tab: the build at a glance, as Path of Building calculates it (service/overview.lua). Its
// head (overview/Hero.tsx), what POB's data points out that one press fixes (a weapon set unused, an empty jewel
// socket), the skills with their supports, the build's review (what is wrong with it, worst first:
// overview/ReviewCard.tsx), and beside them the gear as the game's inventory shows it, growing with the window, the
// largest hits it survives and its passives (overview/Side.tsx), each leading to its page.
import { type JSX, resource, Scroll, signal, View } from "nsh";
import { Badge, Button, Card, Empty, ErrorState, Icon, IconButton, Skeleton, Text } from "../../ui";
import { page, type PageKey } from "../BuildEditor";
import { showTarget } from "../goto";
import { t, tr } from "../i18n";
import { build, service } from "../session";
import { GemIcon } from "../art";
import { RefHover } from "../RefHover";
import { setWeaponSet } from "./items/data";
import { Equipment } from "./items/Equipment";
import { type Hint, type Overview, readOverview } from "./overview/data";
import { Hero } from "./overview/Hero";
import { ReviewCard } from "./overview/ReviewCard";
import { hitsTitle, MaxHits, Passives, passivesTitle } from "./overview/Side";
import { Diamond } from "../../ui/ornament";
import { SupportLine } from "./skills/SupportLine";

const fill = (text: string, ...args: (string | number)[]) => args.reduce<string>((s, a, i) => s.replace(`{${i}}`, String(a)), text);

/** Under this page width the gear goes below the skills; from it on, the gear's column has its share of the width (a
 * little more on a wide window, where the skills have room to spare). */
const WIDE = 860;
const share = (width: number) => (width >= 1300 ? 0.44 : 0.41);
/** The page's margins and the gap between its columns. */
const PAD = 12;

export function OverviewPage() {
  const bump = signal(0);
  const width = signal(0);
  const wide = () => width() >= WIDE;
  const side = () => Math.round((width() - PAD * 2) * share(width()));
  const column = () => (wide() ? side() : Math.max(0, width() - PAD * 2));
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
            <Scroll class="flex-1" scrollbar onLayout={(e) => width.set(e.bounds.size.width)}>
              <View class={`gap-3 p-3 ${wide() ? "flex-row items-start" : ""}`}>
                <View class={`gap-3 ${wide() ? "min-w-0 flex-1" : ""}`}>
                  <Hero o={o()} />
                  <Hints o={o()} />
                  <Skills o={o()} width={wide() ? width() - PAD * 3 - side() : column()} />
                  <ReviewCard />
                </View>
                <View class="gap-3" style={wide() ? { width: `${share(width()) * 100}%` as const } : undefined}>
                  <Gear o={o()} />
                  <If when={o().maxHits?.length}>
                    <Glance title={hitsTitle()} to="calcs">
                      <MaxHits list={o().maxHits!} />
                    </Glance>
                  </If>
                  <Glance title={passivesTitle()} to="tree">
                    <Passives o={o()} />
                  </Glance>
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
    <View class="gap-3 p-3">
      <Skeleton class="h-72" />
      <Skeleton class="h-48" />
    </View>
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
    </View>
  );
}

/** The hints POBT can act on at once; the rest of what is wrong is the review's. */
const ACTIONABLE = new Set<Hint["kind"]>(["weaponSet", "jewelSockets"]);

function Hints(props: { o: Overview }) {
  const hints = () => props.o.hints.filter((h) => ACTIONABLE.has(h.kind));
  return (
    <If when={hints().length}>
      <Card title={t("ovHints")} bodyClass="p-1">
        <View>
          <Each of={hints()}>{(h) => <HintRow h={h()} />}</Each>
        </View>
      </Card>
    </If>
  );
}

/** A card of what the build is made of: how many at its title's end, then the way to its page. */
function Glance(props: { title: string; count?: string; to: PageKey; children: JSX.Element }) {
  return (
    <Card title={props.title} count={props.count} bodyClass="" actions={<IconButton icon="external-link" size="sm" label={`${t("open")}: ${props.title}`} onPress={() => page.set(props.to)} />}>
      {props.children}
    </Card>
  );
}

function None() {
  return (
    <Text tone="muted" variant="caption" class="p-3">
      {t("ovNone")}
    </Text>
  );
}

function Gear(props: { o: Overview }) {
  const gear = () => props.o.gear.filter((g) => !g.jewel);
  return (
    <Glance title={t("ovGear")} count={String(gear().length)} to="items">
      <Equipment
        game={service.game() ?? "poe1"}
        cells={gear().map((g) => ({ slot: g.slot, label: g.label, item: g, sockets: g.sockets, flask: g.flask }))}
        weaponSet={props.o.weaponSet ?? 1}
        weaponSets={props.o.weaponSets}
        onWeaponSet={(set) => void setWeaponSet(set)}
        onPress={(slot) => (page.set("items"), showTarget({ page: "items", slot }))}
      />
    </Glance>
  );
}

function Skills(props: { o: Overview; width: number }) {
  // the main skill first, then POB's order; side by side where there is room for two
  const list = () => [...props.o.skills].sort((a, b) => Number(b.main) - Number(a.main));
  const two = () => props.width >= 820;
  return (
    <Glance title={tr("Skills")} count={String(list().length)} to="skills">
      <If when={list().length} else={<None />}>
        <View class="flex-row flex-wrap">
          <Each of={list()} key={(s) => s.index}>
            {(s) => (
              <View class="flex-row items-center gap-2 border-b border-border/60 px-3 py-1.5" style={{ width: two() ? "50%" : "100%" }} classList={{ "opacity-50": !s().enabled }}>
                {/* the names in a column of their own, each with its other gems right after it */}
                <View class="w-52 min-w-0 shrink flex-row items-center gap-2">
                  {/* the gem's card, as the Skills page's and the breakdowns' gems have it */}
                  <RefHover of={s().skill ? { kind: "skill", id: s().skill! } : undefined} class="min-w-0 shrink">
                    <View class="min-w-0 flex-row items-center gap-2">
                      <GemIcon name={s().gem} art={s().gemArt} size={22} />
                      <Text class={`shrink truncate ${s().main ? "font-semibold" : ""}`}>{tr(s().name)}</Text>
                    </View>
                  </RefHover>
                  <If when={s().main}>
                    <Badge label={t("ovMainMark")} tone="primary" />
                  </If>
                </View>
                <SupportLine supports={s().gems ?? []} />
              </View>
            )}
          </Each>
        </View>
      </If>
    </Glance>
  );
}
