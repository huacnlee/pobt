// The parts of the screens drawn in the game's look (DESIGN.md "The game's look"): a page puts them together, none draws
// a frame, a button or a socket of its own.
export { type ArtGame, gameArt, type Painting, paintingArt, windowArt } from "./art";
export { type BoardRarity, cellsOf, GearBoard, type Part, part, placeOf } from "./GearBoard";
export { Bag } from "./Bag";
export { ElementIcon } from "./ElementIcon";
export { LivingScene, noPaintings, turnPainting } from "./LivingScene";
export { type GemTone, SkillSlab, type SlabSupport } from "./SkillSlab";
export { Augment, Socket, type SocketKind } from "./Socket";
export { GemSetting, SlabGround } from "./GemSetting";
export { Vignette } from "./Vignette";
export { type GemSocket, SocketedItem, SocketLayer } from "./SocketedItem";
