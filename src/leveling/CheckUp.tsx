// The character's check-up on the campaign page: how it stands (resistances, life, a boss's hit, damage), what is wrong
// with it for where it is, the worst first, each with the one next thing to do; and its line in the overlay.
import { computed, effect, type JSX, lifecycle, signal, Text, View } from "nsh";
import { t } from "nsh/i18n";
import { Badge, Button, Card, Icon, IconButton, type IconName, Modal, Spinner, TextArea } from "../ui";
import { accountStrings, errorText, type Realm } from "../accounts";
import { openTab } from "../app-settings";
import { GameArt, needArt } from "../editor/art";
import { language, tr } from "../editor/i18n";
import { Pob } from "pobt/native";
import { actName } from "./Areas";
import { type Campaign, type Lang, nameIn } from "./core/campaign";
import { afterAct, type DamageType, type Finding, isStale, type Kind, SAY_FOR, type Severity, standing, type Use } from "./core/watch";
import { changeLevelingSettings, levelingSettings } from "./settings";
import { now, type Watched } from "./store";
import { agree, asking, askNow, buyResists, dismiss, guideSource, notice, realmOf, saying, showAgain, snooze, watchOf } from "./watch";

const lang = (): Lang => (language() ?? "en") as Lang;
/** The findings shown before the rest is asked for. */
const FIRST = 3;

const ICON: Record<Kind, IconName> = {
  oneShot: "skull",
  resist: "shield",
  resistNext: "shield",
  underLevel: "trending-up",
  deaths: "skull",
  life: "shield",
  energyShield: "shield",
  suppress: "shield",
  noSkill: "triangle-alert",
  stage: "route",
  damageGuide: "trending-down",
  damageTarget: "trending-down",
  damage: "trending-down",
  accuracy: "circle-dot",
  mana: "flask-conical",
  manaUses: "flask-conical",
  needs: "lock",
  links: "link",
  gemLow: "gem",
  gemReady: "gem",
  points: "plus",
  ascend: "crown",
  quest: "star",
  weapon: "sword",
  flask: "flask-conical",
  empty: "shirt",
  deadSupport: "link",
  tree: "route",
};
const TONE: Record<Severity, { box: string; icon: "destructive" | "warning" | "muted" }> = {
  danger: { box: "border-destructive/40 bg-destructive/15", icon: "destructive" },
  warning: { box: "border-warning/40 bg-warning/15", icon: "warning" },
  hint: { box: "border-border bg-muted", icon: "muted" },
};
const TYPE: Record<DamageType, { text: string; bar: string }> = {
  Physical: { text: "text-foreground", bar: "bg-foreground" },
  Fire: { text: "text-gem-str", bar: "bg-gem-str" },
  Cold: { text: "text-gem-int", bar: "bg-gem-int" },
  Lightning: { text: "text-warning", bar: "bg-warning" },
  Chaos: { text: "text-chart-3", bar: "bg-chart-3" },
};
const typeName = (x: DamageType) => t(`leveling.watch.type.${x}`);
const listed = (list: string[]) => list.join(t("leveling.watch.and"));

/** Names of gems or bases in the language in use, as the game writes them. */
function named(game: "poe1" | "poe2", names: string[], kind: "gem" | "base"): string[] {
  tr("");
  const l = language();
  if (l === null || !names.length) return names;
  const own = JSON.parse(Pob.gameNames(game, l, JSON.stringify(names.map((name) => ({ name, kind }))))) as string[];
  return names.map((n, i) => own[i] || n);
}

/** What a finding says: what is wrong, why now, the next thing. */
function wordsOf(f: Finding, game: "poe1" | "poe2", campaign: Campaign) {
  const args = {
    ...f.args,
    act: f.args.act ? actName(String(f.args.act)) : "",
    types: listed((f.types ?? []).map(typeName)),
    gems: listed(named(game, f.gems ?? [], "gem")),
    gem: named(game, f.gems ?? [], "gem").at(-1) ?? "",
    old: named(game, f.gems ?? [], "gem")[0] ?? "",
    skill: f.args.skill ? named(game, [String(f.args.skill)], "gem")[0]! : "",
    use: f.args.use ? t(`leveling.watch.use.${f.args.use as Use}`) : "",
    passives: listed((f.passives ?? []).slice(0, 3).map((p) => tr(p))),
    items: listed(named(game, (f.items ?? []).map((i) => i.base), "base")),
    slots: listed((f.slots ?? []).map((s) => tr(s))),
    areas: listed((f.areas ?? []).slice(0, 3).map((a) => nameIn(campaign.areas[a.id]!.name, lang()))),
  };
  const guided = (f.kind === "points" || f.kind === "ascend") && f.passives?.length ? t(`leveling.watch.f.${f.kind}.nextGuide`, args) : null;
  const left = f.left?.length ? ` ${t("leveling.watch.left", { gems: listed(named(game, [...new Set(f.left)].slice(0, 5), "gem")) })}` : "";
  return { title: t(`leveling.watch.f.${f.kind}.title`, args), why: (f.args.asked ? t("leveling.watch.f.resist.whyGuide", { want: f.args.want! }) : t(`leveling.watch.f.${f.kind}.why`, args)) + left, next: guided ?? t(`leveling.watch.f.${f.kind}.next`) };
}

