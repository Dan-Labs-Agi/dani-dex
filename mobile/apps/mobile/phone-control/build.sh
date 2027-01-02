#!/usr/bin/env bash
# Builds build/PhoneControl.xcframework (iPhone and simulator, arm64) on a Mac with Xcode 27.
#
# The sources of cell-use, Device Hub and idevice come from their pinned revisions. Each step checks a
# hash before it uses them, and the changes of Dani Dex go into the copy in .build only.
set -euo pipefail
cd "$(dirname "$0")"

readonly REFERENCE_URL="https://github.com/JuanQuenga/skydive-ios.git"
readonly REFERENCE_REVISION="10456012c84261a648005dc594c07bde4c5a5370"
# SHA-256 of the list "<sha256>  <path>" of all files of that revision.
readonly REFERENCE_SHA256="115112587921e31b83ca463126feedcbd19699213320622eac04daf3867f6370"
readonly REFERENCE="$PWD/.build/skydive-ios"
readonly DEVICE_HUB="$REFERENCE/.build/devicehub"
readonly OUTPUT="$PWD/build/PhoneControl.xcframework"
export RUSTUP_TOOLCHAIN=1.95.0

fail() {
  echo "phone-control: $1" >&2
  exit 1
}

[[ "$(uname -s)" == Darwin ]] || fail "the framework needs macOS and Xcode 27."
# Read all of the output: a closed pipe stops xcodebuild with an error.
xcodebuild -version | grep -E '^Xcode 27(\.|$)' >/dev/null || fail "select Xcode 27 with xcode-select."

echo "--- Tools"
export PATH="$PATH:$HOME/.cargo/bin"
missing=()
command -v xcodegen >/dev/null || missing+=(xcodegen)
command -v rg >/dev/null || missing+=(ripgrep)
command -v rustup >/dev/null || missing+=(rustup)
if ((${#missing[@]})); then
  command -v brew >/dev/null || fail "install ${missing[*]}."
  brew install "${missing[@]}"
  # Homebrew does not link rustup, because it can clash with its rust formula.
  export PATH="$PATH:$(brew --prefix)/opt/rustup/bin"
fi
for tool in git python3 rsync patch rustup rg xcodegen; do
  command -v "$tool" >/dev/null || fail "$tool is missing."
done
rustup toolchain install "$RUSTUP_TOOLCHAIN" --profile minimal
rustup target add --toolchain "$RUSTUP_TOOLCHAIN" aarch64-apple-ios aarch64-apple-ios-sim

echo "--- Sources"
if [[ ! -d "$REFERENCE/.git" ]]; then
  mkdir -p "$REFERENCE"
  git -C "$REFERENCE" init --quiet
fi
if ! git -C "$REFERENCE" cat-file -e "$REFERENCE_REVISION^{commit}" 2>/dev/null; then
  git -C "$REFERENCE" fetch --quiet --depth 1 "$REFERENCE_URL" "$REFERENCE_REVISION"
fi
# This copy belongs to the build, so the changes of the last run go away.
git -C "$REFERENCE" -c advice.detachedHead=false checkout --quiet --force --detach "$REFERENCE_REVISION"
actual="$(cd "$REFERENCE" && git ls-files -z | xargs -0 shasum -a 256 | shasum -a 256 | cut -d ' ' -f 1)"
[[ "$actual" == "$REFERENCE_SHA256" ]] || fail "the reference sources have the hash $actual."
for file in CellUsePacketTunnelProvider LocalPacketRoute TunnelConfiguration; do
  cmp "tunnel/$file.swift" "$REFERENCE/Sources/CellUseTunnel/$file.swift" ||
    fail "tunnel/$file.swift differs from the reference."
done

echo "--- Rust"
cat overlay/app-launch.rs overlay/phone-info.rs >"$REFERENCE/Patches/quick-launch.rs"
cat overlay/patch-device-hub.py >>"$REFERENCE/Scripts/enable-quick-launch.py"
cat overlay/CellUseConnection+Commands.swift >>"$REFERENCE/Runtime/Sources/CellUseRuntime/CellUseConnection.swift"
# These scripts check the pinned revision and the hashes of Device Hub, idevice and each patch.
python3 "$REFERENCE/Scripts/bootstrap.py"
bash "$REFERENCE/Scripts/build-glide-pairing.sh"

echo "--- Framework"
xcodegen generate --spec project.yml
for platform in iOS "iOS Simulator"; do
  xcodebuild build -quiet -project PhoneControl.xcodeproj -scheme PhoneControl -configuration Release \
    -destination "generic/platform=$platform" -derivedDataPath .build/DerivedData \
    -skipMacroValidation ARCHS=arm64 CODE_SIGNING_ALLOWED=NO
done

echo "--- XCFramework"
licenses="$PWD/.build/Licenses"
rm -rf "$licenses" "$OUTPUT"
cp -R licenses "$licenses"
rustup run "$RUSTUP_TOOLCHAIN" cargo metadata --locked --format-version 1 \
  --manifest-path "$REFERENCE/.build/glide-pairing/Rust/Cargo.toml" |
  python3 collect-licenses.py "$licenses/Rust-crates.txt"
frameworks=()
for sdk in iphoneos iphonesimulator; do
  framework="$PWD/.build/DerivedData/Build/Products/Release-$sdk/PhoneControl.framework"
  # The app finds the class by name and imports nothing. Without the module files,
  # -create-xcframework does not ask for a stable Swift interface.
  rm -rf "$framework/Modules" "$framework/Headers" "$framework/Licenses"
  cp -R "$licenses" "$framework/Licenses"
  symbols="$(nm -gU "$framework/PhoneControl")"
  grep -q 'OBJC_CLASS_\$_DDXPhoneControl$' <<<"$symbols" || fail "$sdk: the class DDXPhoneControl is missing."
  libraries="$(otool -L "$framework/PhoneControl" | tail -n +2 | grep '@rpath/' | grep -v '@rpath/PhoneControl.framework/' || true)"
  [[ -z "$libraries" ]] || fail "$sdk: the framework needs libraries that the app does not have: $libraries"
  frameworks+=(-framework "$framework")
done
xcodebuild -create-xcframework "${frameworks[@]}" -output "$OUTPUT"
for slice in ios-arm64 ios-arm64-simulator; do
  [[ -f "$OUTPUT/$slice/PhoneControl.framework/PhoneControl" ]] || fail "the slice $slice is missing."
done

# Metro watches this folder, and an EAS worker builds once.
if [[ "${EAS_BUILD:-}" == true ]]; then rm -rf .build PhoneControl.xcodeproj; fi
echo "Built $OUTPUT"
