# Programas de otros sistemas (CMP1223A · 2026-12-23)

Pedido por Maggasukha el 23-12: abrir en cualquier sistema programas hechos para otro, desde StarSeed OS, con los
motores más ligeros y funcionando de fábrica en todas las versiones.

Código: `src/lib/compat/` (puerta única `formasDeAbrir` y `abrirConForma`), `src/components/compat/`, página
`/otros-sistemas`, `native/src-tauri/src/compat.rs` + `compat_logica.rs`, `scripts/compat/linux-integrado/` y
`public/otros-sistemas/`. Fichas: `config/repos-libreria-1223.json`.

## 1 · Dos capas

1. **Linux integrado** (de fábrica, en todas las versiones y en la web). Un PC de Intel de 32 bits emulado con v86 en
   WebAssembly, dentro de la página. No instala nada, no tiene internet y solo ve el archivo que se abre. Se descarga la
   primera vez que se usa (unos 5 MB; 8,6 MB más si es Python) y se guarda para usarlo sin conexión.
2. **Motores del aparato** (app de escritorio). Si la persona tiene un contenedor de Linux, Wine o Waydroid, la app los
   encuentra y los usa. No los instala: enseña la página oficial y la orden exacta.

## 2 · Qué se puede en cada sistema

| Programa | Mac | Windows | Linux | Android | iPhone y iPad | Web |
|---|---|---|---|---|---|---|
| Guion de terminal o de Python | Integrado | Integrado | Integrado | Integrado | Integrado | Integrado |
| Linux, de terminal, 32 bits Intel | Integrado | Integrado | Ya es suyo | Integrado | Integrado | Integrado |
| Linux, de terminal, 64 bits | Contenedor de Apple (macOS 26, chip Apple), Podman o Docker | Contenedor de WSL, Podman o Docker | Ya es suyo | No | No | No |
| Linux con ventanas (AppImage, .deb…) | No | No | Ya es suyo | No | No | No |
| Windows (.exe, .msi) | Wine | Ya es suyo | Wine | App Winlator, aparte | No | No |
| Android (.apk) | No | No | Waydroid | Ya es suyo | No | No |
| Mac (.dmg, .pkg) | Ya es suyo | No | No | No | No | No |
| iPhone (.ipa) | No | No | No | No | Solo su tienda | No |

Donde dice «No», queda una salida: si otra neurona de la cuenta tiene el sistema del programa, se ofrece abrirlo allí.

Por qué no:
- **iPhone y iPad:** Apple no deja que una app ejecute programas nativos ajenos; sí deja emular, y eso hace el integrado.
- **Programas y apps de Mac fuera de un Mac:** lo prohíbe la licencia de Apple.
- **Android en Windows:** Microsoft retiró su subsistema; WSA-Next depende de piezas sin mantenimiento.
- **Android en Mac:** el simulador de Google (`apksim`) es experimental. Revisar cuando sea estable.
- **Un contenedor no da acceso a la antena Wi-Fi interna** en ningún sistema: no sirve para emitir el Wi-Fi gratis.

## 3 · Seguridad

- Nada se abre sin que la persona lo pida. En la app nativa, además, «acceso al equipo» y un «sí» nativo cada vez, que
  dice qué motor es, si aísla el programa y si tendrá internet.
- Siempre sobre una copia. Lo que el programa cambie se ofrece aparte; el original no se toca.
- El contenedor solo ve la carpeta de esa apertura y va sin red (Podman, Docker, WSL). El de Apple no documenta cómo
  cortar la red: el aviso lo dice. **Wine no aísla**: también lo dice.
- Ninguna orden pasa por una terminal con el nombre del archivo dentro.
- Las piezas del Linux integrado se comprueban con su SHA-256 (`manifiesto.json`) antes de usarlas. Las dos que carga el
  navegador directamente (`libv86.mjs`, `v86.wasm`) no pasan por esa comprobación: vienen del mismo origen que la app.

## 4 · Límites de hoy

- El integrado va lento frente a un contenedor, no abre ventanas y admite archivos de hasta 48 MB.
- En los contenedores el programa no recibe lo que se escribe: sirven para programas que no preguntan nada.
- La parte nativa necesita una versión nueva de la app y **no se ha probado aún en ningún aparato**.

## 5 · Con quién encaja

- «Abrir con StarSeed OS» (clic derecho) llama a `formasDeAbrir` y `abrirConForma`.
- Aplicaciones universales: estas formas son la variante `contenedor` de la ficha de cada app; el resolutor rellena
  `appId`, `lugar`, `capa`… y guarda el estado entre aperturas. Aquí siempre hace falta el archivo del programa.

## 6 · Candidatos

- **Boxedwine** (GPL-2.0, WebAssembly): .exe antiguos de 16 y 32 bits en cualquier sistema, también iPhone. Falta medir
  peso y velocidad en un teléfono.
- **Programas con ventanas en el integrado:** v86 puede dibujar pantalla; pide un sistema base mayor.

## 7 · Rehacer el Linux integrado

`bash scripts/compat/linux-integrado/construir.sh` (Docker, unos 5 minutos). Deja las piezas y el manifiesto en
`public/otros-sistemas/`. Al cambiar algo de `invitado/` hay que rehacerlo. Licencias: `LICENCIAS.txt` en esa carpeta.
