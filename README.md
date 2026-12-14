# Luau Studio (Android)

Editor de código Luau estilo Roblox Studio para Android. Usa Capacitor para empaquetar la web (Monaco, el motor de VS Code) como app.

## Funciones

- **Resaltado de sintaxis** al estilo de Roblox Studio.
- **Autocompletado en tiempo real**: al escribir `:` o `.` aparecen métodos como `GetService`, `WaitForChild` y `Connect`.
- **Palabras repetidas**: sugiere las palabras que aparecen 2 o más veces en el script.
- **Fragmentos**: `for`, `if`, `function`, `pcall`, `touched`. Escribe el nombre y acepta la sugerencia.
- **Corrección de errores en tiempo real**: `end` que faltan o sobran, `until` mal usados y palabras mal escritas. Toca el error y elige el arreglo.
- **Guardado automático** en el almacenamiento de la app, y también al salir de la app.
- **Varias pestañas**: `+` para crear, `×` para cerrar, doble toque en el nombre para renombrar.

## Obtener el APK (sin computadora potente)

1. Sube esta carpeta a un repositorio de GitHub.
2. Entra a **Actions → Build APK → Run workflow** (o simplemente haz un push).
3. Cuando termine, abre la ejecución y descarga **luau-studio-apk** de la sección *Artifacts*.
4. Pasa el `app-debug.apk` a tu celular, ábrelo y permite instalar de **orígenes desconocidos** cuando lo pida.

## Compilar en tu computadora

Necesitas Node 20+, Java 17 y Android Studio (con el SDK de Android).

```bash
npm install
npm run android:init     # solo la primera vez: crea la carpeta android/
npm run android:apk      # genera android/app/build/outputs/apk/debug/app-debug.apk
```

Para probar la web en el navegador sin Android: `npm run build:web` y abre `www/index.html` con un servidor local (por ejemplo, `npx serve www`).

## Notas

- El APK es de **depuración**: sirve para instalarlo y probarlo. Para publicarlo en Google Play hace falta firmarlo con una clave de release.
- Los datos se guardan en el almacenamiento local de la app. Si desinstalas la app, se borran.
- La lista de la API de Roblox es básica. Se amplía en `luau.js` (arreglos `METHODS` y `SERVICES`).
