#!/usr/bin/env bash
# Opens a simulator build of the app in an iPhone simulator, twice, and fails when it stops, shows an
# error or does not get to the sign-in screen. Needs macOS with Xcode and Tesseract, and no Apple account.
#
# Usage: test.sh <path to DaniDex.app> <folder for the pictures and logs>
set -euo pipefail

readonly APP="$1" OUTPUT="$2" ID=run.openbot.mobile
# Not "Scan QR code": Tesseract does not read the dark text on that white button.
readonly TEXT="Your agents, anywhere" BUTTON="Continue with email"
HERE="$(cd "$(dirname "$0")" && pwd)"
readonly HERE
mkdir -p "$OUTPUT"
command -v tesseract >/dev/null || brew install tesseract

fail() {
  echo "::error::$1" >&2
  exit 1
}

# The newest iOS of this Xcode, and its first iPhone.
device="$(xcrun simctl list devices available -j | python3 -c '
import json, re, sys
found = []
for runtime, devices in json.load(sys.stdin)["devices"].items():
    version = re.search(r"iOS-(\d+)-(\d+)", runtime)
    phones = [d["udid"] for d in devices if d["name"].startswith("iPhone 1")]
    if version and phones: found.append((tuple(map(int, version.groups())), phones[0]))
print(max(found)[1])')"
echo "Simulator: $(xcrun simctl list devices | grep "$device")"
started="$(date '+%Y-%m-%d %H:%M:%S')"

finish() {
  xcrun simctl spawn "$device" log show --start "$started" --style compact \
    --predicate 'process == "DaniDex"' >"$OUTPUT/app.log" 2>/dev/null || true
  find "$HOME/Library/Logs/DiagnosticReports" -name 'DaniDex*' -newer "$OUTPUT/.started" \
    -exec cp {} "$OUTPUT/" \; 2>/dev/null || true
  xcrun simctl shutdown "$device" || true
}
touch "$OUTPUT/.started"
trap finish EXIT

xcrun simctl boot "$device" 2>/dev/null || true
xcrun simctl bootstatus "$device" -b

framework="$APP/Frameworks/PhoneControl.framework"
if [[ -d "$framework" ]]; then
  echo "--- Phone control"
  xcrun -sdk iphonesimulator swiftc -target "$(uname -m)-apple-ios27.0-simulator" \
    "$HERE/../../apps/mobile/modules/dash/ios/PhoneControlling.swift" "$HERE/phone-control/main.swift" \
    -o "$OUTPUT/.phone-control"
  xcrun simctl spawn "$device" "$OUTPUT/.phone-control" "$(cd "$framework" && pwd)"
fi

# Read all of the list first: grep -q closes the pipe early, and that looks like an app that stopped.
running() { grep -q "UIKitApplication:$ID" <<<"$(xcrun simctl spawn "$device" launchctl list)"; }

xcrun simctl install "$device" "$APP"
for start in first second; do
  echo "--- The $start start"
  pid="$(xcrun simctl launch "$device" "$ID" | sed 's/.*: //')"
  sampled=false
  shown=false
  since=$SECONDS
  # Long enough to tell a slow virtual Mac from an app that never gets there.
  while ((SECONDS - since < 600)); do
    sleep 3
    running || fail "The app stopped after its $start start."
    xcrun simctl io "$device" screenshot "$OUTPUT/$start-start.png" >/dev/null 2>&1
    # Not Vision: it fails on the virtual Macs of GitHub. Mode 11 finds text anywhere in the picture.
    tesseract "$OUTPUT/$start-start.png" - --psm 11 2>/dev/null | grep -v '^[[:space:]]*$' \
      >"$OUTPUT/$start-start.txt" || true
    echo "$((SECONDS - since)) s: $(paste -sd '|' "$OUTPUT/$start-start.txt")"
    if grep -qi "$TEXT" "$OUTPUT/$start-start.txt" && grep -qi "$BUTTON" "$OUTPUT/$start-start.txt"; then
      shown=true
      break
    fi
    # Still loading after 40 seconds: keep what the app and the Mac are busy with.
    if ! $sampled && ((SECONDS - since > 40)); then
      sampled=true
      sample "$pid" 5 -file "$OUTPUT/$start-start-sample.txt" >/dev/null 2>&1 || true
      top -l 2 -n 15 -o cpu -stats pid,command,cpu,time,state >"$OUTPUT/$start-start-top.txt" 2>&1 || true
      echo "Busiest on the Mac:"
      tail -n 15 "$OUTPUT/$start-start-top.txt"
    fi
  done
  echo "On the screen after $((SECONDS - since)) seconds:"
  cat "$OUTPUT/$start-start.txt"
  $shown || fail "The sign-in screen did not come up after the $start start."
  # Code that runs a moment later can still stop the app.
  sleep 10
  running || fail "The app stopped while it showed the sign-in screen."
  xcrun simctl terminate "$device" "$ID"
done
echo "The app opens."
