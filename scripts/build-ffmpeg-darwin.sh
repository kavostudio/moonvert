#!/bin/bash
# Download pre-built static FFmpeg for Moonvert (macOS)

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
OUTPUT_DIR="$PROJECT_ROOT/dist/ffmpeg/darwin-arm64"

echo "Downloading static FFmpeg for macOS..."

mkdir -p "$OUTPUT_DIR"
TEMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TEMP_DIR"' EXIT
cd "$TEMP_DIR"

curl -fL -o ffmpeg.zip "https://evermeet.cx/ffmpeg/ffmpeg-8.0.1.zip"
echo "470e482f6e290eac92984ac12b2d67bad425b1e5269fd75fb6a3536c16e824e4  ffmpeg.zip" | shasum -a 256 -c -
unzip -q ffmpeg.zip ffmpeg
install -m 755 ffmpeg "$OUTPUT_DIR/ffmpeg"

echo "Done: $OUTPUT_DIR/ffmpeg"
"$OUTPUT_DIR/ffmpeg" -version | sed -n '1p'
