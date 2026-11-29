# Translating Path of Exile into Simplified Chinese for POBT

What POBT's translation check gives the AI before the lines to translate: how this folder's dictionary words Path of
Exile, summed up from its rows (`tencent/game.csv` is the game's own words, Tencent's client; the other CSVs are
PoeCharm's and POBT's). The rows below the lines to translate are the dictionary's own, closest to them: word a line
as they do.

## Names

- Never invent a name. A unique, base, skill, gem, passive or keystone is translated only by the dictionary's row
  for it; leave out a line whose name it has not.
- A support gem's name ends with `（辅）`, most often full-width (the game's rows have both: follow a row of the same
  gem if there is one): `Greater Chain Support` → `高阶连锁（辅）`. In a mod that names it, without `(辅)`: `插入的技能石被 {0} 级的护体辅助`.
- A rare's name is its two words from `stats_words_*.csv`, a space between: `Apocalypse Glisten` → `天启 色泽`.
- A Foulborn unique: `秽生` before the unique's name: `Foulborn The Gull` → `秽生鸥喙`.
- A Vaal skill: `瓦尔：` + the skill: `Vaal Clarity` → `瓦尔：清晰`.

## Words

| English | 简体中文 | | English | 简体中文 |
|---|---|---|---|---|
| Life | 生命 | | maximum Life | 最大生命 / 生命上限 |
| Mana | 魔力 | | Energy Shield | 能量护盾 |
| Armour | 护甲 | | Evasion Rating | 闪避值 |
| Ward | 结界 | | Spell Suppression | 法术压制 |
| Resistance | 抗性 | | Elemental | 元素 |
| Physical | 物理 | | Chaos | 混沌 |
| Fire / Cold / Lightning | 火焰 / 冰霜 / 闪电 | | Damage over Time | 持续伤害 |
| Attack / Spell | 攻击 / 法术 | | Hit | 击中 |
| Critical Strike Chance | 暴击率 | | Critical Strike Multiplier | 暴击伤害加成 |
| Attack Speed / Cast Speed | 攻击速度 / 施法速度 | | Movement Speed | 移动速度 |
| Accuracy Rating | 命中值 | | Block | 格挡 |
| Projectile | 投射物 | | Area of Effect | 范围 / 效果区域 |
| Skill Effect Duration | 技能效果持续时间 | | Cooldown Recovery Rate | 冷却回复速度 |
| Minion | 召唤生物 | | Totem / Trap / Mine | 图腾 / 陷阱 / 地雷 |
| Aura / Curse / Herald | 光环 / 诅咒 / 捷 | | Flask | 药剂 |
| Endurance / Frenzy / Power Charge | 耐力球 / 狂怒球 / 暴击球 | | Rage | 怒火 |
| Ignite / Shock / Freeze / Chill | 点燃 / 感电 / 冰冻 / 冰缓 | | Bleeding / Poison | 流血 / 中毒 |
| Blind / Maim / Hinder | 致盲 / 瘫痪 / 缓速 | | Intimidate / Unnerve | 威吓 / 恐惧 |
| Onslaught / Fortify / Elusive | 猛攻 / 护体 / 灵巧 | | Leech / Recoup | 偷取 / 吸纳 |
| Regenerate / Recover | 再生 / 回复 | | Penetrate | 穿透 |
| Socketed Gems | 插入的技能石 / 此物品上的技能石 | | Passive Skill / Notable / Keystone | 天赋 / 核心天赋 / 基石天赋 |
| Strength / Dexterity / Intelligence | 力量 / 敏捷 / 智慧 | | Enemies / Rare / Unique | 敌人 / 稀有 / 传奇 |

## Sentences

- `increased` / `reduced` → `提高` / `降低` after the stat: `{0}% increased maximum Life` → `生命上限提高 {0}%`.
  A speed `加快` / `减慢`: `{0}% increased Attack Speed` → `攻击速度加快 {0}%`.
- `more` / `less` → `总增` / `总降`: `{0}% more Damage` → `伤害总增 {0}%`.
- `+{0} to X` → `{0} X` (the sign stays with the number): `+{0} to maximum Life` → `+{0} 最大生命`,
  `+{0}% to Fire Resistance` → `+{0}% 火焰抗性`.
- `Adds {0} to {1} X Damage` → `附加 {0} - {1} 基础X伤害`, with what it adds to first: `攻击附加 {0} - {1} 基础火焰伤害`.
- `{0}% chance to X` → `有 {0}% 的几率X`; `X per second` → `每秒X`; `during Effect` → `生效期间，`.
- A condition first, then a full-width comma: `while X` / `when X` / `if X` → `X时，…`:
  `Recover {0}% of Life at the end of the Effect` → `效果结束时，回复 {0}% 生命`.
- `Converted to` → `转换为`; `as Extra X` → `额外获得…X`; `Cannot be X` → `无法被X`.

## Form

- Numbers and holes keep a space on each side against Chinese: `生命上限提高 {0}%`, `最多发射 1 个投射物`; none before
  `%`. Count with `个` where the game does (`1 个耐力球`).
- Full-width `，：（）` in sentences; ranges as `{0} - {1}`.
- Keep `{0}`, `{1}` exactly, each once, wherever the sentence wants them.
- One line in, one line out: never join or split lines.
