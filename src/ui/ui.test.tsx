import { expect, open, test } from "nsh/test";

test("ui Text shows its children", async () => {
  const app = await open("./ui.fixture.tsx");
  await app.waitFor("text:Hello title");
  expect(app.texts()).toContain("Hello body");
});

test("ui Checkbox reports presses", async () => {
  const app = await open("./ui.fixture.tsx");
  await app.waitFor("text:Remember");
  await app.press("text:Remember");
  await app.press("text:Remember");
});

// A HoverCard places its card from a 1-point view that follows the pointer until the card shows, so it lies right under
// the pointer when the user clicks. It must take no pointer: on macOS it took the click, and a press on a row under a
// hover card (a socket group of the Skills page) did nothing until the pointer moved. Headless, a tooltip's trigger
// never covers a press, so only `nsh test --target macos` shows the failure; headless, this checks the press still
// chooses the row under the card.
test("a row under a hover card is chosen by the first press where the pointer rests", async () => {
  const app = await open("./hovercard.fixture.tsx", { width: 400, height: 300, platform: "macos" });
  await app.waitFor("text:chosen 0");
  await app.hover("id:row2");
  await app.waitFor("text:Card 2");
  await app.press("id:row2");
  await app.waitFor("text:chosen 2", { timeout: 2000 });
});

// The backdrop's clock (launcher.tsx) runs in every screen that loads it, the editor's too. It is a loop, which a step
// does not wait for; as one long timing, each step waited its longest for it to end, twice: 4 s a press.
test("a press does not wait for the backdrop's clock", async () => {
  const app = await open("./launcher.fixture.tsx");
  await app.waitFor("text:pressed 0");
  const from = Date.now();
  await app.press("label:Press");
  expect(app.texts()).toContain("pressed 1");
  expect(Date.now() - from < 3500).toBe(true);
});

/** The backdrop's clock, read twice, half a second apart. */
async function clockTwice(reducedMotion: boolean): Promise<number[]> {
  const app = await open("./launcher.fixture.tsx", { reducedMotion });
  const read = async () => {
    await app.press("label:Read");
    await app.waitUntil(() => app.texts().some((s) => /^clock [\d.]+$/.test(s)));
    return Number(app.texts().find((s) => s.startsWith("clock "))!.slice(6));
  };
  const first = await read();
  await app.wait(500);
  return [first, await read()];
}

test("the backdrop drifts, and is still for a user who asks for less motion", async () => {
  const [from, to] = await clockTwice(false);
  expect(to > from).toBe(true);
  expect(await clockTwice(true)).toEqual([40, 40]);
});
