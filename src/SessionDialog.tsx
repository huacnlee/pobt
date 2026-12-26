// Signing in to a realm's site: the realm chosen first (`openSignIn`: the official one, signed in to in the browser by
// OAuth, or Tencent's), or Tencent's at once, wherever its want shows (`openSessionDialog`: a Tencent price or market
// search that waits for one), never by leading to the Characters page. Tencent's is signed in to in a window of POBT's
// (`Pob.tencentSignIn`, signin.rs), which keeps its site's POESESSID; or that is entered by hand, where there is no such
// window and for who prefers it. It is checked against the site before it is kept, in the accounts the Characters page
// keeps too (account.rs), and what waits for it is told (`accountsWereChanged`: Pro's prices ask Tencent again). The
// Characters page keeps its own field, for its imports.
import { effect, signal, Text, View } from "nsh";
import { later } from "./ui/later";
import { Pob } from "pobt/native";
import { accountStrings, errorText, PC_SITE, TENCENT_SITE } from "./accounts";
import { language } from "./editor/i18n";
import { accountsWereChanged } from "./pro/registry";
import { Button, Field, Icon, Input, Modal, toast } from "./ui";
import { WASH } from "./ui/motion";

type Strings = {
  title: string;
  body: string;
  steps: string[];
  missing: string;
  expired: string;
  save: string;
  cancel: string;
  saved: string;
  /** Signed in already: said on the realm, in the dialog (with the account's name once the site says it), and once done. */
  signedIn: string;
  signedInHint: string;
  again: string;
  done: string;
  /** Choosing the realm to sign in to. */
  choose: string;
  official: string;
  officialHint: string;
  tencent: string;
  tencentHint: string;
  /** Signing in in the window: what it does, the button, while it is open, and the window's title. */
  windowBody: string;
  signIn: string;
  waiting: string;
  windowTitle: string;
  unavailable: string;
  /** To the POESESSID entered by hand, and back to the window. */
  byHand: string;
  byWindow: string;
};

