#!/bin/bash
set -eu
B=${BUILD_TOOLS:-$ANDROID_HOME/build-tools/35.0.0}
J=${ANDROID_JAR:-$ANDROID_HOME/platforms/android-35/android.jar}
mkdir -p out/classes
find out/classes -name "*.class" -delete
if [ "${REUSE_NATIVE:-0}" != 1 ]; then
  ./native.sh arm64-v8a
  ./native.sh x86_64
fi
java -m jdk.compiler/com.sun.tools.javac.Main -source 8 -target 8 -bootclasspath "$J:$B/core-lambda-stubs.jar" -d out/classes *.java
"$B/d8" --min-api 29 --lib "$J" --output out out/classes/org/boardlens/app/*.class
"$B/aapt" package -f -M AndroidManifest.xml -I "$J" -S res -A assets -F out/base.apk
if [ ! -f out/dev.jks ];then keytool -genkeypair -keystore out/dev.jks -storepass android -keypass android -alias lens -keyalg RSA -validity 10000 -dname CN=BoardLens;fi
package_apk(){
  local target=$1
  shift
  cp out/base.apk out/package.apk
  (cd out; zip -q package.apk classes.dex "$@")
  "$B/zipalign" -f 4 out/package.apk out/aligned.apk
  "$B/apksigner" sign --ks out/dev.jks --ks-pass pass:android --out "$target" out/aligned.apk
  "$B/apksigner" verify -v "$target"
}
package_apk BoardLens-arm64.apk lib/arm64-v8a/libstockfish.so
package_apk BoardLens.apk lib/arm64-v8a/libstockfish.so lib/x86_64/libstockfish.so
