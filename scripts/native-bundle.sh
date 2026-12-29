#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."

# A renderer-only commit can reuse the same native build.
key=$(shasum -a 256 .github/workflows/native-dependencies.yml scripts/native-sources.lock \
  scripts/native-tools.sh scripts/build-all-binaries.sh scripts/{build-ffmpeg,build-python,download-node,download-pandoc,build-office2pdf}-darwin.sh \
  scripts/ffmpeg-requirements.txt packages/engine/python/{convert_geo.py,requirements.txt} pyinstaller.spec | shasum -a 256 | cut -d' ' -f1)
files=(node/darwin-arm64/node node/darwin-arm64/LICENSE ffmpeg/darwin-arm64/ffmpeg pandoc/darwin-arm64/pandoc office2pdf/darwin-arm64/office2pdf python/darwin/convert_geo)

manifest() (
  cd "$1"
  echo "$key"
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

case ${1:-ensure} in
  record) manifest dist >dist/native.sha256; exit ;;
  ensure) if [[ -z ${NATIVE_RUN_ID:-} ]] && matches dist; then exit; fi ;;
  *) echo "Usage: $0 [ensure|record]" >&2; exit 2 ;;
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
  run=$(gh api "repos/$repo/actions/artifacts?name=$name" --jq '
    first(.artifacts[] | select(.expired == false) | .workflow_run |
      select(.head_branch == "main" or .head_branch == "release/v2.0.0") |
      [.id, .head_sha, .head_branch] | @tsv)')
  if [[ -z "$run" ]]; then
    echo "No published native build matches these inputs. Run pnpm build:binaries to build locally." >&2
    exit 1
  fi
  read -r id sha branch <<< "$run"
fi
gh run download "$id" --repo "$repo" --name "$name" --dir "$work"
archive="$work/moonvert-darwin-arm64-$sha.tar.gz"
gh attestation verify "$archive" --repo "$repo" --deny-self-hosted-runners \
  --signer-workflow "$repo/.github/workflows/native-dependencies.yml" \
  --source-ref "refs/heads/$branch" --source-digest "$sha"

mkdir "$work/staged"
tar -xzf "$archive" -C "$work/staged" native.sha256 "${files[@]}"
matches "$work/staged"
for file in "${files[@]}" native.sha256; do
  mkdir -p "dist/$(dirname "$file")"
  mv -f "$work/staged/$file" "dist/$file"
done