const STRINGS: Record<string, Strings> = {
  en: {
    title: "Tencent POESESSID",
    body: "Tencent's trade site answers only an account signed in to it: its POESESSID cookie lets POBT ask it for prices and searches as you.",
    steps: [
      "Sign in to poe.game.qq.com in your browser (the button below opens it).",
      "Press F12, choose Application (Storage in Firefox), then Cookies → https://poe.game.qq.com.",
      "Copy the Value of the row named POESESSID, and paste it here.",
    ],
    missing: "Not set yet",
    expired: "Expired: Tencent's site no longer takes the one kept",
    save: "Check and save",
    cancel: "Cancel",
    saved: "POESESSID saved",
    signedIn: "Signed in",
    signedInHint: "Nothing more to do: prices, the stash and sales use this account.",
    again: "Sign in again",
    done: "Done",
    choose: "Choose your Path of Exile realm",
    official: "Official (international)",
    officialHint: "Opens your browser. For Path of Exile 2's characters",
    tencent: "Tencent (China)",
    tencentHint: "Opens a window of POBT, by QQ or WeChat. For characters, prices and the market",
    windowBody: "Sign in by QQ or WeChat on Tencent's own page, in a window of POBT's: it closes by itself once you are in. POBT reads only that site's sign-in (its POESESSID cookie), keeps it on this computer and sends it to that site alone.",
    signIn: "Sign in",
    waiting: "Finish signing in, in the window that opened…",
    windowTitle: "Sign in to Tencent",
    unavailable: "The sign-in window needs Microsoft Edge WebView2, which could not start: enter the POESESSID by hand",
    byHand: "Enter by hand",
    byWindow: "Sign in with a window",
  },
  "zh-rCN": {
    title: "腾讯服 POESESSID",
    body: "腾讯服市集只回应已登录的账号：POESESSID 是官网的登录 Cookie，POBT 用它以你的身份查价格、搜市集。",
    steps: [
      "在浏览器里登录 poe.game.qq.com（下方按钮可打开官网）。",
      "按 F12，选「应用」（Firefox 为「存储」），再选 Cookie → https://poe.game.qq.com。",
      "复制名称为 POESESSID 的那一行的「值」，粘贴到这里。",
    ],
    missing: "尚未设置",
    expired: "已过期：腾讯服不再接受已保存的 POESESSID",
    save: "验证并保存",
    cancel: "取消",
    saved: "POESESSID 已保存",
    signedIn: "已登录",
    signedInHint: "无需再次登录，查价、仓库和交易记录都会使用这个账号。",
    again: "重新登录",
    done: "完成",
    choose: "选择你的《流放之路》游戏区服",
    official: "官方（国际服）",
    officialHint: "在浏览器中登录，用于获取流放之路 2 角色",
    tencent: "腾讯服（中国）",
    tencentHint: "在 POBT 的窗口中用 QQ 或微信登录，用于角色、价格和市集",
    windowBody: "在 POBT 打开的窗口里，用 QQ 或微信登录腾讯官网，登录成功后窗口会自动关闭。POBT 只读取该网站的登录凭证（名为 POESESSID 的 Cookie），只保存在这台电脑上，也只发送给该网站。",
    signIn: "登录",
    waiting: "请在打开的窗口中完成登录…",
    windowTitle: "登录腾讯服",
    unavailable: "登录窗口需要 Microsoft Edge WebView2，但未能启动：请手动填写 POESESSID",
    byHand: "手动填写",
    byWindow: "用窗口登录",
  },
  "zh-rTW": {
    title: "騰訊服 POESESSID",
    body: "騰訊服市集只回應已登入的帳號：POESESSID 是官網的登入 Cookie，POBT 用它以你的身分查價格、搜市集。",
    steps: [
      "在瀏覽器裡登入 poe.game.qq.com（下方按鈕可打開官網）。",
      "按 F12，選「應用程式」（Firefox 為「儲存空間」），再選 Cookie → https://poe.game.qq.com。",
      "複製名稱為 POESESSID 的那一行的「值」，貼到這裡。",
    ],
    missing: "尚未設定",
    expired: "已過期：騰訊服不再接受已儲存的 POESESSID",
    save: "驗證並儲存",
    cancel: "取消",
    saved: "POESESSID 已儲存",
    signedIn: "已登入",
    signedInHint: "無需再次登入，查價、倉庫和交易紀錄都會使用這個帳號。",
    again: "重新登入",
    done: "完成",
    choose: "選擇你的《流亡黯道》遊戲區服",
    official: "官方（國際服）",
    officialHint: "在瀏覽器中登入，用於取得流亡黯道 2 角色",
    tencent: "騰訊服（中國）",
    tencentHint: "在 POBT 的視窗中用 QQ 或微信登入，用於角色、價格和市集",
    windowBody: "在 POBT 打開的視窗裡，用 QQ 或微信登入騰訊官網，登入成功後視窗會自動關閉。POBT 只讀取該網站的登入憑證（名為 POESESSID 的 Cookie），只儲存在這台電腦上，也只傳送給該網站。",
    signIn: "登入",
    waiting: "請在打開的視窗中完成登入…",
    windowTitle: "登入騰訊服",
    unavailable: "登入視窗需要 Microsoft Edge WebView2，但未能啟動：請手動填寫 POESESSID",
    byHand: "手動填寫",
    byWindow: "用視窗登入",
  },
  "ko-KR": {
    title: "텐센트 서버 POESESSID",
    body: "텐센트 서버 거래소는 로그인한 계정에만 답합니다: POESESSID 쿠키로 POBT가 당신으로서 시세를 묻고 검색합니다.",
    steps: [
      "브라우저에서 poe.game.qq.com에 로그인하세요 (아래 버튼으로 열 수 있습니다).",
      "F12를 누르고 애플리케이션(Firefox는 저장소) → 쿠키 → https://poe.game.qq.com 을 고르세요.",
      "이름이 POESESSID인 줄의 값을 복사해 여기에 붙여넣으세요.",
    ],
    missing: "아직 설정되지 않음",
    expired: "만료됨: 텐센트 서버가 저장된 POESESSID를 더 이상 받지 않습니다",
    save: "확인하고 저장",
    cancel: "취소",
    saved: "POESESSID를 저장했습니다",
    signedIn: "로그인됨",
    signedInHint: "다시 로그인할 필요가 없습니다. 시세, 보관함, 판매 기록에 이 계정을 씁니다.",
    again: "다시 로그인",
    done: "완료",
    choose: "패스 오브 엑자일 서버를 선택하세요",
    official: "공식 (글로벌)",
    officialHint: "브라우저에서 로그인합니다. 패스 오브 엑자일 2 캐릭터용",
    tencent: "텐센트 (중국)",
    tencentHint: "POBT 창에서 QQ나 WeChat으로 로그인합니다. 캐릭터, 시세, 거래소용",
    windowBody: "POBT가 여는 창에서 QQ나 WeChat으로 텐센트 사이트에 로그인하세요. 로그인되면 창이 저절로 닫힙니다. POBT는 그 사이트의 로그인 정보(POESESSID 쿠키)만 읽어 이 컴퓨터에만 저장하고 그 사이트에만 보냅니다.",
    signIn: "로그인",
    waiting: "열린 창에서 로그인을 마치세요…",
    windowTitle: "텐센트 서버 로그인",
    unavailable: "로그인 창에 필요한 Microsoft Edge WebView2를 시작하지 못했습니다: POESESSID를 직접 입력하세요",
    byHand: "직접 입력",
    byWindow: "창에서 로그인",
  },
};

