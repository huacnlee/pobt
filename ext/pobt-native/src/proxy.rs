//! The proxy POBT's requests go through: the launcher's choice (`Settings::proxy`), applied once at the start.
//!
//! NSH's `fetch` (poe.ninja, the trade sites) and its image loader are ureq 3 agents made on their first request,
//! which read `ALL_PROXY` / `HTTPS_PROXY` / `HTTP_PROXY` and `NO_PROXY` then, and never again. Clash, v2rayN and
//! the like set the system's proxy instead (Windows' Internet Settings, macOS' network settings), which ureq does
//! not read: so before anything is requested ([`apply`], from `native()`), the system's proxy becomes the process's
//! environment, unless the user's environment names one already. POBT's own requests (ureq 2, which reads
//! nothing by itself) take the same proxy through [`get`], [`post`] and [`agent`]. A PAC script (`AutoConfigURL`)
//! cannot be run here: it is reported, for the launcher to say to give the address by hand.
//!
//! Changing the choice takes effect at the next start: NSH's agents keep the proxy they were made with.

use std::sync::OnceLock;

use serde::Serialize;

use crate::settings::{ProxyMode, Settings};

/// The variables a proxy is named by, in the order ureq reads them.
const PROXY_VARS: [&str; 6] = ["ALL_PROXY", "all_proxy", "HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy"];

/// Never through a proxy: this machine. The browser extension's bridge listens on 127.0.0.1.
const LOOPBACK: [&str; 3] = ["localhost", "127.0.0.1", "::1"];

/// The system's proxy, as the system's settings say.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum System {
    None,
    /// A proxy URL (`http://127.0.0.1:7890`, `socks5://…`), and the hosts that go around it (`NO_PROXY` entries).
    Proxy { url: String, bypass: Vec<String> },
    /// A PAC script's address: which proxy it picks cannot be known without running it.
    Pac(String),
}

/// What [`apply`] did, for the launcher (`Pob.proxyStatus`).
#[derive(Debug, Clone, Default, Serialize, PartialEq, Eq)]
pub struct Applied {
    /// `env` (the user's own variables), `system`, `manual`, `off`, `pac` (none used), `none` (nothing to use),
    /// `invalid` (a manual address that is not one).
    pub source: &'static str,
    /// The proxy in use, or the PAC script's address.
    pub proxy: String,
}

