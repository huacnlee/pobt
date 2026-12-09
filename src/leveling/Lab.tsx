// The Labyrinth on the Leveling tab, as Exile UI shows it with poelab's compass: poelab's page of the day's lab shown in
// a window of POBT's (its page as it is, its ads too), which hands POBT its compass file; or that file opened or
// dropped, or its JSON pasted. The room the player is in, followed from the log, drawn large with its doors and where
// they lead (LabMaps.tsx), the way to Izaro marked; the whole layout under it; a press on a room of it tells POBT the
// player is there. On the page and, while the player is in the Labyrinth, in the overlay in place of the area's map.
import { computed, openUrl, Picker, signal, Text, View, WebView, type WebViewRef } from "nsh";
import { Window, type WindowRef } from "nsh/desktop";
import { t } from "nsh/i18n";
import { Badge, Button, Card, IconButton, Input, Segmented, toast } from "../ui";
import { language } from "../editor/i18n";
import { type Lang, nameIn } from "./core/campaign";
import { COMPASS_SCRIPT, inLab, type LabDifficulty, type LabPlace, nameKey, PLAZA, placeOnCompass, POELAB, POELAB_PAGES, roomNames, routeOf } from "./core/lab";
import { LabGraph, LabLegend, type LabWords, RoomMap } from "./LabMaps";
import { compassOf, labAreaName, labDay, labNames, type LabNotice, labNotice, loadLab, markRoom, marksOf, runDifficulty, takeCompassFile, takeCompassText, takePageMessage } from "./compass";
import { now, type Watched } from "./store";

const lang = (): Lang => (language() ?? "en") as Lang;

/** What the Labyrinth shows of a log: its last run, the compass of its difficulty (of the day; else the one loaded last,
 * said to be another's), where the player is on it, the way on to Izaro, the rooms' names in the player's language. */
export function labOf(w: () => Watched | undefined) {
  void loadLab();
  const run = () => w()?.progress.lab ?? null;
  const here = () => w()?.progress.area?.id;
  const inside = () => inLab(here());
  const wanted = () => runDifficulty(inside() ? run() : null);
  const compass = computed(() => compassOf(wanted(), labDay(now())));
  /** The compass shown is another difficulty's than the run's: the run is not followed on it. */
  const other = () => {
    const c = compass();
    const w = wanted();
    return c && w && c.difficulty !== w ? w : null;
  };
  const place = computed((): LabPlace | null => {
    const c = compass();
    const r = run();
    const names = labNames();
    if (!c || !r || !inside() || !names || other()) return null;
    return placeOnCompass(c, r, (id) => names[id]?.en, marksOf(r));
  });
  /** In the plaza: on the run's compass, before its first room. */
  const inPlaza = () => here() === PLAZA && !!compass() && !other();
  /** The way on to Izaro: from the room the player is in, from the start in the plaza, the whole way elsewhere. */
  const route = computed(() => {
    const c = compass();
    if (!c) return [];
    const at = place()?.current;
    return at !== null && at !== undefined ? routeOf(c, at) : routeOf(c);
  });
  /** The next room on the way: the first room from the plaza. */
  const next = () => (inPlaza() ? (route()[0] ?? null) : place()?.current !== null && place()?.current !== undefined ? (route()[1] ?? null) : null);
  const words = computed((): LabWords | null => {
    const c = compass();
    if (!c) return null;
    const byName = roomNames(labNames() ?? {}, c.difficulty);
    const l = lang();
    return {
      // the game's name of the room, in the player's language; the compass's own when the game's files have none
      name: (i) => {
        const n = byName.get(nameKey(c.rooms[i].name));
        return n ? nameIn(n, l) : c.rooms[i].name.replace(/\b\w/g, (x) => x.toUpperCase());
      },
      start: t("leveling.lab.start"),
      trial: t("leveling.lab.trial"),
      izaro: t("leveling.lab.izaro"),
      here: t("leveling.lab.hereTag"),
      next: t("leveling.lab.nextTag"),
      secret: t("leveling.lab.secret"),
      door: (dir) => t("leveling.lab.door", { dir: t(`leveling.lab.dir.${dir as "N"}`) }),
      from: (room) => t("leveling.lab.from", { room }),
    };
  });
  const pick = (room: number) => {
    const r = run();
    if (r && inside()) markRoom(r, room);
  };
  return { run, here, inside, wanted, compass, other, place, inPlaza, route, next, words, pick };
}

type Lab = ReturnType<typeof labOf>;

/** Where the player is in the Labyrinth and where to go, in words: the room (its name in the client's words), the
 * door to take and the room it leads to; or why it is not told. */
