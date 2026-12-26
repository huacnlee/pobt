// The Overview's review card (service/review.lua): what is wrong with the build, worst first, each with its fix and
// the page it is made on. A finding can be ignored for this build (overview/review.ts keeps it), and shown again.
import { resource, signal, View } from "nsh";
import { Badge, type BadgeTone, Button, Card, ErrorState, IconButton, Skeleton, Text } from "../../../ui";
import { page } from "../../BuildEditor";
import { plain } from "../../ColoredText";
import { t, tr } from "../../i18n";
import { build, change } from "../../session";
import { AREA_PAGE, buildKey, type Finding, ignored, readReview, setIgnored, type Severity } from "./review";

type Key = Parameters<typeof t>[0];

const TONE: Record<Severity, BadgeTone> = { high: "destructive", medium: "warning", low: "neutral" };
const SEVERITY_KEY: Record<Severity, Key> = { high: "rvHigh", medium: "rvMedium", low: "rvLow" };
const PAGE_LABEL = { tree: "Tree", skills: "Skills", items: "Items", config: "Configuration" } as Record<string, string>;

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** An argument in the language in use: names through POB's dictionary, numbers as POB gave them. */
function arg(a: Finding["args"][number]): string {
  if (typeof a === "number") return String(a);
  if (typeof a === "string") return tr(plain(a));
  return a.map((x) => (typeof x === "string" ? tr(x) : `${tr(x.name)} (${x.level})`)).join(t("rvListSep"));
}

/** `key`'s words with the finding's arguments in, or `english` where POBT has no words for it. */
function say(key: string, english: string, args: Finding["args"]): string {
  const words = t(key as Key);
  if (words === key) return english;
  return args.reduce<string>((s, a, i) => s.replace(`{${i}}`, arg(a)), words);
}

function message(f: Finding) {
  // POB's own warning, as its dictionary translates it
  return f.code === "pob" ? tr(plain(String(f.args[0] ?? f.message))) : say(`rv${capital(f.code)}`, f.message, f.args);
}

const fix = (f: Finding) => say(`rvFix${capital(f.fixCode)}`, f.fix, f.args);

function FindingRow(props: { f: Finding; ignored: boolean; onIgnore: (on: boolean) => void }) {
  const to = () => AREA_PAGE[props.f.area];
  return (
    <View class="flex-row items-start gap-2 rounded-sm px-2 py-1.5 hover:bg-accent/40" style={{ opacity: props.ignored ? 0.55 : 1 }}>
      <View class="w-14 shrink-0 pt-0.5">
        <Badge label={t(SEVERITY_KEY[props.f.severity])} tone={TONE[props.f.severity]} />
      </View>
      <View class="flex-1 gap-0.5">
        <Text>{message(props.f)}</Text>
        <Text variant="caption" tone="muted">
          {fix(props.f)}
        </Text>
      </View>
      <If when={props.f.action}>
        {(a) => <Button label={say(`rvAct${capital(props.f.fixCode)}`, props.f.fix, props.f.args)} size="sm" onPress={() => void change(a().op, a().args)} />}
      </If>
      <If when={to()}>
        {(p) => <Button label={tr(PAGE_LABEL[p()] ?? p())} size="sm" variant="ghost" trailingIcon="arrow-right" onPress={() => page.set(p())} />}
      </If>
      <IconButton
        icon={props.ignored ? "rotate-ccw" : "x"}
        label={props.ignored ? t("rvRestore") : t("rvIgnore")}
        size="sm"
        onPress={() => props.onIgnore(!props.ignored)}
      />
    </View>
  );
}

/** What is wrong with the build, worst first; read again after every calculation while the Overview shows. */
export function ReviewCard() {
  const bump = signal(0);
  const showIgnored = signal(false);
  const data = resource(
    () => page() === "overview" && build.open() && `${build.revision()}:${bump()}`,
    () => readReview(),
  );
  const key = () => {
    const s = build.sidebar()?.summary;
    return buildKey(s?.path, s?.name);
  };
  const hidden = () => ignored(key());
  const all = () => data()?.findings ?? [];
  const shown = () => all().filter((f) => !hidden().has(f.id));
  const ignoredHere = () => all().filter((f) => hidden().has(f.id));
  const count = (s: Severity) => shown().filter((f) => f.severity === s).length;
  return (
    <Card
      title={t("rvTitle")}
      bodyClass="p-1"
      actions={
        <View class="flex-row items-center gap-1.5">
          <If when={count("high")}>{(n) => <Badge label={`${t("rvHigh")} ${n()}`} tone="destructive" />}</If>
          <If when={count("medium")}>{(n) => <Badge label={`${t("rvMedium")} ${n()}`} tone="warning" />}</If>
          <If when={count("low")}>{(n) => <Badge label={`${t("rvLow")} ${n()}`} tone="neutral" />}</If>
          <If when={ignoredHere().length}>
            {(n) => (
              <Button
                label={`${showIgnored() ? t("rvHideIgnored") : t("rvShowIgnored")} (${n()})`}
                size="sm"
                variant="ghost"
                onPress={() => showIgnored.update((v) => !v)}
              />
            )}
          </If>
        </View>
      }
    >
      <If when={!data.error()} else={<ErrorState message={String((data.error() as Error)?.message ?? data.error())} onRetry={() => bump.update((n) => n + 1)} />}>
        <If when={data()} else={<Skeleton class="h-16" />}>
          <View>
            <If when={shown().length} else={<Text tone="muted" variant="caption" class="p-2">{t("rvClean")}</Text>}>
              <Each of={shown()} key={(f) => f.id}>
                {(f) => <FindingRow f={f()} ignored={false} onIgnore={(on) => setIgnored(key(), f().id, on)} />}
              </Each>
            </If>
            <If when={showIgnored() && ignoredHere().length}>
              <Each of={ignoredHere()} key={(f) => f.id}>
                {(f) => <FindingRow f={f()} ignored onIgnore={(on) => setIgnored(key(), f().id, on)} />}
              </Each>
            </If>
          </View>
        </If>
      </If>
    </Card>
  );
}
