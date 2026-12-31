// A page of the market, headed as the build editor is (its Header): a 48pt bar with back, the title, its line beside it and the actions at the end; then its content, padded as the build
// editor's pages are.
import { type JSX, Scroll, signal, Text, View } from "nsh";
import { NavPage, ResizablePanel, ResizablePanelGroup } from "nsh/base";
import { t } from "../data/i18n";
import { Button, Icon, TooltipBubble } from "../../ui";
import type { Painting } from "../../ui/game/art";
import { Vignette } from "../../ui/game/Vignette";

/** The aside's width, as the user dragged it (for as long as POBT runs). */
const asideWidth = signal(560);

export function Page(props: {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  actions?: JSX.Element;
  children: JSX.Element;
  /** False for a page that scrolls itself (a List). */
  scroll?: boolean;
  /** The content fills the page and scrolls within itself, for as long as this is set (a page of several views). */
  fill?: boolean;
  /** False for a page with a slider (a drag in a selectable view selects its text): it marks its texts itself. */
  selectable?: boolean;
  footer?: JSX.Element;
  /** A panel at the page's right, beside its content and under its bar (an item's detail, by the list it was chosen
   * in); none by default. */
  aside?: JSX.Element;
  /** The painting at its head's end, behind all of it (`Vignette`); the market's by default. */
  art?: Painting;
  testID?: string;
}) {
  return (
    <NavPage testID={props.testID} header={<View />} class="flex-1 bg-background">
      {/* its text is selected and copied as a web page's */}
      <View selectable={props.selectable !== false} class="flex-1 bg-background">
        <Vignette name={props.art ?? "Act4Trade"} width="58%" height={176} dim={0.62} />
        <View class="h-12 flex-row items-center gap-3 px-4">
          <If when={props.onBack}>
            {(back) => (
              <>
                <Button label={t("common.back")} icon="chevron-left" variant="ghost" size="sm" onPress={back()} />
                <View class="h-6 w-px bg-border" />
              </>
            )}
          </If>
          <Text role="header" class="shrink truncate text-lg font-semibold text-foreground">
            {props.title}
          </Text>
          <Text class="flex-1 truncate text-sm text-muted-foreground">{props.subtitle ?? ""}</Text>
          <If when={props.actions}>
            <View class="flex-row items-center gap-2">{props.actions}</View>
          </If>
        </View>
        {/* the content, and the aside beside it, resized by its edge */}
        <View class="flex-1 flex-row">
          <ResizablePanelGroup
            class="flex-1"
            handleClass="w-px bg-border group-hover:w-[3px] group-hover:bg-primary/60 group-active:w-[3px] group-active:bg-primary"
            handleAccessibilityLabel={t("common.resize")}
            onResize={(e) => {
              const w = e.sizes[1];
              if (w) asideWidth.set(Math.round(w));
            }}
          >
            <ResizablePanel minSize={360}>
              <If when={props.scroll !== false} else={<View class="flex-1">{props.children}</View>}>
                <Scroll class="flex-1" contentClass={props.fill ? "h-full gap-4 px-4 pt-1 pb-4" : "gap-4 px-4 pt-1 pb-4"} scrollbar={!props.fill}>
                  {props.children}
                </Scroll>
              </If>
            </ResizablePanel>
            <ResizablePanel fixed size={asideWidth()} minSize={360} maxSize={900} visible={!!props.aside}>
              <View class="flex-1 bg-background">{props.aside}</View>
            </ResizablePanel>
          </ResizablePanelGroup>
        </View>
        {props.footer}
      </View>
    </NavPage>
  );
}

/** What every screen with prices says, in the window's status bar: a few words, the whole of it (where the prices
 * come from, that they are estimates, that POBT is not Grinding Gear Games') on hover. */
export function Disclaimer() {
  const text = () => `${t("common.disclaimer")} ${t("common.notAffiliated")}`;
  return (
    <View testID="disclaimer" class="shrink-0 flex-row items-center gap-1" tooltip={<TooltipBubble text={text()} />} accessibilityLabel={text()}>
      <Icon name="info" size="sm" tone="muted" />
      <Text class="text-xs text-muted-foreground">{t("common.disclaimerShort")}</Text>
    </View>
  );
}
