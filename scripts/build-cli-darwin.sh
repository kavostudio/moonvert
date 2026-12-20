#!/bin/bash
set -euo pipefail

cd "$(dirname "$0")/.."
runtime=dist/node/darwin-arm64/node
bash scripts/native-bundle.sh
echo "4f84c06153e97c218e58201e9730761b0b7490aabc7eb176b3c358eca045ea92  $runtime" | shasum -a 256 -c -
wasm=$("$runtime" -p "require.resolve('@imagemagick/magick-wasm/magick.wasm')")
out=dist/standalone
rm -rf "$out"
mkdir -p "$out/bin" "$out/node_modules/@imagemagick/magick-wasm"
cp -R dist/cli "$out/"
cp "$runtime" "$out/bin/node"
cp dist/node/darwin-arm64/LICENSE "$out/bin/LICENSE"
cp "$wasm" "$out/node_modules/@imagemagick/magick-wasm/magick.wasm"
for helper in ffmpeg/darwin-arm64/ffmpeg pandoc/darwin-arm64/pandoc python/darwin/convert_geo; do
  mkdir -p "$out/$(dirname "$helper")"
  cp "dist/$helper" "$out/$helper"
done

cat > "$out/moonvert" <<'LAUNCHER'
#!/bin/sh
set -eu
root=$(CDPATH= cd -- "$(dirname "$0")" && pwd)
exec "$root/bin/node" "$root/cli/moonvert.mjs" "$@"
LAUNCHER
chmod +x "$out/moonvert"
