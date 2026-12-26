// Writes src/leveling/data/facts-poe1.json and facts-poe2.json: what is in each area of the campaign, for the Leveling
// tab's act map and an area's page: the areas it leads to, its bosses, the quests finished in it (optional or not) and
// what they give, its points on Path of Exile 2's world map and what each gives once done, Path of Exile 1's crafting
// recipes and trials. Names and rewards are in each language of POBT, as the game words them.
// - poedb (https://poedb.tw) and poe2db (https://poe2db.tw), of the game's files: each act's quests, each area's page.
// - Path of Exile 1's connections by id, and which recipes are where: exile-leveling
//   (https://github.com/HeartofPhos/exile-leveling, MIT); the recipes' names, poedb's crafting bench.
// Path of Exile 2's connections are the game's own (poe2.json's `to`); an area gone from the campaign has no facts.
// Run after leveling-data.mjs when a league changes the campaign:
//   bun scripts/leveling-facts.mjs poe1|poe2 [folder to keep the pages read in, for another run]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { join } from "path";

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36";
const EXILE_LEVELING = "https://raw.githubusercontent.com/HeartofPhos/exile-leveling/main/common/data/json";
const DATA = new URL("../src/leveling/data/", import.meta.url);
const SITES = { en: "us", "zh-rCN": "cn", "zh-rTW": "tw", "ko-KR": "kr" };
const LANGS = Object.keys(SITES);
const [only, KEEP] = process.argv.slice(2);
if (!["poe1", "poe2"].includes(only)) {
  console.error("usage: bun scripts/leveling-facts.mjs poe1|poe2 [folder to keep the pages in]");
  process.exit(2);
}
if (KEEP) mkdirSync(KEEP, { recursive: true });

/** A page's text; null when the site has none by that name. */
async function get(url) {
  const kept = KEEP && join(KEEP, `${url.replace(/^https:\/\//, "").replace(/\/(?=[^/]*\/)/g, "_").replace(/\//g, "_").replace(/[^\w%.-]/g, "-")}.html`);
  if (kept && existsSync(kept)) return readFileSync(kept, "utf8");
  for (let i = 0; ; i++) {
    const res = await fetch(url, { headers: { "user-agent": UA } }).catch((e) => ({ ok: false, status: e.message }));
    if (res.status === 404) return null;
    if (res.ok) {
      const text = await res.text();
      if (kept) writeFileSync(kept, text);
      return text;
    }
    if (i >= 4) throw new Error(`${url}: ${res.status}`);
    await new Promise((r) => setTimeout(r, 1000 * (i + 1)));
  }
}

/** `fn` of each of `list`, a few at a time. */
async function each(list, fn) {
  const out = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      while (next < list.length) {
        const i = next++;
        out[i] = await fn(list[i]);
      }
    }),
  );
  return out;
}

