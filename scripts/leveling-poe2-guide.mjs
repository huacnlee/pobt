// Adds to src/leveling/data/guide-poe2.json the guide to the areas of Path of Exile 2's acts poenavi's guide does not
// have yet (1.0's Acts 5 and 6: leveling-poe2-acts.mjs adds their areas to poe2.json), made of poe2db's data
// (https://poe2db.tw) in each language of POBT: an area's bosses, the quests' steps there and their rewards, its
// points of interest on the world map and what each gives once done, and the areas it connects to. Its texts are
// POBT's own (`pobt/poe2/<area>/…`, no Japanese), in the language of each poe2db (Simplified Chinese: poe2db's cn; the
// areas' names as poe2.json has them, which the route and the map show). Run after leveling-guides.mjs merge (which
// writes the file from poenavi's), until poenavi's guide has these acts:
//   bun scripts/leveling-poe2-guide.mjs [act ...]        (acts: 5 6 by default)
import { readFileSync, writeFileSync } from "fs";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
const DATA = new URL("../src/leveling/data/", import.meta.url);
const ACTS = process.argv.slice(2).length ? process.argv.slice(2) : ["5", "6"];
const SITES = { en: "us", "zh-rCN": "cn", "zh-rTW": "tw", "ko-KR": "kr" };
const LANGS = Object.keys(SITES);

