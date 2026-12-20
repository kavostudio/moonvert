#!/bin/bash
set -euo pipefail
source "$(dirname "$0")/native-tools.sh"

fetch pandoc
unzip -qj "$cache/pandoc" '*/bin/pandoc' -d "$work"
install_binary "$work/pandoc" dist/pandoc/darwin-arm64/pandoc