/** What a finding is about, drawn: the gems, the items, the resistances; else its icon. */
function Picture(props: { f: Finding; game: "poe1" | "poe2" }) {
  const art = () =>
    props.f.gems?.length ? props.f.gems.slice(0, 3).map((name) => ({ name, base: undefined as string | undefined })) : (props.f.items ?? []).slice(0, 2).map((i) => ({ name: i.name, base: i.base }));
  return (
    <View class="min-w-10 shrink-0 flex-row items-center gap-1">
      <View class={`size-10 items-center justify-center rounded-sm border ${TONE[props.f.severity].box}`}>
        <Icon name={ICON[props.f.kind]} size="md" tone={TONE[props.f.severity].icon} />
      </View>
      <Each of={art()}>{(a) => <GameArt game={props.game} name={a().name} base={a().base} size={36} />}</Each>
    </View>
  );
}

/** The button of a finding: where its next thing is done. */
function Action(props: { f: Finding; w: Watched; campaign: Campaign; stage: string; level: number; onArea: (id: string) => void }) {
  const game = props.campaign.game;
  const kind = () => props.f.kind;
  const guide = () => (["stage", "links", "tree", "points", "ascend", "life", "energyShield", "suppress", "mana", "manaUses", "damageGuide", "damageTarget"].includes(kind()) ? guideSource()[game] : undefined);
  return (
    <>
      <If when={kind() === "resist" || kind() === "resistNext"}>
        <Button size="sm" variant="outline" icon="search" label={t("leveling.watch.buyResist")} testID={`watch-do-${kind()}`} onPress={() => void buyResists(game, props.f.types!, props.level)} />
      </If>
      <If when={props.f.areas?.[0]}>
        {(a) => <Button size="sm" variant="outline" icon="map-pin" label={t("leveling.watch.openArea", { area: nameIn(props.campaign.areas[a().id]!.name, lang()) })} testID={`watch-do-${kind()}`} onPress={() => props.onArea(a().id)} />}
      </If>
      <If when={guide()}>
        {(g) => <Button size="sm" variant="outline" icon="route" label={t("leveling.watch.openGuide")} testID={`watch-do-${kind()}`} onPress={() => g().open(props.stage)} />}
      </If>
    </>
  );
}

function FindingRow(props: { f: Finding; w: Watched; campaign: Campaign; characterKey: string; stage: string; level: number; onArea: (id: string) => void }) {
  const words = computed(() => wordsOf(props.f, props.campaign.game, props.campaign));
  return (
    <View class={`flex-row items-start gap-3 rounded-sm border p-3 ${props.f.severity === "danger" ? "border-destructive/40" : "border-border"}`} testID={`watch-${props.f.kind}`}>
      <Picture f={props.f} game={props.campaign.game} />
      <View class="min-w-0 flex-1 gap-1">
        <Text class="text-sm font-semibold text-foreground">{words().title}</Text>
        <Text class="text-xs text-muted-foreground">{words().why}</Text>
        <View class="flex-row items-start gap-1.5">
          <Icon name="arrow-right" size="xs" tone="primary" />
          <Text class="flex-1 text-sm text-primary">{words().next}</Text>
        </View>
      </View>
      <View class="flex-row items-center gap-1">
        <Action f={props.f} w={props.w} campaign={props.campaign} stage={props.stage} level={props.level} onArea={props.onArea} />
        <IconButton icon="clock" size="sm" label={t("leveling.watch.snooze")} testID={`watch-snooze-${props.f.kind}`} onPress={() => snooze(props.characterKey, props.f.kind)} />
        <IconButton icon="x" size="sm" label={t("leveling.watch.dismiss")} testID={`watch-dismiss-${props.f.kind}`} onPress={() => dismiss(props.characterKey, props.f.kind, props.stage)} />
      </View>
    </View>
  );
}

