// An item in a list of the Items page (the stash, the databases, a slot's choices): its picture whole on a dark
// setting, its name in its rarity's colour, its base; pointed at, its card, with the item it would replace beside it;
// dragged, its picture follows the pointer to a slot.
import { type JSX, Keyboard, Text as RawText, View } from "nsh";
import { Button } from "nsh/base";
import { Text, WASH } from "../../../ui";
import { GameArt } from "../../art";
import { tr } from "../../i18n";
import { type ItemInfo, itemTitle, rarityOf } from "./data";
import { DragArt } from "./Equipment";
import { ItemHover } from "./ItemHover";
import { artOfItem, RARITY_TEXT } from "./ItemTip";
import { Chosen, Lozenge, RECESS, twice } from "./ornament";
import type { Dragged } from "./moves";

export function ItemRow(props: {
  item: ItemInfo;
  /** One of POB's databases, not the build's. */
  db?: boolean;
  /** The slot it is compared with, and what is in it. */
  slot?: string;
  against?: number;
  selected?: boolean;
  /** Equipped now: a lit diamond at its end. */
  worn?: boolean;
  note?: string;
  drag: Dragged;
  /** No card while something is dragged. */
  still?: boolean;
  onPress: () => void;
  onOpen?: () => void;
  onMenu?: (at: { x: number; y: number }) => void;
  end?: JSX.Element;
  testID?: string;
}) {
  const rarity = () => rarityOf(props.item.rarity);
  const choose = twice(() => props.onPress(), () => (props.onOpen ?? props.onPress)());
  const press = () => {
    Keyboard.dismiss(); // Mod+V then pastes an item, not text into the search
    choose();
  };
  return (
    <ItemHover id={props.still ? undefined : props.item.id} db={props.db} rarity={rarity()} slot={props.slot} against={props.against}>
      <View
        class="relative data-dragging:opacity-40"
        dragValue={props.drag}
        dragPreview={<DragArt item={props.item} />}
        onContextMenu={props.onMenu ? (e) => props.onMenu!(e.pagePosition) : undefined}
      >
        <Button
          selected={props.selected}
          onPress={press}
          accessibilityLabel={`${tr(props.item.name)}${props.note ? `, ${props.note}` : ""}`}
          testID={props.testID}
          class={`select-none flex-row items-center h-13 gap-3 rounded-sm pl-3 pr-2 ${WASH} hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring`}
        >
          <View class="size-11 shrink-0 items-center justify-center overflow-hidden rounded-sm bg-game-tip" style={{ boxShadow: RECESS }}>
            <GameArt {...artOfItem(props.item)} size={38} />
          </View>
          <View class="min-w-0 flex-1">
            <RawText class={`truncate text-sm ${RARITY_TEXT[rarity()]}`}>{itemTitle(props.item)}</RawText>
            <If when={[props.item.title && props.item.base ? tr(props.item.base) : "", props.note ?? ""].filter(Boolean).join(" · ")}>
              {(line) => (
                <Text variant="caption" tone="muted" class="truncate">
                  {line()}
                </Text>
              )}
            </If>
          </View>
          {props.end}
          <If when={props.worn}>
            <Lozenge lit size={8} class="mx-1" />
          </If>
        </Button>
        <If when={props.selected}>
          <Chosen />
        </If>
      </View>
    </ItemHover>
  );
}
