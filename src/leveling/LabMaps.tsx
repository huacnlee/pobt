// The Labyrinth's maps, drawn as poelab's picture and Exile UI's overlay show it, to be read at a glance: the room the
// player is in, large (its doors where the compass puts them, each with the room it leads to, the door of the way to
// Izaro marked, what is in the room), and the whole day's layout (each room named, what is in it as icons, the way from
// the start to Izaro, where the player is and has been). The rooms' own shapes are not known (no picture of them is
// free to use): a room is drawn as a box, its doors on its sides and corners by their compass directions.
import { Canvas, type CanvasRenderingContext2D, Text, View } from "nsh";
import { t } from "nsh/i18n";
import { type Compass, finalTrial, type LabPlace } from "./core/lab";

/** What a room holds, as the maps mark it. */
export type Mark = "goldenKey" | "silverKey" | "goldenDoor" | "silverDoor" | "darkshrine" | "argus" | "trap";

const MARK_OF: [Mark, (c: string) => boolean][] = [
  ["goldenKey", (c) => c === "golden-key"],
  ["goldenDoor", (c) => c === "golden-door"],
  ["silverKey", (c) => c === "silver-key"],
  ["silverDoor", (c) => c === "silver-door"],
  ["darkshrine", (c) => c === "darkshrine"],
  ["argus", (c) => c === "argus"],
  ["trap", (c) => /gauntlet|puzzle|trap/i.test(c)],
];

/** The marks of a room's contents, each once, in the maps' order. */
export const marksIn = (contents: string[]): Mark[] => MARK_OF.filter(([, is]) => contents.some(is)).map(([m]) => m);

// One colour each: where the player is (cyan) is no other mark's colour.
export const COLORS = {
  here: "#22d3ee",
  route: "#4ade80",
  room: "#1c2033",
  visited: "#2b3340",
  line: "#6b7290",
  secret: "#a78bfa",
  trial: "#f472b6",
  text: "#e5e7eb",
  dim: "#9ca3af",
  gold: "#facc15",
  silver: "#cbd5e1",
  darkshrine: "#a855f7",
  argus: "#ef4444",
  trap: "#fb923c",
  field: "#0c0e16",
};

const FONT = (size: number, weight = "500") => `${weight} ${size}px system-ui`;

/** Draws mark `m` centred at `x`, `y`, `s` across: a key, a door, a shrine, an eye, a warning sign. */
export function drawMark(cx: CanvasRenderingContext2D, m: Mark, x: number, y: number, s: number) {
  const r = s / 2;
  cx.save();
  cx.lineJoin = "round";
  cx.lineCap = "round";
  cx.strokeStyle = "#0c0e16";
  cx.lineWidth = Math.max(1, s / 10);
  if (m === "goldenKey" || m === "silverKey") {
    cx.fillStyle = m === "goldenKey" ? COLORS.gold : COLORS.silver;
    // its bow, its shaft, its two teeth
    cx.beginPath();
    cx.arc(x - r * 0.45, y, r * 0.45, 0, Math.PI * 2);
    cx.fill();
    cx.stroke();
    cx.fillRect(x - r * 0.05, y - r * 0.13, r * 1.0, r * 0.26);
    cx.fillRect(x + r * 0.55, y, r * 0.18, r * 0.5);
    cx.fillRect(x + r * 0.8, y, r * 0.18, r * 0.38);
    cx.fillStyle = "#0c0e16";
    cx.beginPath();
    cx.arc(x - r * 0.45, y, r * 0.16, 0, Math.PI * 2);
    cx.fill();
  } else if (m === "goldenDoor" || m === "silverDoor") {
    cx.fillStyle = m === "goldenDoor" ? COLORS.gold : COLORS.silver;
    // an arched door with its keyhole
    cx.beginPath();
    cx.moveTo(x - r * 0.7, y + r);
    cx.lineTo(x - r * 0.7, y - r * 0.2);
    cx.arc(x, y - r * 0.2, r * 0.7, Math.PI, 0);
    cx.lineTo(x + r * 0.7, y + r);
    cx.closePath();
    cx.fill();
    cx.stroke();
    cx.fillStyle = "#0c0e16";
    cx.beginPath();
    cx.arc(x, y + r * 0.15, r * 0.16, 0, Math.PI * 2);
    cx.fill();
  } else if (m === "darkshrine") {
    cx.fillStyle = COLORS.darkshrine;
    // an obelisk on its step
    cx.beginPath();
    cx.moveTo(x, y - r);
    cx.lineTo(x + r * 0.45, y + r * 0.55);
    cx.lineTo(x - r * 0.45, y + r * 0.55);
    cx.closePath();
    cx.fill();
    cx.stroke();
    cx.fillRect(x - r * 0.75, y + r * 0.6, r * 1.5, r * 0.35);
  } else if (m === "argus") {
    // an eye
    cx.fillStyle = COLORS.argus;
    cx.beginPath();
    cx.moveTo(x - r, y);
    cx.quadraticCurveTo(x, y - r * 1.1, x + r, y);
    cx.quadraticCurveTo(x, y + r * 1.1, x - r, y);
    cx.closePath();
    cx.fill();
    cx.stroke();
    cx.fillStyle = "#0c0e16";
    cx.beginPath();
    cx.arc(x, y, r * 0.32, 0, Math.PI * 2);
    cx.fill();
  } else {
    // a warning sign
    cx.fillStyle = COLORS.trap;
    cx.beginPath();
    cx.moveTo(x, y - r);
    cx.lineTo(x + r, y + r * 0.8);
    cx.lineTo(x - r, y + r * 0.8);
    cx.closePath();
    cx.fill();
    cx.stroke();
    cx.fillStyle = "#0c0e16";
    cx.fillRect(x - r * 0.09, y - r * 0.4, r * 0.18, r * 0.65);
    cx.fillRect(x - r * 0.09, y + r * 0.38, r * 0.18, r * 0.18);
  }
  cx.restore();
}

