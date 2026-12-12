# MetaGenesis: análisis de directores y procesos activos (DIR1212 · 2026-12-12)

Revisión hecha sobre `main` (`5add743`, 09-12) leyendo la memoria (`metagenesis.md`,
`memory/orquestacion-economica.md` §0) y el código de `scripts/puente/`. No se ha podido mirar la Mac:
lo que depende de su estado se marca «para comprobar».

## 1. Cómo funciona hoy

- **Capa 0 · enjambre.** Un orquestador (`scripts/enjambre/starseed-enjambre.py`) y N agentes con la flota
  gratuita. Cada tarea vive en `starseed_memory_root/olas/progreso.json`, el único registro compartido de
  estados (`pendiente`, `en_curso`, `commit`…), protegido desde el 07-12 por `guardia_progreso.py` (cerrojo
  `~/.starseed/cerrojos/progreso.lock`, lectura que nunca devuelve `{}` por un fallo, copias cada 30 min).
- **Capa 1 · directores en Python (cero créditos), por launchd.** El gobernador consulta cada 60 s
  `agenda_directores.py`, que dispara por hechos (cola con pendientes y 0 en curso, error, servicio caído,
  latido viejo). Los más importantes: `vigilante-enjambre.py` (relanza el orquestador si hay trabajo real),
  `director-orquestacion.py` (aprueba lo que ya tiene la revisión en verde, desatasca dependencias),
  `director_flujo.py` (cada 5 min: foto de medidores → `diagnosticar()` puro → remedio → libro de lo que
  funcionó), `director-nube.py`, `salud_directores.py`, `directores_especialidad.py` (revisión por área,
  módulo puro) y `director_presidente.py` (el Chat Director: Claude → Hermes → agy → ChatGPT).
- **Capa 2 · dirección** (Astra / Antigravity) diseña olas. **Capa 3 · revisión cara** (Claude) audita una
  vez por hora y arregla lo que la capa 1 no sabe.
- **Escalera de escalado:** 2 intentos gratis → haiku (20/día) → sonnet (5/día) → persona. El gasto queda en
  `olas/escalada-gasto.json`.

El diseño es bueno: decisiones puras y probadas (`diagnosticar`, `clasificar`), remedios que se miden, libro
de aprendizaje. Los fallos están en los bordes: quién escribe los archivos compartidos y desde dónde corre
cada director.

## 2. Fallos encontrados

### 2.1 El director de flujo reabría tareas vivas (arreglado en esta rama)
`director_flujo.aplicar_reabrir_fantasma` recorría `foto["en_curso"]` entero. Con UN solo fantasma
(`fantasmas > 0` basta para elegir ese remedio), devolvía a `pendiente` **todas** las tareas en curso,
también las que tenían latido vivo: otro agente las cogía y la misma tarea se escribía dos veces, con dos
ramas y conflictos al integrar. Corre cada 5 min con `--aplicar`.

Además leía `progreso.json` con «si falla, `{}`» y lo reescribía **entero** a `progreso.json.tmp`
(compartido) sin cerrojo: exactamente el patrón que el 06-12 dejó el registro en 3 tareas (SUP1207A). Era
el único escritor de `progreso.json` en `scripts/` que seguía fuera de `guardia_progreso`.

### 2.2 El director de flujo corría desde una copia vieja (arreglado en el repo; falta reinstalarlo)
`deploy/launchd/com.starseed.flujo.plist` apuntaba al worktree de la tarea que lo creó
(`/Users/alex/Documents/starseed-wt/AUT1121B`), sin `STARSEED_ROOT`. Consecuencias probables: ningún arreglo
de `main` le llega desde el 21-11, y su `RAIZ` es el worktree, así que lee un
`starseed_memory_root/olas` que no es el del enjambre (o ninguno). Tampoco está en `instalar-servicios.sh`,
así que nadie lo reinstala ni lo revive.
**Para comprobar en la Mac:** `launchctl list | grep flujo` y `tail -50 /tmp/starseed-flujo.launchd.log`.

### 2.3 Deuda estructural (no arreglada; propuesta abajo)
- **497 guiones** no de prueba en `scripts/puente/`, unos 30 de ellos directores, mientras la memoria
  habla de «seis directores». No hay un registro único de qué director existe, qué servicio lo lanza, cada
  cuánto y qué archivos escribe.
- **51 copias** de `_leer_json(ruta, defecto)` y 11 de `_escribir_atomico`, casi todas distintas. La
  lectura «si falla, defecto» está bien para mirar y es peligrosa para escribir; es la raíz de varios
  incidentes de la lista de `metagenesis.md` (trampas 2, 3, 20, 21 y SUP1207A).
- Los otros archivos compartidos (`colas.json`, `salud-proveedores.json`, `contenedores.json`) no tienen
  guardia equivalente a la de `progreso.json`.

## 3. Cambios en la rama `mejora/metagenesis-directores-1212`

| id | cambio | prueba |
| --- | --- | --- |
| DIR1212A | `leer_foto` guarda `fantasmas_ids`; el remedio reabre solo esos y escribe con `guardia_progreso.cambiar_si_siguen_igual` (cerrojo, y solo si la tarea sigue como se vio). Progreso ilegible: no escribe. Respeta el envoltorio `{"tareas": …}`. | `test_director_flujo_fantasmas_1212.py` (7 casos; los 7 fallan con el código anterior) |
| DIR1212B | `com.starseed.flujo.plist` corre desde `starseed-os-main` con `STARSEED_ROOT`. | `test_directores_sin_copias_viejas_1212.py`: ningún plist del repo corre desde un worktree |
| DIR1212C | Guardia que recorre `scripts/puente` y `scripts/enjambre` y falla si alguien vuelca un progreso sin `guardia_progreso` ni cerrojo. | `test_progreso_escritores_1212.py` (detecta el escritor viejo) |

