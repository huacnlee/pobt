//! A trade search made for the official site (Path of Building's and POBT's: its English names, its stat ids) as
//! Tencent's sites (poe.game.qq.com) take it. Their items are named in Chinese, and a search by a name they do not list
//! finds nothing ("Unknown item name"): a unique's name and an item's or a gem's type are put in Tencent's words
//! (names.rs). Their stats are the official site's ids, less a few of its newest, and one they do not list fails the
//! whole search ("Unknown stat provided"): those are left out (trade_stats.rs). Their listing statuses are fewer (only
//! "securable", instant buyout): a status they do not list finds nothing, and is put as one they do.

use serde_json::Value;

/// `query` (the site's JSON, `{ query, sort }`) for Tencent's site of `game` (`"poe1"`, `"poe2"`); `translate` is the
/// translation of POB's screens, for a name Tencent's lists have not. Anything not JSON comes back as it is.
pub fn tencent_query(game: &str, query: &str, translate: impl Fn(&str) -> Option<String>) -> String {
    let Ok(mut v) = serde_json::from_str::<Value>(query) else { return query.to_string() };
    let Some(q) = v.get_mut("query").and_then(Value::as_object_mut) else { return query.to_string() };
    let name = |english: &str, kind: &str| crate::names::game_name(game, "zh-rCN", english, Some(kind), &translate);
    if let Some(n) = q.get("name").and_then(Value::as_str) {
        let zh = name(n, "unique");
        q.insert("name".into(), zh.into());
    }
    match q.get_mut("type") {
        Some(Value::String(t)) => *t = name(t, "type"),
        // a transfigured gem: its gem, with the discriminator
        Some(Value::Object(t)) => {
            if let Some(Value::String(option)) = t.get_mut("option") {
                *option = name(option, "gem");
            }
        }
        _ => {}
    }
    if let Some(Value::String(status)) = q.get_mut("status").and_then(|s| s.get_mut("option")) {
        *status = crate::trade_stats::tencent_status(game, status);
    }
    if let (Some(ids), Some(groups)) = (crate::trade_stats::tencent_stat_ids(game), q.get_mut("stats").and_then(Value::as_array_mut)) {
        groups.retain_mut(|group| {
            let Some(filters) = group.get_mut("filters").and_then(Value::as_array_mut) else { return true };
            let had = filters.len();
            filters.retain(|f| f["id"].as_str().is_none_or(|id| ids.contains(id)));
            // a group whose every stat is gone would find nothing (a count) or everything (a weighted sum)
            had == 0 || !filters.is_empty()
        });
    }
    v.to_string()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn tencent(game: &str, query: Value) -> Value {
        serde_json::from_str(&tencent_query(game, &query.to_string(), |_| None)).unwrap()
    }

    #[test]
    fn names_an_english_search_in_tencent_s_words() {
        if crate::trs::dir("zh-rCN/tencent").is_none() {
            eprintln!("no trs folder: skipped");
            return;
        }
        // a unique of an English build, by its name and base, as POB's "Buy similar" searches it
        let q = tencent("poe1", json!({ "query": { "status": { "option": "online" }, "name": "Cospri's Will", "type": "Assassin's Garb",
            "stats": [{ "type": "and", "filters": [] }] }, "sort": { "price": "asc" } }));
        assert_eq!(q["query"]["name"], "卡斯普里意志");
        // "online" (or "any", offline sellers too) is not a status Tencent's site lists: its instant buyout is
        assert_eq!(q["query"]["status"]["option"], "securable");
        assert_eq!(tencent("poe1", json!({ "query": { "status": { "option": "any" } } }))["query"]["status"]["option"], "securable");
        assert_eq!(q["query"]["type"], "刺客之装");
        assert_eq!(q["sort"], json!({ "price": "asc" }));
        // a base: rare items are searched by it
        assert_eq!(tencent("poe1", json!({ "query": { "type": "Leather Belt" } }))["query"]["type"], "皮革腰带");
        // gems: a support, an awakened one, a Vaal one, a transfigured one by its gem and discriminator
        assert_eq!(tencent("poe1", json!({ "query": { "type": "Spell Echo Support" } }))["query"]["type"], "施法回响（辅）");
        assert_eq!(tencent("poe1", json!({ "query": { "type": "Awakened Hextouch Support" } }))["query"]["type"], "蛊咒（强辅）");
        assert_eq!(tencent("poe1", json!({ "query": { "type": "Vaal Double Strike" } }))["query"]["type"], "瓦尔：双重打击");
        let gem = tencent("poe1", json!({ "query": { "type": { "option": "Arc", "discriminator": "alt_y" } } }));
        assert_eq!(gem["query"]["type"], json!({ "option": "电弧", "discriminator": "alt_y" }));
        // the special searches of POB's weighted search
        let mega = tencent("poe1", json!({ "query": { "name": "Megalomaniac", "type": "Medium Cluster Jewel" } }));
        assert_eq!((mega["query"]["name"].as_str(), mega["query"]["type"].as_str()), (Some("妄想症"), Some("中型星团珠宝")));
        // Path of Exile 2: its own names, "Briarpatch" a unique and a gem
        let two = tencent("poe2", json!({ "query": { "name": "Briarpatch", "type": "Laced Boots" } }));
        assert_eq!(two["query"]["name"], "荆皮护靴");
        assert_eq!(tencent("poe2", json!({ "query": { "type": "Briarpatch" } }))["query"]["type"], "荆刺之缚");
    }

    #[test]
    fn leaves_out_the_stats_tencent_has_not() {
        if crate::trs::dir("zh-rCN/tencent").is_none() {
            eprintln!("no trs folder: skipped");
            return;
        }
        // POB's weighted search: "+# to maximum Life", total fire resistance, and "#% of Physical Damage Leeched by
        // Enemy as Life", which the official site has and Tencent's not yet
        let q = tencent("poe1", json!({ "query": { "status": { "option": "securable" },
            "filters": { "type_filters": { "filters": { "category": { "option": "armour.chest" }, "rarity": { "option": "nonunique" } } } },
            "stats": [
                { "type": "weight", "value": { "min": 120 }, "filters": [
                    { "id": "explicit.stat_3299347043", "value": { "weight": 1.5 } },
                    { "id": "pseudo.pseudo_total_fire_resistance", "value": { "weight": 0.8 } },
                    { "id": "explicit.stat_3423022686", "value": { "weight": -0.2 } } ] },
                { "type": "and", "filters": [] },
                { "type": "count", "value": { "min": 1 }, "filters": [{ "id": "explicit.stat_334180828" }] } ] },
            "sort": { "statgroup.0": "desc" } }));
        let groups = q["query"]["stats"].as_array().unwrap();
        let ids: Vec<&str> = groups[0]["filters"].as_array().unwrap().iter().map(|f| f["id"].as_str().unwrap()).collect();
        assert_eq!(ids, ["explicit.stat_3299347043", "pseudo.pseudo_total_fire_resistance"]);
        assert_eq!(groups[0]["value"], json!({ "min": 120 }));
        // the empty "and" stays; the count of only a stat Tencent has not goes
        assert_eq!(groups.len(), 2);
        assert_eq!(q["query"]["filters"]["type_filters"]["filters"]["category"]["option"], "armour.chest");
        assert_eq!(q["sort"], json!({ "statgroup.0": "desc" }));
    }

    #[test]
    fn not_json_is_left_as_it_is() {
        assert_eq!(tencent_query("poe1", "not json", |_| None), "not json");
        assert_eq!(tencent_query("poe1", "{\"sort\":{}}", |_| None), "{\"sort\":{}}");
    }
}