/** Marks `marks` in a row centred at `x`, `y`. */
function drawMarks(cx: CanvasRenderingContext2D, marks: Mark[], x: number, y: number, s: number) {
  const gap = s * 1.15;
  marks.forEach((m, i) => drawMark(cx, m, x - ((marks.length - 1) * gap) / 2 + i * gap, y, s));
}

/** A tag: `text` on a pill of `color`, centred at `x`, `y`. */
function drawTag(cx: CanvasRenderingContext2D, text: string, x: number, y: number, color: string, size = 11) {
  cx.font = FONT(size, "700");
  const w = cx.measureText(text).width + size;
  const h = size + 7;
  cx.fillStyle = color;
  // a pill: two half circles and the band between
  cx.beginPath();
  cx.arc(x - w / 2 + h / 2, y, h / 2, Math.PI / 2, (Math.PI * 3) / 2);
  cx.arc(x + w / 2 - h / 2, y, h / 2, -Math.PI / 2, Math.PI / 2);
  cx.closePath();
  cx.fill();
  cx.fillStyle = "#0c0e16";
  cx.textAlign = "center";
  cx.textBaseline = "middle";
  cx.fillText(text, x, y + 0.5);
}

/** `text` in lines of at most `width`, broken at its spaces (a Chinese name stays one line). */
function lines(cx: CanvasRenderingContext2D, text: string, width: number): string[] {
  if (cx.measureText(text).width <= width || !text.includes(" ")) return [text];
  return text.split(" ");
}

/** An arrow from `x0`, `y0` to `x1`, `y1`. */
function arrow(cx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, head: number) {
  const a = Math.atan2(y1 - y0, x1 - x0);
  cx.beginPath();
  cx.moveTo(x0, y0);
  cx.lineTo(x1, y1);
  cx.stroke();
  cx.beginPath();
  cx.moveTo(x1, y1);
  cx.lineTo(x1 - head * Math.cos(a - 0.45), y1 - head * Math.sin(a - 0.45));
  cx.lineTo(x1 - head * Math.cos(a + 0.45), y1 - head * Math.sin(a + 0.45));
  cx.closePath();
  cx.fill();
}

/** What the maps say of the rooms: each room's name in the player's language. */
export interface LabWords {
  name: (room: number) => string;
  start: string;
  trial: string;
  izaro: string;
  here: string;
  next: string;
  secret: string;
  /** A door by its compass direction ("NE": "north-east door"). */
  door: (dir: string) => string;
  /** Where the player came in from. */
  from: (room: string) => string;
}

