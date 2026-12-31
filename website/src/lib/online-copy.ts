// The words of POBT in the browser on the site (lib/online.ts): how to begin, the samples.
import names from "../../../src/editor/ninja/data/names.zh-CN.json";
import list from "../../../web/samples.json";
import type { Language } from "./copy";

export interface OnlineCopy {
  /** Its name in the bar on top. */
  nav: string;
  who: string;
  stepsTitle: string;
  steps: [string, string][];
  samplesTitle: string;
  samplesIntro: string;
  faq: [string, string][];
}

export const onlineCopy: Record<Language, OnlineCopy> = {
  en: {
    nav: "POB Web",
    who: "Path of Exile 1 and 2, with nothing to install. Builds are kept in your browser.",
    stepsTitle: "Start in the browser",
    steps: [
      ["Open it", "Open the editor, then pick Path of Exile 1 or 2 at the top."],
      ["Bring a build", "Import a build code, drop a build's file on the page, start a new one, or open a sample below."],
      ["Change and share", "Every change is calculated again at once. Save it in your browser, or copy a link that holds the whole build."],
    ],
    samplesTitle: "Sample builds",
    samplesIntro: "Builds players have shared, to try the editor with. They show what it does; they are not a ranking or advice.",
    faq: [
      [
        "Where are the builds of the online version kept?",
        "In your browser, on this computer: they are not uploaded, and other browsers and devices do not have them. Clearing the site's data deletes them, so export the code of a build you want to keep.",
      ],
    ],
  },
  "zh-CN": {
    nav: "POB Web",
    who: "流放之路 1 与 2 都支持，打开网页就能用。构筑保存在你的浏览器里。",
    stepsTitle: "在线版三步上手",
    steps: [
      ["打开", "打开编辑器，在顶部选流放之路 1 或 2。"],
      ["放进构筑", "导入分享码、把构筑文件拖进网页、新建一个，或直接打开下面的示例。"],
      ["修改与分享", "每次改动都会立即重新计算。可以保存在浏览器里，也可以复制一条包含整个构筑的链接。"],
    ],
    samplesTitle: "示例构筑",
    samplesIntro: "玩家公开分享的构筑，用来体验编辑器，不是排行，也不代表推荐。",
    faq: [
      [
        "在线版的构筑保存在哪里？",
        "保存在这台电脑的这个浏览器里，不会上传，换浏览器或设备就看不到。清除网站数据会把它们删掉，重要的构筑请导出分享码另外保存。",
      ],
    ],
  },
};

type Game = "poe1" | "poe2";
/** The sample builds the app has (web/samples.json), of `game`, in `language`: a class by the name the guides give it. */
export const samplesOf = (game: Game, language: Language) =>
  list[game].map((s) => ({
    id: s.id,
    ascendancy: language === "en" ? s.ascendancy : ((names[game].classes as Record<string, string>)[s.ascendancy] ?? s.zh[0]!),
    skill: language === "en" ? s.skill : s.zh[1]!,
  }));
