#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
root=$(mktemp -d)
trap 'rm -rf "$root"' EXIT
mkdir -p "$root/.github/workflows" "$root/src/python"
cp -R scripts "$root/"
cp pyinstaller.spec "$root/"
cp src/python/{convert_geo.py,requirements.txt} "$root/src/python/"
cp .github/workflows/native-dependencies.yml "$root/.github/workflows/"
cd "$root"

for file in node/darwin-arm64/{node,LICENSE} ffmpeg/darwin-arm64/ffmpeg pandoc/darwin-arm64/pandoc python/darwin/convert_geo; do
  mkdir -p "dist/$(dirname "$file")"
  echo fixture > "dist/$file"
  chmod +x "dist/$file"
done
bash scripts/native-bundle.sh record
tar -czf fixture.tar.gz -C dist native.sha256 node ffmpeg pandoc python
mv dist original

# Simulate GitHub at the CLI boundary. No network or credentials required.
cat >gh <<'MOCK'
#!/bin/bash
set -eu
case "$1" in
  api)
    [[ "$2" == "repos/kavostudio/moonvert/actions/artifacts?name=native-$(head -1 original/native.sha256)" ]]
    echo "123 abc main" ;;
  run) cp fixture.tar.gz "${!#}/moonvert-darwin-arm64-abc.tar.gz" ;;
  attestation)
    [[ "$*" == *"--signer-workflow kavostudio/moonvert/.github/workflows/native-dependencies.yml --source-ref refs/heads/main --source-digest abc" ]]
    [[ ! -f reject ]] ;;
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

touch reject
expect_failure
test ! -e dist
rm reject
bash scripts/native-bundle.sh
diff -r original dist
touch reject
bash scripts/native-bundle.sh # Cache hit
echo changed > dist/python/darwin/convert_geo
expect_failure
rm reject
bash scripts/native-bundle.sh
diff -r original dist
rm dist/node/darwin-arm64/node
echo damaged >> original/python/darwin/convert_geo
tar -czf fixture.tar.gz -C original native.sha256 node ffmpeg pandoc python
expect_failure
test ! -e dist/node/darwin-arm64/node
cp dist/python/darwin/convert_geo original/python/darwin/convert_geo
cp original/node/darwin-arm64/node dist/node/darwin-arm64/node
echo changed >> src/python/requirements.txt
expect_failure
diff -r original dist
