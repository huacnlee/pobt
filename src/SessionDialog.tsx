// The POESESSID of Tencent's site, set in a dialog wherever its want shows (a Tencent price or market search that waits
// for one), never by leading to the Characters page. It is checked against the site before it is kept, in the accounts
// the Characters page keeps too (`Pob.keepTencentSession`, account.rs), and what waits for it is told
// (`accountsWereChanged`: Pro's prices ask Tencent again). The Characters page keeps its own field, for its imports.
import { effect, signal, Text, View } from "nsh";
import { later } from "./ui/later";
import { Pob } from "pobt/native";
import { accountStrings, errorText, TENCENT_SITE } from "./accounts";
import { language } from "./editor/i18n";
import { accountsWereChanged } from "./pro/registry";
import { Button, Field, Icon, Input, Modal, toast } from "./ui";

type Strings = {
  title: string;
  body: string;
  steps: string[];
  missing: string;
  expired: string;
  kept: string;
  save: string;
  cancel: string;
  saved: string;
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
    kept: "Set",
    save: "Check and save",
    cancel: "Cancel",
    saved: "POESESSID saved",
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
    kept: "已设置",
    save: "验证并保存",
    cancel: "取消",
    saved: "POESESSID 已保存",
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
    kept: "已設定",
    save: "驗證並儲存",
    cancel: "取消",
    saved: "POESESSID 已儲存",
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
    kept: "설정됨",
    save: "확인하고 저장",
    cancel: "취소",
    saved: "POESESSID를 저장했습니다",
  },
};

const strings = () => STRINGS[language() ?? "en"] ?? STRINGS.en!;

/** Keeps a POESESSID once Tencent's site takes it: "" when kept, else account.rs's error code. */
export type SessionKeeper = (sessid: string) => Promise<string>;

const native: SessionKeeper = (sessid) => Pob.keepTencentSession(sessid);
const shown = signal<{ expired: boolean } | null>(null);
let keeper: SessionKeeper = native;

/** Opens the dialog; `expired`: a POESESSID is kept, but Tencent's site refused it. */
export function openSessionDialog(options: { expired?: boolean } = {}) {
  shown.set({ expired: !!options.expired });
}

/** What checks and keeps a POESESSID (a test's own, in place of Tencent's site); null for the site. */
export function setSessionKeeper(keep: SessionKeeper | null) {
  keeper = keep ?? native;
}

/** The POESESSID kept of Tencent's site (the Characters page's accounts keep it), "" when none is. */
function keptSession(): string {
  try {
    const accounts = JSON.parse(Pob.accounts() || "[]") as { realm: string; sessid: string }[];
    return accounts.find((a) => a.realm === "tencent")?.sessid ?? "";
  } catch {
    return "";
  }
}

/** The dialog, mounted once in the app; `openSessionDialog` shows it, with the POESESSID kept in its field. */
export function SessionDialogHost() {
  const value = signal("");
  effect(() => {
    if (shown()) later(() => value.set(keptSession()));
  });
  const error = signal("");
  const busy = signal(false);
  const close = () => {
    shown.set(null);
    value.set("");
    error.set("");
  };
  const state = () => (shown()?.expired ? strings().expired : Pob.priceSession("tencent") ? strings().kept : strings().missing);
  const save = async () => {
    const sessid = value().trim();
    if (!sessid || busy()) return;
    busy.set(true);
    error.set("");
    const failed = await keeper(sessid).catch((e) => `network: ${String((e as Error).message ?? e)}`);
    busy.set(false);
    if (failed) return error.set(errorText(accountStrings(language()), "tencent", failed));
    close();
    accountsWereChanged();
    toast(strings().saved);
  };
  return (
    <Modal
      open={!!shown()}
      onOpenChange={(open) => open || close()}
      title={strings().title}
      description={strings().body}
      footer={
        <>
          <Button variant="ghost" icon="external-link" label={accountStrings(language()).signIn} onPress={() => Pob.openUrl(TENCENT_SITE)} />
          <View class="flex-1" />
          <Button variant="ghost" label={strings().cancel} onPress={close} />
          <Button variant="primary" label={strings().save} disabled={!value().trim()} busy={busy()} onPress={() => void save()} />
        </>
      }
    >
      <View class="flex-row items-center gap-1.5">
        <Icon name={shown()?.expired ? "triangle-alert" : "lock"} size="sm" tone={shown()?.expired ? "warning" : "muted"} />
        <Text class={`text-xs ${shown()?.expired ? "text-warning" : "text-muted-foreground"}`}>{state()}</Text>
      </View>
      <View class="gap-1">
        <Each of={strings().steps.map((step, i) => `${i + 1}. ${step}`)}>{(step) => <Text class="text-sm text-foreground">{step()}</Text>}</Each>
      </View>
      <Field label="POESESSID" error={error() || undefined} hint={accountStrings(language()).guide.warn}>
        <Input value={value()} onChange={value.set} onSubmit={() => void save()} placeholder="POESESSID" accessibilityLabel="POESESSID" testID="poesessid" />
      </Field>
    </Modal>
  );
}
