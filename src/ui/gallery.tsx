// Every part of the game's look in one window, to see them together as they change: `nsh run src/ui/gallery.tsx`.
import { mount, Scroll, signal, Text, View, type JSX } from "nsh";
import { GameArt, needArt } from "../editor/art";
import { Badge, Button, Card, Checkbox, Heading, Icon, Input, Menu, MenuItem, NumberField, ProgressBar, Row, Segmented, Select, Slider, Switch, Tabs, Text as Words } from "./index";
import { type ArtGame, type BoardRarity, type GemSocket, GearBoard, type GemTone, LivingScene, part, SkillSlab, Socket, SocketedItem, type SocketKind } from "./game";
import { BODY, C, DISPLAY } from "./launcher";

needArt("poe1");
needArt("poe2");

type Worn = { slot: string; name: string; base?: string; rarity: BoardRarity; sockets?: SocketKind[] };
const WORN: Record<ArtGame, Worn[]> = {
  poe1: [
    { slot: "Weapon 1", name: "Starforge", base: "Infernal Sword", rarity: "unique" },
    { slot: "Weapon 2", name: "Aegis Aurora", base: "Champion Kite Shield", rarity: "unique" },
    { slot: "Helmet", name: "Crown of the Inward Eye", base: "Prophet Crown", rarity: "unique" },
    { slot: "Body Armour", name: "Kaom's Heart", base: "Glorious Plate", rarity: "unique" },
    { slot: "Gloves", name: "Titan Gauntlets", rarity: "rare" },
    { slot: "Boots", name: "Titan Greaves", rarity: "rare" },
    { slot: "Belt", name: "Headhunter", base: "Leather Belt", rarity: "unique" },
    { slot: "Amulet", name: "Onyx Amulet", rarity: "rare" },
    { slot: "Ring 1", name: "Two-Stone Ring", rarity: "rare" },
    { slot: "Ring 2", name: "Diamond Ring", rarity: "rare" },
    { slot: "Flask 1", name: "Divine Life Flask", rarity: "magic" },
    { slot: "Flask 2", name: "Granite Flask", rarity: "magic" },
    { slot: "Flask 3", name: "Jade Flask", rarity: "magic" },
    { slot: "Flask 4", name: "Quicksilver Flask", rarity: "magic" },
    { slot: "Flask 5", name: "Diamond Flask", rarity: "magic" },
  ],
  poe2: [
    { slot: "Weapon 1", name: "Gemini Bow", rarity: "rare", sockets: ["rune", "rune"] },
    { slot: "Weapon 2", name: "Visceral Quiver", rarity: "rare" },
    { slot: "Helmet", name: "Soldier Greathelm", rarity: "rare", sockets: ["red"] },
    { slot: "Body Armour", name: "Soldier Cuirass", rarity: "rare", sockets: ["rune", "rune"] },
    { slot: "Gloves", name: "Stocky Mitts", rarity: "rare", sockets: ["rune"] },
    { slot: "Boots", name: "Rough Greaves", rarity: "rare", sockets: ["empty"] },
    { slot: "Belt", name: "Headhunter", base: "Heavy Belt", rarity: "unique" },
    { slot: "Amulet", name: "Stellar Amulet", rarity: "rare" },
    { slot: "Ring 1", name: "Ruby Ring", rarity: "rare" },
    { slot: "Ring 2", name: "Gold Ring", rarity: "rare" },
    { slot: "Flask 1", name: "Ultimate Life Flask", rarity: "magic" },
    { slot: "Flask 2", name: "Ultimate Mana Flask", rarity: "magic" },
    { slot: "Charm 1", name: "Thawing Charm", rarity: "magic" },
    { slot: "Charm 2", name: "Ruby Charm", rarity: "magic" },
    { slot: "Charm 3", name: "Golden Charm", rarity: "magic" },
  ],
};
const SKILLS: { name: string; note: string; dps: string; supports: [string, GemTone][] }[] = [
  { name: "Lightning Arrow", note: "主技能", dps: "1,509,364", supports: [["Martial Tempo", "green"], ["Scattershot", "green"], ["Lightning Infusion", "blue"], ["Conduction", "blue"]] },
  { name: "Boneshatter", note: "副手", dps: "240,118", supports: [["Impact Shockwave", "red"], ["Heavy Swing", "red"]] },
];

