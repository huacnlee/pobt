// The app's screenshots and parts of them (public/screenshots), and the smaller copies the pages show
// (pages/screenshots/small). Taken in English at 150%, each part with another of the golden corpus' builds.
export const SIZES = {
  overview: { width: 2400, height: 1640 },
  tree: { width: 1440, height: 1052 },
  gear: { width: 908, height: 682 },
  item: { width: 600, height: 1031 },
  skills: { width: 1344, height: 892 },
  filters: { width: 1294, height: 480 },
  market: { width: 1294, height: 480 },
} as const;
export type ShotName = keyof typeof SIZES;
/** Pixels of a screenshot to a pixel of the page: it is shown as large as in the app, never larger, to stay sharp. */
export const SCALE = 1.5;
export const SMALL = 1100;
const base = import.meta.env.BASE_URL;
export const shotUrl = (name: string) => `${base}screenshots/${name}`;
export const smallUrl = (name: string) => `${base}screenshots/small/${name}`;
export const shotFile = (name: ShotName) => `${name}.webp`;
