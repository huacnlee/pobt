//! The game sites (the official one, Tencent's, Garena's and Kakao's) asked as Chrome asks them: their pages call the
//! same addresses, and a request that does not look like theirs may be refused.

use std::time::Duration;

/// Chrome's major version, in its User-Agent and its client hints alike.
macro_rules! chrome {
    () => {
        "143"
    };
}

#[cfg(target_os = "macos")]
const AGENT: &str = concat!("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/", chrome!(), ".0.0.0 Safari/537.36");
#[cfg(not(target_os = "macos"))]
const AGENT: &str = concat!("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/", chrome!(), ".0.0.0 Safari/537.36");
const PLATFORM: &str = if cfg!(target_os = "macos") { "\"macOS\"" } else { "\"Windows\"" };
const BRANDS: &str = concat!("\"Google Chrome\";v=\"", chrome!(), "\", \"Chromium\";v=\"", chrome!(), "\", \"Not A(Brand\";v=\"24\"");

/// `req` with the headers of a call Chrome makes from `page`, a page of the same site.
pub fn dress(req: ureq::Request, page: &str) -> ureq::Request {
    let language = if page.contains("qq.com") {
        "zh-CN,zh;q=0.9,en;q=0.8"
    } else if page.contains(".tw") {
        "zh-TW,zh;q=0.9,en;q=0.8"
    } else if page.contains("kakaogames") {
        "ko-KR,ko;q=0.9,en;q=0.8"
    } else {
        "en-US,en;q=0.9"
    };
    let post = req.method() == "POST";
    let req = req
        .set("User-Agent", AGENT)
        .set("Accept", "*/*")
        .set("Accept-Language", language)
        .set("Referer", page)
        .set("X-Requested-With", "XMLHttpRequest")
        .set("sec-ch-ua", BRANDS)
        .set("sec-ch-ua-mobile", "?0")
        .set("sec-ch-ua-platform", PLATFORM)
        .set("Sec-Fetch-Dest", "empty")
        .set("Sec-Fetch-Mode", "cors")
        .set("Sec-Fetch-Site", "same-origin");
    if post { req.set("Origin", origin(page)) } else { req }
}

/// A page's origin: `https://poe.game.qq.com/trade2` to `https://poe.game.qq.com`.
fn origin(page: &str) -> &str {
    let host = page.find("://").map_or(0, |i| i + 3);
    page[host..].find('/').map_or(page, |i| &page[..host + i])
}

/// The waits before each new try of a call whose connection failed.
const PAUSES: [Duration; 3] = [Duration::from_millis(400), Duration::from_millis(1200), Duration::from_millis(3000)];

/// `send`'s answer, asked again when the connection broke before the site answered (a proxy that drops one, a handshake
/// cut short). An answer, whatever it says, is never asked again; nor is one that did not come in time.
#[allow(clippy::result_large_err)]
pub fn patient(send: impl Fn() -> Result<ureq::Response, ureq::Error>) -> Result<ureq::Response, ureq::Error> {
    for pause in PAUSES {
        match send() {
            Err(e) if broken(&e) => {
                log::info!("connection failed, trying again: {:?}", e.kind());
                std::thread::sleep(pause);
            }
            answer => return answer,
        }
    }
    send()
}

fn broken(e: &ureq::Error) -> bool {
    matches!(e.kind(), ureq::ErrorKind::ConnectionFailed | ureq::ErrorKind::Dns | ureq::ErrorKind::Io) && !e.to_string().contains("timed out")
}

/// Why no answer came, for the interface to word: `network: disconnected`, or `network: …`, without the address asked,
/// which says nothing to a reader.
pub fn failure(e: &ureq::Error) -> String {
    match e {
        ureq::Error::Status(code, _) => format!("network: HTTP {code}"),
        ureq::Error::Transport(_) if broken(e) => {
            log::warn!("no connection: {e}");
            "network: disconnected".into()
        }
        ureq::Error::Transport(t) => format!("network: {}", t.message().map_or_else(|| t.kind().to_string(), str::to_string)),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::{Read, Write};
    use std::net::TcpListener;
    use std::sync::atomic::{AtomicUsize, Ordering};

    #[test]
    fn asks_as_chrome_does() {
        let get = dress(ureq::get("https://poe.game.qq.com/api/trade2/history/x"), "https://poe.game.qq.com/trade2/history");
        assert!(get.header("User-Agent").unwrap().contains("Chrome/143.0.0.0"));
        assert!(get.header("sec-ch-ua").unwrap().contains("\"Google Chrome\";v=\"143\""));
        assert!(get.header("Accept-Language").unwrap().starts_with("zh-CN"));
        assert_eq!(get.header("Origin"), None);
        let post = dress(ureq::post("https://www.pathofexile.com/api/trade2/search/x"), "https://www.pathofexile.com/trade2");
        assert_eq!(post.header("Origin"), Some("https://www.pathofexile.com"));
        assert_eq!(origin("https://a.b"), "https://a.b");
    }

    #[test]
    fn a_broken_connection_is_tried_again_and_an_answer_is_not() {
        let server = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/", server.local_addr().unwrap());
        std::thread::spawn(move || {
            for (i, stream) in server.incoming().enumerate() {
                let mut stream = stream.unwrap();
                // all of the request: closed with some unread, a connection is reset and its answer lost
                let mut asked = Vec::new();
                while !asked.ends_with(b"\r\n\r\n{}") {
                    let mut some = [0; 2048];
                    let n = stream.read(&mut some).unwrap();
                    asked.extend_from_slice(&some[..n]);
                }
                // the first is dropped without a word
                if i > 0 {
                    let _ = stream.write_all(b"HTTP/1.1 503 Busy\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
                }
            }
        });
        let tries = AtomicUsize::new(0);
        let answer = patient(|| {
            tries.fetch_add(1, Ordering::SeqCst);
            ureq::post(&url).send_string("{}")
        });
        assert!(matches!(answer, Err(ureq::Error::Status(503, _))), "{answer:?}");
        assert_eq!(tries.load(Ordering::SeqCst), 2);
    }

    #[test]
    fn a_failure_does_not_show_the_address() {
        // nothing listens there
        let port = TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port();
        let e = ureq::get(&format!("http://127.0.0.1:{port}/secret")).call().unwrap_err();
        assert_eq!(failure(&e), "network: disconnected");
    }
}
