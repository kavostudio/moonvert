#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."

bash scripts/download-node-darwin.sh
bash scripts/download-pandoc-darwin.sh
bash scripts/build-office2pdf-darwin.sh
bash scripts/build-python-darwin.sh
bash scripts/build-ffmpeg-darwin.sh
bash scripts/check-native-binaries.sh
bash scripts/native-bundle.sh record
