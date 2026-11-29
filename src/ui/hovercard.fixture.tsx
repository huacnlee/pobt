// A list of rows chosen on press, each with a card on hover (as the Skills page's socket groups): for ui.test.tsx.
import { mount, signal, View } from "nsh";
import { HoverCard } from "./hovercard";
import { Row } from "./row";
import { Text } from "./text";

const chosen = signal(0);

mount(() => (
  <View class="w-[200px] gap-0.5 p-2">
    {[1, 2, 3].map((i) => (
      <HoverCard content={() => <Text>{`Card ${i}`}</Text>}>
        <Row choose selected={chosen() === i} onPress={() => chosen.set(i)} testID={`row${i}`} class="h-8">
          <Text>{`Row ${i}`}</Text>
        </Row>
      </HoverCard>
    ))}
    <Text>{`chosen ${chosen()}`}</Text>
  </View>
));
