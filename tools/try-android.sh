#!/bin/bash
# 开一台模拟手机，装上安装包，点几下，再截图。只在 GitHub 的机器上跑。
set -uo pipefail
export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"
export ANDROID_AVD_HOME="$HOME/.android/avd"; mkdir -p "$ANDROID_AVD_HOME"
IMG='system-images;android-34;google_apis;x86_64'
ls "$ANDROID_HOME/licenses"
sdkmanager --install emulator platform-tools "$IMG" < /dev/null | tr '\r' '\n' | tail -1 || exit 1
echo no | avdmanager create avd -n t -k "$IMG" -d pixel_6 --force
nohup emulator -avd t -no-window -no-audio -no-boot-anim -gpu ${GPU:-swiftshader_indirect} -no-snapshot -memory 4096 > emu.log 2>&1 &
emulator -list-avds; timeout 300 adb wait-for-device shell 'while [ "$(getprop sys.boot_completed)" != 1 ]; do sleep 2; done' || { tail emu.log; exit 1; }
adb() { timeout 60 "$ANDROID_HOME/platform-tools/adb" "$@"; } # 哪一步卡住都不等超过一分钟
date; sleep 15
P=com.paopaoxiong22.xuancai
adb install out/xuancai-mindmap-android.apk || exit 1
for k in animator_duration_scale window_animation_scale transition_animation_scale; do adb shell settings put global $k 0; done # 软件显卡扛不住动画，关掉
adb logcat -c; adb shell am start -n $P/.MainActivity; sleep 14
adb shell wm size; adb shell dumpsys package com.google.android.webview | grep -m1 versionName
mkdir -p smoke
shot() { adb exec-out screencap -p > smoke/$1.png; python3 -c "import PIL" 2>/dev/null || pip install -q pillow; python3 -c "
import base64,io
from PIL import Image
im=Image.open('smoke/$1.png').convert('RGB'); im.thumbnail((420,1000)); b=io.BytesIO(); im.save(b,'JPEG',quality=60); print('SHOT$1',base64.b64encode(b.getvalue()).decode())"; }
tap() { adb shell input tap "$1" "$2"; sleep "${3:-2}"; }
shot 1
tap 637 859; shot 2              # 选中“点一点”
tap 500 2068 4; shot 3           # 加下级，键盘出来
adb shell input text hello; sleep 2; shot 4
tap 900 330 2; shot 5            # 点空白处写好
tap 902 2250 2; shot 6           # 导出菜单
adb shell input keyevent BACK; sleep 2; shot 7
adb shell am force-stop $P; adb shell am start -n $P/.MainActivity; sleep 12; shot 8
adb logcat -d | grep -i "chromium\|AndroidRuntime\|$P" | grep -i "error\|exception\|fatal\|console" | cut -c1-300 | tail -25
kill %1 2>/dev/null; exit 0
