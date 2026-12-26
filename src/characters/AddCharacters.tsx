// Adds an account's characters to the list: its realm, then what that realm's site needs, and no more: the official
// site an account name (Path of Exile) or leave given in the browser (Path of Exile 2), Tencent's its sign-in (Path of
// Exile) or a WeGame share link (Path of Exile 2), which is taken from the clipboard when it is there.
import { Clipboard, effect, signal, Text, untracked, View } from "nsh";
import { Pob } from "pobt/native";
import { type Account, accountStrings, POE2_REALMS, type Realm, REALMS } from "../accounts";
import { language } from "../editor/i18n";
import type { Game } from "../editor/session";
import { isWeGameShare } from "../editor/wegame-share";
import { onAccountsChanged } from "../pro/registry";
import { openSessionDialog } from "../SessionDialog";
import { Button, Field, Icon, Input, later, Modal, Segmented } from "../ui";
import { accountsOf, addShared, reading, refreshAccount } from "./store";
import { ch } from "./strings";

/** Counts the changes of the accounts kept: whether Tencent is signed in to is read again. */
const seen = signal(0);
onAccountsChanged(() => seen.update((n) => n + 1));

export function AddCharacters(props: { open: boolean; game: Game; onClose: () => void }) {
  const a = () => accountStrings(language());
  const realms = () => (props.game === "poe2" ? POE2_REALMS : REALMS);
  const chosen = signal<Realm | null>(null);
  const realm = (): Realm => (chosen() && realms().includes(chosen()!) ? chosen()! : (accountsOf(props.game)[0]?.realm ?? (language() === "zh-rCN" ? (props.game === "poe2" ? "wegame" : "tencent") : realms()[0]!)));
  const name = signal("");
  const sessid = signal("");
  const share = signal("");
  const error = signal("");
  const found = signal(false);
  const busy = () => !!reading();
  const signedIn = () => seen() >= 0 && Pob.priceSession("tencent");
  // each opening starts anew, with the share link on the clipboard
  effect(() => {
    if (!props.open) return;
    const poe2 = props.game === "poe2";
    later(() => {
      for (const field of [name, sessid, share, error]) field.set("");
      found.set(false);
      chosen.set(null);
      if (!poe2) return;
      void Clipboard.readText()
        .then((text) => {
          if (!text || !isWeGameShare(text) || untracked(accountsOf.bind(null, "poe2")).some((x) => x.realm === "wegame" && text.includes(x.sessid))) return;
          chosen.set("wegame");
          share.set(text.trim());
          found.set(true);
        })
        .catch(() => {});
    });
  });
  const run = async (work: () => Promise<unknown>) => {
    if (busy()) return;
    error.set("");
    try {
      await work();
      props.onClose();
    } catch (e) {
      error.set(String((e as Error).message ?? e));
    }
  };
  /** The account kept first of a realm, for what its site needs that is kept already. */
  const kept = (r: Realm): Account => accountsOf(props.game).find((x) => x.realm === r) ?? { realm: r, name: "", sessid: "" };
  const get = () => {
    const r = realm();
    if (r === "wegame") return void run(() => addShared(share()));
    if (r === "poe2" || r === "tencent") return void run(() => refreshAccount(kept(r)));
    void run(() => refreshAccount({ realm: r, name: name().trim(), sessid: sessid().trim() }));
  };
  const ready = () => (realm() === "wegame" ? isWeGameShare(share()) : realm() === "tencent" ? signedIn() : realm() === "poe2" || !!name().trim());
  return (
    <Modal
      open={props.open}
      onOpenChange={(o) => o || props.onClose()}
      title={ch("addTitle")}
      class="w-[520px]"
      footer={
        <View class="flex-row items-center gap-2">
          <Text class="min-w-0 flex-1 truncate text-xs text-muted-foreground">{reading()?.step ?? ""}</Text>
          <Button label={ch("cancel")} variant="ghost" onPress={props.onClose} />
          <Button label={realm() === "wegame" ? ch("shareAdd") : realm() === "poe2" ? a().poe2.signIn : ch("get")} variant="primary" busy={busy()} disabled={!ready()} onPress={get} testID="characters-get" />
        </View>
      }
    >
      <View class="gap-4">
        <Segmented<Realm> label={ch("realm")} value={realm()} onChange={(r) => (chosen.set(r), error.set(""))} items={realms().map((r) => ({ value: r, label: a().realms[r], testID: `characters-realm-${r}` }))} />
        <If when={realm() === "wegame"}>
          <Field label={ch("share")} hint={ch("shareHint")}>
            <View class="flex-row items-center gap-2">
              <Input value={share()} onChange={(v) => (share.set(v), found.set(false))} onSubmit={get} placeholder="https://www.wegame.com.cn/helper/poe2/#/share/…" accessibilityLabel={ch("share")} class="min-w-0 flex-1" testID="characters-share" />
              <Button label={ch("paste")} onPress={async () => share.set((await Clipboard.readText()).trim())} />
            </View>
          </Field>
          <If when={found()}>
            <View class="flex-row items-center gap-1.5">
              <Icon name="circle-check" size="sm" tone="primary" />
              <Text class="text-xs text-primary">{ch("shareFound")}</Text>
            </View>
          </If>
        </If>
        <If when={realm() === "poe2"}>
          <Text class="text-sm text-muted-foreground">{ch("officialPoe2")}</Text>
        </If>
        <If when={realm() === "tencent"}>
          <View class="flex-row items-center gap-3">
            <Text class="min-w-0 flex-1 text-sm text-muted-foreground">{ch("tencentPoe1")}</Text>
            <If when={signedIn()} else={<Button label={ch("signIn")} variant="outline" onPress={() => openSessionDialog()} testID="characters-sign-in" />}>
              <View class="flex-row items-center gap-1.5">
                <Icon name="circle-check" size="sm" tone="primary" />
                <Text class="text-sm text-primary">{ch("signedIn")}</Text>
              </View>
            </If>
          </View>
        </If>
        <If when={["pc", "xbox", "sony"].includes(realm())}>
          <Field label={a().accountName}>
            <Input value={name()} onChange={name.set} onSubmit={get} placeholder={a().accountHint} accessibilityLabel={a().accountName} testID="characters-account" />
          </Field>
          <Field label={a().sessid} hint={a().sessidHint(realm())}>
            <Input value={sessid()} onChange={sessid.set} onSubmit={get} masked accessibilityLabel={a().sessid} />
          </Field>
        </If>
        <If when={error()}>
          <Text role="alert" class="text-sm text-destructive">{error()}</Text>
        </If>
      </View>
    </Modal>
  );
}
