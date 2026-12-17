#!/usr/bin/env bash
# Run as the worker account from a fresh checkout. Only OS provisioning uses sudo.
set -euo pipefail
cd "$(dirname "$0")/../.."
sudo=()
if (( EUID != 0 )); then sudo=(sudo); fi
"${sudo[@]}" apt-get update
"${sudo[@]}" apt-get install -y --no-install-recommends \
  ca-certificates curl xz-utils build-essential pkg-config rsync openssh-client rustup

tmp=$(mktemp -d "$HOME/okort-build.XXXXXXXX")
trap 'rm -r -- "$tmp"' EXIT
if ! node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 22 ? 0 : 1)' 2>/dev/null || ! command -v npm; then
  case "$(uname -m)" in
    x86_64) arch=x64; hash=cdeb8670a0c81f51b4dc4ac61919f9b1ad917b304bf8221eb939570663d240f8 ;;
    aarch64) arch=arm64; hash=2babb9eb5264860d540849f4b064a6fbdebcdc323657d9d382ce23d313fd5e09 ;;
    *) echo "Install Node 22+ and npm for this architecture" >&2; exit 1 ;;
  esac
  curl -fsSL "https://nodejs.org/dist/v22.23.5/node-v22.23.5-linux-$arch.tar.xz" -o "$tmp/node.tar.xz"
  echo "$hash  $tmp/node.tar.xz" | sha256sum -c -
  "${sudo[@]}" tar -xJf "$tmp/node.tar.xz" --strip-components=1 -C /usr/local
  hash -r
fi

# npm ci installs only the reachable graph of the reduced root manifest.
test ! -e scripts/okort/node_modules
node - "$tmp" <<'NODE'
const fs = require("node:fs");
const lock = require("./package-lock.json");
const pkg = { name: "okort-worker", version: "1.0.0", dependencies: { sharp: lock.packages["node_modules/sharp"].version } };
lock.packages[""] = pkg;
for (const [file, value] of [["package.json", pkg], ["package-lock.json", lock]])
  fs.writeFileSync(process.argv[2] + "/" + file, JSON.stringify(value));
NODE
(cd "$tmp" && npm ci --ignore-scripts --no-audit --no-fund && node -e 'require("sharp")')

curl -fsSL https://codeload.github.com/karttapullautin/karttapullautin/tar.gz/refs/tags/v2.16.1 -o "$tmp/src.tar.gz"
echo "cbff4b8dbbdc93e6ea55066a81cf564c514503237b815dd5297dab67bd404280  $tmp/src.tar.gz" | sha256sum -c -
tar -xzf "$tmp/src.tar.gz" -C "$tmp"
rustup toolchain install 1.100.0 --profile minimal
(cd "$tmp/karttapullautin-2.16.1" && rustup run 1.100.0 cargo build --release --locked --no-default-features -j 2)
"${sudo[@]}" install -m 755 "$tmp/karttapullautin-2.16.1/target/release/pullauta" /usr/local/bin/pullauta
mv "$tmp/node_modules" scripts/okort/