/// The process environment's changes for a choice, and what they amount to.
#[derive(Debug, Default, PartialEq, Eq)]
pub struct Plan {
    /// Remove every proxy variable first (`off`, `manual`).
    pub clear: bool,
    pub set: Vec<(&'static str, String)>,
    pub applied: Applied,
}

/// The proxy the user's environment names: the variable, and its value.
pub fn env_proxy(env: &dyn Fn(&str) -> Option<String>) -> Option<(&'static str, String)> {
    PROXY_VARS.iter().find_map(|&name| env(name).filter(|v| !v.trim().is_empty()).map(|v| (name, v)))
}

/// What to do for `mode` (`address` for a manual one), the environment as `env` reads it and the system's proxy.
/// A proxy the user's environment names is theirs: `auto` leaves it, adding only this machine to `NO_PROXY`.
pub fn plan(mode: ProxyMode, address: &str, env: &dyn Fn(&str) -> Option<String>, system: &System) -> Plan {
    let no_proxy = |extra: &[String]| ("NO_PROXY", merge_no_proxy(env("NO_PROXY").or_else(|| env("no_proxy")).as_deref(), extra));
    let through = |source, url: String, extra: &[String], clear| Plan {
        clear,
        set: vec![("HTTPS_PROXY", url.clone()), ("HTTP_PROXY", url.clone()), no_proxy(extra)],
        applied: Applied { source, proxy: url },
    };
    match mode {
        ProxyMode::Off => Plan { clear: true, set: vec![], applied: Applied { source: "off", proxy: String::new() } },
        ProxyMode::Manual => match manual_url(address) {
            Some(url) => through("manual", url, &[], true),
            None => Plan { applied: Applied { source: "invalid", proxy: address.trim().to_string() }, ..Plan::default() },
        },
        ProxyMode::Auto => {
            if let Some((_, value)) = env_proxy(env) {
                return Plan { set: vec![no_proxy(&[])], applied: Applied { source: "env", proxy: value }, ..Plan::default() };
            }
            match system {
                System::Proxy { url, bypass } => through("system", url.clone(), bypass, false),
                System::Pac(pac) => Plan { applied: Applied { source: "pac", proxy: pac.clone() }, ..Plan::default() },
                System::None => Plan { applied: Applied { source: "none", proxy: String::new() }, ..Plan::default() },
            }
        }
    }
}

/// A manual address as a proxy URL both HTTP stacks take: `http://` or `socks5://` (`socks://` is SOCKS5, a bare
/// `host:port` HTTP); none when it is not one.
pub fn manual_url(address: &str) -> Option<String> {
    let address = address.trim().trim_end_matches('/');
    let (scheme, rest) = address.split_once("://").unwrap_or(("http", address));
    let scheme = match scheme.to_ascii_lowercase().as_str() {
        "http" => "http",
        "socks" | "socks5" => "socks5",
        _ => return None,
    };
    let host_port = rest.rsplit('@').next().unwrap_or(rest);
    let (host, port) = host_port.rsplit_once(':')?;
    if host.is_empty() || host.contains('/') || port.parse::<u16>().is_err() {
        return None;
    }
    Some(format!("{scheme}://{rest}"))
}

/// WinINet's `ProxyServer` as a proxy URL: one `host:port` for every scheme, or per scheme
/// (`http=h:p;https=h:p;socks=h:p`), where HTTPS's is taken first (POBT's requests are HTTPS), then HTTP's, then
/// SOCKS's.
pub fn server_url(server: &str) -> Option<String> {
    let server = server.trim();
    let url = |value: &str, scheme: &str| {
        let value = value.trim();
        (!value.is_empty()).then(|| if value.contains("://") { value.to_string() } else { format!("{scheme}://{value}") })
    };
    if !server.contains('=') {
        return url(server.split(';').next()?, "http");
    }
    let entries: Vec<(String, &str)> = server
        .split(';')
        .filter_map(|e| e.split_once('='))
        .map(|(k, v)| (k.trim().to_ascii_lowercase(), v))
        .collect();
    let find = |scheme: &str| entries.iter().find(|(k, _)| k == scheme).map(|(_, v)| *v);
    find("https")
        .and_then(|v| url(v, "http"))
        .or_else(|| find("http").and_then(|v| url(v, "http")))
        .or_else(|| find("socks").and_then(|v| url(v, "socks5")))
}

/// WinINet's `ProxyOverride` (`;`-separated, `<local>` for names without a dot) as `NO_PROXY` entries. `<local>`
/// has no `NO_PROXY` form: this machine, which it mostly stands for, is always added ([`merge_no_proxy`]).
pub fn override_entries(list: &str) -> Vec<String> {
    list.split(';').map(str::trim).filter(|e| !e.is_empty() && !e.eq_ignore_ascii_case("<local>")).map(str::to_string).collect()
}

/// `NO_PROXY` of the one there was (`existing`), `extra` and this machine, each once, `,`-separated without
/// spaces (ureq does not trim its entries).
pub fn merge_no_proxy(existing: Option<&str>, extra: &[String]) -> String {
    let mut out: Vec<String> = Vec::new();
    let all = existing.unwrap_or("").split(',').map(str::trim).chain(extra.iter().map(|s| s.trim())).chain(LOOPBACK);
    for entry in all {
        if !entry.is_empty() && !out.iter().any(|e| e.eq_ignore_ascii_case(entry)) {
            out.push(entry.to_string());
        }
    }
    out.join(",")
}

/// macOS' proxy settings as `scutil --proxy` prints them.
pub fn scutil_system(text: &str) -> System {
    let mut values = std::collections::HashMap::new();
    let mut exceptions = Vec::new();
    let mut in_exceptions = false;
    for line in text.lines().map(str::trim) {
        if line.starts_with("ExceptionsList") {
            in_exceptions = true;
            continue;
        }
        if in_exceptions {
            match line.split_once(" : ") {
                Some((_, v)) => exceptions.push(v.trim().to_string()),
                None => in_exceptions = false,
            }
            continue;
        }
        if let Some((k, v)) = line.split_once(" : ") {
            values.insert(k.trim().to_string(), v.trim().to_string());
        }
    }
    let on = |key: &str| values.get(key).is_some_and(|v| v == "1");
    let server = |prefix: &str, scheme: &str| {
        let host = values.get(&format!("{prefix}Proxy")).filter(|h| !h.is_empty())?;
        let port = values.get(&format!("{prefix}Port")).filter(|p| !p.is_empty())?;
        on(&format!("{prefix}Enable")).then(|| format!("{scheme}://{host}:{port}"))
    };
    if let Some(url) = server("HTTPS", "http").or_else(|| server("HTTP", "http")).or_else(|| server("SOCKS", "socks5")) {
        return System::Proxy { url, bypass: exceptions };
    }
    match values.get("ProxyAutoConfigURLString") {
        Some(pac) if on("ProxyAutoConfigEnable") && !pac.is_empty() => System::Pac(pac.clone()),
        _ => System::None,
    }
}

/// The system's proxy now.
pub fn system() -> System {
    #[cfg(windows)]
    {
        windows::system()
    }
    #[cfg(target_os = "macos")]
    {
        std::process::Command::new("scutil")
            .arg("--proxy")
            .output()
            .ok()
            .map_or(System::None, |o| scutil_system(&String::from_utf8_lossy(&o.stdout)))
    }
    #[cfg(not(any(windows, target_os = "macos")))]
    {
        System::None
    }
}

#[cfg(windows)]
mod windows {
    use windows_sys::Win32::System::Registry::{HKEY_CURRENT_USER, RRF_RT_REG_DWORD, RRF_RT_REG_SZ, RegGetValueW};

