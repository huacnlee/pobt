// Traditional Chinese on standard input made Simplified on standard output, by ICU's Hant-Hans transform (macOS's
// Foundation): for tree-names-poe2.mjs, while Tencent's client has no Simplified Chinese of a version yet.
//   swift scripts/hans.swift < traditional.txt > simplified.txt
import Foundation
let data = FileHandle.standardInput.readDataToEndOfFile()
let s = String(data: data, encoding: .utf8)!
print((s as NSString).applyingTransform(StringTransform("Hant-Hans"), reverse: false)!, terminator: "")
