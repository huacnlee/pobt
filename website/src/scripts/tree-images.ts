// The images of the tree's art as they are needed: decoded once, the ones out of use let go when they take much.
import type { Art } from "../../../src/editor/pages/tree/paint";

type Source = Art["data"]["images"][number];

export class TreeImages {
  private readonly had = new Map<string, { picture: ImageBitmap; bytes: number; used: number }>();
  private readonly coming = new Map<string, Promise<ImageBitmap>>();
  private turn = 0;
  private bytes = 0;

  /** `most`: the bytes of decoded pixels above which what is not drawn is let go. `changed`: more are there, and how many
   * are still to come. */
  constructor(
    private readonly most: number,
    private readonly changed: (left: number) => void,
  ) {}

  get = (url: string): ImageBitmap | undefined => this.had.get(url)?.picture;

  /** Bytes of decoded pixels held. */
  get held(): number {
    return this.bytes;
  }

  private read(url: string): Promise<ImageBitmap> {
    const known = this.had.get(url);
    if (known) return Promise.resolve(known.picture);
    let p = this.coming.get(url);
    if (p) return p;
    p = this.make(url).then((picture) => {
      const bytes = picture.width * picture.height * 4;
      this.had.set(url, { picture, bytes, used: this.turn });
      this.bytes += bytes;
      return picture;
    });
    this.coming.set(url, p);
    p.catch(() => undefined).then(() => {
      this.coming.delete(url);
      this.changed(this.coming.size);
    });
    return p;
  }

  private async make(url: string): Promise<ImageBitmap> {
    const [file, part] = url.split("#");
    if (part) {
      const [x, y, w, h] = part.split(",").map(Number) as [number, number, number, number];
      return createImageBitmap(await this.read(file!), x, y, w, h);
    }
    const answer = await fetch(file!);
    if (!answer.ok) throw new Error(`${answer.status} ${file}`);
    return createImageBitmap(await answer.blob());
  }

  /** Resolves once nothing is being read. */
  async all(): Promise<void> {
    while (this.coming.size) await Promise.all(this.coming.values());
  }

  /** The smallest copy of each image: what shows until a better one is there. */
  async small(images: Source[]): Promise<void> {
    await Promise.all(images.map((i) => this.read(i.smaller!.at(-1)!)));
  }

  private static url = (i: Source, times: number) => (times ? i.smaller![times - 1]! : i.path);

  /** How many times each image is halved to draw it now: `wanted`, or the nearest there is. */
  best(images: Source[], wanted: number[]): number[] {
    return images.map((image, i) => {
      const at = wanted[i]!;
      const most = image.smaller!.length;
      for (let off = 0; off <= most; off++) {
        for (const times of [at - off, at + off]) if (times >= 0 && times <= most && this.had.has(TreeImages.url(image, times))) return times;
      }
      return at;
    });
  }

  /** The images `drawn` were just drawn, from the copies `shown`: the ones wanted of them are read. */
  need(images: Source[], wanted: number[], shown: number[], drawn: Set<number>): void {
    for (const i of drawn) {
      const image = images[i]!;
      const held = this.had.get(TreeImages.url(image, shown[i]!));
      if (held) held.used = this.turn;
      const url = TreeImages.url(image, wanted[i]!);
      if (!this.had.has(url)) void this.read(url).catch((e: unknown) => console.warn(e));
    }
  }

  /** Lets go what was not drawn since it was last called, the oldest first, while there is too much. */
  tidy(): void {
    const turn = this.turn++;
    if (this.bytes <= this.most) return;
    const old = [...this.had].filter(([url, h]) => h.used < turn && !url.includes("mini.webp")).sort((a, b) => a[1].used - b[1].used);
    for (const [url, h] of old) {
      if (this.bytes <= this.most) break;
      this.had.delete(url);
      this.bytes -= h.bytes;
      h.picture.close();
    }
  }
}
