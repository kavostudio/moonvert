#!/bin/bash
set -euo pipefail
source "$(dirname "$0")/native-tools.sh"

prefix="$work/prefix"
export MACOSX_DEPLOYMENT_TARGET=12.0
export PATH="$prefix/bin:/usr/bin:/bin:/usr/sbin:/sbin"
export PKG_CONFIG_LIBDIR="$prefix/lib/pkgconfig" PKG_CONFIG_PATH=
export CFLAGS="-O2" CPPFLAGS="-I$prefix/include" LDFLAGS="-L$prefix/lib"
jobs=$(sysctl -n hw.ncpu)

build() {
  local name=$1
  shift
  extract "$name"
  (
    cd "$work/$name"
    # Older Xiph releases pass an obsolete flag to the macOS linker.
    if [[ "$name" == libvorbis || "$name" == theora ]]; then
      sed -i '' 's/-force_cpusubtype_ALL//g' configure
    fi
    ./configure --prefix="$prefix" "$@"
    make -j"$jobs"
    make install
  )
}

static=(--disable-shared --enable-static)
build pkgconf "${static[@]}"
ln -sf pkgconf "$prefix/bin/pkg-config"
build libogg "${static[@]}"
build libvorbis "${static[@]}" --disable-oggtest
build theora "${static[@]}" --disable-examples --disable-spec
build opus "${static[@]}" --disable-extra-programs --disable-doc
build lame "${static[@]}" --disable-frontend --disable-decoder
build x264 --enable-static --disable-cli
# The unversioned arm64-darwin target selects the iOS SDK.
build libvpx --target=arm64-darwin23-gcc --disable-examples --disable-tools --disable-unit-tests --disable-docs

# Software AV1 decoding for WebM and MP4 on Macs without hardware AV1.
extract python
extract dav1d
export PATH="$work/python/bin:$PATH"
python3 -I -m pip --isolated install --disable-pip-version-check --only-binary=:all: \
  --require-hashes -r scripts/ffmpeg-requirements.txt
python3 -I -m mesonbuild.mesonmain setup "$work/dav1d-build" "$work/dav1d" \
  --prefix="$prefix" --default-library=static --buildtype=release -Denable_tools=false -Denable_tests=false
ninja -C "$work/dav1d-build" install

build ffmpeg --enable-libdav1d --disable-autodetect --disable-doc --disable-debug --disable-ffplay --disable-ffprobe \
  --enable-gpl --enable-videotoolbox --enable-audiotoolbox --enable-zlib --enable-bzlib \
  --enable-libmp3lame --enable-libopus --enable-libtheora --enable-libvorbis --enable-libvpx --enable-libx264 \
  --pkg-config-flags=--static --extra-cflags="$CPPFLAGS" --extra-ldflags="$LDFLAGS"

binary="$prefix/bin/ffmpeg"
lipo "$binary" -verify_arch arm64
libraries=$(otool -L "$binary")
if echo "$libraries" | tail -n +2 | grep -Ev '^[[:space:]]+/(usr/lib|System/Library)/'; then
  echo "Unexpected external dependency" >&2
  exit 1
fi
install_binary "$binary" dist/ffmpeg/darwin-arm64/ffmpeg
