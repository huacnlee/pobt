// A skill's or an item's name wherever a page says it: resting on it opens a card with its picture, what is known of it
// and one press that copies the name (to search the trade site or the game's own stash with). The pointer may go onto the
// card. The card is only its frame: the page gives the picture and the words.
import { Clipboard, type JSX, Text, View } from "nsh";
import { HoverCard } from "nsh/base";
import { t } from "nsh/i18n";
import { Button } from "./button";
import { POPUP, POPUP_END, POPUP_START } from "./motion";
import { toast } from "./toast";

export function NameCard(props: {
  /** The name shown and copied, in the player's language. */
  name: string;
  /** Its picture, about 40 points across. */
  picture?: () => JSX.Element;
  /** What is known of it, under the name. */
  note?: () => JSX.Element;
  class?: string;
  children?: JSX.Element;
}) {
  const copy = async () => {
    await Clipboard.writeText(props.name);
    toast(t("common.nameCopied", { name: props.name }));
  };
  return (
    <HoverCard
      openDelay={150}
      closeDelay={200}
      placement="bottom"
      align="start"
      offset={6}
      margin={8}
      popupClass={`max-w-96 rounded-(--radius) border border-border bg-popover p-3 shadow-lg ${POPUP}`}
      popupStartingClass={POPUP_START}
      popupEndingClass={POPUP_END}
      trigger={<View class={props.class}>{props.children}</View>}
    >
      <View class="gap-2" testID="name-card">
        <View class="flex-row items-center gap-3">
          {props.picture?.()}
          <Text class="shrink text-base font-semibold text-popover-foreground">{props.name}</Text>
          <Button label={t("common.copyName")} icon="copy" size="sm" testID="copy-name" onPress={() => void copy()} />
        </View>
        {props.note?.()}
      </View>
    </HoverCard>
  );
}
