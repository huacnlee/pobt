// A file dropped on the window: a browser gives the file itself, the desktops where it is (a `file:` URL).
export type Dropped = File | string;

/** The first file of an `onFileDrop`, or nothing when it brought none (a link, say). */
export const droppedFile = (e: { uris: string[]; files: { file: File | null }[] }): Dropped | undefined =>
  e.files.find((f) => f.file)?.file ?? e.uris.find((u) => u.startsWith("file:"));

/** The path a `file:` URL names: file:///C:/Users/… on Windows, file:///home/… elsewhere. */
export const pathOf = (url: string): string => decodeURIComponent(new URL(url).pathname).replace(/^\/([A-Za-z]:)/, "$1");

/** Its name, without its folders. */
export const nameOf = (file: Dropped): string => (typeof file === "string" ? pathOf(file).replace(/^.*\//, "") : file.name);