const gem = (name: string) => () => <GameArt game="poe1" name={name} fit={{ w: "100%", h: "100%" }} />;
const LINKED: { label: string; name: string; base?: string; unique?: boolean; cells: [number, number]; sockets: GemSocket[] }[] = [
  {
    label: "胸甲 · 六连",
    name: "Astral Plate",
    cells: [2, 3],
    sockets: [
      { tone: "red", icon: gem("Cyclone") },
      { tone: "red", icon: gem("Brutality Support"), linked: true },
      { tone: "red", icon: gem("Melee Physical Damage Support"), linked: true },
      { tone: "green", icon: gem("Fortify Support"), linked: true },
      { tone: "red", icon: gem("Infused Channelling Support"), linked: true },
      { tone: "blue", linked: true },
    ],
  },
  {
    label: "手套 · 3 + 1",
    name: "Titan Gauntlets",
    cells: [2, 2],
    sockets: [
      { tone: "blue", icon: gem("Frostblink") },
      { tone: "green", icon: gem("Faster Casting Support"), linked: true },
      { tone: "red", icon: gem("Lifetap Support"), linked: true },
      { tone: "green", icon: gem("Grace") },
    ],
  },
  { label: "单手 · 三连", name: "Ambusher", cells: [1, 3], sockets: [{ tone: "green", icon: gem("Dash") }, { tone: "white", linked: true }, { tone: "blue", linked: true }] },
];

const Part = (props: { title: string; children: JSX.Element }) => (
  <View class="gap-4">
    <Heading title={props.title} />
    {props.children}
  </View>
);

