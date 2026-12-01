#!/usr/bin/env bash
# Builds tv-app/out/dynotv.apk with the Android SDK command-line tools (no Gradle).
# Needs: JDK 17 (brew install openjdk@17) and SDK platforms;android-28 + build-tools;28.0.3.
set -euo pipefail
cd "$(dirname "$0")"
export JAVA_HOME="${JAVA_HOME:-$(brew --prefix openjdk@17)/libexec/openjdk.jdk/Contents/Home}"
export PATH="$JAVA_HOME/bin:$PATH"
SDK="${ANDROID_HOME:-/opt/homebrew/share/android-commandlinetools}"
BT="$SDK/build-tools/28.0.3"; JAR="$SDK/platforms/android-28/android.jar"
KS="$HOME/.dynotv-debug.keystore"
rm -rf out && mkdir -p out/classes
[ -f "$KS" ] || keytool -genkeypair -keystore "$KS" -storepass android -keypass android -alias dynotv \
  -dname "CN=DynoTV" -keyalg RSA -keysize 2048 -validity 10000 >/dev/null 2>&1
javac -source 8 -target 8 -bootclasspath "$JAR" -d out/classes src/com/dyno/tv/*.java 2>&1 | grep -v "warning" || true
"$BT/d8" --lib "$JAR" --output out $(find out/classes -name '*.class')
"$BT/aapt" package -f -M AndroidManifest.xml -I "$JAR" -F out/unsigned.apk
( cd out && "$BT/aapt" add unsigned.apk classes.dex >/dev/null )
"$BT/zipalign" -f 4 out/unsigned.apk out/aligned.apk
"$BT/apksigner" sign --ks "$KS" --ks-pass pass:android --key-pass pass:android --out out/dynotv.apk out/aligned.apk
echo "built: $(pwd)/out/dynotv.apk"
