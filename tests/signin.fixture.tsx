// The sign-in dialog alone, for signin.test.tsx, with a button for each way it opens and what it led to.
import { mount, signal, Text, View } from "nsh";
import { openSessionDialog, openSignIn, SessionDialogHost } from "../src/SessionDialog";
import { Button } from "../src/ui";

const led = signal("nowhere");

mount(() => (
  <View class="flex-1 bg-background">
    <Button label="Choose" onPress={() => openSignIn({ official: () => led.set("official"), tencent: () => led.set("tencent") })} />
    <Button label="Expired" onPress={() => openSessionDialog({ expired: true })} />
    <Text>{`led ${led()}`}</Text>
    <SessionDialogHost />
  </View>
));