/** A room's label: Izaro's room, a trial, or its name. */
const labelOf = (compass: Compass, i: number, words: LabWords) => (i === finalTrial(compass) ? words.izaro : compass.rooms[i].trial ? words.trial : words.name(i));

// ---- the whole layout

/** Where the compass's rooms are drawn in `width` × `height`: their box fitted in it, with room around for the start,
 * the names under the rooms and the tags over them. */
function frame(compass: Compass, width: number, height: number) {
  const xs = compass.rooms.map((r) => r.x);
  const ys = compass.rooms.map((r) => r.y);
  const x0 = Math.min(...xs) - 90;
  const y0 = Math.min(...ys) - 44;
  const w = Math.max(...xs) + 50 - x0;
  const h = Math.max(...ys) + 50 - y0;
  const s = Math.min(width / w, height / h);
  const ox = (width - w * s) / 2 - x0 * s;
  const oy = (height - h * s) / 2 - y0 * s;
  return { at: (x: number, y: number) => [ox + x * s, oy + y * s] as const, size: Math.max(7, Math.min(14, s * 14)), scale: s };
}

/** Draws the whole layout: its doors (the way to Izaro green, secret passages dashed), its rooms named (the trials as
 * diamonds), what is in them, the start, where the player is and has been. `dim`: another difficulty's, faded. */
export function drawGraph(cx: CanvasRenderingContext2D, compass: Compass, place: LabPlace | null, route: number[], words: LabWords, width: number, height: number, bare: boolean, dim: boolean) {
  const { at, size } = frame(compass, width, height);
  if (!bare) {
    cx.fillStyle = COLORS.field;
    cx.fillRect(0, 0, width, height);
  }
  if (dim) cx.globalAlpha = 0.45;
  const onRoute = (a: number, b: number) => {
    const i = route.indexOf(a);
    return i >= 0 && (route[i + 1] === b || route[i - 1] === b);
  };
  // the start: the plaza's door into the first room
  const [fx, fy] = at(compass.rooms[0].x, compass.rooms[0].y);
  cx.strokeStyle = COLORS.route;
  cx.fillStyle = COLORS.route;
  cx.lineWidth = 3;
  arrow(cx, fx - size * 4.2, fy, fx - size - 4, fy, 7);
  cx.font = FONT(11, "700");
  cx.textAlign = "center";
  cx.textBaseline = "bottom";
  cx.fillText(words.start, fx - size * 4.2 + 12, fy - 6);
  // the doors
  compass.rooms.forEach((r, i) => {
    const [x, y] = at(r.x, r.y);
    for (const to of r.exits) {
      const [tx, ty] = at(compass.rooms[to].x, compass.rooms[to].y);
      const way = onRoute(i, to);
      cx.setLineDash([]);
      cx.strokeStyle = way ? COLORS.route : COLORS.line;
      cx.lineWidth = way ? 4 : 2;
      cx.beginPath();
      cx.moveTo(x, y);
      cx.lineTo(tx, ty);
      cx.stroke();
    }
    for (const to of r.secret) {
      if (to < i && compass.rooms[to].secret.includes(i)) continue;
      const [tx, ty] = at(compass.rooms[to].x, compass.rooms[to].y);
      cx.setLineDash([5, 4]);
      cx.strokeStyle = onRoute(i, to) ? COLORS.route : COLORS.secret;
      cx.lineWidth = 2;
      cx.beginPath();
      cx.moveTo(x, y);
      cx.lineTo(tx, ty);
      cx.stroke();
    }
  });
  cx.setLineDash([]);
  const visited = new Set(place?.visited ?? []);
  const end = finalTrial(compass);
  compass.rooms.forEach((r, i) => {
    const [x, y] = at(r.x, r.y);
    const here = place?.current === i;
    const s = i === end ? size * 1.25 : size;
    if (here) {
      // a glow around it
      cx.fillStyle = "rgba(34, 211, 238, 0.28)";
      cx.beginPath();
      cx.arc(x, y, s * 2, 0, Math.PI * 2);
      cx.fill();
    }
    cx.beginPath();
    if (r.trial) {
      cx.moveTo(x, y - s * 1.25);
      cx.lineTo(x + s * 1.25, y);
      cx.lineTo(x, y + s * 1.25);
      cx.lineTo(x - s * 1.25, y);
      cx.closePath();
    } else cx.rect(x - s, y - s, s * 2, s * 2);
    cx.fillStyle = visited.has(i) && !here ? COLORS.visited : COLORS.room;
    cx.fill();
    cx.lineWidth = here ? 3.5 : r.trial ? 2 : 1.5;
    cx.strokeStyle = here ? COLORS.here : r.trial ? COLORS.trial : COLORS.line;
    cx.stroke();
    if (visited.has(i) && !here) {
      // a check
      cx.strokeStyle = COLORS.dim;
      cx.lineWidth = 2;
      cx.beginPath();
      cx.moveTo(x - s * 0.45, y);
      cx.lineTo(x - s * 0.1, y + s * 0.4);
      cx.lineTo(x + s * 0.5, y - s * 0.4);
      cx.stroke();
    }
    // what is in it, over it
    const marks = marksIn(r.contents);
    if (marks.length) drawMarks(cx, marks, x, y - s - 9, 13);
    // its name, under it
    cx.font = FONT(11, i === end ? "700" : "500");
    cx.fillStyle = r.trial ? COLORS.trial : visited.has(i) && !here ? COLORS.dim : COLORS.text;
    cx.textAlign = "center";
    cx.textBaseline = "top";
    lines(cx, labelOf(compass, i, words), 76).forEach((line, k) => cx.fillText(line, x, y + s * (r.trial ? 1.3 : 1) + 4 + k * 13));
    if (here) drawTag(cx, words.here, x, y - s - (marks.length ? 26 : 13), COLORS.here);
  });
  cx.globalAlpha = 1;
}

