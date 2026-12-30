//! The app's dictionary for the web: its own modules (`ext/pobt-native/src`) compiled to WebAssembly, over CSV files the
//! page downloads. The page passes text by its address and length: `room` for what it writes, `answer` for what a
//! call returns.
#![allow(dead_code)]

#[path = "../../../ext/pobt-native/src/escapes.rs"]
pub mod escapes;
#[path = "../../../ext/pobt-native/src/mod_texts.rs"]
pub mod mod_texts;
#[path = "../../../ext/pobt-native/src/names.rs"]
pub mod names;
#[path = "../../../ext/pobt-native/src/translate.rs"]
pub mod translate;
pub mod trs;
pub mod text {
    pub use crate::escapes::*;
}

use std::cell::RefCell;
use std::sync::Arc;
use translate::Dictionary;

thread_local! {
    static DICT: RefCell<Option<Arc<Dictionary>>> = const { RefCell::new(None) };
    static ANSWER: RefCell<String> = const { RefCell::new(String::new()) };
}

/// Calls `op` as the app's module has it (lib.rs): `args` a JSON array of its arguments; its answer.
pub fn call(op: &str, args: &str) -> String {
    let args: Vec<String> = serde_json::from_str(args).unwrap_or_default();
    let arg = |i: usize| args.get(i).map(String::as_str).unwrap_or("");
    let list = |i: usize| serde_json::from_str::<Vec<String>>(arg(i)).unwrap_or_default();
    let dict = DICT.with_borrow(Clone::clone);
    let words = |texts: Vec<String>, f: fn(&Dictionary, &str) -> Option<String>| {
        let out: Vec<String> = match &dict {
            Some(d) => texts.into_iter().map(|t| f(d, &t).unwrap_or(t)).collect(),
            None => texts,
        };
        serde_json::to_string(&out).unwrap_or_default()
    };
    match op {
        "trLoad" => {
            let dict = (!arg(0).is_empty()).then(|| Arc::new(Dictionary::load(arg(0))));
            let on = dict.is_some();
            DICT.set(dict);
            on.to_string()
        }
        "tr" => words(list(0), |d, t| d.translate(t)),
        "trAtlas" => words(list(0), |d, t| d.translate_atlas(t)),
        "gameNames" => {
            let names: Vec<serde_json::Value> = serde_json::from_str(arg(2)).unwrap_or_default();
            let out: Vec<String> = names
                .iter()
                .map(|n| {
                    let name = n.as_str().or(n["name"].as_str()).unwrap_or("");
                    names::game_name(arg(0), arg(1), name, n["kind"].as_str(), |s| dict.as_ref().and_then(|d| d.translate(s)))
                })
                .collect();
            serde_json::to_string(&out).unwrap_or_default()
        }
        "clientTexts" => serde_json::to_string(&mod_texts::client_texts(arg(0), arg(1), &list(2))).unwrap_or_default(),
        _ => String::new(),
    }
}

/// Room for `len` bytes, taken back by the call they are given to.
#[unsafe(no_mangle)]
pub extern "C" fn room(len: usize) -> *mut u8 {
    Box::into_raw(vec![0u8; len].into_boxed_slice()) as *mut u8
}

/// The bytes at `p`, `len` of them, given by `room`.
unsafe fn taken(p: *mut u8, len: usize) -> Vec<u8> {
    unsafe { Box::from_raw(std::ptr::slice_from_raw_parts_mut(p, len)) }.into_vec()
}

/// A file of `trs`: its path and its text.
///
/// # Safety
/// Both from `room`, each given once.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn give(path: *mut u8, path_len: usize, data: *mut u8, data_len: usize) {
    let (path, data) = unsafe { (taken(path, path_len), taken(data, data_len)) };
    trs::give(String::from_utf8_lossy(&path).into_owned(), data);
}

/// Runs `call`; the length of its answer, which `answer` points to until the next.
///
/// # Safety
/// Both from `room`, each given once.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn ask(op: *mut u8, op_len: usize, args: *mut u8, args_len: usize) -> usize {
    let (op, args) = unsafe { (taken(op, op_len), taken(args, args_len)) };
    let out = call(&String::from_utf8_lossy(&op), &String::from_utf8_lossy(&args));
    let len = out.len();
    ANSWER.set(out);
    len
}

#[unsafe(no_mangle)]
pub extern "C" fn answer() -> *const u8 {
    ANSWER.with_borrow(|a| a.as_ptr())
}