export function LabWhere(props: { lab: Lab }) {
  const text = () => {
    const id = props.lab.here();
    if (!id || !inLab(id)) return "";
    if (id === PLAZA) return t("leveling.lab.inPlaza");
    const name = labAreaName(id, lang()) ?? id;
    const p = props.lab.place();
    return p && p.current === null ? t("leveling.lab.lost", { room: name }) : t("leveling.lab.inRoom", { room: name });
  };
  const nextText = () => {
    const c = props.lab.compass();
    const words = props.lab.words();
    const to = props.lab.next();
    if (!c || !words || to === null) return "";
    const room = c.rooms[to].trial ? (to === c.rooms.findLastIndex((r) => r.trial) ? words.izaro : words.trial) : words.name(to);
    const at = props.lab.place()?.current;
    const door = at !== null && at !== undefined ? c.rooms[at].doors.find((d) => d.to === to) : undefined;
    return door ? t("leveling.lab.nextDoor", { door: t(`leveling.lab.dir.${door.dir as "N"}`), room }) : t("leveling.lab.nextRoom", { room });
  };
  return (
    <If when={text()}>
      <View class="gap-0.5">
        <Text class="text-sm font-semibold text-foreground" testID="lab-where">
          {text()}
        </Text>
        <If when={nextText()}>
          <Text class="text-sm font-semibold text-success" testID="lab-next">
            {nextText()}
          </Text>
        </If>
      </View>
    </If>
  );
}

/** The maps of the Labyrinth: the room the player is in large and the whole layout small while they are on the run's
 * compass; the whole layout alone elsewhere; `fill`: the overlay's, the room alone or the whole layout as `whole` says. */
function LabMaps(props: { lab: Lab; fill?: boolean; whole?: boolean }) {
  const lab = props.lab;
  // the room drawn large: the one the player is in, or the plaza
  const room = () => (lab.inPlaza() ? { at: null } : lab.place()?.current !== null && lab.place()?.current !== undefined ? { at: lab.place()!.current } : null);
  const plaza = () => labAreaName(PLAZA, lang()) ?? "";
  const graph = (fill: boolean) => (
    <If when={lab.compass() && lab.words() ? { c: lab.compass()!, words: lab.words()! } : null}>
      {(x) => <LabGraph compass={x().c} place={lab.place()} route={lab.route()} words={x().words} onPick={lab.pick} fill={fill} class={fill ? "h-full w-full" : "w-full rounded-sm"} />}
    </If>
  );
  return (
    <If when={room() && !props.whole ? room() : null} else={<View class={props.fill ? "min-h-32 flex-1" : "gap-2"}>{graph(!!props.fill)}</View>}>
      {(r) => (
        <View class={props.fill ? "min-h-32 flex-1" : "gap-2"}>
          <RoomMap
            compass={lab.compass()!}
            room={r().at}
            from={((p) => (p && p.path.length > 1 ? p.path[p.path.length - 2] : null))(lab.place())}
            next={lab.next()}
            visited={lab.place()?.visited ?? []}
            words={lab.words()!}
            plaza={plaza()}
            fill={props.fill}
            class={props.fill ? "h-full w-full" : "w-full rounded-sm"}
          />
          <If when={!props.fill}>
            <Text class="text-xs font-semibold text-muted-foreground">{t("leveling.lab.whole")}</Text>
            <View class="w-full self-center" style={{ maxWidth: 560 }}>
              {graph(false)}
            </View>
          </If>
        </View>
      )}
    </If>
  );
}

/** The overlay's Labyrinth map: the room the player is in (or, a press away, the whole layout); a compass of another
 * difficulty said to be, not drawn. Where to go is said over it (`LabWhere`), folded too. */
export function LabOverlay(props: { lab: Lab }) {
  const whole = signal(false);
  return (
    <View class="min-h-32 flex-1 gap-1.5">
      <View class="flex-row items-start justify-end gap-2">
        <If when={props.lab.compass() && !props.lab.other()}>
          <IconButton icon={whole() ? "map-pin" : "map"} size="sm" label={t(whole() ? "leveling.lab.showRoom" : "leveling.lab.showWhole")} onPress={() => whole.set(!whole())} />
        </If>
      </View>
      <If when={props.lab.compass()} else={<Text class="text-xs text-muted-foreground">{t("leveling.lab.noCompass")}</Text>}>
        {(c) => (
          <If when={props.lab.other()} else={<LabMaps lab={props.lab} fill whole={whole()} />}>
            {(d) => <Text class="text-sm font-semibold text-warning">{t("leveling.lab.otherDifficulty", { shown: t(`leveling.lab.difficulty.${c().difficulty}`), run: t(`leveling.lab.difficulty.${d()}`) })}</Text>}
          </If>
        )}
      </If>
    </View>
  );
}

const DIFFICULTIES: LabDifficulty[] = ["Normal", "Cruel", "Merciless", "Uber"];