Verificación: 622 pruebas de directores, progreso, agenda y salud: 620 en verde; las 2 rojas
(`test_director_pruebas_android_1130`, `sh` local) ya fallaban igual en `main`. No se toca TypeScript.

Para que el arreglo 2.2 llegue a la Mac, tras integrar:
`launchctl unload ~/Library/LaunchAgents/com.starseed.flujo.plist; cp deploy/launchd/com.starseed.flujo.plist ~/Library/LaunchAgents/; launchctl load ~/Library/LaunchAgents/com.starseed.flujo.plist`.

## 4. Propuesta de ola para el enjambre (trabajo mecánico, flota gratuita)

1. **Registro de directores** (`scripts/puente/directores.json`): nombre, guion, servicio launchd, intervalo,
   archivos que escribe. Prueba: cada servicio del registro existe en el instalador y cada director con
   `--aplicar` está en el registro. Así «seis directores» deja de ser una cifra de memoria.
2. **`puente_io.py` común**: `leer_para_mirar(ruta, defecto)` y `leer_para_escribir(ruta)` + `escribir_atomico`
   con temporal por proceso. Migrar los 51 `_leer_json` en tandas de ≤3 archivos (una tarea por archivo).
3. **Guardia genérica de JSON compartidos**: el mismo patrón de `guardia_progreso` para `colas.json` y
   `salud-proveedores.json` (cerrojo por archivo + `cambiar_si_siguen_igual`).
4. Añadir `com.starseed.flujo` a `instalar-servicios.sh` para que el gobernador lo reviva como a los demás.

## 5. «No hay agentes trabajando» (revisión de medidores del 12-12, 04:10 UTC)

Medios que se pudieron mirar desde fuera de la Mac: GitHub (Actions y ramas), Supabase y Vercel.

- **GitHub Actions — la causa.** El commit `b116305d7` (EJM1207G-d2, 11-12 12:32 UTC) añadió
  `"@playwright/test": "^1.66.0"` a `package.json` **sin** actualizar `package-lock.json`. Desde entonces
  `npm ci` falla en todo lo que corre en la nube: `comprobar-nube` lleva **97 de 98** ejecuciones en rojo
  (la última verde, 11-12 11:25 UTC) y `enjambre-nube` falla igual y termina en «cero commits». La Mac sigue
  empujando una rama `comprobar/e481424…` cada 1–2 min y todas mueren en el paso «Dependencias».
  Resultado: el `main` de la Mac (`e481424`) va **69 commits por delante** del `main` de GitHub (`5add743`,
  09-12), los medios de la nube no reciben trabajo nuevo y los agentes de la nube no escriben.
- **Arreglo:** `claude/arreglo-lock-playwright-1212` (sobre `e481424`, el main de la Mac) solo añade
  `@playwright/test@1.66.0` al lock; `npm ci --dry-run` pasa. En la Mac basta también con
  `npm install --package-lock-only --ignore-scripts` y un commit del lock.
- **Supabase (`pqzdpmedcsgcedkvndzl`, «StarSeed OS»):** no tiene tablas `mando_*`; los medidores de Genesis
  viven en archivos de la Mac (`~/.starseed`, `starseed_memory_root`) y no se pueden leer desde aquí.
  `astraura_state`: 14 filas, analizada por última vez el 22-09.
- **Vercel:** el proyecto del OS no está en el equipo conectado («alexbordongarrigos' projects»), así que sus
  errores de ejecución no se pudieron ver.
- **Guardia propuesta (para el enjambre):** una prueba que falle si `package.json` declara una dependencia
  que no está en `package-lock.json`, antes de la puerta de publicar.

## 6. Cloudroom: por qué apenas se aprovecha

Según `architecture/cloudroom-aprovechamiento-1209.md` (CRD1209Eb, generado en la Mac el 09-12):
- Plan gratis: **100 hilos** por ciclo de 30 días; usados **20**, quedan **~80**. El medidor no pudo leer
  `room-cli usage --json` y estima por hilos; el registro marca `tope_mensual_hasta: 2026-12-24`.
- **Los 13 hilos registrados terminaron «olvidada»: el sandbox de la nube no tenía el repo.** Cada hilo
  gasta un crédito y no entrega nada. `cloudroom_lanzar.py` busca el proyecto por su carpeta LOCAL
  (`project list` → `sources.path`), pero ningún guion vincula el repo de GitHub al proyecto de la nube
  (`room-cli cloud repo` / `cloud github` solo aparecen en la lista de capacidades, nunca se llaman).
  Inferido del código y del registro; hay que confirmarlo en la Mac.
- Además, la regla DIR1129F deja la app cerrada cuando no hay tareas: con el enjambre parado por el lock,
  Cloudroom tampoco recibe trabajo.

Pasos en la Mac (los puede lanzar un director con la terminal):
1. `room-cli cloud status --json` y `room-cli cloud repo --help`: ver si el proyecto tiene repo en la nube.
2. Vincular `StarSeedSystem/starseed-system` al proyecto con `room-cli cloud github` / `cloud repo`
   (lo que pida su ayuda), y comprobar con un solo `thread spawn` de prueba que el sandbox ve el repo.
3. `room-cli usage --json` para el saldo real; anotarlo en el medidor.
4. Hasta que el paso 2 esté hecho, `cloudroom_lanzar.py lanzar` no debería abrir hilos: cada uno gasta un
   crédito para nada. Tarea propuesta: comprobar el repo de la nube antes del primer `thread spawn` del día.
