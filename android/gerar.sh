#!/bin/bash
# Gera e assina o APK, sem Gradle nem bibliotecas: só o JDK e o Android SDK.
#   ./gerar.sh                                    → APK de produção
#   URL_TESTE=http://10.0.2.2:3999 ./gerar.sh     → APK de teste ("Classul Teste"), convive com o outro
# Versão nova do app: suba VERSAO e CODIGO juntos (o Android só atualiza se o CODIGO crescer).
set -euo pipefail
VERSAO=1.0.0
CODIGO=1

cd "$(dirname "$0")"
export JAVA_HOME="${JAVA_HOME:-/opt/homebrew/opt/openjdk@21}"
export PATH="$JAVA_HOME/bin:$PATH"
SDK="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
BT="$SDK/build-tools/36.0.0"
JAR="$SDK/platforms/android-36/android.jar"
# A chave que assina fica FORA do repositório. Sem ela não dá para atualizar o app já instalado.
CHAVES="${CLASSUL_CHAVES:-$HOME/.classul-android}"

URL=https://sistema-classul.vercel.app/
NOME="classul-$VERSAO.apk"
EXTRA=()
HTTP=false
if [ -n "${URL_TESTE:-}" ]; then
  URL="$URL_TESTE"; NOME=classul-teste.apk; HTTP=true
  EXTRA=(--debug-mode --rename-manifest-package br.com.classul.sistema.teste)
fi

if [ ! -f "$CHAVES/classul.p12" ]; then
  [ -n "${CRIAR_CHAVE:-}" ] || { echo "Falta a chave $CHAVES/classul.p12. Traga a cópia de segurança; só use CRIAR_CHAVE=1 se nunca existiu."; exit 1; }
  mkdir -p "$CHAVES"; chmod 700 "$CHAVES"
  (umask 077; openssl rand -hex 24 > "$CHAVES/senha.txt")
  keytool -genkeypair -keystore "$CHAVES/classul.p12" -storetype PKCS12 -storepass:file "$CHAVES/senha.txt" \
    -alias classul -keyalg RSA -keysize 3072 -validity 12000 -dname "CN=Classul, C=BR"
  chmod 600 "$CHAVES/classul.p12"
fi

rm -rf build; mkdir -p build/{res/values,res/xml,gen,classes,dex}
cat > build/res/values/endereco.xml <<X
<resources><string name="endereco" translatable="false">$URL</string></resources>
X
cat > build/res/xml/rede.xml <<X
<network-security-config><base-config cleartextTrafficPermitted="$HTTP" /></network-security-config>
X
MANIFESTO=build/AndroidManifest.xml
cp AndroidManifest.xml $MANIFESTO
if $HTTP; then
  sed -i '' -e 's/android:label="Classul"/android:label="Classul Teste"/' -e 's/sistema\.arquivos/sistema.teste.arquivos/' \
    -e 's/android:name="\.\([A-Z]\)/android:name="br.com.classul.sistema.\1/' $MANIFESTO
fi

"$BT/aapt2" compile --dir res -o build/res.zip
"$BT/aapt2" compile --dir build/res -o build/res2.zip
"$BT/aapt2" link -o build/base.apk -I "$JAR" --manifest $MANIFESTO --java build/gen \
  --min-sdk-version 29 --target-sdk-version 36 --version-code $CODIGO --version-name $VERSAO \
  ${EXTRA[@]+"${EXTRA[@]}"} build/res.zip build/res2.zip
javac -Xlint:all,-options,-serial --release 11 -encoding UTF-8 -classpath "$JAR" -d build/classes \
  $(find src build/gen -name '*.java')
"$BT/d8" --release --min-api 29 --lib "$JAR" --output build/dex $(find build/classes -name '*.class')
(cd build/dex && zip -q -X ../base.apk classes.dex)
"$BT/zipalign" -f -p 4 build/base.apk build/alinhado.apk
"$BT/apksigner" sign --ks "$CHAVES/classul.p12" --ks-pass "file:$CHAVES/senha.txt" --ks-key-alias classul \
  --out "build/$NOME" build/alinhado.apk
"$BT/apksigner" verify "build/$NOME"
echo "Pronto: $PWD/build/$NOME"
