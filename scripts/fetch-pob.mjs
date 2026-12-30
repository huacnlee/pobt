// Fetches a Path of Building for the tests (`POB_DIR`): its portable release without the passive trees' art and the
// timeless jewels' data, 17 MB of its 650 MB, read out of the release's zip with ranged requests. `--builds` keeps what
// opening a build needs besides (the golden builds, ext/pobt-native/tests/golden.rs): the trees' data and the timeless
// jewels' tables (their `.lua` and `.json`), not the trees' art nor the timeless jewels' seeds, so a timeless jewel's
// passives are not what they are with all of POB; `--all` keeps everything (the web's build, web/pack.mjs); `--poe2` fetches Path of Building for Path of Exile 2 (`POB2_DIR`).
//
// POB updates itself from the manifest.xml of its master branch, which can be ahead of its latest release: 0.28.1 for
// Path of Exile 2 was never released. `<tag>+<commit>` is the release as its own updater (UpdateCheck.lua) leaves it
// at that commit of master: the files whose checksum differs are replaced, those no longer listed are removed.
// `latest` is what users run now: the latest release, with master's commit when its manifest differs. Without a
// folder, the name is printed and nothing else is done (GH_TOKEN, if set, is used to ask GitHub).
//
//   node scripts/fetch-pob.mjs <tag>[+<commit>] <dir> [--builds|--all] [--poe2]
//   node scripts/fetch-pob.mjs latest [<dir>] [--builds|--all] [--poe2]
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { inflateRawSync } from "node:zlib";

const flags = process.argv.slice(2).filter((a) => a.startsWith("--"));
let [version, out] = process.argv.slice(2).filter((a) => !a.startsWith("--"));
if (!version || (!out && version !== "latest") || flags.some((f) => !["--builds", "--all", "--poe2"].includes(f))) {
  console.error("usage: node scripts/fetch-pob.mjs <tag>[+<commit>]|latest <dir> [--builds|--all] [--poe2]");
  process.exit(2);
}
const builds = flags.includes("--builds");
const SKIP = ["TreeData/", "Data/TimelessJewelData/"];
const all = flags.includes("--all");
const skipped = (name) => !all && SKIP.some((s) => name.startsWith(s)) && !(builds && /\.(lua|json)$/.test(name));
const poe2 = flags.includes("--poe2");
const repo = `PathOfBuildingCommunity/${poe2 ? "PathOfBuilding-PoE2" : "PathOfBuilding"}`;

async function get(url, headers = {}, status = 200) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { headers });
      if (res.status !== status) throw new Error(`HTTP ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (e) {
      if (attempt === 3) throw new Error(`${url}: ${e.message}`);
    }
  }
}

if (version === "latest") {
  const token = process.env.GH_TOKEN;
  const api = async (path) =>
    JSON.parse(await get(`https://api.github.com/repos/${repo}/${path}`, token ? { Authorization: `Bearer ${token}` } : {}));
  const manifest = (ref) => get(`https://raw.githubusercontent.com/${repo}/${ref}/manifest.xml`);
  const { tag_name } = await api("releases/latest");
  // The commit that last changed the manifest, not master's last: those since change nothing a user gets.
  const [{ sha }] = await api("commits?sha=master&path=manifest.xml&per_page=1");
  version = (await manifest(tag_name)).equals(await manifest(sha)) ? tag_name : `${tag_name}+${sha}`;
  if (!out) {
    console.log(version);
    process.exit(0);
  }
}
const [tag, commit] = version.split("+");
const release = `https://github.com/${repo}/releases/download/${tag}/PathOfBuildingCommunity-${poe2 ? "PoE2-" : ""}Portable.zip`;

// The release's redirect, once: the storage behind it serves ranges.
const head = await fetch(release, { method: "HEAD" });
if (!head.ok) throw new Error(`${release}: ${head.status}`);
const url = head.url;
const size = Number(head.headers.get("content-length"));

async function range(start, end) {
  const buf = await get(url, { Range: `bytes=${start}-${end - 1}` }, 206);
  if (buf.length !== end - start) throw new Error(`${buf.length} of ${end - start} bytes`);
  return buf;
}

// The central directory, from the end of central directory record (no zip64: the archive is under 4 GB).
const tail = await range(Math.max(0, size - 65557), size);
const eocd = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
if (eocd < 0) throw new Error("no end of central directory");
const count = tail.readUInt16LE(eocd + 10);
const cdSize = tail.readUInt32LE(eocd + 12);
const cdOffset = tail.readUInt32LE(eocd + 16);
const cd = await range(cdOffset, cdOffset + cdSize);
const entries = [];
for (let p = 0, i = 0; i < count; i++) {
  if (cd.readUInt32LE(p) !== 0x02014b50) throw new Error("bad central directory");
  const nameLen = cd.readUInt16LE(p + 28);
  entries.push({
    method: cd.readUInt16LE(p + 10),
    crc: cd.readUInt32LE(p + 16),
    compressed: cd.readUInt32LE(p + 20),
    size: cd.readUInt32LE(p + 24),
    offset: cd.readUInt32LE(p + 42),
    name: cd.toString("utf8", p + 46, p + 46 + nameLen),
  });
  p += 46 + nameLen + cd.readUInt16LE(p + 30) + cd.readUInt16LE(p + 32);
}

