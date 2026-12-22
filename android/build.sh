#!/usr/bin/env bash
# Builds a signed APK with Ubuntu's own packages, no Android Studio needed:
#   sudo apt install aapt apksigner zipalign dalvik-exchange libandroid-23-java openjdk-21-jdk-headless python3
# Set KEYSTORE, KEY_PASS and KEY_ALIAS to sign with your own key.
set -euo pipefail
cd "$(dirname "$0")/.."; python3 tools/bundle.py
JAR=${ANDROID_JAR:-/usr/lib/android-sdk/platforms/android-23/android.jar}; B=dist/android; rm -rf $B; mkdir -p $B/{gen,classes,assets}
CODE=${VERSION_CODE:-1}; NAME=${VERSION_NAME:-1.0}
cp -r dist/www $B/assets/www
aapt package -f -m -J $B/gen -M android/AndroidManifest.xml -S android/res -I "$JAR" --min-sdk-version 26 --target-sdk-version 34 --version-code "$CODE" --version-name "$NAME"
javac -nowarn -source 8 -target 8 -bootclasspath "$JAR" -d $B/classes $(find android/src $B/gen -name '*.java') 2>&1 | grep -v 'warning\|JAVA_TOOL' || true
[ -f $B/classes/com/noobsystems/pokecollectorplus/MainActivity.class ]
dalvik-exchange --dex --min-sdk-version=26 --output=$B/classes.dex $B/classes 2>&1 | grep -v JAVA_TOOL || true
[ -f $B/classes.dex ]
aapt package -f -M android/AndroidManifest.xml -S android/res -A $B/assets -I "$JAR" --min-sdk-version 26 --target-sdk-version 34 --version-code "$CODE" --version-name "$NAME" -0 arsc -0 woff2 -F $B/raw.apk
(cd $B && aapt add -f raw.apk classes.dex >/dev/null); zipalign -f 4 $B/raw.apk $B/aligned.apk
KEYSTORE=${KEYSTORE:-android/release.keystore}
[ -f "$KEYSTORE" ] || { echo "No signing key at $KEYSTORE"; exit 1; }
apksigner sign --ks "$KEYSTORE" --ks-key-alias "${KEY_ALIAS:-poke}" --ks-pass "pass:${KEY_PASS:?Set KEY_PASS}" --min-sdk-version 26 --out dist/PokeCollectorPlus.apk $B/aligned.apk
apksigner verify --min-sdk-version 26 dist/PokeCollectorPlus.apk && ls -la dist/PokeCollectorPlus.apk
