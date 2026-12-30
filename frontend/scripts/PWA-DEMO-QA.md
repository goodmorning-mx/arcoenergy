# PWA DEMO local en Android Emulator

La PWA es web. Se instala desde Chrome en el AVD y sus pruebas usan Chrome DevTools Protocol para recorrer la app instalada, imprimir cada checkpoint y guardar capturas. Todo el estado DEMO se queda en el emulador.

Para preparar una build local nueva, desde una terminal:

```bash
VITE_BASE_PATH=/app/ npm --prefix frontend run build
npm --prefix frontend run preview:pwa-local
```

El preview usa el puerto 4182 por defecto y monta los assets, manifest y service worker en `/app/`.

## Arranque

En una terminal, prepara las herramientas de esta sesión:

```bash
export ANDROID_SDK_ROOT="$HOME/Android/Sdk"
export ANDROID_HOME="$ANDROID_SDK_ROOT"
export JAVA_HOME="$HOME/Android/Java21"
export PATH="$ANDROID_SDK_ROOT/emulator:$ANDROID_SDK_ROOT/platform-tools:$ANDROID_SDK_ROOT/cmdline-tools/latest/bin:$PATH"
```

Abre el AVD `ArcoEnergy_PWA_Phone` y conecta el puerto local del preview:

```bash
emulator -avd ArcoEnergy_PWA_Phone -gpu host
adb wait-for-device
adb reverse tcp:4182 tcp:4182
adb shell am start -a android.intent.action.VIEW -d 'http://localhost:4182/app/?demo=1'
```

En Chrome del AVD, elige **Instalar aplicación** desde el menú. El manifest DEMO hace que el icono instalado abra `/app/?demo=1` en pantalla independiente.

## Ejecutar QA en la app instalada

Abre el icono ArcoEnergy DEMO desde el launcher y deja Hoy visible. En otra terminal:

```bash
export ANDROID_SDK_ROOT="$HOME/Android/Sdk"
export PATH="$ANDROID_SDK_ROOT/platform-tools:$PATH"
adb forward tcp:9222 localabstract:chrome_devtools_remote
PWA_DEMO_CDP_URL=http://127.0.0.1:9222 \
PWA_DEMO_REUSE_TARGET=1 \
PWA_DEMO_RESET=1 \
ARCOENERGY_PWA_DEMO_URL='http://localhost:4182/app/?demo=1' \
npm --prefix frontend run explore:demo:avd -- --artifacts-dir /tmp/arcoenergy-pwa-demo-avd
```

El AVD se queda visible durante la prueba. El comando guarda capturas de Hoy, propuestas y resultados en `/tmp/arcoenergy-pwa-demo-avd`, además de imprimir el resultado por recorrido. Incluye PWA-01, PWA-02, PWA-03, PWA-04 y PWA-06; comprueba también 320, 390 y 430 px, altura de teclado, ausencia de llamadas API y excepciones del navegador.

Si solo se necesita repetir las pruebas sin instalar un AVD, `npm --prefix frontend run explore:demo` usa Chrome headless y guarda capturas en `/tmp/arcoenergy-pwa-demo-artifacts`.
