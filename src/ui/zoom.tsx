// A map's zoom controls (the passive tree's, the atlas's): one slim column over the map's top right corner, zoom in,
// zoom out and fit as icons on a translucent dark bar with the game's dark gold edge, ruled apart; each says what it does
// in a hint to its left (the map's side), as it reads by its label to a screen reader.
import { View } from "nsh";
import { Button as BaseButton } from "nsh/base";
import { Hint } from "./button";
import { Icon, type IconName } from "./icon";
import { PRESS, WASH } from "./motion";
import { Text } from "./text";

function ZoomButton(props: { icon: IconName; label: string; onPress: () => void; first?: boolean }) {
  return (
    <BaseButton
      onPress={props.onPress}
      accessibilityLabel={props.label}
      tooltip={
        <Hint placement="left">
          <Text class="text-xs text-popover-foreground">{props.label}</Text>
        </Hint>
      }
      class={`size-8 items-center justify-center hover:bg-accent/70 active:bg-accent focus-visible:ring-2 focus-visible:ring-ring ${WASH} ${PRESS}`}
      classList={{ "border-t border-game-tip-edge/70": !props.first }}
    >
      <Icon name={props.icon} size="sm" tone="foreground" />
    </BaseButton>
  );
}

/** Zoom in, zoom out and fit, with their labels (their hints and what a screen reader says). */
export function ZoomControls(props: { labels: { zoomIn: string; zoomOut: string; fit: string }; onZoom: (to: "in" | "out") => void; onFit: () => void }) {
  return (
    <View class="absolute top-2.5 right-2.5 overflow-hidden rounded-(--radius) border border-game-tip-edge bg-game-tip/85 shadow-lg">
      <ZoomButton first icon="plus" label={props.labels.zoomIn} onPress={() => props.onZoom("in")} />
      <ZoomButton icon="minus" label={props.labels.zoomOut} onPress={() => props.onZoom("out")} />
      <ZoomButton icon="maximize" label={props.labels.fit} onPress={props.onFit} />
    </View>
  );
}
