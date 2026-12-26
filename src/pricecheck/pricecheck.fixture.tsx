// The price check's page alone, for pricecheck.test.tsx, with a field and a button that check its text as if it had
// been copied in the game (its lines joined by "|", a field's text being one line).
import { mount, platform, signal, Text, View } from "nsh";
import { createNavStack, NavStack } from "nsh/base";
import { build, type Game, service } from "../editor/session";
import { Button, Input } from "../ui";
import { PriceCheckPage, PriceWindow } from "./PriceCheck";
import { check } from "./store";

const text = signal("");
const said = signal("idle");
const stack = createNavStack<{ page: "pricecheck" }>([{ page: "pricecheck" }]);
const lines = (s: string) => s.split("|").join("\n");

mount(() => (
  <View class="flex-1 bg-background">
    <If when={platform.os === "windows"}><PriceWindow /></If>
    <View class="flex-row gap-2 p-2">
      <Input value={text()} onChange={(v: string) => text.set(v)} accessibilityLabel="Copied" />
      <Button
        label="Run check"
        onPress={() => {
          said.set("checking");
          check(lines(text())).then(
            (r) => said.set(r ? "checked" : "not an item"),
            (e) => said.set(`failed: ${e}`),
          );
        }}
      />
      <Each of={["poe1", "poe2"] as Game[]} key={(g) => g}>
        {(g) => (
          <Button
            label={`Build of ${g()}`}
            onPress={() => {
              service.game.set(g());
              service.state.set("ready");
              build.open.set(true);
            }}
          />
        )}
      </Each>
      <Text>{said()}</Text>
    </View>
    <NavStack state={stack} class="flex-1">
      {() => <PriceCheckPage />}
    </NavStack>
  </View>
));