/** A notice in words. */
function noticeText(n: LabNotice): string {
  if (n.kind === "loaded") return t("leveling.lab.loaded", { difficulty: t(`leveling.lab.difficulty.${n.compass.difficulty}`), date: n.compass.date ?? labDay(Date.now()) });
  if (n.kind === "noLink") return t("leveling.lab.browser.noLink");
  return t(`leveling.lab.errors.${n.key}`);
}

let browser: WindowRef | null = null;

/** Takes what poelab's page posted: a compass loaded closes poelab's window and says so. */
export function onPoelabMessage(data: string) {
  const m = takePageMessage(data);
  if (m.kind !== "compass") return;
  toast(noticeText({ kind: "loaded", compass: m.compass }), "success");
  const w = browser;
  browser = null;
  w?.close();
}

/** poelab's page of the day's lab of a difficulty, in a window of POBT's: the page as poelab shows it, which a script
 * of POBT's (`COMPASS_SCRIPT`) reads the compass file of; the difficulties a press away, back and reload, what came of
 * it. */
function PoelabBrowser(props: { difficulty: LabDifficulty | null; onClose: () => void }) {
  let web: WebViewRef | undefined;
  const picked = signal<LabDifficulty | null>(props.difficulty);
  const src = () => (picked() ? POELAB_PAGES[picked()!] : POELAB);
  labNotice.set(null);
  return (
    <View class="flex-1 bg-background">
      <View class="flex-row flex-wrap items-center gap-2 border-b border-border bg-card px-3 py-2">
        <IconButton icon="chevron-left" size="sm" label={t("leveling.lab.browser.back")} onPress={() => web?.goBack()} />
        <IconButton icon="refresh-cw" size="sm" label={t("leveling.lab.browser.reload")} onPress={() => web?.reload()} />
        <Segmented
          label={t("leveling.lab.browser.difficulty")}
          items={DIFFICULTIES.map((d) => ({ value: d, label: t(`leveling.lab.difficulty.${d}`) }))}
          value={picked() ?? ""}
          onChange={(v) => picked.set(v as LabDifficulty)}
        />
        <Text class={`flex-1 text-xs ${labNotice()?.kind === "error" ? "text-destructive" : "text-muted-foreground"}`}>{labNotice() ? noticeText(labNotice()!) : t("leveling.lab.browser.hint")}</Text>
        <IconButton icon="x" size="sm" label={t("leveling.lab.browser.close")} onPress={props.onClose} />
      </View>
      <WebView
        ref={(r) => (web = r)}
        class="flex-1"
        src={src()}
        allowNavigation={["www.poelab.com", "poelab.com"]}
        injectedJavaScript={COMPASS_SCRIPT}
        onMessage={(e) => onPoelabMessage(e.data)}
        onError={(e) => toast(e.message, "error")}
      />
    </View>
  );
}

/** Opens poelab's page of `difficulty`'s lab (its home without one): in POBT's window where a web view shows pages,
 * else in the system's browser, the compass then downloaded and opened, or pasted. Whether it opened in POBT. */
export async function openPoelab(difficulty: LabDifficulty | null): Promise<boolean> {
  if (!(await WebView.available())) {
    void openUrl(difficulty ? POELAB_PAGES[difficulty] : POELAB);
    return false;
  }
  if (browser) {
    browser.focus();
    return true;
  }
  const close = () => {
    const w = browser;
    browser = null;
    w?.close();
  };
  browser = Window.open(() => <PoelabBrowser difficulty={difficulty} onClose={close} />, {
    id: "poelab",
    kind: "normal",
    title: "poelab · POBT",
    defaultSize: { width: 1200, height: 860 },
    restoreBounds: true,
  });
  browser.on("close", () => (browser = null));
  return true;
}

/** The Labyrinth's card: the ways to load poelab's compass (its page in POBT, a file of it, its JSON pasted), the
 * day's layout, where the player is on it, and poelab's credit. A compass file dropped on it is loaded. */
