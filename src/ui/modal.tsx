// A dialog over the window, in three parts ruled apart: its title with the way out, its content (a line of what it is
// for first), and its actions, if it has any but to close (the title's x does that). The dialog and its backdrop fade in; Escape and a press outside close it.
import { type JSX, Scroll, Text, View } from "nsh";
import { AlertDialog, Dialog } from "nsh/base";
import { t } from "nsh/i18n";
import { IconButton } from "./button";

export function Modal(props: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children?: JSX.Element;
  footer?: JSX.Element;
  /** Its width (default 480pt). */
  class?: string;
}) {
  return (
    <Dialog
      open={props.open}
      animation="fade"
      accessibilityLabel={props.title}
      onOpenChange={(e) => props.onOpenChange(e.open)}
      backdropClass="bg-overlay"
      class={`m-auto max-h-[85%] max-w-[90%] overflow-hidden rounded-md border border-input bg-background shadow-2xl ${props.class ?? "w-[480px]"}`}
    >
      {/* its content is made as it opens, so it starts fresh each time */}
      <If when={props.open}>
        <View class="h-10 shrink-0 flex-row items-center gap-2 border-b border-border pr-2 pl-4">
          <Text role="header" class="min-w-0 flex-1 truncate text-sm font-semibold text-foreground">
            {props.title}
          </Text>
          <IconButton icon="x" label={t("common.close")} onPress={() => props.onOpenChange(false)} />
        </View>
        {/* its body is a page's: its text is selected and copied as a page's */}
        <View selectable class="min-h-0 shrink gap-3 p-4">
          <If when={props.description}>
            <Text class="text-xs leading-relaxed text-muted-foreground">{props.description}</Text>
          </If>
          {props.children}
        </View>
        <If when={props.footer}>
          <View class="shrink-0 flex-row items-center justify-end gap-2 border-t border-border px-4 py-2.5">{props.footer}</View>
        </If>
      </If>
    </Dialog>
  );
}

/** A list that ends a dialog's body: from edge to edge, ruled from what is above it and cut by the dialog's own edge (or
 * its actions' rule), its scrollbar on the border. `class`: its height. */
export function ModalScroll(props: { class?: string; contentClass?: string; children?: JSX.Element }) {
  return (
    <Scroll class={`-mx-4 -mb-4 shrink border-t border-border ${props.class ?? "max-h-[420px]"}`} contentClass={`px-4 ${props.contentClass ?? "py-2"}`} scrollbar>
      {props.children}
    </Scroll>
  );
}

/** Asks before something that cannot be undone; resolves with whether to go on. */
export async function confirm(options: { title: string; description?: string; action: string; destructive?: boolean }): Promise<boolean> {
  const result = await AlertDialog.show({
    title: options.title,
    description: options.description,
    actions: [
      { id: "cancel", label: t("common.cancel"), role: "cancel" },
      { id: "ok", label: options.action, role: options.destructive ? "destructive" : "default" },
    ],
  });
  return result.action === "ok";
}