/** The whole day's layout, as wide as it is given (`fill`: as tall too, the overlay's, which a press elsewhere drags);
 * a press on a room tells the player is there (`onPick`). `dim`: another difficulty's than the run's. */
export function LabGraph(props: { compass: Compass; place: LabPlace | null; route: number[]; words: LabWords; fill?: boolean; dim?: boolean; onPick?: (room: number) => void; class?: string; testID?: string }) {
  let size = { width: 0, height: 0 };
  const pick = (x: number, y: number) => {
    const { at, size: r } = frame(props.compass, size.width, size.height);
    let best = -1;
    let dist = Infinity;
    props.compass.rooms.forEach((room, i) => {
      const [rx, ry] = at(room.x, room.y);
      const d = Math.hypot(rx - x, ry - y);
      if (d < dist) [best, dist] = [i, d];
    });
    if (best >= 0 && dist <= r * 2) props.onPick?.(best);
  };
  return (
    <Canvas
      class={props.class ?? "w-full"}
      style={props.fill ? undefined : { aspectRatio: 2.3 }}
      desktop={props.fill ? { windowDrag: true } : undefined}
      accessibilityLabel={t("leveling.lab.map")}
      testID={props.testID ?? "lab-map"}
      onPress={(e) => (e ? pick(e.position.x, e.position.y) : undefined)}
      draw={(cx, area) => {
        size = area;
        drawGraph(cx, props.compass, props.place, props.route, props.words, area.width, area.height, !!props.fill, !!props.dim);
      }}
    />
  );
}

// ---- the room the player is in

/** Where a door in direction `dir` is on a box of half-sizes `w`, `h` centred at 0, 0, and which way it points. */
const SIDES: Record<string, [number, number]> = { N: [0, -1], NE: [1, -1], E: [1, 0], SE: [1, 1], S: [0, 1], SW: [-1, 1], W: [-1, 0], NW: [-1, -1] };

/** Draws the room `room` (null: the plaza) large: a box, its doors on its sides and corners by their compass
 * directions, each an arrow to the room it leads to (named, with what is in it, its door named), the way to Izaro's
 * door green and tagged; what is in the room, and the room the player came from, inside it; a secret passage under
 * it. */
