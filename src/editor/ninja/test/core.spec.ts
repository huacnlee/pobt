import { expect, test } from "bun:test";
import { deflateSync } from "zlib";
import { buildsPage, CHARACTER_SCRIPT, characterOf, leagueName, parseBuildIndex, readNinjaMessage } from "../core";
import names from "../data/names.zh-CN.json";
import index from "./poe1-index.json";

// A Path of Building code as POB writes one: its XML deflated, in URL-safe base64.
const CODE = deflateSync(Buffer.from(`<PathOfBuilding><Build level="96" className="Witch" ascendClassName="Elementalist"><Spec nodes="${Array.from({ length: 300 }, (_, i) => (i * 7919) % 65536).join(",")}"/></Build></PathOfBuilding>`))
  .toString("base64")
  .replace(/\+/g, "-")
  .replace(/\//g, "_");

test("reads a league's most played classes and skills, leaving out leagues with no statistics", () => {
  const leagues = parseBuildIndex(index);
  expect(leagues.map((l) => l.url)).toEqual(["covens", "covenshc", "covensssf"]);
  expect(leagues[0]!.total).toBe(124456);
  expect(leagues[1]!.hardcore).toBe(true);
  expect(leagues[0]!.stats[0]).toEqual({ cls: "Elementalist", skill: "Ethereal Knives of the Massacre", percentage: 5.443062385498024, trend: -1 });
  expect(() => parseBuildIndex({})).toThrow();
});

test("Path of Exile 2's statistics have a class and no skill", () => {
  const [l] = parseBuildIndex({ leagueBuilds: [{ leagueName: "Dawn", leagueUrl: "dawn", total: 9, statistics: [{ class: "Monk", percentage: 4.5, trend: 0 }] }] });
  expect(l!.stats).toEqual([{ cls: "Monk", skill: undefined, percentage: 4.5, trend: 0 }]);
});

test("poe.ninja's builds pages, narrowed to a class and skill", () => {
  expect(buildsPage("poe1", "covens")).toBe("https://poe.ninja/poe1/builds/covens");
  expect(buildsPage("poe1", "covens", { cls: "Chieftain", skill: "Righteous Fire" })).toBe("https://poe.ninja/poe1/builds/covens?class=Chieftain&skills=Righteous%20Fire");
  expect(buildsPage("poe2", "dawn", { cls: "Acolyte of Chayula" })).toBe("https://poe.ninja/poe2/builds/dawn?class=Acolyte%20of%20Chayula");
});

test("a character page's address names its league, account and character", () => {
  expect(characterOf("https://poe.ninja/poe1/builds/covens/character/Some%20One-1234/RF_Chief?i=0")).toEqual({ league: "covens", account: "Some One-1234", name: "RF_Chief" });
  expect(characterOf("https://poe.ninja/poe1/builds/covens?class=Slayer")).toBeNull();
  expect(characterOf("not a url")).toBeNull();
});

test("what the page posts is read as a character's build, checked as a pasted code is", () => {
  const page = "https://poe.ninja/poe1/builds/covens/character/acc-1/Knives";
  const read = readNinjaMessage(JSON.stringify({ kind: "build", code: `${CODE.slice(0, 50)}\n${CODE.slice(50)}`, cls: "Elementalist", level: "96", page }));
  expect(read).toEqual({ code: CODE, name: "Knives", account: "acc-1", cls: "Elementalist", level: 96, league: "covens", page });
  expect(readNinjaMessage(JSON.stringify({ kind: "build", code: "short", page }))).toBeNull();
  expect(readNinjaMessage(JSON.stringify({ kind: "build", code: `${CODE}<script>`, page }))).toBeNull();
  expect(readNinjaMessage(JSON.stringify({ kind: "build", code: CODE, level: 400, page }))!.level).toBeUndefined();
  expect(readNinjaMessage("{")).toBeNull();
  expect(readNinjaMessage(JSON.stringify({ kind: "other" }))).toBeNull();
});

/** Runs CHARACTER_SCRIPT on a page of fakes: its fetch, XMLHttpRequest, clipboard and copy event. What it posted. */
function page() {
  const posted: Record<string, unknown>[] = [];
  const listeners: Record<string, ((e: unknown) => void)[]> = {};
  const replies = new Map<string, { type: string; body: string }>();
  const copiedText: string[] = [];
  class Xhr {
    responseType = "";
    responseText = "";
    response: unknown = null;
    url = "";
    private onLoad: (() => void)[] = [];
    open(_m: string, url: string) {
      this.url = url;
    }
    addEventListener(_e: string, f: () => void) {
      this.onLoad.push(f);
    }
    send() {
      this.responseText = replies.get(this.url)?.body ?? "";
      for (const f of this.onLoad) f.call(this);
    }
  }
  const win: Record<string, unknown> = {
    nsh: { postMessage: (s: string) => posted.push(JSON.parse(s)) },
    fetch: async (url: string) => {
      const r = replies.get(url)!;
      return new Response(r.body, { headers: { "content-type": r.type } });
    },
    getSelection: () => "",
  };
  const doc = { activeElement: null as unknown, addEventListener: (e: string, f: (e: unknown) => void) => (listeners[e] ??= []).push(f) };
  const nav = { clipboard: { writeText: async (s: string) => void copiedText.push(s) } };
  new Function("window", "document", "navigator", "location", "XMLHttpRequest", CHARACTER_SCRIPT)(win, doc, nav, { href: "https://poe.ninja/poe1/builds/covens/character/acc/Knives" }, Xhr);
  return { win, doc, nav, posted, replies, copiedText, Xhr, fire: (e: string) => listeners[e]?.forEach((f) => f({})) };
}

test("the page's script hands over the code in a character the page fetched, with whose it is", async () => {
  const p = page();
  p.replies.set("/character", { type: "application/json; charset=utf-8", body: JSON.stringify({ account: "acc", name: "Knives", class: "Elementalist", level: 96, pathOfBuildingExport: CODE }) });
  p.replies.set("/search", { type: "application/x-protobuf", body: CODE });
  const fetch = p.win.fetch as (u: string) => Promise<Response>;
  // the page reads its own reply as before
  expect(((await (await fetch("/character")).json()) as { name: string }).name).toBe("Knives");
  await fetch("/search");
  await new Promise((r) => setTimeout(r, 10));
  expect(p.posted).toEqual([{ kind: "build", code: CODE, name: "Knives", account: "acc", cls: "Elementalist", level: "96", page: "https://poe.ninja/poe1/builds/covens/character/acc/Knives" }]);
});

test("the page's script finds a code in an XMLHttpRequest's reply, nested and under no name of its own", () => {
  const p = page();
  p.replies.set("/c", { type: "", body: JSON.stringify({ character: { name: "Chief", class: "Chieftain" }, export: { data: CODE } }) });
  const x = new p.Xhr();
  x.open("GET", "/c");
  (p.Xhr.prototype.send as () => void).call(x);
  expect(p.posted[0]).toMatchObject({ kind: "build", code: CODE, name: "Chief", cls: "Chieftain" });
});

test("the page's script takes a code the page copies, and the copy goes on", async () => {
  const p = page();
  await p.nav.clipboard.writeText(CODE);
  await p.nav.clipboard.writeText("hello");
  expect(p.copiedText).toEqual([CODE, "hello"]);
  expect(p.posted).toEqual([{ kind: "build", code: CODE, page: "https://poe.ninja/poe1/builds/covens/character/acc/Knives", copied: true }]);
  p.doc.activeElement = { value: `x${CODE}`, selectionStart: 1, selectionEnd: CODE.length + 1 };
  p.fire("copy");
  expect(p.posted.length).toBe(2);
});

test("a league's name in Tencent's words, the ways it is played kept, a private league's as it is", () => {
  const w = names.poe2;
  expect(leagueName("Conquerors of Wraeclast", w)).toBe("瓦尔克拉斯征服者");
  expect(leagueName("HC Conquerors of Wraeclast", w)).toBe("HC 瓦尔克拉斯征服者");
  expect(leagueName("HC SSF Conquerors of Wraeclast", w)).toBe("HC SSF 瓦尔克拉斯征服者");
  expect(leagueName("Rise of the Abyssal", w)).toBe("深渊崛起");
  expect(leagueName("THC IV Forbidden Rites (PL86433)", w)).toBe("THC IV Forbidden Rites (PL86433)");
  expect(leagueName("Friends of Conquerors of Wraeclast", w)).toBe("Friends of Conquerors of Wraeclast");
  expect(leagueName("Covens", names.poe1)).toBe("Covens");
  expect(leagueName("Conquerors of Wraeclast", undefined)).toBe("Conquerors of Wraeclast");
  // the games word some alike in English apart
  expect(names.poe2.classes.Monk).toBe("行者");
  expect(names.poe1.classes.Assassin).not.toBe(names.poe2.classes.Assassin);
});
