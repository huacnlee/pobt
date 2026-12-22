#!/usr/bin/env bash
# Drags and zooms the passive tree on a script and times the frames (nsh::fps), on a release package.
#   scripts/bench-tree.sh tree-new|tree-classic
# tree-new: POBT's tree view (src/editor/pages/tree/bench.ts); tree-classic: the classic POB's tree, driven by input
# injected in host.rs (`bench_tree`). POBT_BENCH_SECONDS (default 10): the first half drags, the second zooms.
# Only a package counts: `nsh run --release` still runs a debug host. Exits non-zero over the thresholds, in refreshes of
# the display it ran on (the worst second's p95 of the frame interval within one refresh, dropped frames < 1 %, longest
# within two refreshes). macOS and Windows (Git Bash).
# NSH (default `nsh`): the nsh CLI that packages it. To bench a checkout of NSH: build its CLI there (`cargo build -p
# nsh-cli --release`), point ext/pobt-native's nsh-core (the dependency and the patch) at its crates/nsh-core for the
# run (the host is built from the checkout the app's nsh-core is in), and run with NSH=<checkout>/target/release/nsh
# and NSH_HOME=<a scratch directory> (its nshm then stay out of ~/.nsh).
set -euo pipefail

name="${1:-}"
case "$name" in tree-new | tree-classic) ;; *)
  echo "usage: $0 tree-new|tree-classic" >&2
  exit 2
  ;;
esac

case "$(uname -s)" in
  Darwin) target=macos ;;
  MINGW* | MSYS* | CYGWIN*) target=windows ;;
  *)
    echo "bench-tree.sh: only macOS and Windows are wired; not verified on $(uname -s)" >&2
    exit 2
    ;;
esac

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"
seconds="${POBT_BENCH_SECONDS:-10}"

"${NSH:-nsh}" package --target "$target" >&2
# the app's name in nsh.json: the package's runner
app="$(sed -n 's/^  "name": "\(.*\)",\r*$/\1/p' nsh.json | head -1)"
if [ "$target" = macos ]; then
  exe="$root/.nsh/out/$app.app/Contents/MacOS/$app"
else
  exe="$root/.nsh/out/$app/$app.exe"
fi
[ -x "$exe" ] || { echo "bench-tree.sh: no $exe after nsh package" >&2; exit 1; }

log="$(mktemp -t bench-tree.XXXXXX)"
if command -v uptime >/dev/null; then echo "load: $(uptime | sed 's/.*load averages*: //')" >&2; fi
echo "log: $log" >&2

# RUST_LOG=info: the packaged runner's log shows `nsh::fps` lines with it (NSH_FPS=1 turns the monitor on).
env NSH_FPS=1 RUST_LOG="${RUST_LOG:-info}" POBT_BENCH="$name" POBT_BENCH_SECONDS="$seconds" \
  POBT_EDITOR=1 POBT_BUILD="$root/src/editor/testdata/build.xml" POBT_PAGE=tree \
  "$exe" >"$log" 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT

# until the run ends: the tree's start-up, 3 s of warm-up and the run itself, with room for POB to load
for _ in $(seq 1 $((seconds * 2 + 240))); do
  grep -q "BENCH END $name" "$log" && break
  grep -q "BENCH FAILED" "$log" && break
  kill -0 "$pid" 2>/dev/null || break
  sleep 0.5
done
sleep 1.5 # the second the run ended in logs its line
kill "$pid" 2>/dev/null || true
trap - EXIT

grep -q "BENCH END $name" "$log" || { echo "bench-tree.sh: the run did not finish; see $log" >&2; exit 1; }

# From the nsh::fps lines of the run (one a second): `fps A/B` is the frames shown over the display's refreshes in that
# second, `gap mean/p50/p95/max` the interval between shown frames in ms. nsh prints no exact count of dropped frames
# (its `over N%` is rounded and means "over one refresh"), so "dropped" here is the refreshes with no new frame:
# sum(B - A) / sum(B) over the run's seconds. The run animates every refresh, so each one should show a frame.
sed -n "/BENCH START $name/,/BENCH END $name/p" "$log" | grep 'nsh::fps' | awk -v name="$name" '
  function field(line, key,   a, n, i) {
    n = split(line, a, " ")
    for (i = 1; i <= n; i++) if (a[i] == key) return a[i + 1]
    return ""
  }
  {
    split(field($0, "fps"), f, "/")
    if (f[1] + 0 == 0) next
    split(field($0, "gap"), g, "/")
    shown += f[1]; refreshes += f[2]
    if (f[2] > f[1]) missed += f[2] - f[1]
    w = f[1] + 0
    p50 += g[2] * w; frames += w
    if (g[3] > worst95) worst95 = g[3]
    if (g[4] > max) max = g[4]
    secs++
  }
  END {
    if (frames == 0 || refreshes == 0) { print "bench-tree.sh: no nsh::fps lines inside the run" > "/dev/stderr"; exit 1 }
    p50 /= frames; pct = 100 * missed / refreshes
    # the refresh rate, from the refreshes counted: a frame should come every one
    hz = refreshes / secs; period = 1000 / hz
    printf "%s: %d s, %d frames shown of %d refreshes (%.0f fps, display %.0f Hz)\n", name, secs, shown, refreshes, shown / secs, hz
    printf "frame interval p50 %.2f ms, p95 %.2f ms (worst second), max %.2f ms, dropped %.2f %%\n", p50, worst95, max, pct
    bad = 0
    # 2 % over a refresh: the gaps are measured, not exact
    if (worst95 > period * 1.02) { printf "FAIL worst-second p95 > %.2f ms\n", period; bad = 1 }
    if (pct >= 1) { print "FAIL dropped frames >= 1 %"; bad = 1 }
    if (max > 2 * period * 1.02) { printf "FAIL max > %.2f ms\n", 2 * period; bad = 1 }
    if (!bad) print "PASS"
    exit bad
  }'
