#!/bin/bash
set -euo pipefail

cd "$(dirname "$0")/.."
node -e 'if (process.platform !== "darwin" || process.arch !== "arm64" || process.versions.node.split(".")[0] !== "22") throw new Error("Use Node 22 for Apple Silicon")'
runtime=$(node -p 'process.execPath')
if otool -L "$runtime" | tail -n +2 | grep -Ev '^[[:space:]]+/(usr/lib|System/Library)/'; then
  echo "Node links to non-system libraries. Use the official Node 22 binary." >&2
  exit 1
fi
wasm=$(node -p "require.resolve('@imagemagick/magick-wasm/magick.wasm')")
helpers=(ffmpeg/darwin-arm64/ffmpeg pandoc/darwin-arm64/pandoc python/darwin/convert_geo)
for helper in "${helpers[@]}"; do
  if [[ ! -x "dist/$helper" ]]; then
    echo "Missing executable dist/$helper. Run pnpm build:binaries first." >&2
    exit 1
  fi
done

out=dist/standalone
rm -rf "$out"
mkdir -p "$out/bin" "$out/node_modules/@imagemagick/magick-wasm"
cp -R dist/cli "$out/"
cp "$runtime" "$out/bin/node"
cp "$wasm" "$out/node_modules/@imagemagick/magick-wasm/magick.wasm"
for helper in "${helpers[@]}"; do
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
