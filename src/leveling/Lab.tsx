// The Labyrinth on the Leveling tab, as Exile UI shows it with poelab's compass: poelab's page of the day's lab shown in
// a window of POBT's (its page as it is, its ads too), which hands POBT its compass file; or that file opened or
// dropped, or its JSON pasted. The day's layout drawn (its rooms where poelab puts them, their doors and secret passages, what is in them), the room
// the player is in and the ones they went to, followed from the log; a press on a room tells POBT the player is
// there. On the page and, while the player is in the Labyrinth, in the overlay in place of the area's map.
import { Canvas, type CanvasRenderingContext2D, computed, openUrl, Picker, signal, Text, View, WebView, type WebViewRef } from "nsh";
import { Window, type WindowRef } from "nsh/desktop";
import { t } from "nsh/i18n";
import { Badge, Button, Card, IconButton, Input, Segmented, toast } from "../ui";
import { language } from "../editor/i18n";
import type { Lang } from "./core/campaign";
import { COMPASS_SCRIPT, type Compass, inLab, type LabDifficulty, type LabPlace, type LabRun, PLAZA, placeOnCompass, POELAB, POELAB_PAGES } from "./core/lab";
import { compassOf, labAreaName, labDay, labNames, type LabNotice, labNotice, loadLab, markRoom, marksOf, runDifficulty, takeCompassFile, takeCompassText, takePageMessage } from "./compass";
import { now, type Watched } from "./store";

const lang = (): Lang => (language() ?? "en") as Lang;

/** What is in a room, drawn as a dot of its colour; what a legend names it. */
type LegendKey = "here" | "visited" | "trial" | "goldenKey" | "silverKey" | "darkshrine" | "argus" | "gauntlet";
const CONTENTS: { key: LegendKey; color: string; is: (c: string) => boolean }[] = [
  { key: "goldenKey", color: "#facc15", is: (c) => c === "golden-key" },
  { key: "silverKey", color: "#cbd5e1", is: (c) => c === "silver-key" || c === "silver-door" },
  { key: "darkshrine", color: "#a855f7", is: (c) => c === "darkshrine" },
  { key: "argus", color: "#ef4444", is: (c) => c === "argus" },
  { key: "gauntlet", color: "#f08a3c", is: (c) => /gauntlet|puzzle/i.test(c) },
];

const LINE = "#8a90a8";
const SECRET = "#a78bfa";
const ROOM = "#1c2033";
const VISITED = "#4ade80";
const HERE = "#facc15";
const TRIAL = "#f87171";

/** Where the compass's rooms are drawn in `width` × `height`: their box fitted in it, with room around. */
function frame(compass: Compass, width: number, height: number) {
  const xs = compass.rooms.map((r) => r.x);
  const ys = compass.rooms.map((r) => r.y);
  const pad = 30;
  const x0 = Math.min(...xs) - pad;
  const y0 = Math.min(...ys) - pad;
  const w = Math.max(...xs) + pad - x0;
  const h = Math.max(...ys) + pad - y0;
  const s = Math.min(width / w, height / h);
  const ox = (width - w * s) / 2 - x0 * s;
  const oy = (height - h * s) / 2 - y0 * s;
  return { at: (x: number, y: number) => [ox + x * s, oy + y * s] as const, size: Math.max(6, Math.min(13, s * 14)) };
}

/** Draws `compass`: its doors and secret passages, its rooms (the trials as diamonds, a golden door ringed), the room
 * the player is in and those they went to, what is in each. `bare`: no field, the overlay's backdrop under it. */
function drawLab(cx: CanvasRenderingContext2D, compass: Compass, place: LabPlace | null, width: number, height: number, bare: boolean) {
  const { at, size } = frame(compass, width, height);
  if (!bare) {
    cx.fillStyle = "#0c0e16";
    cx.fillRect(0, 0, width, height);
  }
  cx.lineWidth = 2;
  compass.rooms.forEach((r, i) => {
    const [x, y] = at(r.x, r.y);
    for (const [list, color, dash] of [
      [r.exits, LINE, []],
      [r.secret, SECRET, [4, 4]],
    ] as const) {
      for (const to of list) {
        // a secret passage is listed by both its rooms: drawn once
        if (list === r.secret && to < i) continue;
        const [tx, ty] = at(compass.rooms[to].x, compass.rooms[to].y);
        cx.strokeStyle = color;
        cx.setLineDash([...dash]);
        cx.beginPath();
        cx.moveTo(x, y);
        cx.lineTo(tx, ty);
        cx.stroke();
      }
    }
  });
  cx.setLineDash([]);
  const visited = new Set(place?.visited ?? []);
  compass.rooms.forEach((r, i) => {
    const [x, y] = at(r.x, r.y);
    const here = place?.current === i;
    cx.beginPath();
    if (r.trial) {
      cx.moveTo(x, y - size * 1.2);
      cx.lineTo(x + size * 1.2, y);
      cx.lineTo(x, y + size * 1.2);
      cx.lineTo(x - size * 1.2, y);
      cx.closePath();
    } else cx.rect(x - size, y - size, size * 2, size * 2);
    cx.fillStyle = here ? HERE : visited.has(i) ? VISITED : ROOM;
    cx.fill();
    cx.lineWidth = here ? 3 : 1.5;
    cx.strokeStyle = r.trial ? TRIAL : here ? "#ffffff" : LINE;
    cx.stroke();
    if (r.contents.includes("golden-door")) {
      cx.lineWidth = 2;
      cx.strokeStyle = "#facc15";
      cx.strokeRect(x - size - 4, y - size - 4, size * 2 + 8, size * 2 + 8);
    }
    // what is in it, dots under it
    const dots = CONTENTS.filter((c) => r.contents.some(c.is));
    const d = Math.max(2.5, size / 3.5);
    dots.forEach((c, k) => {
      cx.fillStyle = c.color;
      cx.beginPath();
      cx.arc(x - ((dots.length - 1) * d * 2.6) / 2 + k * d * 2.6, y + size + d + 4, d, 0, Math.PI * 2);
      cx.fill();
    });
  });
}

