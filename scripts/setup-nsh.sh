#!/usr/bin/env bash
# Installs the NSH CLI into `.nsh/cli` and adds its `bin` to GitHub Actions' PATH. nsh stops on an app whose nsh-core is
# from another commit, so the CLI and the nsh-core `ext/pobt-native/Cargo.lock` locks must be the same:
# - nsh-core from crates.io: the release of its version.
# - nsh-core from NSH's `nightly` tag: the prebuilt nightly, and Cargo.lock locked to the commit it was built from
#   (`cargo update --precise`), whatever commit it locked before: CI and the release build with NSH's latest nightly.
set -euo pipefail
cd "$(dirname "$0")/.."

dir="$PWD/.nsh/cli"
windows=false
case "$(uname -s)" in MINGW* | MSYS* | CYGWIN*) windows=true ;; esac
nsh="$dir/bin/nsh"
$windows && nsh="$nsh.exe"

# NSH's installer, of a release tag or `nightly`.
install() {
  if $windows; then
    NSH_VERSION="$1" NSH_INSTALL_DIR="$(cygpath -w "$dir")" \
      powershell -NoProfile -ExecutionPolicy Bypass -Command 'irm https://nsh.dev/install.ps1 | iex'
  else
    curl -fsSL https://nsh.dev/install.sh | NSH_VERSION="$1" NSH_INSTALL_DIR="$dir" sh
  fi
}

finish() {
  "$nsh" --version
  [ -z "${GITHUB_PATH:-}" ] || echo "$dir/bin" >> "$GITHUB_PATH"
}

# nsh-core from crates.io: its version's release.
release=$(awk '/^\[\[package\]\]$/ { name = 0 } $0 == "name = \"nsh-core\"" { name = 1 }
  name && /^version = / { gsub(/"/, "", $3); version = $3 } name && /^source = "registry\+/ { print version }' \
  ext/pobt-native/Cargo.lock)
if [ -n "$release" ]; then
  echo "NSH release: v$release"
  released() { [ -x "$nsh" ] && "$nsh" --version | grep -q "^nsh $release "; }
  released || install "v$release"
  released || { echo "nsh is not v$release: $("$nsh" --version)" >&2; exit 1; }
  finish
  exit 0
fi

grep -q '^source = "git+https://github.com/longbridge/nsh?tag=nightly#' ext/pobt-native/Cargo.lock ||
  { echo "Cargo.lock locks nsh-core neither from crates.io nor from NSH's nightly tag" >&2; exit 1; }

# The prebuilt nightly, and nsh-core locked to its commit; again if the nightly changed while it was installed.
for _ in 1 2 3; do
  commit=$(curl -fsSL https://github.com/longbridge/nsh/releases/download/nightly/nsh-release.json |
    sed -n 's/.*"commit": *"\([0-9a-f]\{40\}\)".*/\1/p')
  [[ "$commit" =~ ^[0-9a-f]{40}$ ]] || { echo "No commit in the nightly's nsh-release.json: '$commit'" >&2; exit 1; }
  echo "NSH nightly: $commit"
  cargo update --quiet --manifest-path ext/pobt-native/Cargo.toml -p nsh-core --precise "$commit"
  matches() { [ -x "$nsh" ] && "$nsh" --version | grep -q " (${commit:0:7} "; }
  matches || install nightly
  if matches; then
    finish
    exit 0
  fi
  echo "The nightly installed is not $commit: $("$nsh" --version)" >&2
done
exit 1
