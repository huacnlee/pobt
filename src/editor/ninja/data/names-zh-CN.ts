// The classes, ascendancies and leagues of each game in Tencent's Simplified Chinese: made by scripts/ninja-names.mjs.
// A module, not JSON: nshs 0.0.2 stops compiling at a JSON file whose text is not ASCII.
type Words = { classes: Record<string, string>; leagues: Record<string, string> };

const names: Record<"poe1" | "poe2", Words> = {
  "poe1": {
    "classes": {
      "Marauder": "野蛮人",
      "Witch": "女巫",
      "Scion": "贵族",
      "Ranger": "游侠",
      "Duelist": "决斗者",
      "Shadow": "暗影",
      "Templar": "圣堂武僧",
      "Juggernaut": "勇士",
      "Berserker": "暴徒",
      "Chieftain": "酋长",
      "Warden": "守望者",
      "Deadeye": "锐眼",
      "Pathfinder": "追猎者",
      "Occultist": "秘术家",
      "Elementalist": "元素使",
      "Necromancer": "召唤师",
      "Slayer": "处刑者",
      "Gladiator": "卫士",
      "Champion": "冠军",
      "Inquisitor": "判官",
      "Hierophant": "圣宗",
      "Guardian": "守护者",
      "Assassin": "刺客大师",
      "Trickster": "欺诈师",
      "Saboteur": "破坏者",
      "Ascendant": "升华使徒",
      "Reliquarian": "守藏者",
      "Luminary": "光明使者"
    },
    "leagues": {
      "Standard": "标准",
      "Settlers": "君锋城下",
      "Mercenaries": "佣兵",
      "Keepers": "守护者",
      "Mirage": "沙海幻境",
      "Allflame": "永火之咒"
    }
  },
  "poe2": {
    "classes": {
      "Marauder": "野蛮人",
      "Witch": "女巫",
      "Ranger": "游侠",
      "Duelist": "决斗者",
      "Shadow": "暗影",
      "Templar": "圣堂武僧",
      "Warrior": "战士",
      "Sorceress": "魔巫",
      "Huntress": "女猎手",
      "Mercenary": "佣兵",
      "Monk": "行者",
      "Druid": "德鲁伊",
      "Titan": "泰坦",
      "Warbringer": "战争使者",
      "Smith of Kitava": "奇塔弗匠师",
      "Deadeye": "锐眼",
      "Pathfinder": "追猎者",
      "Amazon": "亚马逊",
      "Spirit Walker": "灵魂行者",
      "Ritualist": "仪祭师",
      "Infernalist": "驱炎使",
      "Blood Mage": "命源法师",
      "Lich": "巫妖",
      "Abyssal Lich": "深渊巫妖",
      "Stormweaver": "风暴编织者",
      "Chronomancer": "塑时术师",
      "Disciple of Varashta": "瓦拉煞的门徒",
      "Master at Arms": "武器大师",
      "Knight": "骑士",
      "Tactician": "战术家",
      "Witchhunter": "猎巫人",
      "Gemling Legionnaire": "古灵使徒斗士",
      "Oracle": "神谕者",
      "Shaman": "萨满",
      "Assassin": "刺客",
      "Infiltrator": "潜行者",
      "Martial Artist": "武圣",
      "Invoker": "祈求者",
      "Acolyte of Chayula": "夏乌拉追随者"
    },
    "leagues": {
      "Standard": "永久",
      "Settlers": "君锋城下",
      "Dawn of the Hunt": "狩猎黎明",
      "Rise Of The Abyssal": "深渊崛起",
      "Fate Of The Vaal": "瓦尔的宿命",
      "Runes of Aldur": "奥杜尔秘符",
      "Forbidden Rites": "禁断仪式",
      "Conquerors": "征服者",
      "Conquerors of Wraeclast": "瓦尔克拉斯征服者"
    }
  }
};

export default names;
