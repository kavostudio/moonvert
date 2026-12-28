#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
[[ $(uname -s) == Darwin ]] || exit 0
out="dist/pdf/darwin-$(uname -m)"
mkdir -p "$out"
swiftc -O -target "$(uname -m)-apple-macos12.0" packages/engine/swift/compress-pdf.swift -o "$out/pdf"