/** How long the notice is in view, POBT's window in front, before an account is asked (seconds). */
const NOTICE = 15;

/** Before the first time an account is asked by itself: which, for what, and the way out of it. */
function Notice(props: { w: Watched; accounts: { name: string }[]; onStart: () => void }) {
  const left = signal(NOTICE);
  effect(() => {
    const timer = setInterval(() => {
      if (lifecycle() !== "active") return;
      left.set(left() - 1);
      if (left() <= 0) agree();
    }, 1000);
    return () => clearInterval(timer);
  });
  const words = () => {
    const strings = accountStrings(language());
    const name = props.w.progress.character ?? "";
    if (realmOf(props.w) === "wegame") return t("leveling.watch.notice.share", { name });
    const accounts = props.accounts.map((a) => a.name || t("leveling.watch.notice.unnamed"));
    return t(accounts.length > 1 ? "leveling.watch.notice.accounts" : "leveling.watch.notice.account", { name, realm: strings.realms[realmOf(props.w) as Realm], accounts: accounts.join(t("leveling.watch.and")) });
  };
  return (
    <View class="flex-row flex-wrap items-center gap-3 rounded-sm border border-primary p-3" testID="watch-notice">
      <Icon name="users" size="md" tone="primary" />
      <View class="min-w-60 flex-1 gap-1">
        <Text class="text-sm text-foreground">{words()}</Text>
        <Text class="text-xs text-muted-foreground">{t("leveling.watch.notice.when", { n: left() })}</Text>
      </View>
      <Button size="sm" variant="primary" label={t("leveling.watch.notice.start")} testID="watch-notice-start" onPress={props.onStart} />
      <Button size="sm" variant="outline" label={t("leveling.watch.notice.off")} testID="watch-notice-off" onPress={() => changeLevelingSettings({ watch: false })} />
    </View>
  );
}

const whole = (n: number) => Math.round(n).toLocaleString("en-US");

const Stat = (props: { label: string; value: string; bad?: boolean; children?: JSX.Element }) => (
  <View class="min-w-28 gap-0.5">
    <Text class="text-xs text-muted-foreground">{props.label}</Text>
    <Text class={`font-mono text-base tabular-nums ${props.bad ? "text-destructive" : "text-foreground"}`}>{props.value}</Text>
    {props.children}
  </View>
);

