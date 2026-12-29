#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."

inputs=$(bash scripts/native-inputs.sh)
key=$(echo "$inputs" | shasum -a 256 | cut -d' ' -f1)
files=(node/darwin-arm64/node node/darwin-arm64/LICENSE ffmpeg/darwin-arm64/ffmpeg pandoc/darwin-arm64/pandoc office2pdf/darwin-arm64/office2pdf python/darwin/convert_geo)

manifest() (
  cd "$1"
  echo "$key"
  echo "$inputs"
  shasum -a 256 "${files[@]}"
)

matches() {
  local root=$1 file
  [[ -f "$root/native.sha256" && "$(head -n 1 "$root/native.sha256")" == "$key" ]] || return 1
  for file in "${files[@]}"; do
    [[ -f "$root/$file" && ! -L "$root/$file" ]] || return 1
    [[ "$file" == */LICENSE || -x "$root/$file" ]] || return 1
  done
  manifest "$root" | cmp -s - "$root/native.sha256"
}

mode=${1:-ensure}
case $mode in
  restore) [[ ! -e dist ]] || { echo "Restore requires a clean build directory" >&2; exit 1; } ;;
  record) manifest dist >dist/native.sha256; exit ;;
  ensure) if [[ -z ${NATIVE_RUN_ID:-} ]] && matches dist; then exit; fi ;;
  *) echo "Usage: $0 [ensure|record|restore]" >&2; exit 2 ;;
esac

repo=kavostudio/moonvert
name="native-$key"
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
trap 'echo "Could not verify native dependencies. Check gh auth status or run pnpm build:binaries to compile locally." >&2' ERR

# Only accept archives attested for the upstream workflow and a trusted branch.
if [[ -n ${NATIVE_RUN_ID:-} ]]; then
  # Parallel builds can share a cache key. Publish the exact run that just attested.
  id=$NATIVE_RUN_ID
  sha=$GITHUB_SHA
  branch=${GITHUB_REF#refs/heads/}
  [[ "$GITHUB_REF" == refs/heads/main || "$GITHUB_REF" == refs/heads/release/v2.0.0 ]] || exit 1
else
  query="name=$name"
  if [[ "$mode" == restore ]]; then query="per_page=100"; fi
  run=$(gh api "repos/$repo/actions/artifacts?$query" --jq '
    first(.artifacts[] | select(.expired == false and (.name | startswith("native-"))) | .name as $name | .workflow_run |
      select(.head_branch == "main" or .head_branch == "release/v2.0.0") |
      [.id, .head_sha, .head_branch, $name] | @tsv)')
  if [[ -z "$run" ]]; then
    if [[ "$mode" == restore ]]; then exit 0; fi
    echo "No published native build matches these inputs. Run pnpm build:binaries to build locally." >&2
    exit 1
  fi
  read -r id sha branch name <<< "$run"
fi
gh run download "$id" --repo "$repo" --name "$name" --dir "$work"
archive="$work/moonvert-darwin-arm64-$sha.tar.gz"
gh attestation verify "$archive" --repo "$repo" --deny-self-hosted-runners \
  --signer-workflow "$repo/.github/workflows/native-dependencies.yml" \
  --source-ref "refs/heads/$branch" --source-digest "$sha"

mkdir "$work/staged"
tar -xzf "$archive" -C "$work/staged" native.sha256 "${files[@]}"
if [[ "$mode" == restore ]]; then
  (cd "$work/staged" && shasum -a 256 "${files[@]}") | cmp -s - <(tail -n "${#files[@]}" "$work/staged/native.sha256")
  mkdir "$work/reuse"
  while read -r tool digest; do
    if grep -Fqx "$tool $digest" "$work/staged/native.sha256"; then
      echo "Reusing verified $tool"
      mv "$work/staged/$tool" "$work/reuse/"
    fi
  done <<< "$inputs"
  mv "$work/reuse" dist
  exit 0
fi
matches "$work/staged"
for file in "${files[@]}" native.sha256; do
  mkdir -p "dist/$(dirname "$file")"
  mv -f "$work/staged/$file" "dist/$file"
done
