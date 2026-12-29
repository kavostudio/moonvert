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
    name="native-$(head -1 original/native.sha256)"
    [[ "$2" == "repos/kavostudio/moonvert/actions/artifacts?name=$name" || "$2" == *'?per_page=100' ]] || exit 0
    echo "123 abc main $name" ;;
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

# Workflow changes alone reuse all five tools.
rm -rf dist
echo changed >> .github/workflows/native-dependencies.yml
bash scripts/native-bundle.sh restore
bash scripts/native-bundle.sh record
diff -r original dist

# Changing an input must invalidate an otherwise intact cache.
echo changed >> packages/engine/python/requirements.txt
expect_failure
grep -q "No published native build" error.log
diff -r original dist

# A new release may reuse individual tools, but only after verifying the archive.
rm -rf dist
if REJECT=1 bash scripts/native-bundle.sh restore 2>error.log; then exit 1; fi
if BUNDLE=damaged bash scripts/native-bundle.sh restore 2>error.log; then exit 1; fi
test ! -e dist

# Simulate rebuilding the geospatial helper and smoke-testing the bundle.
echo 'mkdir -p dist/python && cp -R original/python/. dist/python/ && echo python >> rebuilt' > scripts/build-python-darwin.sh
echo 'echo checked >> rebuilt' > scripts/check-native-binaries.sh
bash scripts/native-bundle.sh restore
test ! -e dist/python
bash scripts/build-all-binaries.sh --reuse
printf 'python\nchecked\n' | cmp - rebuilt
bash scripts/native-bundle.sh

# The Python runtime also builds dav1d, unlike Python packages used only for maps.
check_inputs() {
  bash scripts/native-inputs.sh > before
  echo "$1 changed" >> scripts/native-sources.lock
  bash scripts/native-inputs.sh > after
  awk 'NR == FNR {previous[$1]=$2; next} previous[$1] != $2 {print $1}' before after > changed
  shift
  printf '%s\n' "$@" | cmp - changed
}
check_inputs python python ffmpeg
check_inputs office2pdf office2pdf
check_inputs dav1d ffmpeg