export function WatchPanel(props: { w: Watched; campaign: Campaign; onArea: (id: string) => void }) {
  const c = watchOf(
    () => props.w,
    () => props.campaign,
  );
  needArt(props.campaign.game);
  const snapshot = () => c.known()?.snapshot ?? null;
  const all = signal(false);
  const pasting = signal(false);
  const code = signal("");
  const stale = () => !!snapshot() && isStale(snapshot()!, props.w.progress);
  const busy = () => asking() !== null && asking() === c.key();
  const minutes = () => Math.max(0, Math.floor((now() - (c.known()?.at ?? 0)) / 60_000));
  const age = () => (minutes() < 1 ? t("leveling.watch.justNow") : minutes() < 120 ? t("leveling.watch.minutes", { n: minutes() }) : t("leveling.watch.hours", { n: Math.floor(minutes() / 60) }));
  const why = () => {
    const e = c.error();
    if (!e) return null;
    return e === "needAccount" || e === "notFound" ? t(`leveling.watch.${e}`, { name: props.w.progress.character ?? "" }) : errorText(accountStrings(language()), realmOf(props.w) as Realm, e);
  };
  const findings = c.findings;
  const shown = () => (all() ? findings() : findings().slice(0, FIRST));
  const next = computed(() => (snapshot() ? afterAct(snapshot()!, standing(props.campaign, props.w.progress).act) : null));
  // the hit nearest to killing
  const worst = () => [...(snapshot()?.hits ?? [])].filter((h) => h.most !== undefined).sort((a, b) => a.most! / a.hit - b.most! / b.hit)[0];
  const told = () => (levelingSettings().watch && notice()?.key === c.key() ? notice() : null);
  const check = () => {
    if (told()) agree();
    void askNow(props.w, props.campaign);
  };
  const goal = (type: DamageType) => c.goals().resist?.[type.toLowerCase() as "fire"];
  const paste = () => {
    pasting.set(false);
    void askNow(props.w, props.campaign, code().trim());
  };
  return (
    <Card
      title={t("leveling.watch.title")}
      bodyClass="p-4 gap-4"
      collapse="leveling-watch"
      testID="leveling-watch"
      actions={
        <View class="flex-row items-center gap-2">
          <If when={snapshot()}>
            <Badge label={c.known()!.pasted ? t("leveling.watch.pasted", { age: age() }) : t("leveling.watch.updated", { age: age() })} icon="clock" tone={stale() ? "warning" : "neutral"} />
          </If>
          <If when={!levelingSettings().watch}>
            <Badge label={t("leveling.watch.off")} />
          </If>
          <If when={busy()} else={<IconButton icon="refresh-cw" size="sm" label={t("leveling.watch.refresh")} testID="watch-refresh" onPress={check} />}>
            <Spinner size="sm" />
          </If>
        </View>
      }
    >
      <If when={told()}>{(n) => <Notice w={props.w} accounts={n().accounts} onStart={check} />}</If>
      <If when={stale()}>
        <Text class="text-xs text-warning" testID="watch-stale">
          {t("leveling.watch.stale", { level: snapshot()!.level, now: props.w.progress.level ?? 0 })}
        </Text>
      </If>
      <If when={why()}>{(e) => <Text class="text-sm text-warning" testID="watch-error">{e()}</Text>}</If>
      <If
        when={snapshot()}
        else={
          <View class="flex-row flex-wrap items-center gap-3" testID="watch-connect">
            <Icon name="users" size="md" tone="primary" />
            <Text class="min-w-60 flex-1 text-sm text-foreground">{props.w.progress.character ? t("leveling.watch.connect", { name: props.w.progress.character }) : t("leveling.watch.noName")}</Text>
            <Button label={t("leveling.watch.account")} icon="users" variant="gold" testID="watch-account" onPress={() => openTab("characters")} />
            <If when={props.w.progress.character}>
              <Button label={t("leveling.watch.paste")} icon="clipboard" variant="outline" testID="watch-paste" onPress={() => pasting.set(true)} />
            </If>
          </View>
        }
      >
        {(s) => (
          <View class="flex-row flex-wrap items-start gap-x-8 gap-y-3" testID="watch-vitals">
            <View class="min-w-80 flex-1 gap-1.5">
              <Each of={s().resists}>
                {(r) => (
                  <View class="flex-row items-center gap-2" testID={`watch-resist-${r().type}`}>
                    <Text class={`w-16 text-xs font-medium ${TYPE[r().type].text}`}>{typeName(r().type)}</Text>
                    <View class="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                      <View class={`h-full rounded-full ${TYPE[r().type].bar}`} style={{ width: `${Math.max(0, Math.min(100, (r().value / (r().max || 1)) * 100))}%` }} />
                      <If when={goal(r().type)}>
                        {(g) => <View class="absolute top-0 h-full w-0.5 bg-foreground" testID={`watch-goal-${r().type}`} style={{ left: `${Math.min(99, (g() / (r().max || 1)) * 100)}%` }} />}
                      </If>
                    </View>
                    <Text class={`w-20 text-right font-mono text-sm tabular-nums ${r().value < 0 ? "text-destructive" : "text-foreground"}`}>{`${r().value}/${r().max}%`}</Text>
                    <If when={next()?.by}>
                      <Text class={`w-24 text-right font-mono text-xs tabular-nums ${next()!.of(r()) < 0 ? "text-warning" : "text-muted-foreground"}`}>{`→ ${next()!.of(r())}%`}</Text>
                    </If>
                  </View>
                )}
              </Each>
              <If when={next()?.by}>
                <Text class="text-right text-xs text-muted-foreground">{t("leveling.watch.afterAct", { by: next()!.by })}</Text>
              </If>
              <If when={s().resists.some((r) => goal(r.type))}>
                <Text class="text-right text-xs text-muted-foreground">{t("leveling.watch.goals")}</Text>
              </If>
            </View>
            <View class="flex-row flex-wrap gap-x-6 gap-y-3">
              <Stat label={t("leveling.watch.life")} value={whole(s().life)} />
              <If when={s().suppress}>{(n) => <Stat label={t("leveling.watch.suppress")} value={`${whole(n())}%`} />}</If>
              <If when={s().energyShield > 0}>
                <Stat label={t("leveling.watch.es")} value={whole(s().energyShield)} />
              </If>
              <If when={worst()}>
                {(h) => <Stat label={t("leveling.watch.hit", { type: typeName(h().type) })} value={`${whole(h().hit)} / ${whole(h().most!)}`} bad={h().most! <= h().hit} />}
              </If>
              <Stat label={t("leveling.watch.damage")} value={whole(s().damage.value)}>
                <Text class="max-w-40 truncate text-xs text-muted-foreground">{s().skill ? tr(s().skill!.name) : ""}</Text>
              </Stat>
              <If when={c.guided()}>{(g) => <Stat label={t("leveling.watch.guideDamage")} value={whole(g().guide)} />}</If>
            </View>
          </View>
        )}
      </If>
      <If when={findings().length} else={<If when={snapshot()}><View class="flex-row items-center gap-2" testID="watch-fine"><Icon name="circle-check" tone="up" /><Text class="text-sm text-foreground">{t("leveling.watch.fine")}</Text></View></If>}>
        <View class="gap-2" role="list">
          <Each of={shown()} key={(f) => f.kind}>
            {(f) => <FindingRow f={f()} w={props.w} campaign={props.campaign} characterKey={c.key() ?? ""} stage={c.stage()} level={snapshot()?.level ?? props.w.progress.level ?? 1} onArea={props.onArea} />}
          </Each>
        </View>
      </If>
      <View class="flex-row flex-wrap items-center gap-2">
        <If when={findings().length > FIRST}>
          <Button size="sm" variant="ghost" icon={all() ? "chevron-up" : "chevron-down"} label={all() ? t("leveling.watch.less") : t("leveling.watch.more", { n: findings().length - FIRST })} testID="watch-more" onPress={() => all.set(!all())} />
        </If>
        <If when={c.away() > 0 && c.key()}>
          <Button size="sm" variant="ghost" icon="undo" label={t("leveling.watch.away", { n: c.away() })} testID="watch-again" onPress={() => showAgain(c.key()!)} />
        </If>
        <If when={c.solved().length}>
          <Badge tone="up" icon="check" label={t("leveling.watch.solved", { what: c.solved().map((k) => t(`leveling.watch.f.${k}.name`)).join(t("leveling.watch.and")) })} />
        </If>
      </View>
      <If when={snapshot()}>
        <Text class="text-xs text-muted-foreground">{t("leveling.watch.limits")}</Text>
      </If>
      <Modal
        open={pasting()}
        onOpenChange={(o) => pasting.set(o)}
        title={t("leveling.watch.paste")}
        description={t("leveling.watch.pasteHint")}
        footer={<Button variant="primary" label={t("leveling.watch.check")} disabled={!code().trim()} testID="watch-check" onPress={paste} />}
      >
        <TextArea value={code()} onChange={(v) => code.set(v)} accessibilityLabel={t("leveling.watch.paste")} class="h-32" />
      </Modal>
    </Card>
  );
}

