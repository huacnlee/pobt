use super::*;

const RULE: &str = "Show # test\n Class == \"Stackable Currency\"\n BaseType == \"Divine Orb\" \"Other\" \"Mirror of Kalandra\"\n StackSize >= 2\n PlayAlertSound 6 210\n Continue\nHide\n PlayAlertSound 1 100\n";
const CUSTOM: &str = r#"{"custom":true,"auto":true}"#;

#[test]
fn exact_groups() {
    let (body, used) = render(RULE);
    assert_eq!(used.len(), 2);
    assert!(body.contains(
        "\"Divine Orb\"\n StackSize >= 2\n\tCustomAlertSound \"sounds\\6veryvaluable.mp3\" 210"
    ));
    assert!(body.contains("\"Other\"\n StackSize >= 2\n PlayAlertSound 6 210"));
    assert_eq!(body.matches("Continue").count(), 3);
    assert!(body.ends_with("Hide\n PlayAlertSound 1 100\n"));
    let partial = RULE.replace("BaseType ==", "BaseType");
    assert_eq!(render(&partial).0, partial);
}

/// A name one client lacks is left out, a rule with none left goes, and the rest stays as it was.
#[test]
fn bases_a_client_lacks() {
    let source = "# head\nShow # a\n\tBaseType == \"Gold Ring\" \"New Ring\"\n\tSetFontSize 40\nShow\n\tBaseType == \"New Ring\"\n\tContinue\n\n# next\nHide\n\tBaseType \"Ring\"\n\tClass \"Rings\"\n";
    // in no order: the game's names are sorted before they are in lower case
    let old = vec!["iron ring".to_string(), "gold ring".to_string()];
    let new = vec!["zeal".to_string(), "new ring".to_string(), "a".to_string(), "gold ring".to_string()];
    assert_eq!(compatible(source, &[]), source);
    assert_eq!(compatible(source, std::slice::from_ref(&new)), source);
    assert_eq!(
        compatible(source, &[new, old]),
        "# head\nShow # a\n\tBaseType == \"Gold Ring\"\n\tSetFontSize 40\n\n# next\nHide\n\tBaseType \"Ring\"\n\tClass \"Rings\"\n"
    );
}

/// NeverSink's filters of today against the games installed here.
#[test]
#[ignore = "requires GitHub and an installed game"]
fn live_bases() {
    for game in ["poe1", "poe2"] {
        let start = std::time::Instant::now();
        let clients = client_bases(game);
        println!("{game}: {} clients in {:?}", clients.len(), start.elapsed());
        for level in 0..LEVELS.len() {
            let source = fetch(game, level).unwrap();
            let body = compatible(&source, &clients);
            println!("{game} {level}: {} -> {} lines", source.lines().count(), body.lines().count());
            assert_eq!(body, compatible(&body, &clients));
            // only names a client lacks are gone
            let quoted = |text: &str| -> BTreeSet<String> {
                text.lines()
                    .filter(|l| tokens(l).next() == Some("BaseType") && l.contains("=="))
                    .flat_map(|l| l.split('"').skip(1).step_by(2).map(str::to_lowercase).collect::<Vec<_>>())
                    .collect()
            };
            let kept = quoted(&body);
            for name in quoted(&source).difference(&kept) {
                assert!(clients.iter().any(|c| !c.contains(name)), "{name} is in every client");
            }
            assert!(clients.is_empty() || !body.contains("BaseType == \"\""));
        }
    }
}

fn audio(value: &str) -> Result<Vec<u8>, String> {
    let mut zip = zip::ZipWriter::new(std::io::Cursor::new(Vec::new()));
    for name in PACK.files.values() {
        zip.start_file(name, zip::write::SimpleFileOptions::default())
            .unwrap();
        zip.write_all(value.as_bytes()).unwrap();
    }
    Ok(zip.finish().unwrap().into_inner())
}