export function LabCard(props: { w: Watched }) {
  const lab = labOf(() => props.w);
  const input = signal("");
  // the field for its JSON, shown when asked for or when poelab opened in the system's browser
  const pasting = signal(false);
  // the layout of another difficulty than the run's, unfolded
  const showOther = signal(false);
  const wanted = () => runDifficulty(lab.inside() ? lab.run() : null);
  const paste = () => {
    if (input().trim() && takeCompassText(input())) {
      input.set("");
      pasting.set(false);
    }
  };
  const open = async () => {
    if (!(await openPoelab(wanted() ?? lab.compass()?.difficulty ?? null))) {
      labNotice.set(null);
      pasting.set(true);
      toast(t("leveling.lab.inBrowser"), "info");
    }
  };
  const pickFile = async () => {
    const [file] = await Picker.pickFiles({ filters: [{ name: "JSON", extensions: ["json"] }], maxSize: 4 * 1024 * 1024 });
    if (!file) return;
    if (file.file) void takeCompassFile(file.file);
    else labNotice.set({ kind: "error", key: "readFailed" });
  };
  const drop = (e: { uris: string[]; files: { file: File | null }[] }) => {
    const file = e.files.find((f) => f.file)?.file ?? e.uris.find((u) => u.startsWith("file:"));
    if (file) void takeCompassFile(file);
  };
  return (
    <View onFileDrop={drop}>
      <Card
        title={t("leveling.lab.title")}
        bodyClass="p-4 gap-3"
        testID="leveling-lab"
        actions={<If when={lab.compass()}>{(c) => <Badge label={`${t(`leveling.lab.difficulty.${c().difficulty}`)} · ${c().date ?? labDay(now())}`} tone="primary" />}</If>}
      >
        <LabWhere lab={lab} />
        <If
          when={lab.compass()}
          else={
            <Text class="text-sm text-muted-foreground">
              {((d) => (d ? t("leveling.lab.noCompassOf", { difficulty: t(`leveling.lab.difficulty.${d}`) }) : t("leveling.lab.noCompass")))(wanted())}
            </Text>
          }
        >
          {(c) => (
            <If
              when={lab.other()}
              else={
                <View class="gap-2">
                  <LabMaps lab={lab} />
                  <LabLegend />
                  <If when={lab.inside()}>
                    <Text class="text-xs text-muted-foreground">{t("leveling.lab.pickHint")}</Text>
                  </If>
                </View>
              }
            >
              {(d) => (
                // another difficulty's compass: said so first, the run's to load a press away, the one loaded folded
                <View class="gap-2">
                  <View class="gap-2 rounded-(--radius) border border-warning/60 bg-warning/10 p-3" testID="lab-other">
                    <Text class="text-sm font-semibold text-warning">
                      {t("leveling.lab.otherDifficulty", { shown: t(`leveling.lab.difficulty.${c().difficulty}`), run: t(`leveling.lab.difficulty.${d()}`) })}
                    </Text>
                    <View class="flex-row flex-wrap gap-2">
                      <Button label={t("leveling.lab.loadFor", { difficulty: t(`leveling.lab.difficulty.${d()}`) })} icon="globe" variant="primary" onPress={() => void open()} testID="lab-load-run" />
                      <Button label={t("leveling.lab.openFile")} icon="folder-open" variant="outline" onPress={() => void pickFile()} />
                    </View>
                  </View>
                  <Button
                    size="sm"
                    variant="ghost"
                    label={t(showOther() ? "leveling.lab.hideOther" : "leveling.lab.showOther", { difficulty: t(`leveling.lab.difficulty.${c().difficulty}`) })}
                    onPress={() => showOther.set(!showOther())}
                    class="self-start"
                  />
                  <If when={showOther() ? lab.words() : null}>
                    {(words) => <LabGraph compass={c()} place={null} route={lab.route()} words={words()} dim class="w-full rounded-sm" />}
                  </If>
                </View>
              )}
            </If>
          )}
        </If>
        <View class="flex-row flex-wrap items-center gap-2">
          <Button
            label={lab.compass() ? t("leveling.lab.reload") : t("leveling.lab.open")}
            icon="globe"
            variant={lab.compass() ? "outline" : "primary"}
            onPress={() => void open()}
            testID="lab-open"
          />
          <Button label={t("leveling.lab.openFile")} icon="folder-open" variant="outline" onPress={() => void pickFile()} testID="lab-file" />
          <If when={!pasting()}>
            <Button label={t("leveling.lab.pasteJson")} variant="ghost" size="sm" onPress={() => pasting.set(true)} testID="lab-paste" />
          </If>
        </View>
        <If when={pasting()}>
          <View class="flex-row items-center gap-2">
            <Input class="flex-1" value={input()} onChange={(v) => input.set(v)} onSubmit={paste} placeholder={t("leveling.lab.placeholder")} testID="lab-input" />
            <Button label={t("leveling.lab.load")} onPress={paste} testID="lab-load" />
          </View>
        </If>
        <If when={labNotice()?.kind === "error" || labNotice()?.kind === "noLink" ? labNotice() : null}>
          {(n) => <Text class="text-xs text-destructive">{noticeText(n())}</Text>}
        </If>
        <Text class="text-xs text-muted-foreground">{t("leveling.lab.how")}</Text>
        <View class="flex-row flex-wrap items-center gap-2">
          <Text class="flex-1 text-xs text-muted-foreground">{t("leveling.lab.credit")}</Text>
          <Button size="sm" variant="ghost" icon="external-link" label="poelab.com" onPress={() => void openUrl(POELAB)} />
        </View>
      </Card>
    </View>
  );
}
