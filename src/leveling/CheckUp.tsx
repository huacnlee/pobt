// The player's character on the campaign page: in a line whether something is wrong with it for where it is, and the most
// urgent thing to do; a press away, all there is to do and why, how it stands (resistances, life, a boss's hit, damage)
// and how that is known. And its line in the overlay.
import { cleanup, computed, effect, type JSX, lifecycle, platform, signal, Text, View } from "nsh";
import { t } from "nsh/i18n";
import { Badge, Button, Card, Icon, IconButton, type IconName, Modal, Spinner, Switch, TextArea } from "../ui";
import { accountStrings, errorText, type Realm } from "../accounts";
import { appActions } from "../pro/registry";
import { GameArt, needArt } from "../editor/art";
import { language, tr } from "../editor/i18n";
import { Pob } from "pobt/native";
import { actName } from "./Areas";
import { type Campaign, type Lang, nameIn } from "./core/campaign";
import { afterAct, type DamageType, type Finding, type Goals, isStale, type Kind, SAY_FOR, type Severity, type Snapshot, standing, type Use } from "./core/watch";
import { changeLevelingSettings, levelingSettings } from "./settings";
import { now, type Watched } from "./store";
import { agree, asking, askNow, buyResists, dismiss, guideSource, notice, realmOf, saying, showAgain, snooze, watchOf } from "./watch";

const lang = (): Lang => (language() ?? "en") as Lang;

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

/** What a finding says: what to do, and why. */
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
  const guided = (f.kind === "points" || f.kind === "ascend") && f.passives?.length ? t(`leveling.watch.f.${f.kind}.doGuide`, args) : null;
  const left = f.left?.length ? ` ${t("leveling.watch.left", { gems: listed(named(game, [...new Set(f.left)].slice(0, 5), "gem")) })}` : "";
  return { todo: guided ?? t(`leveling.watch.f.${f.kind}.do`, args), why: (f.args.asked ? t("leveling.watch.f.resist.whyGuide", { value: f.args.value!, want: f.args.want! }) : t(`leveling.watch.f.${f.kind}.why`, args)) + left };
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
        <Text class="text-sm font-semibold text-foreground">{words().todo}</Text>
        <Text class="text-xs text-muted-foreground">{words().why}</Text>
      </View>
      <View class="flex-row items-center gap-1">
        <Action f={props.f} w={props.w} campaign={props.campaign} stage={props.stage} level={props.level} onArea={props.onArea} />
        <IconButton icon="clock" size="sm" label={t("leveling.watch.snooze")} testID={`watch-snooze-${props.f.kind}`} onPress={() => snooze(props.characterKey, props.f.kind)} />
        <IconButton icon="x" size="sm" label={t("leveling.watch.dismiss")} testID={`watch-dismiss-${props.f.kind}`} onPress={() => dismiss(props.characterKey, props.f.kind, props.stage)} />
      </View>
    </View>
  );
}

/** How long the notice is in view without a break, POBT's window in front (in the overlay: the game's), before an account
 * is asked (seconds). */
const NOTICE = 15;

