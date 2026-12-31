// A map's zoom controls (the passive tree's, the atlas's): one upright group of buttons in the map's bottom right corner, zoom in,
// zoom out and fit, a rule between two; each says what it does
// in a hint to its left (the map's side), as it reads by its label to a screen reader.
import { View } from "nsh";
import { Button as BaseButton } from "nsh/base";
import { Hint } from "./button";
import { Icon, type IconName } from "./icon";
import { PRESS, WASH } from "./motion";
import { Text } from "./text";

function ZoomButton(props: { icon: IconName; label: string; first?: boolean; onPress: () => void }) {
  return (
    <BaseButton
      onPress={props.onPress}
      accessibilityLabel={props.label}
      tooltip={
        <Hint placement="left">
          <Text class="text-xs text-popover-foreground">{props.label}</Text>
        </Hint>
      }
      class={`size-[26px] items-center justify-center hover:bg-accent/70 active:bg-accent focus-visible:bg-accent ${WASH} ${PRESS}`}
      classList={{ "border-t border-border": !props.first }}
    >
      <Icon name={props.icon} size="sm" tone="foreground" />
    </BaseButton>
  );
}

/** Zoom in, zoom out and fit, with their labels (their hints and what a screen reader says). */
export function ZoomControls(props: { labels: { zoomIn: string; zoomOut: string; fit: string }; onZoom: (to: "in" | "out") => void; onFit: () => void }) {
  return (
    <View class="absolute right-2 bottom-2 overflow-hidden rounded border border-input bg-secondary">
      <ZoomButton first icon="plus" label={props.labels.zoomIn} onPress={() => props.onZoom("in")} />
      <ZoomButton icon="minus" label={props.labels.zoomOut} onPress={() => props.onZoom("out")} />
      <ZoomButton icon="maximize" label={props.labels.fit} onPress={props.onFit} />
    </View>
  );
}
