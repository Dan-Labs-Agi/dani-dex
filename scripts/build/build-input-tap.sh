#!/bin/sh
# Builds the Teach input tap for macOS. Output: resources/input-tap/dani-input-tap (universal when both SDKs allow).
set -eu
cd "$(dirname "$0")/../.."
mkdir -p resources/input-tap
swiftc -O -o resources/input-tap/dani-input-tap native/input-tap/main.swift \
  -framework ApplicationServices -framework Cocoa
echo "built resources/input-tap/dani-input-tap"
