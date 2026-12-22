#!/usr/bin/env bash
# Builds an unsigned .ipa. Needs a Mac with Xcode. Sideloadly, AltStore or your own certificate signs it for a phone.
set -euo pipefail
cd "$(dirname "$0")/.."; python3 tools/bundle.py
B=dist/ios; A=$B/Payload/PokeCollectorPlus.app; rm -rf $B dist/PokeCollectorPlus.ipa; mkdir -p "$A"
xcrun -sdk iphoneos swiftc -O -target arm64-apple-ios15.0 -swift-version 5 -module-name PokeCollectorPlus ios/main.swift -o "$A/PokeCollectorPlus"
cp ios/Info.plist "$A/Info.plist"
P=/usr/libexec/PlistBuddy; [ -z "${VERSION_NAME:-}" ] || $P -c "Set :CFBundleShortVersionString $VERSION_NAME" "$A/Info.plist"; [ -z "${VERSION_CODE:-}" ] || $P -c "Set :CFBundleVersion $VERSION_CODE" "$A/Info.plist"
$P -c "Add :DTPlatformName string iphoneos" -c "Add :DTPlatformVersion string $(xcrun -sdk iphoneos --show-sdk-version)" -c "Add :DTSDKName string iphoneos$(xcrun -sdk iphoneos --show-sdk-version)" "$A/Info.plist"
plutil -convert binary1 "$A/Info.plist"; printf 'APPL????' > "$A/PkgInfo"
cp ios/icons/Icon-60@2x.png ios/icons/Icon-60@3x.png ios/icons/*~ipad.png "$A/"; cp -R dist/www "$A/www"
lipo -info "$A/PokeCollectorPlus"; codesign -s - --force "$A"
(cd $B && zip -qry ../PokeCollectorPlus.ipa Payload); ls -la dist/PokeCollectorPlus.ipa