/** The overlay's line: the one thing said now. */
export function WatchLine(props: { w: () => Watched | undefined; campaign: () => Campaign | undefined }) {
  const c = watchOf(props.w, props.campaign);
  const f = () => (saying()?.key === c.key() && now() - saying()!.at < SAY_FOR ? c.findings().find((x) => x.kind === saying()?.kind) : undefined);
  const area = () => props.w()?.progress.area;
  const waits = () => levelingSettings().watch && !f() && notice()?.key === c.key() && !!area() && now() - area()!.at < SAY_FOR;
  return (
    <>
    <If when={waits()}>
      <Text class="text-sm text-primary" testID="overlay-notice">{t("leveling.watch.notice.overlay")}</Text>
    </If>
    <If when={f() && props.campaign()}>
      <View class="flex-row items-start gap-2" testID="overlay-watch">
        <Icon name={ICON[f()!.kind]} size="sm" tone={TONE[f()!.severity].icon} />
        <Text class="flex-1 text-sm text-foreground">
          {`${wordsOf(f()!, props.campaign()!.game, props.campaign()!).title} ${wordsOf(f()!, props.campaign()!.game, props.campaign()!).next}`}
        </Text>
        <IconButton icon="x" size="sm" label={t("leveling.watch.dismiss")} onPress={() => dismiss(c.key()!, f()!.kind, c.stage())} />
      </View>
    </If>
    </>
  );
}