#[test]
fn subscription() {
    let root = std::env::temp_dir().join(format!("pobt-filters-{}", std::process::id()));
    fs::create_dir(&root).unwrap();
    for game in ["poe1", "poe2"] {
        let skip = |_: &str, _| panic!("unexpected download");
        let silent = || panic!("unexpected audio download");
        run("zh-rCN", &root, game, "startup", skip, silent).unwrap();
        let folder = run("zh-rCN", &root, game, "directory", skip, silent).unwrap();
        let expected = root.join(if game == "poe1" {
            "Path of Exile"
        } else {
            "Path of Exile 2"
        });
        assert_eq!(folder["path"], json!(expected));
        assert!(expected.is_dir());
        let first = run(
            "zh-rCN",
            &root,
            game,
            CUSTOM,
            |_, level| Ok(format!("# {level}\n{RULE}")),
            || audio("first"),
        )
        .unwrap();
        assert_eq!(first["count"], 7);
        let dir = Path::new(first["path"].as_str().unwrap());
        let sound = dir.join("sounds/6veryvaluable.mp3");
        assert_eq!(fs::read_to_string(&sound).unwrap(), "first");
        let paths: [_; 7] = std::array::from_fn(|level| {
            dir.join(format!("POBT-{level}-{}.filter", NAMES[1].1[level]))
        });
        assert!(dir.join("POBT-2-开荒通用.filter").exists());
        let check = run(
            "zh-rCN",
            &root,
            game,
            "check",
            |_, level| {
                if level == 4 {
                    Ok(format!("# new\n{RULE}"))
                } else {
                    Ok(format!("# {level}\n{RULE}"))
                }
            },
            silent,
        )
        .unwrap();
        assert_eq!(check["updates"], json!(["POBT-4-异界成型"]));
        assert!(!fs::read_to_string(&paths[4]).unwrap().contains("# new"));
        assert!(
            run(
                "zh-rCN",
                &root,
                game,
                "startup",
                |_, level| if level == 6 {
                    Err("offline".into())
                } else {
                    Ok("partial".into())
                },
                silent
            )
            .is_err()
        );
        for (i, path) in paths.iter().enumerate() {
            let data = fs::read_to_string(path).unwrap();
            assert!(data.contains(&format!("# {i}\n")) && data.contains("CustomAlertSound"));
        }
        fs::remove_file(&paths[1]).unwrap();
        run(
            "zh-rCN",
            &root,
            game,
            "startup",
            |_, _| Ok(format!("# updated\n{RULE}")),
            || audio("updated"),
        )
        .unwrap();
        assert_eq!(fs::read_to_string(&sound).unwrap(), "updated");
        for path in &paths {
            let data = fs::read_to_string(path).unwrap();
            assert!(data.contains("# updated") && data.contains("CustomAlertSound"));
        }
        run(
            "zh-rCN",
            &root,
            game,
            r#"{"custom":false,"auto":false}"#,
            |_, _| Ok(RULE.into()),
            silent,
        )
        .unwrap();
        run("zh-rCN", &root, game, "startup", skip, silent).unwrap();
        for path in &paths {
            assert!(
                !fs::read_to_string(path)
                    .unwrap()
                    .contains("CustomAlertSound")
            );
        }
        let old = dir.join("POBT-半严格.filter");
        fs::rename(&paths[2], &old).unwrap();
        let english = run(
            "en",
            &root,
            game,
            r#"{"auto":true,"custom":false}"#,
            |_, _| Ok(RULE.into()),
            silent,
        )
        .unwrap();
        assert!(!old.exists());
        assert_eq!(english["names"][2], "POBT-2-League Start");
        assert!(!paths[2].exists());
        run(
            "zh-rCN",
            &root,
            game,
            "startup",
            |_, _| Ok(RULE.into()),
            silent,
        )
        .unwrap();
        assert!(!dir.join("POBT-2-League Start.filter").exists());
        assert!(paths[2].is_file());
        fs::write(&paths[3], "user edit").unwrap();
        assert!(run("zh-rCN", &root, game, CUSTOM, skip, silent).is_err());
        assert_eq!(fs::read_to_string(&paths[3]).unwrap(), "user edit");
    }
    fs::remove_dir_all(root).unwrap();
}

#[test]
#[ignore = "requires GitHub"]
fn live() {
    let root = std::env::temp_dir().join(format!("pobt-live-{}", std::process::id()));
    fs::create_dir(&root).unwrap();
    for game in ["poe1", "poe2"] {
        let first = run("zh-rCN", &root, game, CUSTOM, fetch, download_sounds).unwrap();
        let cached = crate::images::cache_dir().join("filters/sounds.cache");
        let modified = fs::metadata(&cached).unwrap().modified().unwrap();
        let check = run("zh-rCN", &root, game, "check", fetch, || {
            panic!("check downloaded audio")
        })
        .unwrap();
        assert_eq!(check["updates"], json!([]));
        let dir = Path::new(first["path"].as_str().unwrap());
        assert_eq!(first["count"], 7);
        assert_eq!(PACK.files.len(), 51);
        assert!(
            PACK.files
                .values()
                .all(|f| dir.join("sounds").join(f).is_file())
        );
        let mut hashes = BTreeSet::new();
        for (level, label) in NAMES[1].1.iter().enumerate() {
            let path = dir.join(format!("POBT-{level}-{label}.filter"));
            hashes.insert(installed(&path).unwrap().unwrap().hash);
            let body = fs::read_to_string(path).unwrap();
            println!(
                "{game} level {level}: {} rules",
                body.matches("CustomAlertSound").count()
            );
            for line in body
                .lines()
                .filter(|l| l.trim_start().starts_with("CustomAlertSound "))
            {
                assert!(
                    dir.join(line.split('"').nth(1).unwrap().replace('\\', "/"))
                        .is_file()
                );
            }
            assert!(body.contains("\\6veryvaluable.mp3"));
            assert!(body.contains("\\mirror-of-kalandra.mp3"));
        }
        assert_eq!(hashes.len(), 7);
        assert_eq!(
            first,
            run("zh-rCN", &root, game, "startup", fetch, download_sounds).unwrap()
        );
        assert_eq!(modified, fs::metadata(&cached).unwrap().modified().unwrap());
    }
    fs::remove_dir_all(root).unwrap();
}
