// POBT Pro, from the title bar's Pro button: what it is and has (offer.ts), its price, the
// demo, the Pro account (account.ts: an email and a password), and its install. Pro is a signed package of the app's
// code (`nsh/updater`'s runtime packages, `nsh.json` "updater.packages"), published beside POBT's releases (config.ts):
// the package for this POBT's version is checked against the roots the app trusts, downloaded, and run from the next
// start. Everyone runs it: what it opens is the account's (its own gate), and without Pro its pages show on a demo
// build. A release ships the Pro package of its version beside the program (`Pob.proPreset`, preset.rs), installed at
// its first start; each start then looks for a newer Pro package in the
// background, signed in or not. Pro is bought on the Pro server's /buy page, in the browser.
import { Scroll, Shader, signal, Storage, Text, View, type JSX } from "nsh";
import { checkForPackage, downloadPackage, restartToPackage, runningPackage, shellInfo } from "nsh/updater";
import { Pob } from "pobt/native";
import { PANEL, SmallButton } from "../AnalysisView";
import { language } from "../editor/i18n";
import { GATE } from "../gate";
import { Icon, toast } from "../ui";
import { BODY, BrassButton as Button, C, DISPLAY, Field, GoldRule as Rule, TextLink } from "../ui/launcher";
import { account, isPro, login, me, ProError, register, signOut } from "./account";
import { buyUrl, PRO_PRICE, proManifestUrl } from "./config";
import { IS_PRO } from "./index";
import { type Compared, type FeatureGroup, strings } from "./offer";
import { proDemo } from "./registry";

/** The Tools menu's and the title bar's name for it. */
export const proLabel = () => strings().title;

/** Opens the Pro server's purchase page in the browser, in the app's language. */
export const openBuy = () => Pob.openUrl(buyUrl(language()));

/** What went wrong, in words: a Pro account's error by its code, else its message. */
const errorText = (e: unknown) => (e instanceof ProError ? (strings().errors[e.code] ?? strings().errors.server!) : String((e as Error)?.message ?? e));

/** The newest Pro package for this POBT, or null, also while nothing is published for its version yet (the release
 * `pro-v<version>` missing: its manifest's 404). An older version's package is never one: it is the app's code of that
 * version, and NSH takes only a build newer than the running one. */
async function findPackage() {
  const url = proManifestUrl(shellInfo().version ?? "");
  try {
    return await checkForPackage({ url, locale: language() ?? "en" });
  } catch (e) {
    if (String((e as Error)?.message ?? e).includes(`${url}: HTTP 404`)) return null;
    throw e;
  }
}

/** Runs `op` of the updater, again a little later while POBT's own update check or download holds it (the updater
 * runs one operation at a time, and POBT's own check starts with the app too). */