export function drawRoom(cx: CanvasRenderingContext2D, compass: Compass, room: number | null, from: number | null, next: number | null, visited: Set<number>, words: LabWords, plaza: string, width: number, height: number, bare: boolean) {
  if (!bare) {
    cx.fillStyle = COLORS.field;
    cx.fillRect(0, 0, width, height);
  }
  const cxm = width / 2;
  const cym = height * 0.54;
  const w = Math.min(width * 0.18, 140);
  const h = Math.min(height * 0.2, 90);
  const r = room === null ? null : compass.rooms[room];
  // the room
  cx.fillStyle = COLORS.room;
  cx.strokeStyle = COLORS.here;
  cx.lineWidth = 3;
  cx.beginPath();
  cx.rect(cxm - w, cym - h, w * 2, h * 2);
  cx.fill();
  cx.stroke();
  cx.textAlign = "center";
  cx.textBaseline = "middle";
  cx.font = FONT(15, "700");
  cx.fillStyle = COLORS.text;
  const title = room === null ? plaza : labelOf(compass, room, words);
  cx.fillText(title, cxm, cym - h + 20);
  // what is in it, in two columns
  const marks = r ? marksIn(r.contents) : [];
  marks.forEach((m, i) => {
    const col = marks.length > 2 ? i % 2 : 0;
    const row = marks.length > 2 ? Math.floor(i / 2) : i;
    const x = marks.length > 2 ? cxm - w + 16 + col * w : cxm - w * 0.55;
    const y = cym - h + 50 + row * 24;
    if (y > cym + h - 24) return;
    drawMark(cx, m, x, y, 17);
    cx.font = FONT(12);
    cx.fillStyle = COLORS.text;
    cx.textAlign = "left";
    cx.fillText(t(`leveling.lab.legend.${m}`), x + 14, y);
  });
  // where the player came in from
  if (from !== null) {
    cx.font = FONT(12);
    cx.fillStyle = COLORS.dim;
    cx.textAlign = "center";
    cx.fillText(words.from(labelOf(compass, from, words)), cxm, cym + h - 14);
  }
  // its doors: the plaza's one door leads into the first room
  const doors = r ? r.doors : [{ dir: "N", to: 0 }];
  const taken = new Map<string, number>();
  for (const d of doors) {
    const secret = d.dir === "C";
    const [sx, sy] = secret ? [0, 1] : (SIDES[d.dir] ?? [0, -1]);
    // doors of one direction side by side
    const n = taken.get(d.dir) ?? 0;
    taken.set(d.dir, n + 1);
    const shift = n * 18;
    const ex = cxm + sx * w + (sy !== 0 && sx === 0 ? shift : 0);
    const ey = cym + sy * h + (sx !== 0 && sy === 0 ? shift : 0);
    const len = Math.min(width, height) * 0.2;
    const norm = Math.hypot(sx, sy) || 1;
    const tx = ex + (sx / norm) * len;
    const ty = ey + (sy / norm) * len;
    const way = d.to === next;
    const been = visited.has(d.to);
    cx.setLineDash(secret ? [6, 5] : []);
    cx.strokeStyle = way ? COLORS.route : secret ? COLORS.secret : been ? COLORS.line : COLORS.text;
    cx.fillStyle = cx.strokeStyle;
    cx.lineWidth = way ? 5 : 2.5;
    arrow(cx, ex, ey, tx, ty, way ? 14 : 10);
    cx.setLineDash([]);
    // the door itself, on the wall
    cx.fillStyle = way ? COLORS.route : COLORS.line;
    cx.fillRect(ex - 6, ey - 6, 12, 12);
    // the room it leads to, past the arrow's head
    const lx = tx + (sx / norm) * 12;
    const ly = ty + (sy / norm) * 12;
    cx.textAlign = sx > 0 ? "left" : sx < 0 ? "right" : "center";
    cx.textBaseline = sy > 0 ? "top" : sy < 0 ? "bottom" : "middle";
    cx.font = FONT(15, way ? "700" : "600");
    cx.fillStyle = way ? COLORS.route : compass.rooms[d.to].trial ? COLORS.trial : been ? COLORS.dim : COLORS.text;
    const label = labelOf(compass, d.to, words);
    cx.fillText(label, lx, ly);
    // the door's name, along the arrow
    cx.font = FONT(11);
    cx.fillStyle = way ? COLORS.route : secret ? COLORS.secret : COLORS.dim;
    cx.textAlign = sx >= 0 ? "left" : "right";
    cx.textBaseline = "middle";
    cx.fillText(secret ? words.secret : words.door(d.dir), (ex + tx) / 2 + (sx >= 0 ? 8 : -8), (ey + ty) / 2 + (sy === 0 ? -10 : 0));
    cx.font = FONT(15, way ? "700" : "600");
    const lw = cx.measureText(label).width;
    const marksTo = marksIn(compass.rooms[d.to].contents);
    if (marksTo.length) {
      const mx = sx > 0 ? lx + lw / 2 : sx < 0 ? lx - lw / 2 : lx;
      const my = sy > 0 ? ly + 26 : sy < 0 ? ly - 30 : ly + 18;
      drawMarks(cx, marksTo, mx, my, 14);
    }
    if (way) {
      const ty2 = sy > 0 ? ly + (marksTo.length ? 48 : 30) : sy < 0 ? ly - (marksTo.length ? 52 : 34) : ly - 22;
      const tx2 = sx > 0 ? lx + lw / 2 : sx < 0 ? lx - lw / 2 : lx;
      drawTag(cx, words.next, tx2, ty2, COLORS.route, 11);
    }
  }
}

