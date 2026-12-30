// Sharing the build, from the editor's header (its tools' group): a dialog with the build code to copy, and POB's
// Share (an upload to a site of POB's list, which publishes the build there).
import { Clipboard, resource, signal, View } from "nsh";
import { nsmetry } from "../analytics";
import { Button, confirm, Icon, Modal, Select, Text, toast } from "../ui";
import { t, tr } from "./i18n";
import { share, shareSites } from "./pages/overview/data";
import { build, exportCode, service } from "./session";
import { ON_WEB, webLink } from "../on-web";

const fill = (text: string, ...args: (string | number)[]) => args.reduce<string>((s, a, i) => s.replace(`{${i}}`, String(a)), text);

/** The dialog (the header opens it). */
export function ShareDialog(props: { onClose: () => void }) {
  const sites = resource(
    () => build.open(),
    () => shareSites(),
  );
  const chosen = signal<string | null>(null);
  const site = () => chosen() ?? sites()?.last ?? sites()?.sites.find((s) => s.id === "POBBin")?.id ?? sites()?.sites[0]?.id ?? null;
  const label = () => sites()?.sites.find((s) => s.id === site())?.label ?? "";
  const copied = signal(false);
  const uploading = signal(false);
  const link = signal("");

  const copy = async () => {
    await Clipboard.writeText(await exportCode());
    nsmetry.track("build_code_copy", { game: service.game() ?? "" });
    copied.set(true);
    setTimeout(() => copied.set(false), 1500);
  };
  const copyLink = async () => {
    await Clipboard.writeText(webLink(service.game() ?? "poe1", await exportCode()));
    toast(t("ovShared"));
  };
  const upload = async () => {
    const id = site();
    if (!id || uploading()) return;
    const ok = await confirm({ title: t("ovShareConfirmTitle"), description: fill(t("ovShareConfirm"), label()), action: t("ovShareAction") });
    if (!ok) return;
    uploading.set(true);
    try {
      const r = await share(id);
      if (r.state === "done" && r.link) {
        link.set(r.link);
        await Clipboard.writeText(r.link);
        toast(t("ovShared"));
      } else {
        toast(`${t("ovShareFailed")}: ${r.error ?? ""}`, "error");
      }
    } catch (e) {
      toast(`${t("ovShareFailed")}: ${String((e as Error).message ?? e)}`, "error");
    } finally {
      uploading.set(false);
    }
  };

  return (
    <Modal
      open
      onOpenChange={(o) => !o && props.onClose()}
      title={t("ovShare")}
      class="w-[560px]"
      footer={
        <View class="flex-row justify-end">
          <Button label={tr("Close")} variant="primary" onPress={props.onClose} />
        </View>
      }
    >
      <View class="gap-4">
        {/* the build code, for Path of Building or another POBT */}
        <View class="gap-1.5">
          <Text variant="label" tone="muted">
            {t("copyCode")}
          </Text>
          <View class="flex-row gap-2">
            <Button label={copied() ? t("copied") : t("copyCode")} icon="copy" onPress={() => void copy()} />
            <If when={ON_WEB}>
              <Button label={t("copyWebLink")} icon="link" onPress={() => void copyLink()} />
            </If>
          </View>
          <If when={ON_WEB}>
            <Text variant="caption" tone="muted">
              {t("webLinkHint")}
            </Text>
          </If>
        </View>
        {/* POB's Share: published on a site */}
        <View class="gap-1.5">
          <Text variant="label" tone="muted">
            {t("ovShareButton")}
          </Text>
          <View class="flex-row items-center gap-2">
            <Select
              label={t("ovShareSite")}
              options={(sites()?.sites ?? []).map((s) => ({ value: s.id, title: s.label }))}
              value={site()}
              onChange={(v) => chosen.set(v)}
              class="w-40"
            />
            <Button
              label={uploading() ? t("ovSharing") : t("ovShareButton")}
              icon="upload"
              busy={uploading()}
              disabled={!site()}
              onPress={() => void upload()}
            />
          </View>
          <Text variant="caption" tone="muted">
            {t("ovShareHint")}
          </Text>
          <If when={link()}>
            <View class="flex-row items-center gap-2 rounded-sm border border-border bg-muted/40 px-2 py-1.5">
              <Icon name="link" size="sm" tone="primary" />
              <View selectable class="flex-1">
                <Text variant="mono" class="truncate">
                  {link()}
                </Text>
              </View>
              <Button
                label={t("ovCopyLink")}
                icon="copy"
                size="sm"
                onPress={async () => {
                  await Clipboard.writeText(link());
                  toast(t("ovShared"));
                }}
              />
            </View>
          </If>
        </View>
      </View>
    </Modal>
  );
}
