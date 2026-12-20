#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
export MACOSX_DEPLOYMENT_TARGET=14.0
mkdir -p .build
mode="${1:-release}"
set -- "$mode"
out=".build/Lumo.app"
options=(-O -D COMMUNITY -D RELEASE)
if [[ "$mode" == release-test ]]; then
  out=".build/Validation.app"
  options=(-Onone -D COMMUNITY -D RELEASE -D RELEASE_CHECK Tests/Release.swift)
elif [[ "$mode" != release ]]; then exit 2
fi
tmp=$(mktemp -d "$TMPDIR/Luma-stage.XXXXXX")
trap 'rm -rf "$tmp"' EXIT
dst="$tmp/Luma.app/Contents"
mkdir -p "$dst/MacOS" "$dst/Resources"
compile() {
  swiftc -parse-as-library -swift-version 5 -module-cache-path "$PWD/.build/Modules" -file-prefix-map "$PWD=." "${options[@]}" "$@" App/*.swift
}
if [[ ${1:-} == release ]]; then
  for arch in arm64 x86_64; do
    compile -target "$arch-apple-macos14.0" -whole-module-optimization -o "$tmp/$arch"
  done
  lipo -create "$tmp/arm64" "$tmp/x86_64" -output "$dst/MacOS/Luma"
else
  compile -o "$dst/MacOS/Luma"
fi
cp App/Info.plist "$dst/"
cp -R Family/App/*.lproj "$dst/Resources/"
if [[ "$mode" == release-test ]]; then
  plutil -replace CFBundleIdentifier -string "study.luma.releasecheck.$(uuidgen)" "$dst/Info.plist"
fi
cp -R Web Skills "$dst/Resources/"
/usr/bin/python3 Portable/build.py "$dst/Resources/Relay.html"
if [[ ! -f .build/Icon.icns || App/Icon.png -nt .build/Icon.icns ]]; then
  mkdir -p "$tmp/Icon.iconset"
  for size in 16 32 128 256 512; do
    sips -z "$size" "$size" App/Icon.png --out "$tmp/Icon.iconset/icon_${size}x${size}.png" >/dev/null
    sips -z "$((size*2))" "$((size*2))" App/Icon.png --out "$tmp/Icon.iconset/icon_${size}x${size}@2x.png" >/dev/null
  done
  /usr/bin/python3 App/icns.py "$tmp/Icon.iconset" .build/Icon.icns
fi
cp .build/Icon.icns "$dst/Resources/"
xattr -cr "$tmp/Luma.app"
if [[ ${1:-} == release ]]; then
  codesign --force --options runtime --entitlements App/Release.entitlements --sign "${LUMA_SIGN_IDENTITY:--}" "$tmp/Luma.app"
else
  codesign --force --sign - "$tmp/Luma.app"
fi
codesign --verify --strict "$tmp/Luma.app"
if [[ -d "$out" ]]; then mv "$out" "$tmp/previous.app"; fi
mv "$tmp/Luma.app" "$out"
echo "$PWD/$out"
