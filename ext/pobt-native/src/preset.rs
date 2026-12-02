//! POBT Pro as a release ships it: the signed package of Pro for that POBT, its update manifest (`latest.json`) and the
//! manifest's signature (`latest.json.sig`), in the `pro` folder beside the program (`Contents/Resources/pro` in a
//! macOS bundle), where `.github/workflows/release.yml` puts the ones published on the release `pro-v<version>`.
//!
//! NSH runs a package only from what `nsh/updater`'s `downloadPackage` put in the app's data folder, and has no way to
//! ship one with the app: so the app installs this one as it installs a download, through the same checks. [`feed`]
//! serves the folder on this machine's loopback, and the app's code asks `checkForPackage` with its manifest's URL
//! (plain HTTP is allowed on loopback), which checks the manifest's signature with the update key, then
//! `downloadPackage`, which checks the package's against the roots in nsh.json (src/pro/Pro.tsx).

use std::{
    io::{BufRead, BufReader, Write},
    net::{TcpListener, TcpStream},
    path::{Path, PathBuf},
    sync::OnceLock,
    time::Duration,
};

/// The `pro` folder beside the program holding a manifest, or in a macOS bundle's `Contents/Resources`.
pub fn root() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    let dir = exe.parent()?;
    [dir.join("pro"), dir.join("../Resources/pro")].into_iter().find(|d| d.join("latest.json").is_file())
}

/// The URL of the bundled manifest, served from this machine for this run; None with no `pro` folder (a development
/// run, or a release made while Pro had no package for its version).
pub fn feed() -> Option<String> {
    static FEED: OnceLock<Option<String>> = OnceLock::new();
    FEED.get_or_init(|| {
        let root = root()?;
        let listener = TcpListener::bind(("127.0.0.1", 0)).map_err(|e| log::warn!("pro preset: {e}")).ok()?;
        let port = listener.local_addr().ok()?.port();
        std::thread::spawn(move || {
            for stream in listener.incoming().flatten() {
                let root = root.clone();
                std::thread::spawn(move || {
                    if let Err(e) = answer(stream, &root) {
                        log::warn!("pro preset: {e}");
                    }
                });
            }
        });
        Some(format!("http://127.0.0.1:{port}/latest.json"))
    })
    .clone()
}

/// The file a request line asks for: a plain name in the folder, nothing above or below it.
fn requested(line: &str) -> Option<&str> {
    let mut parts = line.split_whitespace();
    if parts.next()? != "GET" {
        return None;
    }
    let name = parts.next()?.strip_prefix('/')?;
    let name = name.split(['?', '#']).next()?;
    let plain = !name.is_empty() && !name.starts_with('.') && name.chars().all(|c| c.is_ascii_alphanumeric() || "._-".contains(c));
    plain.then_some(name)
}

/// Answers one request with the whole file (a range asked for is ignored: the updater then reads from the start).
fn answer(mut stream: TcpStream, root: &Path) -> std::io::Result<()> {
    stream.set_read_timeout(Some(Duration::from_secs(10)))?;
    let mut reader = BufReader::new(stream.try_clone()?);
    let mut line = String::new();
    reader.read_line(&mut line)?;
    // the rest of the head, up to its blank line
    let mut header = String::new();
    while reader.read_line(&mut header)? > 2 {
        header.clear();
    }
    match requested(&line).and_then(|name| std::fs::read(root.join(name)).ok()) {
        Some(body) => {
            write!(stream, "HTTP/1.1 200 OK\r\nContent-Type: application/octet-stream\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", body.len())?;
            stream.write_all(&body)
        }
        None => stream.write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Read;

    #[test]
    fn asks_only_for_plain_names_in_the_folder() {
        assert_eq!(requested("GET /latest.json HTTP/1.1\r\n"), Some("latest.json"));
        assert_eq!(requested("GET /pobt-pro-0.8.0-800001.nshpkg HTTP/1.1"), Some("pobt-pro-0.8.0-800001.nshpkg"));
        assert_eq!(requested("GET /latest.json.sig?x=1 HTTP/1.1"), Some("latest.json.sig"));
        assert_eq!(requested("GET /../nsh.json HTTP/1.1"), None);
        assert_eq!(requested("GET /a/b HTTP/1.1"), None);
        assert_eq!(requested("GET /..%2fx HTTP/1.1"), None);
        assert_eq!(requested("GET / HTTP/1.1"), None);
        assert_eq!(requested("POST /latest.json HTTP/1.1"), None);
    }

    #[test]
    fn serves_the_folder_s_files() {
        let dir = std::env::temp_dir().join(format!("pobt-preset-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("latest.json"), b"{}").unwrap();
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        let root = dir.clone();
        std::thread::spawn(move || {
            for stream in listener.incoming().flatten().take(2) {
                answer(stream, &root).unwrap();
            }
        });
        let get = |path: &str| {
            let mut s = TcpStream::connect(("127.0.0.1", port)).unwrap();
            write!(s, "GET {path} HTTP/1.1\r\nHost: x\r\nRange: bytes=1-\r\n\r\n").unwrap();
            let mut out = String::new();
            s.read_to_string(&mut out).unwrap();
            out
        };
        let found = get("/latest.json");
        assert!(found.starts_with("HTTP/1.1 200 OK"), "{found}");
        assert!(found.ends_with("\r\n\r\n{}"), "{found}");
        assert!(get("/missing.json").starts_with("HTTP/1.1 404"));
        let _ = std::fs::remove_dir_all(dir);
    }
}
