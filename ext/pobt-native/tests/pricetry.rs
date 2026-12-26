// An item tried on the build open (service/pricetry.lua) on a real Path of Building for PoE1: skipped without POB_DIR.
// The golden corpus's Earthquake Chieftain, unchanged by it.
use pobt_native::host::service::{register, request, start, status};
use serde_json::{Value, json};
use std::path::{Path, PathBuf};

fn block<F: std::future::Future>(f: F) -> F::Output {
    tokio::runtime::Builder::new_current_thread().build().unwrap().block_on(f)
}

fn call(op: &str, args: Value) -> Value {
    let answer = block(request(op.into(), args.to_string()));
    let v: Value = serde_json::from_str(&answer).unwrap_or_else(|_| panic!("{op}: {answer}"));
    assert!(v.get("err").is_none(), "{op}: {answer}");
    v["ok"].clone()
}

fn worn(text: &str) -> Value {
    let t = std::time::Instant::now();
    let r = call("pricetry.worn", json!({ "text": text }));
    println!("{:?} {r}", t.elapsed());
    r
}

/// The build and what is shown of it; its XML's lines sorted, as POB writes an item's variant bases in no order.
fn state() -> (Value, Value, Vec<String>) {
    let mut xml: Vec<String> = call("export", json!({}))["xml"].as_str().unwrap().lines().map(str::to_string).collect();
    xml.sort();
    (call("summary", json!({}))["revision"].clone(), call("sidebar", json!({})), xml)
}

#[test]
fn an_item_tried_on_the_build() {
    let Some(dir) = std::env::var_os("POB_DIR") else {
        eprintln!("skipped: no POB_DIR");
        return;
    };
    register(
        "probe".into(),
        "return function(s) return { read = function() local o = s.build().calcsTab.mainOutput local f = o.FullDPS or 0 return { f > 0 and f or o.CombinedDPS, o.TotalEHP } end } end".into(),
    );
    assert_eq!(start(PathBuf::from(dir)), "");
    while status().contains("\"loading\"") {
        std::thread::sleep(std::time::Duration::from_millis(50));
    }
    let file = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/golden/corpus/poe1/chieftain-earthquake.xml");
    call("open", json!({ "xml": std::fs::read_to_string(file).unwrap() }));
    call("settle", json!({}));
    let before = state();

    // the game's advanced copy, a mod with nothing POB reads among the others
    let ring = "Item Class: Rings\nRarity: Rare\nDoom Loop\nRuby Ring\n--------\nItem Level: 81\n--------\n{ Implicit Modifier — Elemental, Fire, Resistance }\n+30(20-30)% to Fire Resistance (implicit)\n--------\n{ Prefix Modifier \"Fecund\" (Tier: 3) — Life }\n+78(70-79) to maximum Life\n{ Suffix Modifier \"of the Magma\" (Tier: 3) — Elemental, Fire, Resistance }\n+40(36-41)% to Fire Resistance\n--------\nCorrupted";
    let r = worn(ring);
    assert!(r["slot"].as_str().unwrap().starts_with("Ring "), "{r}");
    assert_eq!(r["unread"], 0);
    assert!(r["dps"].is_number() && r["ehp"].is_number(), "{r}");
    // more life is more effective HP, in the same slot or a better one
    let better = worn(&ring.replace("+78(70-79)", "+500(70-79)"));
    assert!(better["ehp"].as_f64().unwrap() > r["ehp"].as_f64().unwrap(), "{better} {r}");
    let odd = worn(&ring.replace("+40(36-41)% to Fire Resistance", "Grumbles 12 times when nobody listens"));
    assert_eq!(odd["unread"], 1, "{odd}");

    // POB's own words of an item (what a Chinese copy is written as) are the same item
    let own = worn("Rarity: RARE\nItem\nRuby Ring\nItem Level: 81\nImplicits: 1\n+30% to Fire Resistance\n+78 to maximum Life\n+40% to Fire Resistance\nCorrupted");
    assert_eq!((&own["slot"], own["ehp"].as_f64().map(|v| (v * 1e6).round())), (&r["slot"], r["ehp"].as_f64().map(|v| (v * 1e6).round())));

    // what the build cannot wear, or is not judged: nothing
    for text in [
        "Item Class: Quivers\nRarity: Rare\nDoom Loop\nPenetrating Arrow Quiver\n--------\nItem Level: 81\n--------\n+78 to maximum Life",
        "Item Class: Life Flasks\nRarity: Normal\nDivine Life Flask\n--------\nItem Level: 81",
        "Item Class: Rings\nRarity: Rare\nDoom Loop\nNo Such Ring\n--------\nItem Level: 81",
        "hello",
        "",
    ] {
        assert_eq!(worn(text).as_object().map_or(0, |o| o.len()), 0, "{text}");
    }
    assert!(state() == before, "trying an item changed the build");

    // said as POB then has it: the item equipped where it was said to go
    let hits = ring.replace("+40(36-41)% to Fire Resistance", "Adds 100(90-110) to 200(190-210) Physical Damage to Attacks");
    let said = worn(&hits);
    assert!(said["dps"].as_f64().unwrap() > 1.0, "{said}");
    let was = numbers();
    call("items.parse", json!({ "text": hits }));
    call("items.add", json!({ "slot": said["slot"] }));
    call("settle", json!({}));
    let now = numbers();
    for (i, k) in ["dps", "ehp"].into_iter().enumerate() {
        let got = (now[i] / was[i] - 1.0) * 100.0;
        assert!((got - said[k].as_f64().unwrap()).abs() < 1e-3, "{k}: {got} {said}");
    }
}

fn numbers() -> [f64; 2] {
    let v = call("probe.read", json!({}));
    [v[0].as_f64().unwrap(), v[1].as_f64().unwrap()]
}