    use super::System;

    const KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Internet Settings";

    fn wide(s: &str) -> Vec<u16> {
        s.encode_utf16().chain(Some(0)).collect()
    }

    fn dword(name: &str) -> Option<u32> {
        let (key, name) = (wide(KEY), wide(name));
        let mut value = 0u32;
        let mut size = 4u32;
        // SAFETY: the strings are NUL-terminated; `value` holds the 4 bytes `size` says.
        let err = unsafe {
            RegGetValueW(HKEY_CURRENT_USER, key.as_ptr(), name.as_ptr(), RRF_RT_REG_DWORD, std::ptr::null_mut(), (&raw mut value).cast(), &mut size)
        };
        (err == 0).then_some(value)
    }

    fn string(name: &str) -> Option<String> {
        let (key, name) = (wide(KEY), wide(name));
        let mut buf = vec![0u16; 2048];
        let mut size = (buf.len() * 2) as u32;
        // SAFETY: the strings are NUL-terminated; `buf` holds the bytes `size` says.
        let err = unsafe {
            RegGetValueW(HKEY_CURRENT_USER, key.as_ptr(), name.as_ptr(), RRF_RT_REG_SZ, std::ptr::null_mut(), buf.as_mut_ptr().cast(), &mut size)
        };
        if err != 0 {
            return None;
        }
        buf.truncate((size as usize / 2).saturating_sub(1));
        Some(String::from_utf16_lossy(&buf))
    }