async function whenUpdaterFree<T>(op: () => Promise<T>): Promise<T> {
  for (let tries = 0; ; tries++) {
    try {
      return await op();
    } catch (e) {
      if (tries >= 360 || !String((e as Error)?.message ?? e).includes("already in progress")) throw e;
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
}

/** The build of the Pro package shipped with POBT last put in place: each is put in place once, so one that does not
 * start (the launcher then goes back to POBT's own code) is not started again and again. */
const PRESET_KEY = "pro.preset";

/** The Pro package shipped beside the program (`Pob.proPreset`), when it is newer than the code running: checked and
 * installed as a download is (the manifest's signature, then the package's against the roots in nsh.json), then POBT
 * starts again into it, so a new install opens on Pro's pages. False when there is
 * none to put in place. */
async function installPreset(): Promise<boolean> {
  const url = Pob.proPreset();
  if (!url) return false;
  const found = await whenUpdaterFree(() => checkForPackage({ url, locale: language() ?? "en" }));
  if (!found) return false;
  if ((await Storage.getItem(PRESET_KEY).catch(() => null)) === String(found.build)) return false;
  await whenUpdaterFree(() => downloadPackage());
  await Storage.setItem(PRESET_KEY, String(found.build)).catch(() => {});
  toast(strings().presetting, "info");
  await new Promise((r) => setTimeout(r, 1200));
  await restartToPackage();
  return true;
}

let checked = false;

/** Once a run, signed in or not: the Pro package shipped with POBT put in place at its first start, else a newer Pro
 * package for this POBT's version downloaded, to run from the next start (a free update of POBT leaves the Pro package
 * it had behind: this brings Pro back). Silent when there is none, and in a development run. */
export function checkProInBackground() {
  if (checked) return;
  checked = true;
  void (async () => {
    if (!shellInfo().packages) return;
    try {
      if (await installPreset()) return;
    } catch (e) {
      console.error("POBT Pro, shipped with POBT:", e);
    }
    try {
      const found = await whenUpdaterFree(findPackage);
      if (!found) return;
      await whenUpdaterFree(() => downloadPackage());
      toast(strings().ready(found.version), "info");
    } catch {
      // the next start asks again
    }
  })();
}

/** A heading of the screen, in the display face. */
function Heading(props: { children: string; size?: number }) {
  return <Text style={{ fontFamily: DISPLAY, fontSize: props.size ?? 13, fontWeight: "700", letterSpacing: 2, color: C.goldHi }}>{props.children}</Text>;
}

/** One kind of Pro's features: its icon and name, what it gets you, then its features in two columns. */
function Group(props: { group: FeatureGroup }) {
  const g = () => props.group;
  const column = (odd: number) => g().items.filter((_, i) => i % 2 === odd);
  return (
    <View style={{ ...PANEL, padding: 16, gap: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View style={{ width: 34, height: 34, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: C.trimHi, backgroundColor: "rgba(216,189,133,0.08)" }}>
          <Icon name={g().icon} size="lg" tone="primary" />
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          <Heading size={15}>{g().title}</Heading>
          <Text style={{ fontFamily: BODY, fontSize: 13, color: C.text, lineHeight: 19 }}>{g().gets}</Text>
        </View>
      </View>
      <View style={{ flexDirection: "row", gap: 18 }}>
        <Each of={[0, 1]}>
          {(odd) => (
            <View style={{ flex: 1, gap: 10 }}>
              <Each of={column(odd())}>
                {(f) => (
                  <View style={{ gap: 2 }}>
                    <Text style={{ fontFamily: BODY, fontSize: 13, fontWeight: "700", color: C.gold }}>{f()[0]}</Text>
                    <Text style={{ fontFamily: BODY, fontSize: 12, color: C.text, lineHeight: 18 }}>{f()[1]}</Text>
                  </View>
                )}
              </Each>
            </View>
          )}
        </Each>
      </View>
    </View>
  );
}

/** A cell of the comparison: a check, a dash, or how much. */
function Cell(props: { value: boolean | string; pro?: boolean }) {
  return (
    <View style={{ width: 110, alignItems: "center" }}>
      <If
        when={typeof props.value === "string"}
        else={
          <If when={props.value} else={<Text style={{ fontFamily: BODY, fontSize: 13, color: C.dim }}>—</Text>}>
            <Icon name="check" size="sm" tone={props.pro ? "primary" : "muted"} />
          </If>
        }
      >
        <Text style={{ fontFamily: BODY, fontSize: 12, fontWeight: props.pro ? "700" : "400", color: props.pro ? C.goldHi : C.muted, textAlign: "center" }}>{props.value as string}</Text>
      </If>
    </View>
  );
}

/** The free POBT beside Pro, a row each. */
function Comparison(props: { rows: Compared[] }) {
  const s = strings;
  return (
    <View style={{ ...PANEL, padding: 16, gap: 0 }}>
      <View style={{ flexDirection: "row", alignItems: "center", paddingBottom: 8 }}>
        <View style={{ flex: 1 }}>
          <Heading>{s().compareTitle}</Heading>
        </View>
        <Text style={{ width: 110, textAlign: "center", fontFamily: BODY, fontSize: 12, color: C.muted }}>{s().free}</Text>
        <View style={{ width: 110, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4 }}>
          <Icon name="crown" size="xs" tone="primary" />
          <Text style={{ fontFamily: DISPLAY, fontSize: 12, fontWeight: "700", color: C.goldHi }}>{s().proColumn}</Text>
        </View>
      </View>
      <Each of={props.rows}>
        {(row) => (
          <View style={{ flexDirection: "row", alignItems: "center", minHeight: 34, paddingVertical: 6, borderTopWidth: 1, borderColor: "rgba(107,82,44,0.45)" }}>
            <Text style={{ flex: 1, fontFamily: BODY, fontSize: 12, color: C.text, lineHeight: 18 }}>{row()[0]}</Text>
            <Cell value={row()[1]} />
            <Cell value={row()[2]} pro />
          </View>
        )}
      </Each>
    </View>
  );
}

/** The offer, beside the features: the price and its terms, buying it, and trying the demo. */
function Offer() {
  const s = strings;
  return (
    <View style={{ ...PANEL, gap: 12, borderColor: C.trimHi }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Icon name="crown" size="md" tone="primary" />
        <Heading>{s().title}</Heading>
      </View>
      <Text style={{ fontFamily: DISPLAY, fontSize: 34, fontWeight: "700", color: "#f6e6c2" }}>{PRO_PRICE}</Text>
      <Text style={{ fontFamily: BODY, fontSize: 12, color: C.gold }}>{s().terms}</Text>
      <Button label={s().buy} onPress={openBuy} />
      <If when={proDemo()}>{(demo) => <Button dark label={s().tryDemo} onPress={() => demo().open()} />}</If>
      <Text style={{ fontFamily: BODY, fontSize: 11, color: C.muted, lineHeight: 17 }}>{proDemo() ? `${s().payNote}\n${s().demoNote}` : s().payNote}</Text>
    </View>
  );
}

/** What POBT Pro is and has, its price, the account and its install: `titleBar` is the app's, given its back label;
 * `onClose` leaves the screen. With Pro, a thank-you and what it includes instead of the offer. */
export function ProScreen(props: { titleBar: (backLabel: string) => JSX.Element; onClose?: () => void }) {
  const s = strings;
  const email = signal("");
  const password = signal("");
  // signing in, or making an account
  const making = signal(false);
  const status = signal<{ text: string; error?: boolean } | null>(null);
  const busy = signal(false);
  const running = IS_PRO ? runningPackage() : null;
  // who is signed in, as the server says now
  void me(true).catch((e) => status.set({ text: errorText(e), error: true }));

  /** Runs `act` while the screen is busy; its failure shown in words. */
  const act = async (what: () => Promise<unknown>) => {
    if (busy()) return;
    busy.set(true);
    status.set(null);
    try {
      await what();
    } catch (e) {
      status.set({ text: errorText(e), error: true });
    } finally {
      busy.set(false);
    }
  };
  const enter = () => act(() => (making() ? register(email(), password()) : login(email(), password())).then(() => password.set("")));
  const install = () =>
    act(async () => {
      if (!shellInfo().packages) return status.set({ text: s().unavailable, error: true });
      status.set({ text: s().checking });
      try {
        const found = await findPackage();
        if (!found) return status.set({ text: IS_PRO ? s().upToDate : s().none });
        await downloadPackage((p) => status.set({ text: s().downloading(p.total ? Math.round((p.received / p.total) * 100) : 0) }));
        status.set({ text: s().restarting });
        await restartToPackage();
      } catch (e) {
        throw new Error(s().failed(errorText(e)));
      }
    });
  const until = () => {
    const end = account()?.proExpires;
    return end ? new Date(end * 1000).toLocaleDateString(language()?.replace("-r", "-") ?? "en") : null;
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Shader source={GATE} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} />
      <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.55)" }} />
      {props.titleBar(s().back)}
      <Scroll style={{ flex: 1 }}>
        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 24, paddingHorizontal: 40, paddingTop: 12, paddingBottom: 32 }}>
          {/* what Pro is and has */}
          <View style={{ flex: 1, gap: 16 }}>
            <View style={{ gap: 10, paddingBottom: 4 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Icon name="crown" size="lg" tone="primary" />
                <Text style={{ fontFamily: DISPLAY, fontSize: 14, fontWeight: "700", letterSpacing: 5, color: C.goldHi }}>POBT PRO</Text>
              </View>
              <Text style={{ fontFamily: DISPLAY, fontSize: 26, fontWeight: "700", color: "#f6e6c2", lineHeight: 36, textShadow: "0 1px 3px #000" }}>
                {isPro() ? s().thanks : s().headline}
              </Text>
              <Rule width={420} />
              <Text style={{ fontFamily: BODY, fontSize: 14, color: C.text, lineHeight: 22 }}>{isPro() ? s().thanksText : s().promise}</Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Icon name="globe" size="sm" tone="primary" />
                <Text style={{ flex: 1, fontFamily: BODY, fontSize: 12, color: C.muted, lineHeight: 18 }}>{s().realms}</Text>
              </View>
            </View>
            <If when={isPro()}>
              <Heading>{s().included}</Heading>
            </If>
            <Each of={s().groups}>{(g) => <Group group={g()} />}</Each>
            <If when={!isPro()}>
              <Comparison rows={s().compare} />
            </If>
          </View>
          {/* the offer (or, with Pro, none), then the account and the package */}
          <View style={{ width: 360, gap: 16 }}>
            <If when={!isPro()}>
              <Offer />
            </If>
            <View style={{ ...PANEL, gap: 12 }}>
              <Heading>{s().account}</Heading>
              <Rule width={320} dim />
              {/* the account: signed in (and whether it has Pro), or its email and password to sign in or register */}
              <If
                when={account()}
                else={
                  <View style={{ gap: 10 }}>
                    <Field label={s().email} placeholder="name@example.com" value={email} onChange={email.set} onSubmit={() => void enter()} />
                    <Field label={s().password} value={password} onChange={password.set} onSubmit={() => void enter()} secret={s().show} />
                    <TextLink label={making() ? s().toLogin : s().toRegister} onPress={() => !busy() && making.set(!making())} />
                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 10 }}>
                      <If when={props.onClose}>{(close) => <Button dark label={s().cancel} onPress={() => close()()} />}</If>
                      <Button label={making() ? s().register : s().login} onPress={() => void enter()} />
                    </View>
                  </View>
                }
              >
                {(who) => (
                  <View style={{ gap: 10 }}>
                    <Text style={{ fontFamily: BODY, fontSize: 13, color: C.text }}>{s().signedInAs(who().email)}</Text>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      <Icon name={isPro() ? "crown" : "info"} size="sm" tone={isPro() ? "primary" : "muted"} />
                      <Text style={{ flex: 1, fontFamily: BODY, fontSize: 13, fontWeight: "700", color: isPro() ? C.goldHi : C.muted }}>{isPro() ? s().pro(until()) : s().notPro}</Text>
                    </View>
                    <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
                      {/* after paying on the web, the account says Pro once asked again */}
                      <If when={!isPro()}>
                        <SmallButton label={s().refresh} disabled={busy()} onPress={() => void act(() => me(true))} />
                      </If>
                      <SmallButton label={s().signOut} disabled={busy()} onPress={() => void act(signOut)} />
                    </View>
                  </View>
                )}
              </If>
              <Rule width={320} dim />
              {/* the package, for anyone: without a Pro account its pages show on the demo build. Running, the version
                  and its update check on one row; else its install */}
              <If
                when={IS_PRO}
                else={
                  <View style={{ flexDirection: "row", justifyContent: "flex-end" }}>
                    <Button dark label={s().install} onPress={() => void install()} />
                  </View>
                }
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  <Text style={{ flex: 1, fontFamily: BODY, fontSize: 12, color: C.muted }}>{running ? s().active(running.version, running.build) : ""}</Text>
                  <SmallButton label={s().update} accent disabled={busy()} onPress={() => void install()} />
                </View>
              </If>
              <If when={status()}>
                {(st) => <Text style={{ fontFamily: BODY, fontSize: 12, color: st().error ? C.unique : C.muted, lineHeight: 18 }}>{st().text}</Text>}
              </If>
            </View>
          </View>
        </View>
      </Scroll>
    </View>
  );
}
