#!/bin/bash
# Run from a generated Xcode project on macOS. No upload is performed.
set -euo pipefail
cd "$(dirname "$0")"
case "${1:-}" in
  --verify) flags=(CODE_SIGNING_ALLOWED=NO); mode=preflight ;;
  --sign)
    if [[ ! "${2:-}" =~ ^[A-Z0-9]{10}$ ]]; then echo "Vpiši desetmestni Apple Team ID." >&2; exit 2; fi
    flags=(-allowProvisioningUpdates "DEVELOPMENT_TEAM=$2" CODE_SIGN_STYLE=Automatic)
    mode=signed ;;
  *) echo "Uporaba: bash archive.sh --verify ali bash archive.sh --sign TEAM_ID" >&2; exit 2 ;;
esac
[[ -d KamenZAGI.xcodeproj ]] || bash build.sh
sdk="$(xcrun --sdk iphoneos --show-sdk-version)"
major="$(xcodebuild -version | awk '/^Xcode /{split($2,v,".");print v[1]}')"
[[ "$major" -ge 26 && "${sdk%%.*}" -ge 26 ]] || { echo "Potreben je Xcode 26 ali novejši in iOS 26 SDK."; exit 1; }
build="${BUILD_NUMBER:-$(date -u +%s)}"
[[ "$build" =~ ^[1-9][0-9]{0,15}$ ]] || exit 2
echo "Xcode $major, iOS SDK $sdk, build $build ($mode)"
out="$PWD/out/kamenZAGI-$mode-$build.xcarchive"
xcodebuild -project KamenZAGI.xcodeproj -scheme KamenZAGI -configuration Release -destination 'generic/platform=iOS' -archivePath "$out" -derivedDataPath "$PWD/out/device" "CURRENT_PROJECT_VERSION=$build" "${flags[@]}" archive
app="$out/Products/Applications/KamenZAGI.app"
info="$app/Info.plist"
plutil -lint "$info"
test "$(plutil -extract CFBundleIdentifier raw "$info")" = si.zagorc.kamenzagi.poslovanje
test "$(plutil -extract CFBundleVersion raw "$info")" = "$build"
test "$(plutil -extract CFBundleShortVersionString raw "$info")" = 1.0.0
test "$(plutil -extract DTPlatformName raw "$info")" = iphoneos
test "$(plutil -extract WKAppBoundDomains.0 raw "$info")" = davidzagi-dr.github.io
test -s "$app/Assets.car"
xcrun lipo -archs "$app/KamenZAGI" | grep -w arm64
if strings "$app/KamenZAGI" | grep -Fx -- '--fixture' >/dev/null; then echo "Simulator fixture in distribution build"; exit 1; fi
if [[ "$mode" == signed ]]; then
 codesign --verify --strict --verbose=2 "$app"
 test -f "$app/embedded.mobileprovision"
 codesign -dv --verbose=4 "$app" 2>&1 | grep -Fx "TeamIdentifier=$2"
 echo "Podpisani arhiv je pripravljen za preverjanje v Xcode Organizer. Nobena datoteka ni bila naložena."
else
 echo "Preverjen nepodpisan arhiv za iPhone."
fi
echo "$out"
