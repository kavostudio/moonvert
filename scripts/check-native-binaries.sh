#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
export PATH=/usr/bin:/bin:/usr/sbin:/sbin

ffmpeg=dist/ffmpeg/darwin-arm64/ffmpeg
node=dist/node/darwin-arm64/node
pandoc=dist/pandoc/darwin-arm64/pandoc
office=dist/office2pdf/darwin-arm64/office2pdf
geo=dist/python/darwin/convert_geo
for binary in "$ffmpeg" "$node" "$pandoc" "$office" "$geo"; do
  lipo "$binary" -verify_arch arm64
  libraries=$(otool -L "$binary")
  if echo "$libraries" | tail -n +2 | grep -Ev '^[[:space:]]+/(usr/lib|System/Library)/'; then
    echo "$binary links to non-system libraries" >&2
    exit 1
  fi
done

"$node" -e 'if (process.arch !== "arm64") process.exit(1)'
echo '# Moonvert' | "$pandoc" -f markdown -o "$work/input.docx"
"$office" "$work/input.docx" -o "$work/output.pdf"
test "$(head -c 5 "$work/output.pdf")" = '%PDF-'
echo '# Moonvert' | "$pandoc" -f markdown -t html | grep -q 'Moonvert'
echo '{"type":"Feature","properties":{},"geometry":{"type":"Point","coordinates":[10,20]}}' > "$work/input.geojson"
"$geo" "$work/input.geojson" "$work/output.gpkg" geojson gpkg
test -s "$work/output.gpkg"

# Hosted runners may have no hardware encoder. Exercise VideoToolbox on a physical Mac.
"$ffmpeg" -hide_banner -encoders > "$work/encoders"
grep -w h264_videotoolbox "$work/encoders"
"$ffmpeg" -hide_banner -decoders | grep -w libdav1d
for pair in 'libx264 aac' 'libvpx-vp9 libopus' 'libtheora libvorbis'; do
  read -r video audio <<< "$pair"
  "$ffmpeg" -v error -f lavfi -i testsrc2=size=160x96:duration=0.25 -f lavfi -i sine=duration=0.25 \
    -c:v "$video" -c:a "$audio" "$work/$video.mkv"
  "$ffmpeg" -v error -xerror -i "$work/$video.mkv" -f null -
done
"$ffmpeg" -v error -f lavfi -i sine=duration=0.25 -c:a libmp3lame "$work/test.mp3"
test -s "$work/test.mp3"
