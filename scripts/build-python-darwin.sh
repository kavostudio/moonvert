#!/bin/bash
set -euo pipefail
source "$(dirname "$0")/native-tools.sh"

extract python
python="$work/python/bin/python3"
"$python" -I -m pip --isolated install --disable-pip-version-check --only-binary=:all: \
  --require-hashes -r packages/engine/python/requirements.txt
"$python" -I -m pip check
export PYINSTALLER_CONFIG_DIR="$work/pyinstaller"
"$python" -I -m PyInstaller --distpath "$work/output" --workpath "$work/build" pyinstaller.spec
install_binary "$work/output/convert_geo" dist/python/darwin/convert_geo
