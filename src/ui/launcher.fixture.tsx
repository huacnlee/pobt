import { mount, signal, View } from "nsh";
import { Button } from "./button";
import { motionTime } from "./launcher";
import { Text } from "./text";

const pressed = signal(0);
const clock = signal(-1);

mount(() => (
  <View>
    <Button label="Press" onPress={() => pressed.set(pressed() + 1)} />
    <Text>{`pressed ${pressed()}`}</Text>
    <Button label="Read" onPress={() => void motionTime.getValue().then((v) => clock.set(v))} />
    <Text>{`clock ${clock()}`}</Text>
    <View class="size-2" style={{ transform: [{ translateX: motionTime }] }} />
  </View>
));
