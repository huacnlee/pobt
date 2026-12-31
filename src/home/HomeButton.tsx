// The home's buttons, on its painting: the one thing to do in ember red, seen before anything else and glowing under the
// pointer; the others clear glass, the painting showing through.
import { signal, Text, View } from "nsh";
import { Icon } from "nsh-icon";
import { BODY, textIn } from "../ui/launcher";

export function HomeButton(props: { label: string; primary?: boolean; icon?: string; onPress: () => void; testID?: string }) {
  const lit = signal(false);
  const look = () =>
    props.primary
      ? {
          minWidth: 168,
          borderColor: lit() ? "#ffc09a" : "#ff8a5c",
          backgroundImage: lit() ? "linear-gradient(180deg, #f0552f, #c5301a)" : "linear-gradient(180deg, #dc4526, #a92413)",
          boxShadow: lit() ? "0 0 26px rgba(240,85,47,0.55), inset 0 1px 0 rgba(255,214,186,0.45)" : "0 4px 16px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,214,186,0.3)",
        }
      : {
          minWidth: 112,
          borderColor: lit() ? "rgba(255,255,255,0.8)" : "rgba(255,255,255,0.45)",
          backgroundColor: lit() ? "rgba(255,255,255,0.16)" : "rgba(14,14,15,0.45)",
          backdropFilter: "blur(8px)",
        };
  return (
    <View
      role="button"
      accessibilityLabel={props.label}
      testID={props.testID}
      onPress={() => props.onPress()}
      onMouseEnter={() => lit.set(true)}
      onMouseLeave={() => lit.set(false)}
      class="cursor-pointer select-none flex-row items-center justify-center gap-2 rounded-md px-6 active:brightness-90"
      style={{ height: 46, borderWidth: 2, transitionProperty: "box-shadow, border-color, background-color", transitionDuration: 160, ...look() }}
    >
      <If when={props.icon}>{(i) => <Icon icon={i()} size={16} class={textIn("#ffffff")} />}</If>
      <Text style={{ fontFamily: BODY, fontSize: 15, fontWeight: props.primary ? "700" : "500", color: "#ffffff", textShadow: "0 1px 2px rgba(0,0,0,0.5)" }}>{props.label}</Text>
    </View>
  );
}
