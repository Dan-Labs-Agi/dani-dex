#!/bin/sh
# Builds the Teach input tap for macOS. Output: resources/input-tap/dani-input-tap (universal when both SDKs allow).
set -eu
cd "$(dirname "$0")/../.."
mkdir -p resources/input-tap
case "$(uname -m)" in arm64) arch=arm64 ;; *) arch=x86_64 ;; esac
swiftc -O -target "$arch-apple-macos13.0" -o resources/input-tap/dani-input-tap native/input-tap/main.swift \
  -framework ApplicationServices -framework Cocoa
echo "built resources/input-tap/dani-input-tap"
