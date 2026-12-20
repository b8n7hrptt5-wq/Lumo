#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
tools=${ANDROID_TOOLS:-${ANDROID_HOME:?Set ANDROID_HOME}/build-tools/35.0.0}
jar=${ANDROID_JAR:-${ANDROID_HOME:?Set ANDROID_HOME}/platforms/android-35/android.jar}
dest="$PWD/.build/portable"
mkdir -p "$dest"
tmp=$(mktemp -d "$dest/android.XXXXXX")
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/res/drawable-nodpi" "$tmp/assets" "$tmp/classes"
python3 Portable/build.py "$tmp/assets/index.html"
cp App/Icon.png "$tmp/res/drawable-nodpi/lumo.png"
cp LICENSE "$tmp/assets/LICENSE.txt"
"$tools/aapt2" compile --dir "$tmp/res" -o "$tmp/res.zip"
"$tools/aapt2" link -o "$tmp/app.apk" -I "$jar" --manifest Portable/Android/AndroidManifest.xml -A "$tmp/assets" "$tmp/res.zip"
javac --release 8 -encoding UTF-8 -classpath "$jar" -d "$tmp/classes" Portable/Android/MainActivity.java
"$tools/d8" --min-api 28 --lib "$jar" --output "$tmp" "$tmp"/classes/study/lumo/relay/*.class
(cd "$tmp" && zip -q app.apk classes.dex)
"$tools/zipalign" -f 4 "$tmp/app.apk" "$tmp/aligned.apk"
key="$dest/local-test.jks"
if [ ! -e "$key" ]; then
  (umask 077; keytool -genkeypair -keystore "$key" -storepass android -keypass android -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 3650 -dname 'CN=Lumo Local Test')
fi
"$tools/apksigner" sign --ks "$key" --ks-pass pass:android --out "$dest/Lumo-Android.apk" "$tmp/aligned.apk"
"$tools/apksigner" verify --verbose "$dest/Lumo-Android.apk"
