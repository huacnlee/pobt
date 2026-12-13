# 翻译数据来源 / Source

本目录下的翻译数据（`zh-rCN`、`zh-rTW`、`ko-KR` 中的 CSV 文件，以及 `languages.json`）
来自 [PoeCharm2](https://github.com/Chuanhsing/PoeCharm2) 项目的 `Data/Translate` 目录，
版权归 PoeCharm2 的作者与贡献者所有。

- 上游仓库：https://github.com/Chuanhsing/PoeCharm2
- 复制自提交：`2b44c5780c6d39f52f5c95529a2b9536b85c152f`（2025-12-26）
- `languages.json` 即上游的 `Data/Translate.json`

The translation data in this directory comes from the `Data/Translate` directory of
[PoeCharm2](https://github.com/Chuanhsing/PoeCharm2) and remains the work of its authors
and contributors.

`*/POBT.csv` 是 POBT 自己补充的词条（上游没有的界面文字），不来自 PoeCharm2。
`*/POBT.csv` holds POBT's own entries, for text upstream lacks; it does not come from PoeCharm2.

`zh-rCN/POBT-items.csv` 同样是 POBT 自己的词条：物品提示框的文字，以及对 `statDescriptions.csv` 个别词条的更正
（例如伤害范围漏掉的 “-”）。文件按名称顺序读入，同一英文以先读到的为准，所以它的更正生效。
`zh-rCN/POBT-items.csv` is POBT's too: the Items tab's tooltip text, and fixes to a few lines of
`statDescriptions.csv` (such as damage ranges missing their "-"). Files load in name order and the first line for an
English text wins, so its fixes apply.

`*/tree_legion.csv` 是永恒珠宝天赋的名称，取自 [poedb](https://poedb.tw) 的 Timeless Jewel 页面（游戏客户端自身的简体、繁体中文），
由 `bun scripts/legion-names.mjs` 生成，只收其他文件（包括腾讯的 `tencent/game.csv`）没有的名称，不来自 PoeCharm2。
`*/tree_legion.csv` holds the timeless jewels' passives' names from poedb's Timeless Jewel page (the game clients' own
Simplified and Traditional Chinese), made by `bun scripts/legion-names.mjs`, only those no other file (Tencent's
`tencent/game.csv` included) has; it does not come from PoeCharm2.

`*/tree_official.csv` 是天赋树中其他文件没有的文字（新赛季的天赋、血脉等），取自各服官网的天赋树页面（腾讯、Garena、Kakao），
按天赋 id 与 Grinding Gear Games 的英文导出对应，由 `bun scripts/tree-names.mjs` 生成，不来自 PoeCharm2。
`*/tree_official.csv` holds the passive tree's words no other file has (a league's new passives and bloodlines), from
each realm's own passive tree page (Tencent's, Garena's, Kakao's), joined to Grinding Gear Games' English export by
each passive's id, made by `bun scripts/tree-names.mjs`; it does not come from PoeCharm2.

`*/tree_poe2.csv` 是流放之路 2 天赋树中其他文件没有的文字（新版本的天赋、升华等，例如 1.0 的天赋树），取自 [poe2db](https://poe2db.tw)
天赋树页面的数据（游戏客户端自身的繁体中文、韩文），按天赋 id 与英文对应，由 `bun scripts/tree-names-poe2.mjs` 生成，不来自 PoeCharm2。
简体中文取自腾讯的客户端：腾讯还没有这个版本时（poe2db 给的是英文），暂由繁体中文经 ICU 的繁简转换（`scripts/hans.swift`）得来，腾讯有了以后重新生成即换成腾讯的用词。
`*/tree_poe2.csv` holds Path of Exile 2's passive tree words no other file has (a version's new passives and
ascendancies, such as 1.0's tree), from the data of [poe2db](https://poe2db.tw)'s passive tree page (the game clients'
own Traditional Chinese and Korean), joined to the English by each passive's id, made by
`bun scripts/tree-names-poe2.mjs`; it does not come from PoeCharm2. Simplified Chinese is Tencent's client's: while
Tencent has no such version (poe2db gives the English), it is the Traditional made Simplified by ICU's transform
(`scripts/hans.swift`), replaced by Tencent's words when the file is made again once Tencent has them.

`*/item_names.csv` 是魔法物品名称的组成部分（前缀、后缀的名称和游戏组合它们的格式）以及其他文件没有的物品基底，
繁体中文、韩文取自官方客户端，简体中文的词缀取自词典已有的词、格式取自腾讯的客户端，由 `bun scripts/magic-names.mjs` 生成，
不来自 PoeCharm2。
`*/item_names.csv` holds what magic items' names are made of (their prefixes' and suffixes' names, and the game's
format of them) and the bases no other file has: the official client's for Traditional Chinese and Korean; for
Simplified Chinese the affixes the dictionary words and Tencent's client's format. Made by
`bun scripts/magic-names.mjs`; it does not come from PoeCharm2.
