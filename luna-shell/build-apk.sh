#!/usr/bin/env bash
# ============================================================
#  Build do APK oficial da Luna (casca WebView)
#
#  O APK é uma casca simples que carrega a PWA publicada no
#  GitHub Pages — assim as atualizações chegam sozinhas no
#  celular. Offline, ele usa a cópia embutida em assets/.
#
#  IMPORTANTE (conflito de pacote):
#  O app precisa ser assinado SEMPRE com a mesma chave,
#  caso contrário o Android recusa a instalação ("conflito de
#  pacote" / "assinatura incompatível"). A chave usada é:
#      ~/.config/.android/luna-debug.keystore
#  (cópia da debug.keystore original — mesmo certificado do
#   APK v1.3.8/v1.4.0, então atualiza por cima sem conflito).
#
#  Uso: ./build-apk.sh [versaoCode] [versaoName]
# ============================================================
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_SRC="/home/terrinhavilson01/assistente-luna"
ANDROID_HOME="${ANDROID_HOME:-/home/terrinhavilson01/android-sdk}"
JAVA_HOME="${JAVA_HOME:-/usr/lib/jvm/java-17-openjdk-amd64}"
BUILD_TOOLS="$ANDROID_HOME/build-tools/34.0.0"
PLATFORM="$ANDROID_HOME/platforms/android-34/android.jar"

VERSION_CODE="${1:-150}"
VERSION_NAME="${2:-1.5.0}"
KEYSTORE="${LUNA_KEYSTORE:-$HOME/.config/.android/luna-debug.keystore}"
KEY_ALIAS="androiddebugkey"
STORE_PASS="android"
KEY_PASS="android"

OUT_DIR="$HERE/build"
APK_OUT="${1:-}" # placeholder overwritten below
APK_OUT="/home/terrinhavilson01/luna-debug.apk"

echo "==> Limpando"
rm -rf "$OUT_DIR"
mkdir -p "$OUT_DIR/classes" "$OUT_DIR/assets" "$OUT_DIR/compiled"

echo "==> Copiando a PWA para assets/ (fallback offline)"
for f in index.html app.js style.css manifest.json sw.js version.json \
         push-config.json icon-192.png icon-512.png avatar-luna.svg; do
  cp "$APP_SRC/$f" "$OUT_DIR/assets/$f"
done

echo "==> Compilando o Manifest"
"$BUILD_TOOLS/aapt2" compile --dir "$HERE/res" -o "$OUT_DIR/compiled/res.zip"
"$BUILD_TOOLS/aapt2" link \
  -o "$OUT_DIR/base.apk" \
  -I "$PLATFORM" \
  --manifest "$HERE/AndroidManifest.xml" \
  -R "$OUT_DIR/compiled/res.zip" \
  -A "$OUT_DIR/assets" \
  --java "$OUT_DIR/gen" \
  --min-sdk-version 21 \
  --target-sdk-version 34 \
  --version-code "$VERSION_CODE" \
  --version-name "$VERSION_NAME" \
  --auto-add-overlay

echo "==> Compilando o Java"
"$JAVA_HOME/bin/javac" \
  -source 8 -target 8 \
  -bootclasspath "$PLATFORM" \
  -classpath "$PLATFORM" \
  -d "$OUT_DIR/classes" \
  $(find "$HERE/java" "$OUT_DIR/gen" -name '*.java')

echo "==> Gerando classes.dex"
"$BUILD_TOOLS/d8" \
  --lib "$PLATFORM" \
  --min-api 21 \
  --output "$OUT_DIR" \
  $(find "$OUT_DIR/classes" -name '*.class')

echo "==> Montando o APK"
cp "$OUT_DIR/base.apk" "$OUT_DIR/unsigned.apk"
cd "$OUT_DIR"
if command -v zip >/dev/null 2>&1; then
  zip -q -X unsigned.apk classes.dex
else
  "$JAVA_HOME/bin/jar" uf unsigned.apk classes.dex
fi

echo "==> Alinhando"
"$BUILD_TOOLS/zipalign" -f -p 4 unsigned.apk aligned.apk

echo "==> Assinando (chave: $KEYSTORE)"
if [ ! -f "$KEYSTORE" ]; then
  echo "ERRO: keystore não encontrado em $KEYSTORE" >&2
  echo "Crie-o com:" >&2
  echo "  keytool -genkeypair -v -keystore $KEYSTORE -alias $KEY_ALIAS \\" >&2
  echo "    -keyalg RSA -keysize 2048 -validity 10000 -storepass $STORE_PASS -keypass $KEY_PASS \\" >&2
  echo "    -dname 'C=US, O=Android, CN=Android Debug'" >&2
  exit 1
fi
"$BUILD_TOOLS/apksigner" sign \
  --ks "$KEYSTORE" \
  --ks-key-alias "$KEY_ALIAS" \
  --ks-pass "pass:$STORE_PASS" \
  --key-pass "pass:$KEY_PASS" \
  --out signed.apk \
  aligned.apk

cp signed.apk "$APK_OUT"
echo "==> APK pronto: $APK_OUT"
"$BUILD_TOOLS/apksigner" verify --print-certs "$APK_OUT" | head -5
"$BUILD_TOOLS/aapt2" dump badging "$APK_OUT" | head -2
ls -lh "$APK_OUT"
