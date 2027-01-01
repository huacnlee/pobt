// The home's ground with and without a client to read the game's paintings from.
import { expect, open, test } from "nsh/test";

const shown = (gameArt: (wanted: string) => string) =>
  open("./scene.fixture.tsx", { width: 1200, height: 600, platform: "macos", modules: { "pobt/native": { "Pob.gameArt": gameArt } } });

test("with no client here, the home shows the painting POBT comes with", async () => {
  const app = await shown(() => "{}");
  await app.waitFor("text:no client", { timeout: 20000 });
  await app.waitFor("id:home-painting-own", { timeout: 20000 });
});

test("with a client, the home shows the client's", async () => {
  const file = new URL("../../../assets/ui/icon-64.png", import.meta.url).href;
  const app = await shown((wanted) => JSON.stringify(Object.fromEntries((JSON.parse(wanted) as string[]).map((name) => [name, file]))));
  await app.waitFor("id:home-painting", { timeout: 20000 });
  expect(app.shows("id:home-painting-own")).toBe(false);
});
