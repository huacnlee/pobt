// The POESESSID dialog with a keeper of its own in place of Tencent's site (it takes "good-sessid" alone), for
// session.test.tsx: the dialog opened as for an expired POESESSID, and whether those waiting for one were told.
import { mount, signal, Text, View } from "nsh";
import { onAccountsChanged } from "../src/pro/registry";
import { openSessionDialog, SessionDialogHost, setSessionKeeper } from "../src/SessionDialog";
import { Button, Toaster } from "../src/ui";

const told = signal(0);
onAccountsChanged(() => told.update((n) => n + 1));
setSessionKeeper(async (sessid) => (sessid === "good-sessid" ? "" : "login"));

mount(() => (
  <View class="flex-1 gap-2 p-4">
    <Button label="Set POESESSID" onPress={() => openSessionDialog({ expired: true })} />
    <Text>{`told ${told()}`}</Text>
    <SessionDialogHost />
    <Toaster />
  </View>
));