    /// Internet Settings' proxy: `ProxyServer` while `ProxyEnable` is 1, else the PAC script of `AutoConfigURL`.
    pub fn system() -> System {
        if dword("ProxyEnable") == Some(1) {
            if let Some(url) = string("ProxyServer").as_deref().and_then(super::server_url) {
                let bypass = string("ProxyOverride").map(|o| super::override_entries(&o)).unwrap_or_default();
                return System::Proxy { url, bypass };
            }
        }
        match string("AutoConfigURL") {
            Some(pac) if !pac.trim().is_empty() => System::Pac(pac.trim().to_string()),
            _ => System::None,
        }
    }
}

/// What the start applied, with its choice: `None` before [`apply`].
struct Started {
    mode: ProxyMode,
    address: String,
    applied: Applied,
    /// The user's own proxy variable, as it was before the start set any.
    env: Option<(&'static str, String)>,
}

static STARTED: OnceLock<Started> = OnceLock::new();

/// Applies the launcher's choice to this process's environment, once, before anything is requested.
pub fn apply(settings: &Settings) {
    STARTED.get_or_init(|| {
        let env = |name: &str| std::env::var(name).ok();
        let user = env_proxy(&env);
        let plan = plan(settings.proxy, &settings.proxy_address, &env, &system());
        // SAFETY: at the start, from `native()`, before POBT starts its threads or NSH its requests.
        unsafe {
            if plan.clear {
                for name in PROXY_VARS {
                    std::env::remove_var(name);
                }
            }
            for (name, value) in &plan.set {
                std::env::set_var(name, value);
            }
        }
        log::info!("proxy: {} {}", plan.applied.source, plan.applied.proxy);
        Started { mode: settings.proxy, address: settings.proxy_address.clone(), applied: plan.applied, env: user }
    });
}

/// For the launcher, as JSON: what the start applied (`source`, `proxy`) for which choice (`mode`, `address`),
/// and what `auto` finds now: the user's own variable (`env`, `NAME=value` or "") and the system's proxy
/// (`system`: `proxy`, `pac` or `none`, with `systemProxy`).
pub fn status() -> String {
    let (system_kind, system_proxy) = match system() {
        System::Proxy { url, .. } => ("proxy", url),
        System::Pac(pac) => ("pac", pac),
        System::None => ("none", String::new()),
    };
    let started = STARTED.get();
    serde_json::json!({
        "mode": started.map(|s| s.mode),
        "address": started.map(|s| s.address.clone()),
        "source": started.map_or("", |s| s.applied.source),
        "proxy": started.map(|s| s.applied.proxy.clone()),
        "env": started.and_then(|s| s.env.as_ref()).map(|(k, v)| format!("{k}={v}")).unwrap_or_default(),
        "system": system_kind,
        "systemProxy": system_proxy,
    })
    .to_string()
}

/// Whether `host` goes around the proxy, by `NO_PROXY`'s entries as ureq 3 reads them: `*` every host, `*.x` and
/// `.x` its subdomains, `x*` and `x.` the names it starts, else the host itself; this machine always.
pub fn bypassed(host: &str, no_proxy: &str) -> bool {
    let host = host.trim_start_matches('[').trim_end_matches(']').to_ascii_lowercase();
    if LOOPBACK.contains(&host.as_str()) || host.starts_with("127.") {
        return true;
    }
    no_proxy.split(',').map(|e| e.trim().to_ascii_lowercase()).filter(|e| !e.is_empty()).any(|e| {
        if e == "*" {
            true
        } else if let Some(suffix) = e.strip_prefix('*') {
            host.ends_with(suffix)
        } else if e.starts_with('.') {
            host.ends_with(&e)
        } else if let Some(prefix) = e.strip_suffix('*') {
            host.starts_with(prefix)
        } else if e.ends_with('.') {
            host.starts_with(&e)
        } else {
            host == e
        }
    })
}

/// The host of `url`, without its port.
fn host_of(url: &str) -> &str {
    let rest = url.split_once("://").map_or(url, |(_, r)| r);
    let authority = rest.split(['/', '?', '#']).next().unwrap_or("");
    let authority = authority.rsplit('@').next().unwrap_or(authority);
    if authority.starts_with('[') {
        return authority.split(']').next().map_or(authority, |h| &authority[..h.len() + 1]);
    }
    authority.split(':').next().unwrap_or(authority)
}

/// An agent for `url`: through the proxy the environment names (as [`apply`] left it), unless `NO_PROXY` sends
/// `url`'s host around it.
pub fn agent(url: &str) -> ureq::AgentBuilder {
    let builder = ureq::AgentBuilder::new();
    let env = |name: &str| std::env::var(name).ok();
    let Some((_, proxy)) = env_proxy(&env) else {
        return builder;
    };
    let no_proxy = env("NO_PROXY").or_else(|| env("no_proxy")).unwrap_or_default();
    if bypassed(host_of(url), &no_proxy) {
        return builder;
    }
    match ureq::Proxy::new(&proxy) {
        Ok(p) => builder.proxy(p),
        Err(e) => {
            log::warn!("proxy {proxy}: {e}");
            builder
        }
    }
}

/// `ureq::get`, through the proxy ([`agent`]).
pub fn get(url: &str) -> ureq::Request {
    agent(url).build().get(url)
}

/// `ureq::post`, through the proxy ([`agent`]).
pub fn post(url: &str) -> ureq::Request {
    agent(url).build().post(url)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn env_of(vars: &[(&str, &str)]) -> impl Fn(&str) -> Option<String> + use<> {
        let vars: Vec<(String, String)> = vars.iter().map(|(k, v)| (k.to_string(), v.to_string())).collect();
        move |name| vars.iter().find(|(k, _)| k == name).map(|(_, v)| v.clone())
    }

    fn clash() -> System {
        System::Proxy { url: "http://127.0.0.1:7890".into(), bypass: vec!["10.*".into(), "*.lan".into()] }
    }

    #[test]
    fn proxy_server_forms() {
        assert_eq!(server_url("127.0.0.1:7890").as_deref(), Some("http://127.0.0.1:7890"));
        assert_eq!(server_url(" http://127.0.0.1:7890 ").as_deref(), Some("http://127.0.0.1:7890"));
        assert_eq!(
            server_url("http=127.0.0.1:7890;https=127.0.0.1:7891;socks=127.0.0.1:7892").as_deref(),
            Some("http://127.0.0.1:7891")
        );
        assert_eq!(server_url("http=proxy:80;ftp=proxy:21").as_deref(), Some("http://proxy:80"));
        assert_eq!(server_url("socks=127.0.0.1:10808").as_deref(), Some("socks5://127.0.0.1:10808"));
        assert_eq!(server_url("HTTPS=h:1").as_deref(), Some("http://h:1"));
        assert_eq!(server_url(""), None);
        assert_eq!(server_url("ftp=proxy:21"), None);
    }

    #[test]
    fn proxy_override_forms() {
        assert_eq!(
            override_entries("localhost;127.*;10.*;172.16.*;192.168.*;<local>"),
            vec!["localhost", "127.*", "10.*", "172.16.*", "192.168.*"]
        );
        assert_eq!(override_entries(" *.lan ; ;<LOCAL>"), vec!["*.lan"]);
        assert_eq!(merge_no_proxy(None, &[]), "localhost,127.0.0.1,::1");
        assert_eq!(
            merge_no_proxy(Some("corp.example, localhost"), &["10.*".into()]),
            "corp.example,localhost,10.*,127.0.0.1,::1"
        );
    }

    #[test]
    fn auto_takes_the_system_proxy() {
        let p = plan(ProxyMode::Auto, "", &env_of(&[]), &clash());
        assert!(!p.clear);
        assert_eq!(
            p.set,
            vec![
                ("HTTPS_PROXY", "http://127.0.0.1:7890".to_string()),
                ("HTTP_PROXY", "http://127.0.0.1:7890".to_string()),
                ("NO_PROXY", "10.*,*.lan,localhost,127.0.0.1,::1".to_string()),
            ]
        );
        assert_eq!(p.applied, Applied { source: "system", proxy: "http://127.0.0.1:7890".into() });
    }

    #[test]
    fn auto_leaves_the_users_own_proxy() {
        for name in ["HTTPS_PROXY", "http_proxy", "ALL_PROXY", "all_proxy"] {
            let env = env_of(&[(name, "http://corp:3128"), ("NO_PROXY", "corp.example")]);
            let p = plan(ProxyMode::Auto, "", &env, &clash());
            assert!(!p.clear);
            assert_eq!(p.set, vec![("NO_PROXY", "corp.example,localhost,127.0.0.1,::1".to_string())], "{name}");
            assert_eq!(p.applied, Applied { source: "env", proxy: "http://corp:3128".into() });
        }
        // An empty variable names none.
        let p = plan(ProxyMode::Auto, "", &env_of(&[("HTTP_PROXY", "")]), &clash());
        assert_eq!(p.applied.source, "system");
    }

    #[test]
    fn auto_without_a_usable_system_proxy() {
        let p = plan(ProxyMode::Auto, "", &env_of(&[]), &System::Pac("http://127.0.0.1:7890/pac".into()));
        assert_eq!((p.clear, p.set.len()), (false, 0));
        assert_eq!(p.applied, Applied { source: "pac", proxy: "http://127.0.0.1:7890/pac".into() });
        let p = plan(ProxyMode::Auto, "", &env_of(&[]), &System::None);
        assert_eq!((p.clear, p.set.len(), p.applied.source), (false, 0, "none"));
    }

    #[test]
    fn off_and_manual_replace_the_environment() {
        let env = env_of(&[("HTTPS_PROXY", "http://corp:3128")]);
        let p = plan(ProxyMode::Off, "", &env, &clash());
        assert_eq!((p.clear, p.set.len(), p.applied.source), (true, 0, "off"));
        let p = plan(ProxyMode::Manual, "socks5://127.0.0.1:1080", &env, &clash());
        assert!(p.clear);
        assert_eq!(p.set[0], ("HTTPS_PROXY", "socks5://127.0.0.1:1080".to_string()));
        assert_eq!(p.set[2], ("NO_PROXY", "localhost,127.0.0.1,::1".to_string()));
        // Not an address: nothing changes.
        let p = plan(ProxyMode::Manual, "clash", &env, &clash());
        assert_eq!((p.clear, p.set.len(), p.applied.source), (false, 0, "invalid"));
    }

    #[test]
    fn manual_addresses() {
        assert_eq!(manual_url("127.0.0.1:7890").as_deref(), Some("http://127.0.0.1:7890"));
        assert_eq!(manual_url(" http://127.0.0.1:7890/ ").as_deref(), Some("http://127.0.0.1:7890"));
        assert_eq!(manual_url("socks://127.0.0.1:1080").as_deref(), Some("socks5://127.0.0.1:1080"));
        assert_eq!(manual_url("SOCKS5://u:p@h:1080").as_deref(), Some("socks5://u:p@h:1080"));
        assert_eq!(manual_url(""), None);
        assert_eq!(manual_url("127.0.0.1"), None);
        assert_eq!(manual_url("ftp://h:21"), None);
        assert_eq!(manual_url("http://h:99999"), None);
    }

    #[test]
    fn scutil_forms() {
        let out = "<dictionary> {\n  ExceptionsList : <array> {\n    0 : 127.0.0.1\n    1 : *.local\n  }\n  HTTPEnable : 1\n  HTTPPort : 7890\n  HTTPProxy : 127.0.0.1\n  HTTPSEnable : 1\n  HTTPSPort : 7891\n  HTTPSProxy : 127.0.0.1\n  SOCKSEnable : 0\n}\n";
        assert_eq!(scutil_system(out), System::Proxy { url: "http://127.0.0.1:7891".into(), bypass: vec!["127.0.0.1".into(), "*.local".into()] });
        let socks = "<dictionary> {\n  SOCKSEnable : 1\n  SOCKSPort : 1080\n  SOCKSProxy : 127.0.0.1\n}\n";
        assert_eq!(scutil_system(socks), System::Proxy { url: "socks5://127.0.0.1:1080".into(), bypass: vec![] });
        let pac = "<dictionary> {\n  HTTPEnable : 0\n  ProxyAutoConfigEnable : 1\n  ProxyAutoConfigURLString : http://127.0.0.1:1/pac\n}\n";
        assert_eq!(scutil_system(pac), System::Pac("http://127.0.0.1:1/pac".into()));
        assert_eq!(scutil_system("<dictionary> {\n}\n"), System::None);
    }

    #[test]
    fn hosts_around_the_proxy() {
        let list = "10.*,*.lan,.corp,exact.example";
        assert!(bypassed("127.0.0.1", ""));
        assert!(bypassed("localhost", ""));
        assert!(bypassed("[::1]", ""));
        assert!(bypassed("10.0.0.5", list));
        assert!(bypassed("nas.lan", list));
        assert!(bypassed("a.corp", list));
        assert!(bypassed("EXACT.example", list));
        assert!(!bypassed("poe.ninja", list));
        assert!(bypassed("poe.ninja", "*"));
        assert_eq!(host_of("https://poe.ninja/api/data"), "poe.ninja");
        assert_eq!(host_of("http://127.0.0.1:49270/x"), "127.0.0.1");
        assert_eq!(host_of("http://u:p@h.example:80"), "h.example");
        assert_eq!(host_of("http://[::1]:80/"), "[::1]");
    }
}
