#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."

build() {
  if [[ "$reuse" == --reuse && -d "dist/$1" ]]; then return; fi
  bash "scripts/$2-darwin.sh"
}

reuse=${1:-}
build node download-node
build pandoc download-pandoc
build office2pdf build-office2pdf
build python build-python
build ffmpeg build-ffmpeg
bash scripts/check-native-binaries.sh
bash scripts/native-bundle.sh record