function Gallery() {
  const game = signal<ArtGame>("poe2");
  const set = signal(0);
  const chosen = signal(0);
  const on = signal(true);
  const tab = signal("a");
  const n = signal(20);
  const text = signal("");
  return (
    <View class="flex-1" style={{ backgroundColor: C.bg }}>
      <Scroll class="flex-1" scrollbar contentClass="gap-10 px-10 pt-14 pb-16">
        <View class="flex-row items-center gap-4">
          <Words variant="title">POBT 界面组件</Words>
          <View class="flex-1" />
          <Segmented label="游戏" items={[{ value: "poe1", label: "PoE 1" }, { value: "poe2", label: "PoE 2" }]} value={game()} onChange={(v) => game.set(v as ArtGame)} />
        </View>

        <Part title="字体 Type">
          <View class="gap-2">
            <Text style={{ fontFamily: DISPLAY, fontSize: 44, fontWeight: "700", color: "#f1ead9" }}>流放之路 Path of Exile 1234567890</Text>
            <Text style={{ fontFamily: DISPLAY, fontSize: 22, fontWeight: "500", color: C.goldHi }}>暴風雪與雷霆 Conquerors of Wraeclast</Text>
            <Text style={{ fontFamily: BODY, fontSize: 14, color: C.text }}>正文：每秒伤害 1,509,364.5，击中有效生命 127,648，火焰抗性 75%。</Text>
          </View>
        </Part>

        <Part title="按钮">
          <View class="flex-row flex-wrap items-center gap-3">
            <Button variant="primary" label="主按钮" />
            <Button label="普通" />
            <Button icon="download" label="导入构筑" />
            <Button variant="ghost" label="次要" />
            <Button variant="gold" icon="crown" label="Pro" />
            <Button variant="destructive" label="删除" />
            <Button disabled label="不可用" />
            <Button busy label="计算中" />
          </View>
          <View class="flex-row flex-wrap items-center gap-3">
            <Button variant="primary" size="lg" label="继续" />
            <Button size="lg" icon="folder-open" label="全部构筑" />
            <Button size="sm" label="小号" />
          </View>
        </Part>

        <Part title="主画面 LivingScene">
          <View class="h-96 overflow-hidden">
            <LivingScene height={384} />
          </View>
        </Part>

        <Part title="装备面板 GearBoard">
          <View class="w-full self-center" style={{ maxWidth: 1100 }}>
            <GearBoard
              game={game()}
              slots={WORN[game()]}
              charms={3}
              sets={2}
              set={set()}
              onSet={(v) => set.set(v)}
              cell={(worn, box) => (
                <>
                  <GameArt game={game()} name={worn().name} base={worn().base} unique={worn().rarity === "unique"} fit={{ w: "100%", h: "100%" }} />
                  <View class="absolute inset-0 flex-row items-center justify-center gap-1" style={{ pointerEvents: "none" }}>
                    <Each of={worn().sockets ?? []}>{(k) => (
                      <View style={{ width: part(box.unit * 0.68, box.w), aspectRatio: 1 }}>
                        <Socket kind={k()} />
                      </View>
                    )}</Each>
                  </View>
                </>
              )}
            />
          </View>
        </Part>

        <Part title="PoE1：宝石镶在装备上 SocketedItem">
          <View class="flex-row flex-wrap gap-8">
            <Each of={LINKED}>
              {(l) => (
                <View class="items-center gap-3">
                  <SocketedItem
                    cells={l().cells}
                    unit={64}
                    sockets={l().sockets}
                    picture={(w, h) => <GameArt game="poe1" name={l().name} base={l().base} unique={l().unique} fit={{ w, h }} />}
                  />
                  <Words variant="caption" tone="muted">{l().label}</Words>
                </View>
              )}
            </Each>
          </View>
        </Part>

        <Part title="PoE2：技能石板 SkillSlab">
          <View class="gap-4" style={{ maxWidth: 940 }}>
            <Each of={SKILLS}>
              {(s, i) => (
                <SkillSlab
                  name={s().name}
                  note={s().note}
                  level="等级 20"
                  selected={chosen() === i()}
                  onPress={() => chosen.set(i())}
                  icon={(size) => <GameArt game="poe2" name={s().name} size={size} />}
                  end={<Text style={{ fontFamily: DISPLAY, fontSize: 17, fontWeight: "700", color: "#e8dcc0" }}>{s().dps}</Text>}
                  supports={s().supports.map(([name, tone]) => ({ name, tone, icon: (size: number) => <GameArt game="poe2" name={name} size={size} /> }))}
                />
              )}
            </Each>
          </View>
        </Part>

        <Part title="插槽 Socket">
          <View class="flex-row gap-4">
            <Each of={["empty", "rune", "jewel", "red", "green", "blue", "diamond"] as SocketKind[]}>{(k) => <Socket kind={k()} size={60} />}</Each>
          </View>
        </Part>

        <Part title="表单与控件">
          <View class="flex-row flex-wrap items-start gap-8">
            <View class="w-72 gap-3">
              <Input value={text()} onChange={(v) => text.set(v)} placeholder="搜索词缀" />
              <Select label="职业" options={[{ value: "a", title: "主教" }, { value: "b", title: "勇士" }]} value={tab()} onChange={(v) => tab.set(v)} />
              <NumberField label="等级" value={n()} onChange={(v) => n.set(v ?? 0)} />
              <Slider label="数值" value={n()} min={0} max={100} onChange={(v) => n.set(v)} />
              <ProgressBar value={n() / 100} />
            </View>
            <View class="w-72 gap-3">
              <Switch label="启用" checked={on()} onChange={(v) => on.set(v)} />
              <Checkbox label="计入总伤害" checked={on()} onChange={(v) => on.set(v)} />
              <Tabs label="页" items={[{ value: "a", label: "总览" }, { value: "b", label: "天赋树" }]} value={tab()} onChange={(v) => tab.set(v)} />
              <View class="flex-row gap-2"><Badge label="普通" /><Badge tone="primary" label="主技能" /><Badge tone="warning" label="注意" /></View>
            </View>
            <Menu align="start" trigger={<Button label="打开菜单" trailingIcon="chevron-down" />}>
              <MenuItem label="重命名" onSelect={() => {}} />
              <MenuItem label="复制" onSelect={() => {}} />
              <MenuItem label="删除" destructive onSelect={() => {}} />
            </Menu>
            <Card title="卡片" class="w-80" bodyClass="p-1">
              <Row selected><Words>选中的行</Words></Row>
              <Row><Words>普通的行</Words><View class="flex-1" /><Icon name="chevron-right" size="sm" tone="muted" /></Row>
            </Card>
          </View>
        </Part>
      </Scroll>
    </View>
  );
}

mount(Gallery);
