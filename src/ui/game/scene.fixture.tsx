// The home's ground alone, for scene.test.tsx.
import { mount, Text, View } from "nsh";
import { LivingScene, noPaintings } from "./LivingScene";

mount(() => (
  <View class="flex-1">
    <LivingScene height={600} />
    <If when={noPaintings()}>
      <Text>no client</Text>
    </If>
  </View>
));