async function get(url) {
  for (let i = 0; ; i++) {
    const res = await fetch(url, { headers: { "user-agent": UA } });
    if (res.ok) return res.text();
    if (i >= 2) throw new Error(`${url}: HTTP ${res.status}`);
    await new Promise((r) => setTimeout(r, 1000 * (i + 1)));
  }
}
const pages = new Map();
/** A page of poe2db in each language, by its English page name. */
async function page(name) {
  if (!pages.has(name)) {
    const out = {};
    for (const [lang, site] of Object.entries(SITES)) out[lang] = await get(`https://poe2db.tw/${site}/${name}`);
    pages.set(name, out);
  }
  return pages.get(name);
}
const text = (html) =>
  html
    .replace(/<br\s*\/?>/g, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

/** The value of a property of a page's header ("Boss Fights", "Connections"), by its place among them. */
function properties(html) {
  return [...html.matchAll(/<div class="property">(.*?)<\/div>/g)].map((m) => m[1]);
}
const linksIn = (html) => [...html.matchAll(/<a\b[^>]*>(.*?)<\/a>/g)].map((m) => text(m[1])).filter(Boolean);

/** An area's page: its id, its bosses, the areas it connects to, and its points of the world map, each with what it
 * gives once done. */
function areaOf(pagesByLang) {
  const en = properties(pagesByLang.en);
  const at = (label) => en.findIndex((p) => p.startsWith(`${label}:`));
  const id = text(en[at("Id")] ?? "").replace(/^Id:\s*/, "");
  const out = { id, names: {}, bosses: {}, connections: {}, points: [] };
  for (const lang of LANGS) {
    const props = properties(pagesByLang[lang]);
    out.names[lang] = text(/<div class="itemName typeLine">\s*<span class="lc">(.*?)<\/span>/.exec(pagesByLang[lang])?.[1] ?? "");
    out.bosses[lang] = at("Boss Fights") >= 0 ? [...new Set(linksIn(props[at("Boss Fights")] ?? ""))] : [];
    out.connections[lang] = at("Connections") >= 0 ? [...new Set(linksIn(props[at("Connections")] ?? ""))] : [];
    const html = pagesByLang[lang];
    const from = html.indexOf("Objectives /");
    const cards = from < 0 ? [] : html.slice(from, html.indexOf('<div   class="card', from + 10)).split('<div class="col">').slice(1);
    const points = cards.map((c) => ({
      icon: /WorldMapContent([A-Za-z]+?)(Done)?\.webp/.exec(c)?.[1] ?? "",
      done: /WorldMapContent[A-Za-z]+Done\.webp/.test(c),
      name: text(/<div class="flex-grow-1 ms-2"><div>(.*?)<\/div>/.exec(c)?.[1] ?? ""),
      rewards: [...c.matchAll(/<li>(.*?)<\/li>/g)].map((m) => text(m[1])),
    }));
    // each point twice, as it is and done: the rewards are the done one's
    let n = 0;
    for (const p of points) {
      if (p.done) continue;
      const done = points.find((d) => d.done && d.icon === p.icon && d.name === p.name);
      out.points[n] ??= { icon: p.icon, names: {}, rewards: {} };
      out.points[n].names[lang] = p.name;
      out.points[n].rewards[lang] = done?.rewards ?? [];
      n++;
    }
  }
  return out;
}

/** A quest's page: whether it is optional, its reward, and its steps, each with the areas it is done in (English).
 * A language's steps are taken only when its page has as many as the English one: poe2db's pages of a language may
 * have other steps (its Korean ones of some quests are of an earlier version), which are then left out. */
function questOf(pagesByLang) {
  const en = properties(pagesByLang.en);
  const rewardAt = en.findIndex((p) => p.startsWith("Reward:"));
  const out = { optional: en.some((p) => p === "Optional"), names: {}, reward: {}, steps: [] };
  for (const lang of LANGS) {
    const html = pagesByLang[lang];
    out.names[lang] = text(/<div class="itemName typeLine">\s*<span class="lc">(.*?)<\/span>/.exec(html)?.[1] ?? "");
    const props = properties(html);
    out.reward[lang] = rewardAt >= 0 ? text(props[rewardAt] ?? "").replace(/^[^:：]*[:：]\s*/, "") : "";
    const rows = [...html.matchAll(/<tr><td>\d+<\/td><td>(.*?)<\/td><\/tr>/g)].map((m) => m[1].split(/<br\s*\/?>/));
    if (lang !== "en" && rows.length !== out.steps.length) continue;
    rows.forEach((cells, i) => {
      out.steps[i] ??= { titles: {}, areas: [] };
      out.steps[i].titles[lang] = text(cells[0] ?? "");
      if (lang === "en") out.steps[i].areas = [...(cells.slice(1).join(" ").matchAll(/<span class="MapPins">(.*?)<\/span>/g))].map((m) => text(m[1]));
    });
  }
  return out;
}

// ---- the words

const WORDS = {
  en: {
    boss: (n) => `Kill the boss “${n}”`,
    quest: (q, optional) => `${optional ? "Optional quest" : "Quest"} “${q}”`,
    reward: (r) => `Reward: ${r}`,
    connects: (list) => `Connects to ${list.join(", ")}`,
    gives: (name, rewards) => `“${name}”${rewards.length ? `: ${rewards.join(", ")}` : ""}`,
    kinds: { ActBoss: "Act boss", Boss: "Boss", BossUpgrade: "Boss (+)", RareMonster: "Rare monster", Chest: "Chest", Bag: "Valuables", QuestionMark: "Point of interest" },
    points: "On the world map",
    quote: (s) => `“${s}”`,
  },
  "zh-rCN": {
    boss: (n) => `击败首领「${n}」`,
    quest: (q, optional) => `${optional ? "可选任务" : "任务"}「${q}」`,
    reward: (r) => `奖励：${r}`,
    connects: (list) => `连接：${list.join("、")}`,
    gives: (name, rewards) => `「${name}」${rewards.length ? `：${rewards.join("、")}` : ""}`,
    kinds: { ActBoss: "章节首领", Boss: "首领", BossUpgrade: "首领（+）", RareMonster: "稀有怪物", Chest: "宝箱", Bag: "财宝", QuestionMark: "兴趣点" },
    points: "世界地图上",
    quote: (s) => `「${s}」`,
  },
  "zh-rTW": {
    boss: (n) => `擊敗首領「${n}」`,
    quest: (q, optional) => `${optional ? "選擇性任務" : "任務"}「${q}」`,
    reward: (r) => `獎勵：${r}`,
    connects: (list) => `連接：${list.join("、")}`,
    gives: (name, rewards) => `「${name}」${rewards.length ? `：${rewards.join("、")}` : ""}`,
    kinds: { ActBoss: "章節首領", Boss: "首領", BossUpgrade: "首領（+）", RareMonster: "稀有怪物", Chest: "寶箱", Bag: "財寶", QuestionMark: "興趣點" },
    points: "世界地圖上",
    quote: (s) => `「${s}」`,
  },
  "ko-KR": {
    boss: (n) => `보스 '${n}' 처치`,
    quest: (q, optional) => `${optional ? "선택 퀘스트" : "퀘스트"} '${q}'`,
    reward: (r) => `보상: ${r}`,
    connects: (list) => `연결: ${list.join(", ")}`,
    gives: (name, rewards) => `'${name}'${rewards.length ? `: ${rewards.join(", ")}` : ""}`,
    kinds: { ActBoss: "액트 보스", Boss: "보스", BossUpgrade: "보스(+)", RareMonster: "희귀 몬스터", Chest: "상자", Bag: "귀중품", QuestionMark: "관심 지점" },
    points: "월드 맵",
    quote: (s) => `'${s}'`,
  },
};
const HIGHLIGHT = (s) => `<span style='color:#dddd44'>${s}</span>`;

// ---- the steps

const campaign = JSON.parse(readFileSync(new URL("poe2.json", DATA), "utf8"));
const guideFile = new URL("guide-poe2.json", DATA);
const guide = JSON.parse(readFileSync(guideFile, "utf8"));
// the guide written before by this script, made again
for (const k of Object.keys(guide.texts)) if (k.startsWith("pobt/")) delete guide.texts[k];
for (const [id, entry] of Object.entries(guide.areas)) if (JSON.stringify(entry).includes('"@pobt/')) delete guide.areas[id];

let written = 0;
for (const act of ACTS) {
  const actHtml = (await page(`Act_${act}`)).en;
  const areaPages = [...new Set([...actHtml.matchAll(/<a class="WorldAreas"[^>]*href="([^"]+)">/g)].map((m) => m[1]))];
  const tab = actHtml.slice(actHtml.indexOf(`id="Act${act}Quest"`));
  const questPages = [...new Set([...tab.slice(0, tab.indexOf('class="tab-pane', 20)).matchAll(/<a\b[^>]*href="([^"/#?]+)"/g)].map((m) => m[1]))];
  const quests = [];
  for (const q of questPages) {
    const quest = questOf(await page(q));
    if (quest.steps.length) quests.push(quest);
  }
  const areas = [];
  for (const p of areaPages) {
    const area = areaOf(await page(p));
    if (!campaign.areas[area.id]) throw new Error(`${p}: ${area.id} is not in poe2.json (run leveling-poe2-acts.mjs)`);
    areas.push(area);
  }
  // the areas' names in poe2db's words that the campaign words otherwise (its Simplified Chinese), longest first
  const renames = {};
  for (const lang of LANGS) {
    renames[lang] = areas
      .map((a) => [a.names[lang], campaign.areas[a.id].name[lang]])
      .filter(([db, own]) => db && own && db !== own)
      .sort((x, y) => y[0].length - x[0].length);
  }
  const named = (lang, s) => renames[lang].reduce((t, [db, own]) => t.split(db).join(own), s);
  for (const area of areas) {
    const known = campaign.areas[area.id];
    if (guide.areas[area.id]) continue; // poenavi's own
    const english = known.name.en;
    const here = quests
      .map((q) => ({ q, steps: q.steps.filter((s) => s.areas.includes(english)) }))
      .filter((x) => x.steps.length);
    // an area's name as the campaign names it, where poe2db's words name another area
    const areaName = (lang, enName) => {
      const id = Object.keys(campaign.areas).find((k) => campaign.areas[k].act === act && campaign.areas[k].name.en === enName);
      return id ? (campaign.areas[id].name[lang] ?? enName) : null;
    };
    const texts = {};
    for (const lang of LANGS) {
      const w = WORDS[lang];
      const objective = [];
      for (const b of area.bosses[lang]) objective.push(`• [boss] ${HIGHLIGHT(w.boss(b))}`);
      for (const { q, steps } of here) {
        objective.push(`• [quest] ${w.quest(q.names[lang], q.optional)}`);
        const titles = [...new Set(steps.map((s) => s.titles[lang]).filter(Boolean))];
        for (const t of titles) objective.push(`   - ${t}`);
        if (q.reward[lang]) objective.push(`   - ${HIGHLIGHT(w.reward(q.reward[lang]))}`);
      }
      const connections = area.connections.en.map((n, i) => areaName(lang, n) ?? (area.connections[lang].length === area.connections.en.length ? area.connections[lang][i] : n));
      const layout = connections.length ? `• [move] ${w.connects(connections)}` : "";
      const tips = area.points
        .filter((pt) => pt.icon !== "Boss" || (pt.rewards[lang] ?? []).length)
        .map((pt) => `• ${w.kinds[pt.icon] ?? pt.icon}: ${(pt.rewards[lang] ?? []).length ? HIGHLIGHT(w.gives(pt.names[lang] ?? pt.names.en, pt.rewards[lang])) : w.gives(pt.names[lang] ?? pt.names.en, [])}`);
      const tipsText = tips.length ? `${w.points}\n${tips.join("\n")}` : "";
      const mini = [
        ...area.bosses[lang].map((b) => `[boss] ${w.boss(b)}`),
        ...here.filter(({ q }) => !q.optional).map(({ q }) => `[quest] ${w.quest(q.names[lang], false)}`),
      ].join("\n");
      const t = { objective: objective.join("\n"), layout, tips: tipsText, summary: [objective.join("\n"), layout].filter(Boolean).join("\n\n"), mini };
      texts[lang] = Object.fromEntries(Object.entries(t).map(([k, v]) => [k, named(lang, v)]));
    }
    const path = (field) => `pobt/poe2/${area.id}/default/${field}`;
    const entry = { default: {}, flags: {} };
    for (const field of ["objective", "layout", "tips", "summary"]) {
      if (!texts.en[field]) continue;
      guide.texts[path(field)] = { ja: "", ...Object.fromEntries(LANGS.map((l) => [l, texts[l][field]])) };
      entry.default[field] = `@${path(field)}`;
    }
    if (texts.en.mini) {
      guide.texts[path("mini_navi/text")] = { ja: "", ...Object.fromEntries(LANGS.map((l) => [l, texts[l].mini])) };
      entry.default.mini_navi = { text: `@${path("mini_navi/text")}` };
    }
    if (Object.keys(entry.default).length) {
      guide.areas[area.id] = entry;
      written++;
    }
  }
}
writeFileSync(guideFile, JSON.stringify(guide) + "\n");
console.log(`guide-poe2.json: ${written} areas of Acts ${ACTS.join(", ")} from poe2db`);