/** The compass drawn: as wide as it is given (`fill`: as tall too, the overlay's, which a press elsewhere drags); a
 * press on a room tells the player is there (`onPick`). */
export function LabMap(props: { compass: Compass; place: LabPlace | null; fill?: boolean; onPick?: (room: number) => void; class?: string }) {
  let size = { width: 0, height: 0 };
  const pick = (x: number, y: number) => {
    const { at, size: r } = frame(props.compass, size.width, size.height);
    let best = -1;
    let dist = Infinity;
    props.compass.rooms.forEach((room, i) => {
      const [rx, ry] = at(room.x, room.y);
      const d = Math.hypot(rx - x, ry - y);
      if (d < dist) [best, dist] = [i, d];
    });
    if (best >= 0 && dist <= r * 2) props.onPick?.(best);
  };
  return (
    <Canvas
      class={props.class ?? "w-full"}
      style={props.fill ? undefined : { aspectRatio: 2.6 }}
      desktop={props.fill ? { windowDrag: true } : undefined}
      accessibilityLabel={t("leveling.lab.map")}
      testID="lab-map"
      onPress={(e) => (e ? pick(e.position.x, e.position.y) : undefined)}
      draw={(cx, area) => {
        size = area;
        drawLab(cx, props.compass, props.place, area.width, area.height, !!props.fill);
      }}
    />
  );
}

/** What the colours of the Labyrinth's map mark. */
export function LabLegend() {
  const items: { key: LegendKey; color: string }[] = [
    { key: "here", color: HERE },
    { key: "visited", color: VISITED },
    { key: "trial", color: TRIAL },
    ...CONTENTS,
  ];
  return (
    <View class="flex-row flex-wrap items-center gap-3">
      <Each of={items}>
        {(l) => (
          <View class="flex-row items-center gap-1">
            <View class="size-2 rounded-full" style={{ backgroundColor: l().color }} />
            <Text class="text-[11px] text-muted-foreground">{t(`leveling.lab.legend.${l().key}`)}</Text>
          </View>
        )}
      </Each>
    </View>
  );
}

/** What the Labyrinth shows of a log: its last run, the compass of its difficulty (of the day), where the player is
 * on it. */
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
  const pick = (room: number) => {
    const r = run();
    if (r && inside()) markRoom(r, room);
  };
  return { run, here, inside, compass, other, place, pick };
}

/** Where the player is in the Labyrinth, in a line: the room (its name in the client's words), or why it is not told. */
export function LabWhere(props: { run: LabRun | null; here: string | undefined; place: LabPlace | null }) {
  const text = () => {
    const id = props.here;
    if (!id || !inLab(id)) return "";
    if (id === PLAZA) return t("leveling.lab.inPlaza");
    const name = labAreaName(id, lang()) ?? id;
    return props.place && props.place.current === null ? t("leveling.lab.lost", { room: name }) : t("leveling.lab.inRoom", { room: name });
  };
  return (
    <If when={text()}>
      <Text class="text-xs text-foreground" testID="lab-where">
        {text()}
      </Text>
    </If>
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
        <LabWhere run={lab.run()} here={lab.here()} place={lab.place()} />
        <If
          when={lab.compass()}
          else={
            <Text class="text-sm text-muted-foreground">
              {((d) => (d ? t("leveling.lab.noCompassOf", { difficulty: t(`leveling.lab.difficulty.${d}`) }) : t("leveling.lab.noCompass")))(wanted())}
            </Text>
          }
        >
          {(c) => (
            <View class="gap-2">
              <If when={lab.other()}>
                {(d) => (
                  <Text class="text-xs text-warning">
                    {t("leveling.lab.otherDifficulty", { shown: t(`leveling.lab.difficulty.${c().difficulty}`), run: t(`leveling.lab.difficulty.${d()}`) })}
                  </Text>
                )}
              </If>
              <LabMap compass={c()} place={lab.place()} onPick={lab.pick} class="w-full rounded-sm" />
              <LabLegend />
              <If when={lab.inside()}>
                <Text class="text-xs text-muted-foreground">{t("leveling.lab.pickHint")}</Text>
              </If>
            </View>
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
