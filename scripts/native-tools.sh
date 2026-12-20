#!/bin/bash

cd "$(dirname "${BASH_SOURCE[0]}")/.."
if [[ $(uname -s) != Darwin || $(uname -m) != arm64 ]]; then
  echo "Native builds require an Apple Silicon Mac." >&2
  exit 1
fi

cache="$PWD/build/native-cache"
mkdir -p "$cache"
work=$(mktemp -d /tmp/moonvert.XXXXXXXX)
trap 'rm -rf "$work"' EXIT

fetch() {
  local name=$1 hash url file="$cache/$1"
  read -r hash url < <(awk -v name="$name" '$1 == name {print $2, $3}' scripts/native-sources.lock)
  if [[ ! -f "$file" ]] || ! echo "$hash  $file" | shasum -a 256 -c - >/dev/null; then
    curl -fsSL --proto '=https' --proto-redir '=https' --retry 3 "$url" -o "$work/$name.download"
    echo "$hash  $work/$name.download" | shasum -a 256 -c -
    mv "$work/$name.download" "$file"
  fi
}

extract() {
  fetch "$1"
  mkdir -p "$work/$1"
  tar -xf "$cache/$1" --strip-components=1 -C "$work/$1"
}

# Replace the directory entry so running helpers can finish reading the old executable.
install_binary() {
  local source=$1 destination=$2
  mkdir -p "$(dirname "$destination")"
  chmod 755 "$source"
  mv -f "$source" "$destination"
}