const text = (html) =>
  html
    .replace(/<br\s*\/?>/g, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
const slug = (english) => english.replace(/ /g, "_").replace(/'/g, "");
const names = (of) => Object.fromEntries(LANGS.map((l) => [l, of(l)]).filter(([, v]) => v));

/** What a reward is, by its English words and the kind of item it links to. */
function kindOf(english, link) {
  if (/Passive (Skill|Respec) Point|Respec Point/i.test(english)) return "passive";
  if (/Ascendancy/i.test(english)) return "trial";
  if (/\bGold$/.test(english)) return "gold";
  if (/\bGems?\b/.test(english) || /gemitem/.test(link)) return "gem";
  if (/Barya$|Inscribed Ultimatum$/.test(english)) return "trial";
  if (/currencyitem/.test(link) || /\bOrbs?\b/.test(english)) return "currency";
  return "item";
}

/** What a point on the world map gives, said in white under its line: a permanent bonus, points, or something opened. */
function pointKind(english) {
  const kind = kindOf(english, "");
  if (kind !== "item") return kind;
  return /[+\d]+%?\s|%/.test(english) ? "bonus" : "unlock";
}

/** The rewards of a "Reward:" line, each its words and kind, in the order the site lists them; a book that only holds
 * the passive points beside it is not one of them. */
function rewardsIn(html) {
  const line = html.replace(/^[^:：]*[:：]\s*/, "");
  // the separators between the rewards: commas outside the links
  const parts = line
    .replace(/<a\b[^>]*>.*?<\/a>/g, (a) => a.replace(/,/g, "\u0001"))
    .split(/,\s*/)
    .map((p) => p.replace(/\u0001/g, ","));
  return parts.map((p) => ({ words: text(p), link: /<a class="([^"]*)"/.exec(p)?.[1] ?? "", href: /href="([^"]*)"/.exec(p)?.[1] ?? "" })).filter((r) => r.words);
}

// Path of Exile 2's pictures of what a quest gives, some of it in no "Reward:" line (a bench unlocked, a permanent
// benefit): the kind of each.
const PICTURED = { skillgem: "gem", supportgem: "gem", gold: "gold", craftingbench: "unlock", book: "passive", charms: "item", flasks: "item", spiritdraught: "bonus", consumablebuff: "bonus", artificersorb: "currency" };
const picturesIn = (html) =>
  [...html.matchAll(/questitems\/reward(\w+)\.webp"[^>]*?data-bs-title="(.*?)&lt;br/g)].map(([, icon, title]) => {
    if (!PICTURED[icon]) throw new Error(`what a quest gives as reward${icon} is not known`);
    return { kind: PICTURED[icon], words: text(title) };
  });

/** The quests of an act's page, by the page of each: in `lang`'s words. */
function questsOf(html, act) {
  // its tab, the second: its id is in the site's language
  const from = [...html.matchAll(/id="[^"]*" class="tab-pane/g)][1]?.index ?? -1;
  if (from < 0 || !html.slice(from).includes('<a class="Quest"')) throw new Error(`Act ${act} has no quests`);
  const end = html.indexOf('class="tab-pane', from + 40);
  const out = new Map();
  for (const card of html.slice(from, end < 0 ? undefined : end).split('<div class="col">').slice(1)) {
    const link = [...card.matchAll(/<a class="Quest"[^>]*href="([^"/#?]+)"[^>]*>(.*?)<\/a>/g)].find((m) => text(m[2]));
    if (!link || out.has(link[1])) continue;
    const props = [...card.matchAll(/<div class="property">(.*?)<\/div>/gs)].map((m) => m[1]);
    out.set(link[1], { name: text(link[2]), kind: text(props[0] ?? ""), reward: props.slice(2).filter((p) => !p.includes("questitems/reward")).flatMap(rewardsIn), pictures: picturesIn(card) });
  }
  return out;
}

/** The areas of a quest's steps, in order (English). */
const stepAreas = (html) =>
  [...html.matchAll(/<tr><td>\d+<\/td><td>(.*?)<\/td><\/tr>/gs)].map((m) => [...m[1].matchAll(/<span class="MapPins">(.*?)<\/span>/g)].map((x) => text(x[1]))).filter((a) => a.length);

/** The areas an area's page is of (an area played twice has two), by id: its bosses, the areas it leads to. */
function areasOf(html) {
  const out = {};
  let now = null;
  for (const [, p] of html.matchAll(/<div class="property">(.*?)<\/div>/gs)) {
    const words = text(p);
    const id = /^Id:\s*(\S+)$/.exec(words)?.[1];
    if (id) now = out[id] ??= { bosses: [], to: [] };
    else if (now) {
      const links = () => [...p.matchAll(/<a\b[^>]*href="([^"]*)"[^>]*>(.*?)<\/a>/g)].map((m) => ({ page: m[1].replace(/^.*\//, ""), name: text(m[2]) }));
      if (/data-hover="[^"]*Data_MonsterVarieties/.test(p) || /class="MonsterVarieties"/.test(p)) now.bosses.push(...links());
      else if (/<a[^>]*class="WorldAreas"/.test(p)) now.to.push(...links());
    }
  }
  return out;
}

/** An area's points on Path of Exile 2's world map: the icon of each, its name, what it gives once done. */
function pointsOf(html) {
  const from = html.indexOf('<h5 class="card-header">Objectives /');
  const at = from >= 0 ? from : html.search(/<h5 class="card-header">[^<]*<\/h5>\s*<div class="row[^>]*><div class="col"><div class="d-flex border-top rounded"><div class="flex-shrink-0"><img[^>]*WorldMapContent/);
  if (at < 0) return [];
  const end = html.indexOf('<div   class="card', at);
  const cards = html
    .slice(at, end < 0 ? undefined : end)
    .split('<div class="col">')
    .slice(1)
    .map((c) => ({
      icon: /WorldMapContent([A-Za-z0-9]+?)(Done)?\.webp/.exec(c)?.[1] ?? "",
      done: /WorldMapContent[A-Za-z0-9]+Done\.webp/.test(c),
      name: text(/<div class="flex-grow-1 ms-2"><div>(.*?)<\/div>/s.exec(c)?.[1] ?? ""),
      // the item it gives says the same, where a language's words do not have the line in white
      item: [...c.matchAll(/<li><a class="questitem[^>]*>.*?<\/a>(.*?)<\/li>/gs)].map((m) => text(m[1])),
      gives: [...c.matchAll(/<white>\{(.*?)\}/gs)].flatMap((m) => m[1].split(/<br\s*\/?>|\n/).map(text)).filter(Boolean),
    }));
  // each point twice, as it is and as it is once done: what it gives is the done one's
  return cards
    .filter((c) => !c.done)
    .map((c) => {
      const done = cards.find((d) => d.done && d.icon === c.icon && d.name === c.name);
      return { icon: c.icon, name: c.name, gives: done?.gives ?? [], item: done?.item ?? [] };
    });
}

async function facts(game, site, connected, recipes) {
  const campaign = JSON.parse(readFileSync(new URL(`${game}.json`, DATA), "utf8"));
  const guide = JSON.parse(readFileSync(new URL(`guide-${game}.json`, DATA), "utf8"));
  const out = { areas: {}, quests: {} };
  const acts = campaign.acts.map((a) => a.act);
  const ids = Object.keys(campaign.areas).filter((id) => !campaign.areas[id].gone);
  // an area by its name: of the act asked for, else of the act nearest it
  const idOf = (name, act) => {
    const same = ids.filter((id) => slug(campaign.areas[id].name.en) === slug(name));
    const route = campaign.acts.find((a) => a.act === act)?.areas ?? [];
    return same.find((id) => route.includes(id)) ?? same.find((id) => campaign.areas[id].act === act) ?? same.sort((a, b) => Math.abs(campaign.areas[a].act - act) - Math.abs(campaign.areas[b].act - act))[0];
  };

  const pages = [...new Set(ids.map((id) => slug(campaign.areas[id].name.en)))];
  await each(pages, async (page) => {
    const html = {};
    for (const lang of LANGS) html[lang] = await get(`https://${site}/${SITES[lang]}/${page}`);
    if (!html.en) throw new Error(`${site} has no page ${page}`);
    const by = Object.fromEntries(LANGS.map((l) => [l, html[l] ? areasOf(html[l]) : {}]));
    const points = Object.fromEntries(LANGS.map((l) => [l, game === "poe2" && html[l] ? pointsOf(html[l]) : []]));
    for (const id of ids.filter((x) => slug(campaign.areas[x].name.en) === page)) {
      const own = by.en[id];
      if (!own) {
        console.log(`  ${id} is not on ${page}`);
        continue;
      }
      const act = campaign.areas[id].act;
      const to = campaign.areas[id].to ?? connected?.[id] ?? own.to.map((c) => idOf(decodeURIComponent(c.page).replace(/_/g, " "), act)).filter(Boolean);
      const seen = new Set();
      const bosses = own.bosses.filter((b) => !seen.has(b.name) && seen.add(b.name)).map((b) => names((l) => by[l][id]?.bosses.find((x) => x.page === b.page)?.name));
      // a language whose page of the area has not the boss: the boss's own page there
      for (const [i, b] of own.bosses.filter((b, i, all) => all.findIndex((x) => x.name === b.name) === i).entries())
        for (const lang of LANGS.filter((l) => !bosses[i][l])) {
          const title = /<title>(.*) - [^-]*, Path of Exile Wiki/.exec((await get(`https://${site}/${SITES[lang]}/${b.page}`)) ?? "")?.[1];
          if (title) bosses[i][lang] = text(title);
        }
      out.areas[id] = {
        to: [...new Set(to)].filter((x) => x !== id && ids.includes(x)),
        ...(bosses.length ? { bosses } : {}),
        ...(points.en.length
          ? {
              points: points.en
                .map((p, i) => ({
                  icon: p.icon,
                  name: names((l) => (points[l].length === points.en.length ? points[l][i].name : undefined)),
                  gives: p.gives.map((g, j) => ({ kind: pointKind(g), text: names((l) => (points[l].length === points.en.length ? (points[l][i].gives[j] ?? (p.gives.length === 1 ? points[l][i].item[0] : undefined)) : undefined)) })),
                }))
                .filter((p) => p.name.en),
            }
          : {}),
        ...(recipes?.[id]?.length ? { recipes: recipes[id] } : {}),
        // a trial of ascendancy, by its name in Path of Exile 2, as poenavi's guide to the area marks it in Path of Exile
        ...(/^(The )?Trial of /.test(campaign.areas[id].name.en) || JSON.stringify(guide.areas[id] ?? {}).match(/@[^"]+/g)?.some((k) => guide.texts[k.slice(1)]?.en?.includes("[trial]")) ? { trial: true } : {}),
      };
    }
  });
  // what a point gives, where a language's page of it does not say: as another point's says the same
  const gives = Object.values(out.areas).flatMap((a) => a.points ?? []).flatMap((p) => p.gives);
  for (const g of gives) for (const lang of LANGS) g.text[lang] ??= gives.find((x) => x.text.en === g.text.en && x.text[lang])?.text[lang];
  // an area made again as the story moves on (`of`) is one place with the first: what is in either is in it, but a form
  // no way leads to (a trial's floors) is only that place's name
  const place = (id) => campaign.areas[id].of ?? id;
  const words = (list) => list.filter((x, i) => list.findIndex((y) => (y.name ?? y).en === (x.name ?? x).en && y.icon === x.icon) === i);
  for (const id of ids.filter((x) => campaign.areas[x].of)) {
    const [a, b] = [out.areas[place(id)], out.areas[id]];
    delete out.areas[id];
    if (!a || !b?.to.length) continue;
    a.to.push(...b.to);
    for (const k of ["bosses", "points"]) if (b[k]) a[k] = words([...(a[k] ?? []), ...b[k]]);
  }
  for (const [id, a] of Object.entries(out.areas)) a.to = [...new Set(a.to.map(place))].filter((x) => x !== id);
  // a way out is one both ways
  for (const [id, a] of Object.entries(out.areas)) for (const x of a.to) if (out.areas[x] && !out.areas[x].to.includes(id)) out.areas[x].to.push(id);

  for (const act of acts) {
    const byLang = {};
    for (const lang of LANGS) byLang[lang] = questsOf(await get(`https://${site}/${SITES[lang]}/Act_${act}`), act);
    await each([...byLang.en], async ([page, quest]) => {
      const html = await get(`https://${site}/us/${page}`);
      const steps = html ? stepAreas(html) : [];
      // where it is finished: the last of its steps' areas that is no town (the reward is then had in town)
      const played = steps.map((s) => s.map((n) => idOf(n, act)).filter((id) => id && campaign.areas[id].act === act && !campaign.areas[id].town).map(place)).filter((s) => s.length);
      // the areas it has steps in; one named with no level ("The Chamber of Sins") is each of its levels
      const levels = steps.flat().flatMap((n) => ids.filter((id) => campaign.areas[id].act === act && campaign.areas[id].name.en.startsWith(`${n} Level `)));
      for (const id of [...played.flat(), ...levels]) out.areas[place(id)][quest.kind === "Normal" ? "story" : "optional"] = true;
      const last = played.at(-1);
      if (!last) return;
      const rewards = quest.reward
        .map((r, i) => ({
          kind: kindOf(r.words, r.link),
          book: /^Book of/.test(r.words),
          own: /QuestItem/.test(r.link),
          text: names((l) => {
            const list = byLang[l].get(page)?.reward ?? [];
            return list.length === quest.reward.length ? list[i].words : undefined;
          }),
        }))
        .filter((r, _, all) => !(r.book && all.some((x) => x.kind === "passive")));
      quest.pictures.forEach((p, i) => {
        if (rewards.some((r) => r.kind === p.kind)) return;
        // a permanent benefit whose own item the line names is that item
        const item = p.kind === "bonus" && rewards.find((r) => r.kind === "item" && r.own);
        if (item) item.kind = "bonus";
        else rewards.push({ kind: p.kind, text: names((l) => byLang[l].get(page)?.pictures[i]?.words) });
      });
      const key = `${act}:${page}`;
      out.quests[key] = { name: names((l) => byLang[l].get(page)?.name), ...(quest.kind === "Optional" ? { optional: true } : {}), ...(rewards.length ? { rewards: rewards.map(({ kind, text }) => ({ kind, text })) } : {}) };
      for (const id of new Set(last)) (out.areas[id].quests ??= []).push(key);
    });
  }
  for (const a of Object.values(out.areas)) if (a.story) delete a.optional;
  const order = Object.keys(campaign.areas);
  out.areas = Object.fromEntries(Object.entries(out.areas).sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0])));
  out.quests = Object.fromEntries(Object.entries(out.quests).sort((a, b) => a[0].localeCompare(b[0], "en", { numeric: true })));
  for (const a of Object.values(out.areas)) a.quests?.sort((x, y) => x.localeCompare(y));
  writeFileSync(new URL(`facts-${game}.json`, DATA), JSON.stringify(out) + "\n");
  const all = Object.values(out.areas);
  for (const g of gives) for (const lang of LANGS) if (!g.text[lang]) console.log(`  "${g.text.en}" is not said in ${lang}`);
  console.log(
    `facts-${game}.json: ${all.length} of ${ids.length} areas, ${Object.keys(out.quests).length} quests, ${all.filter((a) => a.bosses).length} areas with bosses, ${all.flatMap((a) => a.points ?? []).length} points, ${all.filter((a) => a.trial).length} trials`,
  );
  for (const [id, a] of Object.entries(out.areas)) if (!a.to.length && !campaign.areas[id].mission) console.log(`  ${id} ${campaign.areas[id].name.en} leads nowhere`);
}

/** The crafting bench's recipes in each language, by their English names: the bench's rows are the same in each. */
async function recipeNames() {
  const rows = {};
  for (const lang of LANGS) rows[lang] = [...(await get(`https://poedb.tw/${SITES[lang]}/Crafting_Bench`)).matchAll(/title="([^"]*)" class="fas fa-info-circle float-end"><\/span><a class="WorldAreas"[^>]*href="([^"]*)"/g)].map((m) => ({ name: text(m[1]), area: m[2] }));
  for (const lang of LANGS) if (rows[lang].length !== rows.en.length || rows[lang].some((r, i) => r.area !== rows.en[i].area)) throw new Error(`the crafting bench in ${lang} is not the English one's`);
  // its rank is of the bench's own list ("Physical Damage - Rank 3")
  const bare = (s) => s.replace(/\s*[-–－]\s*((Rank|等级|階級)\s*\d+|\d+단계)$/, "");
  return new Map(rows.en.map((r, i) => [r.name, names((l) => bare(rows[l][i].name))]));
}

if (only === "poe2") await facts("poe2", "poe2db.tw");
else {
  const exile = JSON.parse(await get(`${EXILE_LEVELING}/areas.json`));
  const RECIPES = await recipeNames();
  const recipesOf = (a) =>
    a.crafting_recipes.map((r) => {
      const known = RECIPES.get(r);
      if (!known) throw new Error(`the recipe ${r} is not on poedb's crafting bench`);
      return known;
    });
  await facts(
    "poe1",
    "poedb.tw",
    Object.fromEntries(Object.values(exile).map((a) => [a.id, a.connection_ids])),
    Object.fromEntries(Object.values(exile).map((a) => [a.id, recipesOf(a)])),
  );
}