const strings = () => STRINGS[language() ?? "en"] ?? STRINGS.en!;

/** Keeps a POESESSID once Tencent's site takes it: "" when kept, else account.rs's error code. */
export type SessionKeeper = (sessid: string) => Promise<string>;

const native: SessionKeeper = (sessid) => Pob.keepTencentSession(sessid);
/** What the dialog shows: the realms to choose among (`realm`), or Tencent's sign-in. */
type Shown = { step: "realm" | "tencent"; expired: boolean; official?: () => void; done?: () => void };
const shown = signal<Shown | null>(null);
let keeper: SessionKeeper = native;

/** Opens the dialog at Tencent's sign-in; `expired`: a POESESSID is kept, but Tencent's site refused it. */
export function openSessionDialog(options: { expired?: boolean } = {}) {
  shown.set({ step: "tencent", expired: !!options.expired });
}

/** Opens the dialog at the choice of a realm: `official` signs in to the official site (in the browser), `tencent` is
 * called once Tencent's session is kept. */
export function openSignIn(on: { official: () => void; tencent: () => void }) {
  shown.set({ step: "realm", expired: false, official: on.official, done: on.tencent });
}

/** What checks and keeps a POESESSID (a test's own, in place of Tencent's site); null for the site. */
export function setSessionKeeper(keep: SessionKeeper | null) {
  keeper = keep ?? native;
}

/** The POESESSID kept of Tencent's site (the Characters page's accounts keep it), "" when none is. */
export function keptSession(): string {
  try {
    const accounts = JSON.parse(Pob.accounts() || "[]") as { realm: string; sessid: string }[];
    return accounts.find((a) => a.realm === "tencent")?.sessid ?? "";
  } catch {
    return "";
  }
}

/** A site's host, as a player knows it by. */
const host = (site: string) => site.replace(/^https:\/\/|\/$/g, "");