// Each entry ends where the next begins: the entries kept, merged into runs that are fetched whole.
entries.sort((a, b) => a.offset - b.offset);
entries.forEach((e, i) => (e.end = entries[i + 1]?.offset ?? cdOffset));
const kept = entries.filter((e) => !e.name.endsWith("/") && !skipped(e.name));
const runs = [];
for (const e of kept) {
  const last = runs.at(-1);
  if (last && last.end === e.offset) {
    last.end = e.end;
    last.entries.push(e);
  } else {
    runs.push({ start: e.offset, end: e.end, entries: [e] });
  }
}

const CRC = new Int32Array(256).map((_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});
const crc32 = (buf) => {
  let c = -1;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
};

async function extract(run) {
  const buf = await range(run.start, run.end);
  for (const e of run.entries) {
    const p = e.offset - run.start;
    if (buf.readUInt32LE(p) !== 0x04034b50) throw new Error(`${e.name}: bad local header`);
    const data = p + 30 + buf.readUInt16LE(p + 26) + buf.readUInt16LE(p + 28);
    const raw = buf.subarray(data, data + e.compressed);
    const bytes = e.method === 0 ? raw : e.method === 8 ? inflateRawSync(raw) : null;
    if (!bytes) throw new Error(`${e.name}: compression method ${e.method}`);
    if (bytes.length !== e.size || crc32(bytes) !== e.crc) throw new Error(`${e.name}: corrupt`);
    const path = join(out, e.name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, bytes);
  }
}

// A few at a time.
async function each(items, work) {
  const queue = [...items];
  await Promise.all(Array.from({ length: 8 }, async () => {
    while (queue.length) await work(queue.shift());
  }));
}
await each(runs, extract);
const bytes = runs.reduce((n, r) => n + r.end - r.start, 0);
console.log(`${kept.length} files of ${tag} (${(bytes / 1e6).toFixed(1)} MB in ${runs.length} requests) into ${out}`);

/// A manifest's files by their path in the folder, with the part they are of.
function files(manifest) {
  const found = [...manifest.matchAll(/<File ([^>]*)>/g)].map(([, attributes]) => {
    const { name, part, sha1 } = Object.fromEntries([...attributes.matchAll(/(\w+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
    return [name.replaceAll("{space}", " "), { part, sha1 }];
  });
  if (!found.length) throw new Error("a manifest without files");
  return new Map(found);
}

// The checksum is of the file with either line ending: the release has CRLF, the repository LF.
const sha1 = (buf) => createHash("sha1").update(buf).digest("hex");
const matches = (buf, sum) => sha1(buf) === sum || sha1(Buffer.from(buf.toString("latin1").replaceAll("\n", "\r\n"), "latin1")) === sum;

// Which POB this is, for the golden baseline made on it (ext/pobt-native/tests/golden.rs): its manifest has only the
// version, which no release may have.
const fetched = join(out, "fetched.txt");
rmSync(fetched, { force: true });
if (commit) {
  const at = join(out, "manifest.xml");
  const manifest = (await get(`https://raw.githubusercontent.com/${repo}/${commit}/manifest.xml`)).toString();
  const [before, after] = [files(readFileSync(at, "utf8")), files(manifest)];
  const sources = new Map([...manifest.matchAll(/<Source part="(\w+)"[^>]* url="([^"]*)"/g)].map((m) => [m[1], m[2]]));
  const changed = [...after].filter(([name, file]) => !skipped(name) && before.get(name)?.sha1 !== file.sha1);
  await each(changed, async ([name, { part, sha1: sum }]) => {
    const from = sources.get(part).replace("{branch}", commit) + name.split("/").map(encodeURIComponent).join("/");
    const file = await get(from);
    if (!matches(file, sum)) throw new Error(`${from}: not the file the manifest names`);
    mkdirSync(dirname(join(out, name)), { recursive: true });
    writeFileSync(join(out, name), file);
  });
  const removed = [...before.keys()].filter((name) => !after.has(name));
  for (const name of removed) rmSync(join(out, name), { force: true });
  // An installed POB's manifest names its platform and branch: without them POB starts in its development mode.
  writeFileSync(at, manifest.replace(/<Version number="([^"]*)"/, '$& platform="win32" branch="master"'));
  writeFileSync(fetched, version);
  console.log(`${changed.length} files replaced and ${removed.length} removed, as of ${commit}`);
}
