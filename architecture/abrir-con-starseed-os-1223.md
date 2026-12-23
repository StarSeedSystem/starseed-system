# «Abrir con StarSeed OS» (ABR1223)

Encargo de Maggasukha (23-12): con la app instalada, el botón derecho sobre cualquier archivo ofrece «Abrir con StarSeed OS»,
también para lo que el sistema no sabe abrir, con guardar en la Biblioteca de un cerebro y compartir por los medios del OS.

## 1. Reglas

- El archivo se queda en el aparato hasta que la persona elige guardar, compartir o abrirlo en otro sitio.
- StarSeed OS nunca se pone como programa por defecto de algo que otro programa ya abre.
- La página nunca pide una ruta: recibe un identificador al azar de lo que la persona abrió, y lo lee a trozos.
- Una página web se dibuja aislada y sin ejecutar nada. El original no se modifica ni se borra.
- Los enlaces de la Biblioteca se pueden leer con el enlace directo: la ventana lo dice antes de guardar.

## 2. Qué permite cada sistema

| Sistema | Dónde aparece | Límite |
|---|---|---|
| Windows 10 | Botón derecho | — |
| Windows 11 | Botón derecho › «Mostrar más opciones», y «Abrir con» | El menú principal pide `IExplorerCommand` y una app firmada |
| macOS | Finder › botón derecho › «Abrir con» | — |
| Linux | «Abrir con»; directo en Dolphin y Nemo; Scripts en Nautilus | En «Abrir con» solo salen los tipos de `tipos_seguros` (§3) |
| Android | «Compartir» y «Abrir con» | — |
| iPhone y iPad | «Abrir con» o «Copiar en» desde Archivos | iOS no tiene botón derecho general; salir en «Compartir» pide una extensión firmada |
| Web instalada | «Abrir con» en Chrome y Edge de escritorio; «Compartir» en Android | Safari y Firefox no lo permiten |

El MSI de Windows no borra la entrada del menú al desinstalar; el instalador `.exe` sí. Se puede quitar antes en
Neuronas › «Abrir con StarSeed OS».

## 3. Nativo (`native/src-tauri`)

- `archivos_abiertos_logica.rs` (puro, con pruebas) y `archivos_abiertos.rs` (cola, buzón entre instancias, menú de cada sistema).
- **Linux:** GIO no hereda de `application/octet-stream`, así que cada tipo va por su nombre. Declararlo en la carpeta de la persona
  pone el programa por defecto si no hay otro fijado. `tipos_seguros` declara un tipo si ya hay un programa fijado o si nadie lo
  abre, ni a él ni a su tipo padre. Se recalcula en cada arranque y nunca escribe en `mimeapps.list`.
- **Android:** `AbrirConStarSeed.kt` copia lo recibido a la carpeta privada de la app; `abrir_con_parche.rs` la declara en el manifiesto.
- **macOS:** `tauri.macos.conf.json` (visor, rango alternativo). **iOS:** `Info.ios.plist`, que mezcla `native-build.yml`.
- **Windows:** claves en `HKEY_CURRENT_USER`, sin administrador.

## 4. Web

- `/abrir-con` (`src/components/abrir-con/`, `src/lib/abrir-con/`), en el catálogo de apps. Montaje global: `abrir-con-mount.tsx`.
- La web instalada recibe por `file_handlers` y `share_target` (`public/sw-v8.js` lo guarda en este aparato, no en el servidor).
- **Visores de hoy:** PNG, JPG, WebP, AVIF, BMP, SVG, GIF, ICO · MP4, WebM, MOV, MKV (según los códecs del aparato) · MP3, WAV, OGG, FLAC,
  M4A, AAC, OPUS · PDF · HTML aislado · GLB y GLTF · Markdown, código, CSV y cualquier texto. Sin extensión decide por los primeros bytes.
- **Sin visor:** Word, Excel, PowerPoint, HEIC, PSD, programas. Se ofrece convertirlo si una neurona sabe, otras formas y programas sugeridos.
- **Sistemas enteros (.iso, .img, .qcow2):** salen en el menú; los arranca `src/lib/compat` (PR #37) con su `ruta`, nunca con una copia.
  En Linux no se declaran si otro programa ya abre alguno de los nombres de ese tipo.
- **Tamaños:** 50 MB a Biblioteca, chats y publicaciones; 4 GB de neurona a neurona.

## 5. Con qué programa y dónde se abre

Esta ventana no lo decide. De fábrica responde `src/lib/compat` (programas de otros sistemas) a través de `src/lib/abrir-con/programas.ts`; el
resolutor de aplicaciones universales puede ponerse en su lugar con `registrarFormasDeAbrir({ formas, abrir })` (`src/lib/abrir-con/formas.ts`).
El Linux integrado recibe los bytes y los motores de la app, la ruta. Lo que se puede instalar enseña su página oficial y su orden. La lista se pinta en el orden en que llega. Si
la forma saca el archivo del aparato (`saleDelAparato`, otra neurona, nodo o nube), se dice adónde va y `abrirConForma` se niega sin el sí.

## 6. Comprobado y pendiente

- Comprobado: pruebas de Rust y web; compila para Linux y Windows; el Kotlin compila; `gio mime` en Linux, con y sin programas fijados; la
  ventana en Chrome a 390 y 1366 px, sin sesión.
- Pendiente: aparatos reales de cada sistema, compilar en macOS e iOS (CI), guardar y compartir con una cuenta real.
