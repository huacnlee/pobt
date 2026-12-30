// `pobt/native` on the web (nsh.json `resolve.alias`): what the app's screens ask of ext/pobt-native/src/lib.rs, by the
// same names and answers, from the page (host.js). What a page cannot do (accounts, trade sites, the game's own window,
// AI agents) answers as a computer without it would.

type Page = {
  service: { start(game: string): string; status(): object; request(op: string, args: string): Promise<string> };
  words: { ask(op: string, ...args: string[]): string; need(language: string): Promise<void> };
  pictures: { load(game: string): Promise<boolean>; urls(game: string, list: unknown[]): string[]; picture(url: string): Promise<string>; size(uri: string): [number, number] };
  tint(cells: unknown[]): Promise<object>;
  address(): string;
  link(): string;
  opened: { keep(game: string, json: string): Promise<void>; kept(game: string): Promise<string> };
  samples(game: string): Promise<string>;
};
/** What is used of a browser's own globals, which NSH's types do not have. */
type Browser = {
  parent: { __pobt: Page };
  location: { hostname: string };
  navigator: { language: string };
  localStorage: { getItem(key: string): string | null; setItem(key: string, value: string): void };
  open(url: string, target: string, features: string): void;
  CSSStyleSheet: new () => { replaceSync(css: string): void };
  document: { adoptedStyleSheets: unknown[]; createElement(name: "a"): { href: string; download: string; click(): void } };
};
const { parent, location, navigator, localStorage, document, open, CSSStyleSheet } = globalThis as unknown as Browser;
const page = parent.__pobt;

// NSH's web runtime gives a scroll view's bar a z-index over everything, and the view no layer of its own to keep it in:
// the bar was drawn over popovers. To go once NSH's own `.nsh-scroll` has it.
const layers = new CSSStyleSheet();
layers.replaceSync(".nsh-scroll { isolation: isolate; }");
document.adoptedStyleSheets = [...document.adoptedStyleSheets, layers];

const SETTINGS = "pobt.settings";
const never = () => new Promise<string>(() => {});
const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);

const languageOf = (tag: string): string | null =>
  /^zh-(tw|hk|mo|hant)/i.test(tag) ? "zh-rTW" : /^zh/i.test(tag) ? "zh-rCN" : /^ko/i.test(tag) ? "ko-KR" : null;

const known = {
  settings(): string {
    const first = { poe1_dir: null, poe2_dir: null, game: "Poe2", language: languageOf(navigator.language) };
    try {
      return JSON.stringify({ ...first, ...JSON.parse(localStorage.getItem(SETTINGS) ?? "{}") });
    } catch {
      return JSON.stringify(first);
    }
  },
  saveSettings(json: string) {
    try {
      localStorage.setItem(SETTINGS, json);
    } catch {
      // a browser that keeps nothing: the choice lasts as long as the page
    }
  },
  // POBT_WEB: the screens leave out what a page has not (src/on-web.ts). A page of this computer's is a development one,
  // whose use is not counted (analytics.ts). POBT_WEB_PAGE: the page's address; POBT_WEB_LINK: with the build a link had in it, once.
  devEnv(name: string) {
    if (name === "POBT_WEB" || (name === "POBT_BENCH" && local)) return "1";
    if (name === "POBT_WEB_PAGE") return page.address();
    return name === "POBT_WEB_LINK" ? page.link() : "";
  },

  // what only the page has (src/on-web.ts `WEB`)
  keep: (game: string, json: string) => page.opened.keep(game, json),
  kept: (game: string) => page.opened.kept(game),
  samples: (game: string) => page.samples(game),

  serviceStart: (game: string) => page.service.start(game),
  serviceStatus: () => JSON.stringify(page.service.status()),
  serviceRequest: (op: string, args: string) => page.service.request(op, args),
  serviceApplyUpdate: () => "",

  async trLoad(language: string) {
    await page.words.need(language);
    return page.words.ask("trLoad", language) === "true";
  },
  trReloaded: never,
  tr: (json: string) => page.words.ask("tr", json),
  trAtlas: (json: string) => page.words.ask("trAtlas", json),
  gameNames: (game: string, language: string, json: string) => page.words.ask("gameNames", game, language, json),
  async clientTexts(game: string, language: string, json: string) {
    await page.words.need(language === "en" ? "" : language);
    return page.words.ask("clientTexts", game, language, json);
  },

  artLoad: (game: string) => page.pictures.load(game),
  artCdn() {},
  artUrls: (game: string, json: string) => JSON.stringify(page.pictures.urls(game, JSON.parse(json))),
  artPicture: (url: string) => page.pictures.picture(url),
  artSize: (uri: string) => JSON.stringify(page.pictures.size(uri)),
  treeTint: async (json: string) => JSON.stringify(await page.tint(JSON.parse(json))),
  passivePictures: async (_game: string, _version: string, json: string) => JSON.stringify((JSON.parse(json) as string[]).map(() => "")),
  assetsDir: () => "",

  openUrl: (url: string) => open(url, "_blank", "noopener"),
  openDir() {},
  readBuildFile: () => "",
  saveDownload(name: string, text: string) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text]));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
    return name;
  },
  plannerPut: async () => JSON.stringify({ folder: "", error: "noGame" }),

  // no accounts, trade sites, agents or bridge in a page
  accounts: () => "[]",
  accountActive: () => "",
  accountProgress: () => "",
  watchAccounts: never,
  watchCharacter: never,
  mcpChanged: never,
  priceSession: () => false,
  bridgeMarket() {},
  tencentSignInAvailable: () => false,
  tencentQuery: (_game: string, query: string) => query,
  tradeSiteStats: async () => "[]",
  aiAgents: () => "[]",
  aiProgress: () => "",
  aiSaved: () => "",
  aiSave: () => false,
  aiCancel() {},
  proPreset: () => "",
};

export const Pob = new Proxy(known, {
  get(all, name) {
    if (name in all) return all[name as keyof typeof all];
    return () => {
      throw new Error(`${String(name)}: not on the web`);
    };
  },
}) as unknown as import("pobt/native").PobModule;
