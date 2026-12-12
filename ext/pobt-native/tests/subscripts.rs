// POB's sub scripts on a POB with no window (host/service.rs `serve`), on a real Path of Building: skipped without
// POB_DIR. What a sub script asks of POB, each call waiting for its answer (POB's update check makes the folders of
// every file it brings, thousands of MakeDir), is answered as it comes, though no request comes meanwhile: it once
// waited for the next request each, and an update stood at "Downloading 379/379" for an hour.
use pobt_native::host::service::{register, request, start, status};
use serde_json::{Value, json};
use std::path::PathBuf;
use std::time::{Duration, Instant};

fn block<F: std::future::Future>(f: F) -> F::Output {
    tokio::runtime::Builder::new_current_thread().build().unwrap().block_on(f)
}

fn call(op: &str, args: Value) -> Value {
    let a = block(request(op.into(), args.to_string()));
    let v: Value = serde_json::from_str(&a).unwrap_or_else(|_| panic!("{op}: {a}"));
    assert!(v.get("err").is_none(), "{op}: {v}");
    v["ok"].clone()
}

// A sub script that asks POB for `n` folders, as UpdateCheck.lua does, then answers how many it made; POB keeps the
// answer as a download's callback does.
const MODULE: &str = r#"
return function(s)
	local ops = { }
	function ops.start(a)
		__subtestDone = nil
		local id = LaunchSubScript([[
			local root, n = ...
			local made = 0
			for i = 1, n do
				if MakeDir(root .. "/" .. i) then made = made + 1 end
			end
			return made
		]], "MakeDir", "", a.root, a.n)
		launch.subScripts[id] = { type = "DOWNLOAD", callback = function(made, err) __subtestDone = made or err end }
		return { }
	end
	function ops.done()
		return { made = __subtestDone or false }
	end
	return ops
end
"#;

#[test]
fn subscripts_answered_between_requests() {
    let Some(dir) = std::env::var_os("POB_DIR") else {
        eprintln!("skipped: no POB_DIR");
        return;
    };
    assert_eq!(start(PathBuf::from(dir)), "");
    while status().contains("\"loading\"") {
        std::thread::sleep(Duration::from_millis(50));
    }
    assert_eq!(register("subtest".into(), MODULE.into()), "");
    let root = std::env::temp_dir().join(format!("pobt-subtest-{}", std::process::id()));
    std::fs::create_dir_all(&root).unwrap();
    let n = 2000;
    call("subtest.start", json!({ "root": root.to_string_lossy().replace('\\', "/"), "n": n }));
    // no request meanwhile: the sub script's calls go on all the same
    let started = Instant::now();
    while std::fs::read_dir(&root).unwrap().count() < n && started.elapsed() < Duration::from_secs(30) {
        std::thread::sleep(Duration::from_millis(50));
    }
    let made = std::fs::read_dir(&root).unwrap().count();
    let took = started.elapsed();
    std::fs::remove_dir_all(&root).ok();
    assert_eq!(made, n, "{made} of {n} folders in {took:?}");
    std::thread::sleep(Duration::from_millis(200));
    assert_eq!(call("subtest.done", json!({}))["made"], n);
}
