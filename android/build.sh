#!/bin/bash
# 直接用安卓官方工具打包，不需要 Gradle。先运行 node tools/build.mjs android。
set -euo pipefail
cd "$(dirname "$0")"
SDK=${ANDROID_HOME:?没有找到安卓 SDK}
TOOLS=$(ls -d "$SDK"/build-tools/*/ | grep -v rc | sort -V | tail -1)
JAR=$(ls "$SDK"/platforms/android-3[4-9]*/android.jar | sort -V | head -1)
OUT=../out; W=$(mktemp -d); mkdir -p "$OUT" "$W/classes" "$W/assets"
cp -r web "$W/assets/web"
"${TOOLS}aapt2" compile --dir res -o "$W/res.zip"
"${TOOLS}aapt2" link -I "$JAR" --manifest AndroidManifest.xml -A "$W/assets" -o "$W/app.apk" "$W/res.zip"
javac -encoding UTF-8 -source 11 -target 11 -classpath "$JAR" -d "$W/classes" $(find src -name '*.java')
"${TOOLS}d8" --release --min-api 29 --lib "$JAR" --output "$W" $(find "$W/classes" -name '*.class')
(cd "$W" && zip -q -j app.apk classes.dex)
"${TOOLS}zipalign" -f -p 4 "$W/app.apk" "$W/aligned.apk"
# debug.keystore 是公开的安装签名，只为让新版能盖着旧版装，不证明是谁做的
"${TOOLS}apksigner" sign --ks debug.keystore --ks-pass pass:android --ks-key-alias xuancai --key-pass pass:android --out "$OUT/xuancai-mindmap-android.apk" "$W/aligned.apk"
"${TOOLS}apksigner" verify --verbose "$OUT/xuancai-mindmap-android.apk" | head -5
ls -la "$OUT"
