// The translation check's AI fill over what trcheck_corpus found: the lines of TR_MISSING (`{ "<build>": [lines] }`)
// given to the AI (TR_AGENT: claude by default) as the build editor's "Translate with AI" gives them, a build's lines
// in parts of at most TR_CHUNK (80), one after another; each part's rows checked and kept in trs/<TR_LANGUAGE>/
// POBT-ai.csv as the screen keeps them (trfill.rs). Skipped without TR_MISSING; it is a tool, not a check:
//   TR_MISSING=missing.json cargo test --test trfill_corpus -- --nocapture
use pobt_native::trfill::{self, Request};
use std::collections::BTreeMap;
use std::time::{Duration, Instant};

#[test]
fn trfill_corpus() {
    let Some(file) = std::env::var_os("TR_MISSING") else {
        eprintln!("skipped: no TR_MISSING");
        return;
    };
    let language = std::env::var("TR_LANGUAGE").unwrap_or_else(|_| "zh-rCN".into());
    let agent = std::env::var("TR_AGENT").unwrap_or_else(|_| "claude".into());
    let chunk: usize = std::env::var("TR_CHUNK").ok().and_then(|c| c.parse().ok()).unwrap_or(80);
    let missing: BTreeMap<String, Vec<String>> = serde_json::from_slice(&std::fs::read(&file).unwrap()).unwrap();
    let parts: Vec<(String, Vec<String>)> =
        missing.iter().flat_map(|(build, lines)| lines.chunks(chunk).map(|c| (build.clone(), c.to_vec())).collect::<Vec<_>>()).collect();
    let total = parts.len();
    let (mut kept, mut failed) = (0, 0);
    for (i, (build, lines)) in parts.into_iter().enumerate() {
        let t = Instant::now();
        let n = lines.len();
        assert!(trfill::start(Request { agent: agent.clone(), language: language.clone(), build: build.clone(), lines }), "a fill is running");
        let p = loop {
            std::thread::sleep(Duration::from_secs(2));
            let p = trfill::progress().expect("the fill's progress");
            if p.state != "running" {
                break p;
            }
        };
        if p.error.is_empty() {
            let k = p.report["kept"].as_u64().unwrap_or(0) as usize;
            kept += k;
            eprintln!("[{}/{total}] {build}: {n} lines, {k} rows kept ({:.0?}) {}", i + 1, t.elapsed(), p.report["file"].as_str().unwrap_or(""));
        } else {
            failed += 1;
            eprintln!("[{}/{total}] {build}: {n} lines, failed: {} ({:.0?})", i + 1, p.error, t.elapsed());
        }
    }
    eprintln!("{kept} rows kept, {failed} parts failed of {total}");
}
