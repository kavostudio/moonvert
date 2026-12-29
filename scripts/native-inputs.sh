#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."

# Each row describes one output directory in dist. Keep shared tools in every key.
fingerprint() {
  local tool=$1 sources=$2
  shift 2
  local digest
  digest=$({
    awk -v sources="$sources" '$1 ~ sources' scripts/native-sources.lock
    shasum -a 256 scripts/native-tools.sh "$@"
  } | shasum -a 256 | cut -d' ' -f1)
  echo "$tool $digest"
}

fingerprint node '^node$' scripts/download-node-darwin.sh
fingerprint pandoc '^pandoc$' scripts/download-pandoc-darwin.sh
fingerprint office2pdf '^office2pdf$' scripts/build-office2pdf-darwin.sh scripts/office2pdf-rust-version
fingerprint python '^python$' scripts/build-python-darwin.sh packages/engine/python/{convert_geo.py,requirements.txt} pyinstaller.spec
# Python runs Meson to build dav1d.
fingerprint ffmpeg '^(ffmpeg|python|dav1d|pkgconf|libogg|libvorbis|theora|opus|lame|x264|libvpx)$' \
  scripts/build-ffmpeg-darwin.sh scripts/ffmpeg-requirements.txt
