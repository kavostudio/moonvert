#!/bin/bash
set -euo pipefail
source "$(dirname "$0")/native-tools.sh"

extract node
install_binary "$work/node/bin/node" dist/node/darwin-arm64/node
cp "$work/node/LICENSE" dist/node/darwin-arm64/LICENSE
