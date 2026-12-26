import { mount, signal, View } from "nsh";
import { Button } from "./button";
import { motionTime } from "./launcher";
import { Text } from "./text";

const pressed = signal(0);

mount(() => (
  <View>
    <Button label="Press" onPress={() => pressed.set(pressed() + 1)} />
    <Text>{`pressed ${pressed()}`}</Text>
    <View class="size-2" style={{ transform: [{ translateX: motionTime }] }} />
  </View>
));
