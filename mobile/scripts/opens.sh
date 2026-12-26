#!/usr/bin/env bash
# Installs the APK on the running emulator, opens it, and fails if it closes, crashes or its script stops. Used by the release workflow.
set -euo pipefail
apk="$1"; mkdir -p test-output
adb install "$apk"
adb logcat -c
adb shell am start -W -n com.gradepath.app/.MainActivity
sleep 30
adb exec-out screencap -p > test-output/android-opened.png || true
adb logcat -d > test-output/android-log.txt
adb shell pidof com.gradepath.app > /dev/null || { echo "GradePath closed by itself."; exit 1; }
if grep -E "FATAL EXCEPTION|Capacitor/Console.*(Uncaught|Unhandled)|ANR in com.gradepath.app" test-output/android-log.txt; then echo "GradePath opened with an error."; exit 1; fi
adb shell dumpsys activity activities | grep -E "ResumedActivity.*com.gradepath.app" > /dev/null || { echo "GradePath isn't the screen in front."; exit 1; }
echo "GradePath opened and stayed open."
