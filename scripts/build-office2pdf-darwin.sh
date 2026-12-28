#!/bin/bash
set -euo pipefail
source "$(dirname "$0")/native-tools.sh"

extract office2pdf
cargo build --manifest-path "$work/office2pdf/Cargo.toml" --locked --release \
  --package office2pdf-cli --bin office2pdf --target-dir "$work/target"
install_binary "$work/target/release/office2pdf" dist/office2pdf/darwin-arm64/office2pdf
