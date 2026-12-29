#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
root=$(mktemp -d)
trap 'rm -rf "$root"' EXIT
mkdir -p "$root/.github/workflows" "$root/packages/engine/python"
cp -R scripts "$root/"
cp pyinstaller.spec "$root/"
cp packages/engine/python/{convert_geo.py,requirements.txt} "$root/packages/engine/python/"
cp .github/workflows/native-dependencies.yml "$root/.github/workflows/"
cd "$root"

for file in node/darwin-arm64/{node,LICENSE} ffmpeg/darwin-arm64/ffmpeg pandoc/darwin-arm64/pandoc office2pdf/darwin-arm64/office2pdf python/darwin/convert_geo; do
  mkdir -p "dist/$(dirname "$file")"
  echo fixture > "dist/$file"
  chmod +x "dist/$file"
done
bash scripts/native-bundle.sh record
mv dist original

# Simulate GitHub at the CLI boundary. No network or credentials required.
cat >gh <<'MOCK'
#!/bin/bash
set -eu
case "$1" in
  api)
    [[ "$2" == "repos/kavostudio/moonvert/actions/artifacts?name=native-$(head -1 original/native.sha256)" ]] || exit 0
    echo "123 abc main" ;;
  run)
    [[ "$3" == "${NATIVE_RUN_ID:-123}" ]]
    # gh run download receives its destination as the final argument.
    tar -czf "${!#}/moonvert-darwin-arm64-abc.tar.gz" -C "${BUNDLE:-original}" native.sha256 node ffmpeg pandoc office2pdf python ;;
  attestation)
    [[ "$*" == *"--signer-workflow kavostudio/moonvert/.github/workflows/native-dependencies.yml --source-ref refs/heads/main --source-digest abc" ]]
    [[ ${REJECT:-0} == 0 ]] ;;
  *) exit 1 ;;
esac
MOCK
chmod +x gh
export PATH="$root:$PATH"
expect_failure() {
  if bash scripts/native-bundle.sh 2>error.log; then
    echo "Unexpectedly accepted invalid bundle" >&2
    exit 1
  fi
}

# Reusable publishing must fetch its own run and still require an attestation.
export NATIVE_RUN_ID=456 GITHUB_SHA=abc GITHUB_REF=refs/heads/main
GITHUB_REF=refs/heads/feature expect_failure
REJECT=1 expect_failure
bash scripts/native-bundle.sh
diff -r original dist
REJECT=1 expect_failure # Publishing must verify even with a warm cache
rm -rf dist
unset NATIVE_RUN_ID

# A rejected download must leave both a clean and an existing checkout untouched.
REJECT=1 expect_failure
test ! -e dist
bash scripts/native-bundle.sh
diff -r original dist
REJECT=1 bash scripts/native-bundle.sh # Cache hit

# Reject damaged downloads without replacing any installed file.
cp -R original damaged
echo damaged >> damaged/python/darwin/convert_geo
echo changed > dist/node/darwin-arm64/node
REJECT=1 expect_failure
grep -qx changed dist/node/darwin-arm64/node
rm dist/node/darwin-arm64/node
BUNDLE=damaged expect_failure
test ! -e dist/node/darwin-arm64/node
bash scripts/native-bundle.sh
diff -r original dist

# Changing an input must invalidate an otherwise intact cache.
echo changed >> packages/engine/python/requirements.txt
expect_failure
grep -q "No published native build" error.log
diff -r original dist
