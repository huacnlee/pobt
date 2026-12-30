// The words of POBT in the browser on the site (lib/online.ts): the hero's two versions, how to begin, the samples.
import names from "../../../src/editor/ninja/data/names.zh-CN.json";
import list from "../../../web/samples.json";
import type { Language } from "./copy";

export interface OnlineCopy {
  /** Its name in the bar on top, and the way to the download beside it. */
  nav: string;
  download: string;
  intro: string;
  choose: string;
  web: { title: string; who: string; points: string[]; button: string };
  desktop: { title: string; who: string; points: string[] };
  stepsTitle: string;
  steps: [string, string][];
  samplesTitle: string;
  samplesIntro: string;
  open: string;
  faq: [string, string][];
}

export const onlineCopy: Record<Language, OnlineCopy> = {
  en: {
    nav: "Online",
    download: "Download",
    intro:
      "Path of Building's own calculations with its whole interface translated: skills, items, passives and results, in Simplified Chinese, Traditional Chinese, Korean or English.",
    choose: "Two ways to use POBT",
    web: {
      title: "In the browser",
      who: "To look at a build or change one right now",
      points: ["Path of Exile 1 and 2", "Nothing to install", "Builds are kept in your browser", "Share a whole build as a link"],
      button: "Open online",
    },
    desktop: {
      title: "On the desktop",
      who: "To use it beside the game",
      points: ["All of the build editor", "Import your account's characters", "Price check and market", "Leveling guide and AI analysis"],
    },
    stepsTitle: "Start in the browser",
    steps: [
      ["Open it", "Press Open online, then pick Path of Exile 1 or 2 at the top."],
      ["Bring a build", "Import a build code, drop a build's file on the page, start a new one, or open a sample below."],
      ["Change and share", "Every change is calculated again at once. Save it in your browser, or copy a link that holds the whole build."],
    ],
    samplesTitle: "Sample builds",
    samplesIntro: "Builds players have shared, to try the editor with. They show what it does; they are not a ranking or advice.",
    open: "Open online",
    faq: [
      [
        "Where are the builds of the online version kept?",
        "In your browser, on this computer: they are not uploaded, and other browsers and devices do not have them. Clearing the site's data deletes them, so export the code of a build you want to keep.",
      ],
    ],
  },
  "zh-CN": {
    nav: "在线版",
    download: "下载",
    intro: "数值由 Path of Building 自己计算，界面全部翻译：技能、物品、天赋、计算结果。支持简体中文、繁體中文、한국어和英文。",
    choose: "两种使用方式",
    web: {
      title: "在线版",
      who: "适合马上看一个 BD，或随手改一改",
      points: ["流放之路 1 与 2 都支持", "打开网页就能用，无需安装", "BD 保存在你的浏览器里", "一条链接分享整个 BD"],
      button: "在线使用",
    },
    desktop: {
      title: "桌面版",
      who: "适合边玩边用",
      points: ["完整的构筑编辑器", "导入账号里的角色", "查价与行情", "练级攻略与 AI 分析"],
    },
    stepsTitle: "在线版三步上手",
    steps: [
      ["打开", "点“在线使用”，在顶部选流放之路 1 或 2。"],
      ["放进 BD", "导入分享码、把 BD 文件拖进网页、新建一个，或直接打开下面的示例。"],
      ["修改与分享", "每次改动都会立即重新计算。可以保存在浏览器里，也可以复制一条包含整个 BD 的链接。"],
    ],
    samplesTitle: "示例 BD",
    samplesIntro: "玩家公开分享的 BD，用来体验编辑器，不是排行，也不代表推荐。",
    open: "在线打开",
    faq: [
      [
        "在线版的 BD 保存在哪里？",
        "保存在这台电脑的这个浏览器里，不会上传，换浏览器或设备就看不到。清除网站数据会把它们删掉，重要的 BD 请导出分享码另外保存。",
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
