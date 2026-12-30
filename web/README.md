# POBT on the web

The build editor of POBT in a browser: a static site, with no server of its own. Path of Building's Lua is not changed, and
neither are the editor (`src/editor`) and the service's Lua (`ext/pobt-native/src/service`), which the desktop app has too.

| Part | What it does |
| --- | --- |
| `engine/` | Lua 5.2 and zlib as WebAssembly (`engine.c`, `build.sh`), with files kept in memory. `compat.mjs` rewrites what LuaJIT reads and Lua 5.2 does not; `web.lua` and `boot.lua` stand in for `host.rs`. `worker.mjs` runs it in a Web Worker, downloads POB's files as POB opens them, and keeps the files POB writes in IndexedDB |
| `words/` | The dictionary: `translate.rs`, `names.rs` and `mod_texts.rs` of the app as WebAssembly |
| `app/` | The page: `native.ts` in place of `pobt/native` (nsh.json's `resolve.alias`), `host.js` (NSH's web host module: the worker, the dictionary, the pictures), `App.tsx` |
| `pack.mjs` | Makes what the page downloads out of an installed Path of Building |
| `build.mjs` | Packs, then packages the app by `nsh package --target web` |

## Building

Zig 0.15, Rust with the target `wasm32-unknown-unknown`, clang on the PATH (NSH's web runtime), and both Paths of
Building, as the app installs them.

```sh
export POB_DIR="<Path of Building Community>" POB2_DIR="<Path of Building Community-PoE2>"
bash web/engine/build.sh "$PWD/target/web-engine/engine.wasm"                                  # ZIG=<zig> when not on the PATH
(cd web/words && cargo build --release --target wasm32-unknown-unknown)
cargo build --release --example web_art --manifest-path ext/pobt-native/Cargo.toml            # the trees' pictures
(cd website && bun install)                                                                   # sharp, for the pictures
bun web/build.mjs target/web-site                                                             # then --app-only: the app alone
```

`NAMES` is a folder with RePoE's lists `<game>-base_items.json` and `<game>-uniques.json`, which the app keeps in
`cache/art`. Serve `target/web-site` by any static server, over https or on localhost.

The website (`website/`) has it at `<base>app/`, with links to it on the home page and in the bar on top: `bun run dev`
serves the folder, `bun run build` copies it into `dist/app` (`WEB_APP` names another folder). A website built where the
folder is not there has neither the page nor the links. The Website workflow builds both and publishes them.

## Checking

```sh
node web/engine/golden.mjs poe1 "$POB_DIR"      # the golden builds: the numbers of the app's LuaJIT, within 1e-6; then poe2
bun test web/engine/test                        # LuaJIT's syntax in Lua 5.2
```

## What the web does not have

- The launcher, characters of an account, the popular builds, the AI's analysis, the Atlas, the market and leveling: they
  need the game's folder, a program of the computer, or a site that answers no web page.
- A build by its link where the site does not let other pages read it (pobb.in, for one). Its code and its file open.
- `#poe1/<code>` or `#poe2/<code>` after the address opens that build. A browser sends that part to no server.
- Builds are in the browser (IndexedDB): those saved, and those open with their unsaved changes (`app/open.ts`), which open
  again with the page. Clearing the site's data deletes them.
- `samples.json` names the sample builds, of the golden builds; `#poe2/sample:<id>` after the address opens one.

## Publishing

`target/web-site` is about 410 MB in 3,800 files, none over 25 MB. A visit downloads some 4 MB of Path of Building, and
the rest as it is used. The notices in `pob/LICENSE-*` go with every copy.
