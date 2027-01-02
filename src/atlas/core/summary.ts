// What an Atlas tree gives, added up: the allocated nodes' stats, those that say the same with other numbers as one
// line, their first numbers summed ("2% increased …" twice is "4% increased …"; a second number, such as a map tier,
// must be the same in each, or they stay apart).
import { type Tree, statsOf } from "./tree";

export type SummaryLine = { text: string; count: number };

const NUMBER = /\d+(?:\.\d+)?/g;

function format(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100);
}

export function summarize(tree: Tree, alloc: Iterable<number>, choices: Record<number, number> = {}): SummaryLine[] {
  // by the line with its first number made a hole, and its other numbers kept
  const lines = new Map<string, { parts: string[]; nums: string[]; sum: number; count: number }>();
  const order: string[] = [];
  for (const id of alloc) {
    const n = tree.byId.get(id);
    if (!n) continue;
    for (const stat of statsOf(n, choices[id])) {
      for (const line of stat.split("\n")) {
        const nums = Array.from(line.matchAll(NUMBER), (m) => m[0]);
        const first = nums[0];
        const parts = line.split(NUMBER);
        const key = first === undefined ? line : [parts[0], "#", ...parts.slice(1).flatMap((p, i) => (i ? [nums[i], p] : [p]))].join("\u0001");
        const seen = lines.get(key);
        if (seen) {
          seen.sum += first === undefined ? 0 : Number(first);
          seen.count++;
        } else {
          lines.set(key, { parts, nums, sum: first === undefined ? 0 : Number(first), count: 1 });
          order.push(key);
        }
      }
    }
  }
  return order.map((key) => {
    const l = lines.get(key)!;
    if (!l.nums.length) return { text: l.parts.join(""), count: l.count };
    const nums = [format(l.sum), ...l.nums.slice(1)];
    return { text: l.parts.map((p, i) => (i < nums.length ? p + nums[i] : p)).join(""), count: l.count };
  });
}
