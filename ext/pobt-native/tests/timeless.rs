// The timeless jewel tool's operations (service/timeless.lua) on a real Path of Building: skipped without POB_DIR.
use pobt_native::host::service::{request, start, status};
use serde_json::{json, Value};
use std::path::PathBuf;

fn block<F: std::future::Future>(f: F) -> F::Output {
    tokio::runtime::Builder::new_current_thread().build().unwrap().block_on(f)
}

fn answer(op: &str, args: Value) -> Value {
    let answer = block(request(op.into(), args.to_string()));
    serde_json::from_str(&answer).unwrap_or_else(|_| panic!("{op}: {answer}"))
}

fn call(op: &str, args: Value) -> Value {
    let v = answer(op, args);
    assert!(v.get("err").is_none(), "{op}: {v}");
    v["ok"].clone()
}

#[test]
fn timeless() {
    let Some(dir) = std::env::var_os("POB_DIR") else {
        eprintln!("skipped: no POB_DIR");
        return;
    };
    let xml = std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../../src/editor/testdata/build.xml")).unwrap();
    assert_eq!(start(PathBuf::from(dir)), "");
    while status().contains("\"loading\"") {
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    call("open", json!({ "xml": xml }));
    let saved = call("export", json!({}))["xml"].clone();

    // POB's choices: six jewels, their conquerors, the sockets, the nodes to look for
    let o = call("timeless.options", json!({ "type": 1 }));
    assert_eq!(o["types"].as_array().unwrap().len(), 6, "{}", o["types"]);
    assert_eq!(o["conquerors"].as_array().unwrap().len(), 4);
    let sockets = o["sockets"].as_array().unwrap();
    assert!(sockets.len() > 15, "{sockets:?}");
    assert!(sockets.iter().all(|s| s["x"].is_number() && s["y"].is_number()) && sockets.iter().any(|s| s["x"].as_f64() != Some(0.0)), "{sockets:?}");
    assert!(o["mods"].as_array().unwrap().len() > 20);
    println!("sockets: {}", sockets.iter().map(|s| s["label"].as_str().unwrap()).collect::<Vec<_>>().join(", "));
    let lp = call("timeless.options", json!({ "type": 2 }));
    let mods = lp["mods"].as_array().unwrap();
    println!("lethal pride mods: {}", mods.iter().map(|m| m["id"].as_str().unwrap()).collect::<Vec<_>>().join(" "));
    assert_eq!(lp["seed"]["min"], 10000);

    // one jewel: an allocated socket if the build has one
    let socket = sockets.iter().find(|s| s["allocated"] == true).unwrap_or(&sockets[1]);
    let sid = socket["id"].as_i64().unwrap();
    let t = std::time::Instant::now();
    let p = call("timeless.preview", json!({ "type": 2, "conqueror": 2, "seed": 12345, "socket": sid }));
    println!("preview in {:?}: {} nodes", t.elapsed(), p["nodes"].as_array().unwrap().len());
    if std::env::var_os("POBT_TEST_VERBOSE").is_some() {
        println!("{}", serde_json::to_string_pretty(&p).unwrap());
    }
    let nodes = p["nodes"].as_array().unwrap();
    assert!(nodes.iter().any(|n| n["kind"] == "notable" && n["changed"] == true), "{p}");
    assert!(nodes.iter().any(|n| n["kind"] == "small" && n["lines"].as_array().unwrap().iter().any(|l| l.as_str().unwrap().contains("Strength"))), "{p}");
    assert!(!p["changes"].as_array().unwrap().is_empty(), "{p}");
    println!("changes: {:?}", p["changes"]);
    let bad = answer("timeless.preview", json!({ "type": 2, "conqueror": 2, "seed": 5, "socket": sid }));
    assert!(bad["err"].as_str().unwrap().contains("10000"), "{bad}");
    assert_eq!(call("export", json!({}))["xml"], saved, "the preview changed the build");

    // POB's search over one socket, then all of them
    let rows = json!([{ "id": mods.iter().find(|m| m["total"].is_null()).unwrap()["id"], "w1": 1, "w2": 0, "min": 0 }]);
    let one = call("timeless.searchStart", json!({ "type": 2, "conqueror": 1, "socket": sid, "rows": rows }));
    let t = std::time::Instant::now();
    let step = call("timeless.searchStep", json!({ "job": one["job"] }));
    println!("one socket in {:?}: {step}", t.elapsed());
    assert_eq!(step["finished"], true);
    let res = call("timeless.results", json!({ "job": one["job"], "limit": 5 }));
    println!("{}", res["results"][0]);
    assert!(res["count"].as_i64().unwrap() > 0, "{res}");
    let first = &res["results"][0];
    assert!(first["total"].as_f64().unwrap() >= res["results"][1]["total"].as_f64().unwrap_or(0.0));

    let trade = call("timeless.trade", json!({ "job": one["job"], "league": "Standard", "tradeType": 1, "start": 1 }));
    println!("{trade}");
    assert!(trade["url"].as_str().unwrap().starts_with("https://www.pathofexile.com/trade/search/Standard/"), "{trade}");
    let qq = call("timeless.trade", json!({ "job": one["job"], "league": "Standard", "site": "tencent", "start": 2, "finish": 3 }));
    println!("{qq}");
    assert!(qq["url"].as_str().unwrap().starts_with("https://poe.game.qq.com/trade/search/Standard?q="), "{qq}");
    assert_eq!(qq["finish"], 3);
    // every other realm's site, as the market chosen in POBT sends its host
    for host in ["https://poe.game.qq.com/", "https://pathofexile.tw/", "https://poe.kakaogames.com/"] {
        let t = call("timeless.trade", json!({ "job": one["job"], "league": "Standard", "host": host, "start": 1 }));
        let url = t["url"].as_str().unwrap();
        assert!(url.starts_with(&format!("{host}trade/search/Standard?q=")), "{t}");
        assert!(url.contains("%22stats%22"), "{t}");
    }
    let pc = call("timeless.trade", json!({ "job": one["job"], "league": "Standard", "host": "https://www.pathofexile.com/", "start": 1 }));
    assert!(pc["url"].as_str().unwrap().starts_with("https://www.pathofexile.com/trade/search/Standard/"), "{pc}");

    let all = call("timeless.searchStart", json!({ "type": 2, "conqueror": 1, "socket": -1, "rows": rows }));
    let t = std::time::Instant::now();
    loop {
        let step = call("timeless.searchStep", json!({ "job": all["job"] }));
        if step["finished"] == true {
            println!("all sockets in {:?}: {step}", t.elapsed());
            break;
        }
    }
    let res = call("timeless.results", json!({ "job": all["job"], "limit": 3 }));
    println!("{}", res["results"]);
    assert_eq!(call("export", json!({}))["xml"], saved, "the search changed the build");
    // a stopped search answers no more
    call("timeless.cancel", json!({}));
    assert!(answer("timeless.searchStep", json!({ "job": all["job"] }))["err"].is_string());

    // one jewel's trade link
    let seed = call("timeless.trade", json!({ "type": 2, "conqueror": 2, "seed": 12345, "socket": sid, "league": "Standard" }));
    assert!(seed["url"].as_str().unwrap().contains("/trade/search/Standard/"), "{seed}");

    // Glorious Vanity, every node of a socket weighed: POB's fallback weights from the build, then its search
    let t = std::time::Instant::now();
    let fallback = call("timeless.generate", json!({ "type": 1, "conqueror": 1, "socket": sid, "mode": 1 }));
    let text = fallback["text"].as_str().unwrap();
    println!("fallback weights in {:?}: {} lines", t.elapsed(), text.lines().count());
    assert!(text.lines().count() > 3, "{fallback}");
    let rows: Vec<Value> = text
        .lines()
        .map(|l| {
            let p: Vec<&str> = l.split(", ").collect();
            json!({ "id": p[0], "w1": p[1].parse::<f64>().unwrap_or(0.0), "w2": p[2].parse::<f64>().unwrap_or(0.0), "min": 0 })
        })
        .collect();
    let gv = call("timeless.searchStart", json!({ "type": 1, "conqueror": 1, "socket": sid, "fallback": rows }));
    let t = std::time::Instant::now();
    let step = call("timeless.searchStep", json!({ "job": gv["job"] }));
    println!("glorious vanity, one socket in {:?}: {step}", t.elapsed());
    println!("{}", call("timeless.results", json!({ "job": gv["job"], "limit": 1 }))["results"]);
    assert_eq!(call("export", json!({}))["xml"], saved, "generating weights changed the build");

    // placing the jewel: it goes in the socket when the build has it allocated
    let placed = call("timeless.place", json!({ "type": 2, "conqueror": 2, "seed": first["seed"], "socket": first["socket"] }));
    println!("placed: {placed}");
    call("settle", json!({}));
    let after = call("export", json!({}))["xml"].as_str().unwrap().to_string();
    assert!(after.contains("Lethal Pride"), "the jewel is not in the build");
}
