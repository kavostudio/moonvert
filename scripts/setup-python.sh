#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."

python3.12 -m venv .venv
.venv/bin/python -I -m pip --isolated install --disable-pip-version-check --only-binary=:all: \
  --require-hashes -r packages/engine/python/requirements.txt
echo "Run: source .venv/bin/activate"