/** Before the first time an account is asked by itself: which, for what, and the way out of it. */
function Notice(props: { w: Watched; accounts: { name: string }[]; onStart: () => void }) {
  const left = signal(NOTICE);
  effect(() => {
    const timer = setInterval(() => {
      left.set(lifecycle() === "active" ? left() - 1 : NOTICE);
      if (left() <= 0) agree();
    }, 1000);
    cleanup(() => clearInterval(timer));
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
  const open = signal(false);
  const pasting = signal(false);
  const code = signal("");
  const read = () => c.known()?.snapshot ?? null;
  const findings = c.findings;
  const level = () => c.snapshot()?.level ?? props.w.progress.level ?? 1;
  const busy = () => asking() !== null && asking() === c.key();
  const minutes = () => Math.max(0, Math.floor((now() - (c.known()?.at ?? 0)) / 60_000));
  const age = () => (minutes() < 1 ? t("leveling.watch.justNow") : minutes() < 120 ? t("leveling.watch.minutes", { n: minutes() }) : t("leveling.watch.hours", { n: Math.floor(minutes() / 60) }));
  const why = () => {
    const e = c.error();
    if (!e) return null;
    return e === "needAccount" || e === "notFound" ? t(`leveling.watch.${e}`, { name: props.w.progress.character ?? "" }) : errorText(accountStrings(language()), realmOf(props.w) as Realm, e);
  };
  // the character read is behind the one played: what it said is withdrawn, or still the best there is
  const behind = () => {
    const s = read();
    if (!s) return null;
    if (!c.snapshot()) return t("leveling.watch.outdated", { level: s.level });
    return isStale(s, props.w.progress) ? t("leveling.watch.stale", { level: s.level }) : null;
  };
  const told = () => (levelingSettings().watch && isOf(notice(), c.key()) ? notice() : null);
  const check = () => {
    if (told()) agree();
    void askNow(props.w, props.campaign);
  };
  const paste = () => {
    pasting.set(false);
    void askNow(props.w, props.campaign, code().trim());
  };
  const Paste = () => <Button size="sm" label={t("leveling.watch.paste")} icon="clipboard" variant="outline" testID="watch-paste" onPress={() => pasting.set(true)} />;
  return (
    <Card
      title={t("leveling.watch.title")}
      bodyClass="p-4 gap-3"
      testID="leveling-watch"
      actions={
        <View class="flex-row items-center gap-2">
          <If when={busy()}>
            <Spinner size="sm" />
          </If>
          <Button size="sm" variant="ghost" icon={open() ? "chevron-up" : "chevron-down"} label={t(open() ? "leveling.watch.less" : "leveling.watch.more")} testID="watch-more" onPress={() => open.set(!open())} />
        </View>
      }
    >
      <If when={told()}>{(n) => <Notice w={props.w} accounts={n().accounts} onStart={check} />}</If>
      <If when={!read()}>
        <View class="flex-row flex-wrap items-center gap-3" testID="watch-connect">
          <Icon name="users" size="md" tone="primary" />
          <Text class="min-w-60 flex-1 text-sm text-foreground">{why() ?? (props.w.progress.character ? t("leveling.watch.connect", { name: props.w.progress.character }) : t("leveling.watch.noName"))}</Text>
          <Button size="sm" label={t("leveling.watch.account")} icon="users" variant="gold" testID="watch-account" onPress={() => appActions()?.openCharacters()} />
          <If when={props.w.progress.character}>
            <Paste />
          </If>
        </View>
      </If>
      <If when={behind()}>{(b) => <Text class="text-sm text-warning" testID="watch-behind">{b()}</Text>}</If>
      <View class="flex-row flex-wrap items-center gap-3">
        <If when={findings().length} else={<If when={c.snapshot()}><Conclusion text={t("leveling.watch.fine")} fine testID="watch-fine" /></If>}>
          <Conclusion text={t("leveling.watch.toDo", { n: findings().length })} testID="watch-to-do" />
        </If>
        <If when={c.solved().length}>
          <Badge tone="up" icon="check" label={t("leveling.watch.solved", { what: c.solved().map((k) => t(`leveling.watch.f.${k}.name`)).join(t("leveling.watch.and")) })} />
        </If>
      </View>
      <If when={open()} else={<If when={findings()[0]}>{(f) => <Urgent f={f()} w={props.w} campaign={props.campaign} stage={c.stage()} level={level()} onArea={props.onArea} />}</If>}>
        <View class="gap-4" testID="watch-details">
          <View class="gap-2" role="list">
            <Each of={findings()} key={(f) => f.kind}>
              {(f) => <FindingRow f={f()} w={props.w} campaign={props.campaign} characterKey={c.key() ?? ""} stage={c.stage()} level={level()} onArea={props.onArea} />}
            </Each>
          </View>
          <If when={c.snapshot()}>{(s) => <Vitals s={s()} act={standing(props.campaign, props.w.progress).act} goals={c.goals()} guide={c.guided()?.guide} />}</If>
          <View class="flex-row flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" icon="refresh-cw" label={t("leveling.watch.refresh")} disabled={busy()} testID="watch-refresh" onPress={check} />
            <If when={read()}>
              <Paste />
              <Text class="text-xs text-muted-foreground" testID="watch-age">{c.known()!.pasted ? t("leveling.watch.pasted", { age: age() }) : t("leveling.watch.updated", { age: age() })}</Text>
            </If>
            <If when={c.away() > 0 && c.key()}>
              <Button size="sm" variant="ghost" icon="undo" label={t("leveling.watch.away", { n: c.away() })} testID="watch-again" onPress={() => showAgain(c.key()!)} />
            </If>
          </View>
          <Switch label={t("leveling.watch.setting")} checked={levelingSettings().watch} onChange={(v: boolean) => changeLevelingSettings({ watch: v })} />
          <If when={read() ? why() : null}>{(e) => <Text class="text-sm text-warning" testID="watch-error">{e()}</Text>}</If>
          <If when={c.snapshot()}>
            <Text class="text-xs text-muted-foreground">{t("leveling.watch.limits")}</Text>
          </If>
        </View>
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

/** Whether anything is to be done, in a line. */
const Conclusion = (props: { text: string; fine?: boolean; testID: string }) => (
  <View class="flex-row items-center gap-2" testID={props.testID}>
    <Icon name={props.fine ? "circle-check" : "triangle-alert"} size="md" tone={props.fine ? "up" : "warning"} />
    <Text class="text-base font-semibold text-foreground">{props.text}</Text>
  </View>
);

/** The first thing to do, with its picture and its button. */
function Urgent(props: { f: Finding; w: Watched; campaign: Campaign; stage: string; level: number; onArea: (id: string) => void }) {
  return (
    <View class="flex-row flex-wrap items-center gap-3" testID="watch-urgent">
      <Picture f={props.f} game={props.campaign.game} />
      <Text class="min-w-60 flex-1 text-base text-foreground">{wordsOf(props.f, props.campaign.game, props.campaign).todo}</Text>
      <Action f={props.f} w={props.w} campaign={props.campaign} stage={props.stage} level={props.level} onArea={props.onArea} />
    </View>
  );
}

/** How the character stands: its resistances, with what the guide asks for and what the act's end takes, and its life, a
 * boss's hit and damage in numbers. */
function Vitals(props: { s: Snapshot; act: number | null; goals: Goals; guide: number | undefined }) {
  const next = computed(() => afterAct(props.s, props.act));
  // the hit nearest to killing
  const worst = () => props.s.hits.filter((h) => h.most !== undefined).sort((a, b) => a.most! / a.hit - b.most! / b.hit)[0];
  const goal = (type: DamageType) => props.goals.resist?.[type.toLowerCase() as "fire"];
  return (
    <View class="flex-row flex-wrap items-start gap-x-8 gap-y-3" testID="watch-vitals">
      <View class="min-w-80 flex-1 gap-1.5">
        <Each of={props.s.resists}>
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
              <If when={next().by}>
                <Text class={`w-24 text-right font-mono text-xs tabular-nums ${next().of(r()) < 0 ? "text-warning" : "text-muted-foreground"}`}>{`→ ${next().of(r())}%`}</Text>
              </If>
            </View>
          )}
        </Each>
        <If when={next().by}>
          <Text class="text-right text-xs text-muted-foreground">{t("leveling.watch.afterAct", { by: next().by })}</Text>
        </If>
        <If when={props.s.resists.some((r) => goal(r.type))}>
          <Text class="text-right text-xs text-muted-foreground">{t("leveling.watch.goals")}</Text>
        </If>
      </View>
      <View class="flex-row flex-wrap gap-x-6 gap-y-3">
        <Stat label={t("leveling.watch.life")} value={whole(props.s.life)} />
        <If when={props.s.suppress}>{(n) => <Stat label={t("leveling.watch.suppress")} value={`${whole(n())}%`} />}</If>
        <If when={props.s.energyShield > 0}>
          <Stat label={t("leveling.watch.es")} value={whole(props.s.energyShield)} />
        </If>
        <If when={worst()}>
          {(h) => <Stat label={t("leveling.watch.hit", { type: typeName(h().type) })} value={`${whole(h().hit)} / ${whole(h().most!)}`} bad={h().most! <= h().hit} />}
        </If>
        <Stat label={t("leveling.watch.damage")} value={whole(props.s.damage.value)}>
          <Text class="max-w-40 truncate text-xs text-muted-foreground">{props.s.skill ? tr(props.s.skill.name) : ""}</Text>
        </Stat>
        <If when={props.guide}>{(g) => <Stat label={t("leveling.watch.guideDamage")} value={whole(g())} />}</If>
      </View>
    </View>
  );
}

/** The notice for who has the game in front: in the overlay, with no account's name, as others may see it (a stream, a
 * picture of the screen). Read without a break with the game in front, it counts as the page's does; only Windows tells
 * which window is in front, elsewhere the page's alone counts. */
function OverlayNotice(props: { w: Watched }) {
  const counts = platform.os === "windows";
  const left = signal(NOTICE);
  effect(() => {
    if (!counts) return;
    let on = true;
    const timer = setInterval(async () => {
      const front = await Pob.priceFront();
      if (!on) return;
      left.set(front === "game" ? left() - 1 : NOTICE);
      if (left() <= 0) agree();
    }, 1000);
    cleanup(() => {
      on = false;
      clearInterval(timer);
    });
  });
  return (
    <View class="gap-1" testID="overlay-notice">
      <Text class="text-sm text-foreground">{t("leveling.watch.notice.overlay", { name: props.w.progress.character ?? "", realm: accountStrings(language()).realms[realmOf(props.w) as Realm] })}</Text>
      <View class="flex-row items-center gap-2">
        <Text class="flex-1 text-xs text-muted-foreground">{counts ? t("leveling.watch.notice.overlayWhen", { n: left() }) : t("leveling.watch.notice.overlayPage")}</Text>
        <Button size="sm" variant="outline" label={t("leveling.watch.notice.off")} testID="overlay-notice-off" onPress={() => changeLevelingSettings({ watch: false })} />
      </View>
    </View>
  );
}

/** Whether `said` is of the character `key` (null: none is known). */
const isOf = (said: { key: string } | null, key: string | null) => key !== null && said?.key === key;

/** The overlay's line: the one thing said now, or before the first read, what is about to be read. */
export function WatchLine(props: { w: () => Watched | undefined; campaign: () => Campaign | undefined }) {
  const c = watchOf(props.w, props.campaign);
  const f = () => (isOf(saying(), c.key()) && now() - saying()!.at < SAY_FOR ? c.findings().find((x) => x.kind === saying()?.kind) : undefined);
  const waits = () => (levelingSettings().watch && notice() && notice()!.key === c.key() ? props.w() : undefined);
  return (
    <>
    <If when={waits()}>{(w) => <OverlayNotice w={w()} />}</If>
    <If when={f() && props.campaign()}>
      <View class="flex-row items-start gap-2" testID="overlay-watch">
        <Icon name={ICON[f()!.kind]} size="sm" tone={TONE[f()!.severity].icon} />
        <Text class="flex-1 text-sm text-foreground">{wordsOf(f()!, props.campaign()!.game, props.campaign()!).todo}</Text>
        <IconButton icon="x" size="sm" label={t("leveling.watch.dismiss")} onPress={() => dismiss(c.key()!, f()!.kind, c.stage())} />
      </View>
    </If>
    </>
  );
}