/** A realm to sign in to: its name, its site, and what signing in there does. */
function RealmRow(props: { title: string; site: string; hint: string; signedIn?: boolean; onPress: () => void; testID: string }) {
  return (
    <View
      role="button"
      accessibilityLabel={props.title}
      testID={props.testID}
      onPress={props.onPress}
      class={`flex-row items-center gap-3 rounded-(--radius) border border-border bg-secondary px-4 py-3 hover:border-gold ${WASH}`}
    >
      <Icon name="globe" tone="trim" />
      <View class="flex-1 gap-0.5">
        <View class="flex-row items-center gap-2">
          <Text class="text-base text-foreground">{props.title}</Text>
          <If when={props.signedIn}>
            <Icon name="circle-check" size="sm" tone="primary" />
            <Text class="text-xs text-primary">{strings().signedIn}</Text>
          </If>
        </View>
        <Text class="text-xs text-primary">{host(props.site)}</Text>
        <Text class="text-xs text-muted-foreground">{props.hint}</Text>
      </View>
      <Icon name="chevron-right" size="sm" tone="muted" />
    </View>
  );
}

/** The dialog, mounted once in the app; `openSignIn` and `openSessionDialog` show it. */
export function SessionDialogHost() {
  const value = signal("");
  const error = signal("");
  const busy = signal(false);
  // Waiting for the sign-in window, and which wait it is: one given up is not heard.
  const waiting = signal(false);
  let wait = 0;
  // The POESESSID entered by hand: chosen, or the only way here.
  const byHand = signal(false);
  const windowed = signal(false);
  /** How Tencent's sign-in stands, and the account's name once its site says it. */
  const status = signal<"none" | "in" | "expired">("none");
  const account = signal("");
  /** Asks Tencent's site whose session is kept: one it no longer takes is expired. */
  const check = async () => {
    const mine = shown();
    let told: { name?: string; error?: string } = {};
    try {
      told = JSON.parse((await Pob.tradeProfile("tencent")) || "{}");
    } catch {
      // not known: the one kept stands
    }
    if (shown() !== mine) return;
    account.set(told.name ?? "");
    if (told.error === "needs-login") status.set("expired");
  };
  effect(() => {
    if (!shown()) return;
    later(() => {
      value.set(keptSession());
      windowed.set(Pob.tencentSignInAvailable());
      byHand.set(!windowed());
      const kept = Pob.priceSession("tencent");
      status.set(shown()?.expired ? "expired" : kept ? "in" : "none");
      account.set("");
      if (kept && tencent() && !shown()?.expired) void check();
    });
  });
  const stopWaiting = () => {
    if (!waiting()) return;
    wait++;
    waiting.set(false);
    Pob.tencentSignInCancel();
  };
  const close = () => {
    stopWaiting();
    shown.set(null);
    value.set("");
    error.set("");
  };
  const tencent = () => shown()?.step === "tencent";
  const state = () => (status() === "expired" ? strings().expired : status() === "none" ? strings().missing : account() ? `${strings().signedIn} · ${account()}` : strings().signedIn);
  /** Signed in: the dialog has nothing to ask for. */
  const settled = () => status() === "in" && !waiting() && !byHand();
  const finish = () => {
    const done = shown()?.done;
    close();
    done?.();
  };
  const kept = () => {
    const done = shown()?.done;
    close();
    accountsWereChanged();
    toast(byHand() ? strings().saved : `${strings().tencent}: ${strings().signedIn}`);
    done?.();
  };
  const save = async () => {
    const sessid = value().trim();
    if (!sessid || busy()) return;
    busy.set(true);
    error.set("");
    const failed = await keeper(sessid).catch((e) => `network: ${String((e as Error).message ?? e)}`);
    busy.set(false);
    if (failed) return error.set(errorText(accountStrings(language()), "tencent", failed));
    kept();
  };
  const signIn = async () => {
    if (waiting()) return;
    const mine = ++wait;
    waiting.set(true);
    error.set("");
    const failed = await Pob.tencentSignIn(strings().windowTitle).catch(() => "unavailable");
    if (mine !== wait) {
      // Given up here, yet signed in before the window closed: the session is kept all the same.
      if (!failed) accountsWereChanged();
      return;
    }
    waiting.set(false);
    if (!failed) return kept();
    if (failed === "cancelled" || failed === "busy") return;
    if (failed === "unavailable") {
      byHand.set(true);
      return error.set(strings().unavailable);
    }
    error.set(errorText(accountStrings(language()), "tencent", failed));
  };
  const official = () => {
    const go = shown()?.official;
    close();
    go?.();
  };
  const toHand = (hand: boolean) => {
    stopWaiting();
    error.set("");
    byHand.set(hand);
  };
  return (
    <Modal
      open={!!shown()}
      onOpenChange={(open) => open || close()}
      title={!tencent() ? strings().choose : byHand() ? strings().title : strings().windowTitle}
      description={!tencent() ? undefined : settled() ? strings().signedInHint : byHand() ? strings().body : strings().windowBody}
      footer={
        <>
          <If when={tencent() && byHand()}>
            <Button variant="ghost" icon="external-link" label={accountStrings(language()).signIn} onPress={() => Pob.openUrl(TENCENT_SITE)} />
          </If>
          <If when={tencent() && windowed()}>
            <Button variant="ghost" label={byHand() ? strings().byWindow : strings().byHand} disabled={busy()} onPress={() => toHand(!byHand())} testID="session-way" />
          </If>
          <View class="flex-1" />
          <If when={!(tencent() && settled())}>
            <Button variant="ghost" label={strings().cancel} onPress={close} />
          </If>
          <If when={tencent()}>
            <If
              when={byHand()}
              else={
                <>
                  <Button variant={settled() ? "outline" : "primary"} label={settled() ? strings().again : strings().signIn} busy={waiting()} onPress={() => void signIn()} testID="session-sign-in" />
                  <If when={settled()}>
                    <Button variant="primary" label={strings().done} onPress={finish} testID="session-done" />
                  </If>
                </>
              }
            >
              <Button variant="primary" label={strings().save} disabled={!value().trim()} busy={busy()} onPress={() => void save()} />
            </If>
          </If>
        </>
      }
    >
      <If
        when={tencent()}
        else={
          <View class="gap-2">
            <RealmRow title={strings().official} site={PC_SITE} hint={strings().officialHint} onPress={official} testID="realm-official" />
            <RealmRow
              title={strings().tencent}
              site={TENCENT_SITE}
              hint={strings().tencentHint}
              signedIn={Pob.priceSession("tencent")}
              onPress={() => shown.set({ ...shown()!, step: "tencent" })}
              testID="realm-tencent"
            />
          </View>
        }
      >
        <View class="flex-row items-center gap-1.5">
          <Icon name={status() === "expired" ? "triangle-alert" : status() === "in" ? "circle-check" : "lock"} size="sm" tone={status() === "expired" ? "warning" : status() === "in" ? "primary" : "muted"} />
          <Text class={status() === "expired" ? "text-xs text-warning" : status() === "in" ? "text-sm text-primary" : "text-xs text-muted-foreground"}>{state()}</Text>
        </View>
        <If
          when={byHand()}
          else={
            <If when={waiting() || error()}>
              <Text class={`text-sm ${error() ? "text-destructive" : "text-foreground"}`}>{error() || strings().waiting}</Text>
            </If>
          }
        >
          <View class="gap-1">
            <Each of={strings().steps.map((step, i) => `${i + 1}. ${step}`)}>{(step) => <Text class="text-sm text-foreground">{step()}</Text>}</Each>
          </View>
          <Field label="POESESSID" error={error() || undefined} hint={accountStrings(language()).guide.warn}>
            <Input value={value()} onChange={value.set} onSubmit={() => void save()} placeholder="POESESSID" accessibilityLabel="POESESSID" testID="poesessid" />
          </Field>
        </If>
      </If>
    </Modal>
  );
}