/** The room the player is in (null: the plaza), large; `next`: the room on the way to Izaro. */
export function RoomMap(props: { compass: Compass; room: number | null; from: number | null; next: number | null; visited: number[]; words: LabWords; plaza: string; fill?: boolean; class?: string }) {
  return (
    <Canvas
      class={props.class ?? "w-full"}
      style={props.fill ? undefined : { aspectRatio: 1.6 }}
      desktop={props.fill ? { windowDrag: true } : undefined}
      accessibilityLabel={t("leveling.lab.roomMap")}
      testID="lab-room"
      draw={(cx, area) => drawRoom(cx, props.compass, props.room, props.from, props.next, new Set(props.visited), props.words, props.plaza, area.width, area.height, !!props.fill)}
    />
  );
}

// ---- the legend

type LegendKey = "here" | "route" | "visited" | "trial" | "secret" | Mark;

function drawLegend(cx: CanvasRenderingContext2D, key: LegendKey) {
  const s = 16;
  if (key === "here") {
    cx.strokeStyle = COLORS.here;
    cx.lineWidth = 3;
    cx.strokeRect(3, 3, s - 6, s - 6);
  } else if (key === "route" || key === "secret") {
    cx.strokeStyle = key === "route" ? COLORS.route : COLORS.secret;
    cx.lineWidth = key === "route" ? 4 : 2;
    cx.setLineDash(key === "secret" ? [3, 3] : []);
    cx.beginPath();
    cx.moveTo(1, s / 2);
    cx.lineTo(s - 1, s / 2);
    cx.stroke();
    cx.setLineDash([]);
  } else if (key === "visited") {
    cx.fillStyle = COLORS.visited;
    cx.fillRect(2, 2, s - 4, s - 4);
    cx.strokeStyle = COLORS.dim;
    cx.lineWidth = 2;
    cx.beginPath();
    cx.moveTo(4.5, 8);
    cx.lineTo(7, 11);
    cx.lineTo(12, 5);
    cx.stroke();
  } else if (key === "trial") {
    cx.strokeStyle = COLORS.trial;
    cx.lineWidth = 2;
    cx.beginPath();
    cx.moveTo(8, 1.5);
    cx.lineTo(14.5, 8);
    cx.lineTo(8, 14.5);
    cx.lineTo(1.5, 8);
    cx.closePath();
    cx.stroke();
  } else drawMark(cx, key, s / 2, s / 2, 14);
}

/** What the maps' marks mean, each drawn as the maps draw it. */
export function LabLegend() {
  const keys: LegendKey[] = ["here", "route", "visited", "trial", "secret", "goldenKey", "goldenDoor", "silverKey", "silverDoor", "darkshrine", "argus", "trap"];
  return (
    <View class="flex-row flex-wrap items-center gap-x-3 gap-y-1">
      <Each of={keys}>
        {(k) => (
          <View class="flex-row items-center gap-1">
            <Canvas class="size-4" draw={(cx) => drawLegend(cx, k())} />
            <Text class="text-[11px] text-muted-foreground">{t(`leveling.lab.legend.${k()}`)}</Text>
          </View>
        )}
      </Each>
    </View>
  );
}
