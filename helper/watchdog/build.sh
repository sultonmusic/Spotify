#!/usr/bin/env bash
# Builds cavi-watch.apk without Gradle: aapt2 + javac + d8 + apksigner from the Android SDK.
# Usage: bash build.sh <android sdk> <jdk> <keystore> [out dir]
set -euo pipefail
SDK=$1; JDK=$2; KS=$3; OUT=${4:-build}
HERE=$(cd "$(dirname "$0")" && pwd)
BT=$(ls -d "$SDK"/build-tools/* | sort -V | tail -1)
JAR=$(ls -d "$SDK"/platforms/android-* | sort -V | head -1)/android.jar
export JAVA_HOME="$JDK" PATH="$JDK/bin:$PATH"
tool() { local t="$BT/$1"; shift; if [ -f "$t.bat" ]; then "$t.bat" "$@"; elif [ -f "$t.exe" ]; then "$t.exe" "$@"; else "$t" "$@"; fi; }
rm -rf "$OUT" && mkdir -p "$OUT/classes" "$OUT/dex"
tool aapt2 link -o "$OUT/base.apk" -I "$JAR" --manifest "$HERE/AndroidManifest.xml"
"$JDK/bin/javac" -source 11 -target 11 -nowarn -classpath "$JAR" -d "$OUT/classes" $(find "$HERE/src" -name '*.java')
tool d8 --min-api 26 --lib "$JAR" --output "$OUT/dex" $(find "$OUT/classes" -name '*.class')
cp "$OUT/base.apk" "$OUT/unsigned.apk"
(cd "$OUT/dex" && "$JDK/bin/jar" uf ../unsigned.apk classes.dex)
tool zipalign -f 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"
if [ ! -f "$KS" ]; then
  "$JDK/bin/keytool" -genkeypair -keystore "$KS" -storepass caviwatch -keypass caviwatch -alias watch \
    -keyalg RSA -keysize 2048 -validity 20000 -dname "CN=Cavi Watch" >/dev/null
fi
tool apksigner sign --ks "$KS" --ks-pass pass:caviwatch --key-pass pass:caviwatch --out "$OUT/cavi-watch.apk" "$OUT/aligned.apk"
echo "$OUT/cavi-watch.apk"
