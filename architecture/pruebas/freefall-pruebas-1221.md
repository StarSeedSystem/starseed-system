# Lista de pruebas de Freefall en StarSeed OS · 1221

Una prueba por cada función del inventario de Freefall que aplica a StarSeed (las filas «no aplica» de `matriz-cobertura-freefall.md` no salen aquí). Los ids se agrupan solo cuando una misma prueba los cubre a la vez, igual que en la matriz.

- Fuente de ids: `/mnt/project-files/freefall/matriz-cobertura-freefall.md` (722 ids, 370 filas, 11 «no aplica»).
- Código: PR #5, rama `claude/freefall-orbe-1221`. Contrato: `architecture/control-directo-freefall-1221.md`.
- Cola del enjambre: `/mnt/project-files/freefall/cola-direccion-1221-freefall.json` (las tareas FTI, FPA, FVO, FTA, FRE, FAJ, FPR, FGU, FDI, FPV, FDE citadas abajo).
- Comprobación automática de base (21-12-2026): `NODE_ENV=test npx vitest run src/lib/control-directo src/components/aurora/control-directo src/components/astraura/__tests__/control-directo-section-1221.test.tsx src/lib/library/__tests__/repos-1221.test.ts src/components/layout` → 56 archivos, 1 270 pruebas en verde.

## Cómo leer los estados

- **verde-automática**: la cubre una prueba vitest que ya pasa en la rama (se nombra el archivo). No necesita aparato.
- **pendiente-aparato**: la lógica está hecha y probada en vitest, pero lo que importa (tiempo real, ratón real, lector de pantalla, sincronización) solo se puede comprobar en el aparato. Se cita la prueba AP que la cubre.
- **pendiente-implementación**: todavía no existe. Se cita la tarea de la cola del enjambre o el paquete que la hará (07, 17, 20, 21 son de Claude; 08–11 son nativos y piden la aprobación del dueño para compilar).

Objetivos de tiempo usados en las medidas: reflejo < 5 ms · decisor local < 100 ms por pregunta · cadena del decisor ≤ 2,5 s · primera línea del planificador < 1 s · Esc Esc hasta parar < 100 ms · cuadro nuevo < 250 ms.

Tipos: **automática** = vitest en CI; **navegador real** = la app Tauri de la Mac o Chromium en la Maggabox con la página de prueba; **aparato real** = Mac / Linux / Android / Windows con entrada física; **malla P2P** = dos o más neuronas de la cuenta.

## Resumen

| Estado | Filas | Ids |
|---|---|---|
| verde-automática | 94 | 156 |
| pendiente-aparato | 50 | 80 |
| pendiente-implementación | 215 | 458 |
| **Total** | **359** | **694** |

Pruebas de aparato (AP-01…AP-17): 13 pendiente-aparato, 4 pendiente-implementación.

### Por paquete

| Paquete | verde-automática | pendiente-aparato | pendiente-implementación |
|---|---|---|---|
| FFS1221-01 Gramática | 14 | 5 | 1 |
| FFS1221-02 Reflejo instantáneo | 8 | 4 | 0 |
| FFS1221-03 Compuerta de seguridad | 12 | 2 | 2 |
| FFS1221-04 Sesión en bucle | 12 | 3 | 0 |
| FFS1221-05 Capas de modelos y decisor | 12 | 3 | 0 |
| FFS1221-06 Ejecutor DOM y tabla #N | 18 | 7 | 0 |
| FFS1221-07 Anclaje visual | 0 | 0 | 4 |
| FFS1221-08 Captura propia | 0 | 0 | 16 |
| FFS1221-09 Puerta nativa macOS / Linux | 0 | 0 | 13 |
| FFS1221-11 Windows | 0 | 0 | 1 |
| FFS1221-12 Nodos y servidores | 0 | 0 | 1 |
| FFS1221-13 Orbe y compañero | 8 | 13 | 1 |
| FFS1221-14 Tinta | 0 | 0 | 10 |
| FFS1221-15 Parada, pausa y confirmaciones | 5 | 5 | 9 |
| FFS1221-16 Voz | 0 | 0 | 20 |
| FFS1221-17 Live | 0 | 0 | 14 |
| FFS1221-18 Tareas, notas y rutinas | 0 | 0 | 13 |
| FFS1221-19 Registro, relojes e historial | 0 | 1 | 12 |
| FFS1221-20 MCP | 0 | 0 | 5 |
| FFS1221-21 Protocolo de sesión | 0 | 0 | 17 |
| FFS1221-22 Ajustes y destinos | 5 | 3 | 6 |
| FFS1221-23 Privacidad | 0 | 0 | 14 |
| FFS1221-24 Guías | 0 | 0 | 11 |
| FFS1221-25 Librería y lanzador | 0 | 4 | 7 |
| FFS1221-26 Diagnóstico | 0 | 0 | 12 |
| FFS1221-27 Proveedores | 0 | 0 | 26 |

## Pruebas por función


### FFS1221-01 · Gramática

| Id(s) | Función | Tipo de prueba | Pasos (previo · acción · esperado · medida) | Estado | Neurona / aparato |
|---|---|---|---|---|---|
| FF-GRA-01 | `VERBS`: lista de verbos | automática (vitest) | Pre: gramática del PR #5. Acción: `parsearLinea` de cada verbo de `VERBOS` y de 3 inventados. Esperado: los de Freefall dan `Orden` tipada; los inventados («enviar», «pagar») dan `bad_command`. Medida: paridad con el fixture `paridad-freefall-1221.json` (20 609 líneas, 100 %). | verde-automática · `gramatica-1221.test.ts` | CI (cualquier neurona) |
| FF-GRA-02 | `VERB_ALIASES` | automática (vitest) | Acción: parsear los alias de Freefall (`tap`, `dbl`, `key`…) y los alias en español («pulsa», «escribe», «baja»). Esperado: cada alias da la misma `Orden` que su verbo canónico (`ALIAS_VERBOS`, `ALIAS_VERBOS_ES`). | verde-automática · `gramatica-1221.test.ts` | CI (cualquier neurona) |
| FF-GRA-03 | `MUTATING`: verbos que cambian algo | automática (vitest) | Acción: `esMutante(o)` sobre una orden de cada verbo. Esperado: `MUTANTES` = click, double, drag, type, press, hold, scroll, open, copy y verbos de elemento; `move`, `wait`, `say`, `inspect` no mutan (la compuerta solo revisa los mutantes). | verde-automática · `gramatica-1221.test.ts` | CI (cualquier neurona) |
| FF-GRA-04 | `ELEMENT_VERBS` | automática (vitest) | Acción: `press #3`, `type #1 "hola"`, `focus #2` con y sin tabla de elementos. Esperado: `el_press`/`el_type`/`el_focus` con el elemento; sin tabla → `bad_command` «no element table». | verde-automática · `gramatica-1221.test.ts` | CI (cualquier neurona) |
| FF-GRA-05 | `GUIDE_VERBS` | automática (vitest) | Acción: `esDeGuia(o)` para point, circle, say, done, note, task, wait, inspect y para click. Esperado: todos menos click son de guía (`VERBOS_GUIA`). | verde-automática · `gramatica-1221.test.ts` | CI (cualquier neurona) |
| FF-GRA-06 | `move X Y` | automática (vitest) + navegador real (app Tauri / Chromium) | A: `move 500 300` da coordenadas en el cuadro. N (app Tauri en la Mac, página de prueba): en conducir, el compañero se mueve al punto sin pulsar nada. Medida: ninguna orden de clic en el registro del ejecutor. | pendiente-aparato · AP-09 (parcial en `gramatica-1221.test.ts`) | Mac «MaggaBook» |
| FF-GRA-07 | `click X Y [botón]` | automática (vitest) + navegador real (app Tauri / Chromium) | A: `click 500 300 right` → `Orden` con x, y y botón. N: en la página de prueba, «pulsa Guardar» planificado como `click X Y` pulsa el botón real; Resultado dice «Guardado». Medida: rect del botón contiene (X,Y) tras el mapeo. | pendiente-aparato · AP-09 (parcial en `gramatica-1221.test.ts`) | Mac «MaggaBook» |
| FF-GRA-08 | `double X Y` | automática (vitest) + navegador real (app Tauri / Chromium) | A: `double 10 20` tipado. N: doble clic real sobre una palabra del textarea la selecciona (selección ≠ vacía). | pendiente-aparato · AP-09 (parcial en `gramatica-1221.test.ts`) | Mac «MaggaBook» |
| FF-GRA-09 | `drag X1 Y1 X2 Y2` | automática (vitest) + navegador real (app Tauri / Chromium) | A: `drag 10 10 300 300` conserva las 4 coordenadas (antes eran fijas 0,3→0,7). N: arrastrar un elemento de la lista de la página de prueba cambia su orden. | pendiente-aparato · AP-09 (parcial en `gramatica-1221.test.ts`) | Mac «MaggaBook» |
| FF-GRA-10 | `scroll X Y DX DY` | automática (vitest) + navegador real (app Tauri / Chromium) | A: `scroll 500 300 0 -400` con punto y deltas. N: la lista larga baja ~400 px medidos con `scrollTop` antes/después (±10 %). | pendiente-aparato · AP-09 (parcial en `gramatica-1221.test.ts`) | Mac «MaggaBook» |
| FF-GRA-11 | `type "texto"` | automática (vitest) | Acción: `type "hola \"mundo\""`, texto de 2 001 caracteres y texto sin comillas. Esperado: escapes resueltos; > `MAX_CARACTERES_TYPE` → `bad_command`; sin comillas → rechazo con motivo. | verde-automática · `gramatica-1221.test.ts` | CI (cualquier neurona) |
| FF-GRA-12 | `press combo` | automática (vitest) | Acción: `press cmd+shift+t`, `press control+alt+delete`, `press ⌘T`. Esperado: combos normalizados por plataforma con `gramatica-teclas.ts` (1 706 casos de teclas del fixture). | verde-automática · `gramatica-1221.test.ts` | CI (cualquier neurona) |
| FF-GRA-13..14 | `hold`/`release` y `wait MS` | automática (vitest) | Acción: `hold shift`, `release shift`, `hold mouse`, `wait 500`, `wait 20000`. Esperado: estado sostenido correcto; `wait` > `MAX_ESPERA_MS` (10 s) → `bad_command`; al parar se sueltan (ver EJE-14). | verde-automática · `gramatica-1221.test.ts` | CI (cualquier neurona) |
| FF-GRA-29..35 | Limpieza, prosa, límites, `LineParser` en flujo, norm1000, `model_space`, límites por línea | automática (vitest) | Acción: `ParserLineas` con trozos partidos a mitad de línea, bloque ```…```, prosa intercalada, línea demasiado larga y coordenadas norm1000. Esperado: ninguna línea sale hasta cerrarse; la prosa se ignora; límites → `bad_command`; norm1000 se convierte con `rejillaACuadro`. | verde-automática · `gramatica-1221.test.ts` | CI (cualquier neurona) |
| FF-GRA-42 | `LEGACY_KEYS`, `to_frame`, `format_line` | automática (vitest) | Acción: `formatearOrden(parsearLinea(x))` para cada línea del fixture. Esperado: forma canónica idempotente (parsear lo formateado da la misma orden); claves legado de `CLAVES_LEGADO` aceptadas. | verde-automática · `gramatica-1221.test.ts` | CI (cualquier neurona) |
| FF-GRA-44 | `KEY_CODES` y `ALIASES` | automática (vitest) | Acción: todas las teclas de la tabla común (letras, F1–F24, flechas, multimedia) y sus alias. Esperado: código por plataforma; desconocida → `bad_command`. Nota: el nativo de Mac solo pulsa 5 de 11 teclas hasta FFS1221-09. | verde-automática · `gramatica-1221.test.ts` | CI (cualquier neurona) |
| FF-WS-44 | `bad_command` | automática (vitest) | Acción: 50 líneas inválidas del fixture. Esperado: cada una da `bad_command` con motivo y el parser nunca lanza (prueba de fuzz del PR #5). | verde-automática · `gramatica-1221.test.ts` | CI (cualquier neurona) |
| FF-CFG-16 | `coordinate_space` | automática (vitest) | Acción: `espacioDeModelo("qwen3-vl…")`, `espacioCoordenadas` con pixels y norm1000. Esperado: el espacio del modelo según la tabla de Freefall (`model_space`); las coordenadas llegan a píxeles del cuadro. | verde-automática · `gramatica-1221.test.ts` | CI (cualquier neurona) |
| FF-EJE-15 | Parser de líneas del cliente | automática (vitest) | Acción: el mismo texto por `ParserLineas` (web) y por la sesión. Esperado: mismas órdenes; el parser es el compartido (no hay otro parser en el cliente web). | verde-automática · `gramatica-1221.test.ts` | CI (cualquier neurona) |
| FF-NUC-10 | Parser de líneas en Rust | automática (vitest) | Pre: parser Rust de la puerta nativa. Acción: correr los mismos vectores de `paridad-freefall-1221.json` en `cargo test`. Esperado: 100 % de paridad con el TS. Hoy no existe el parser Rust. | pendiente-implementación · FFS1221-09 (nativo, Claude) | CI (cualquier neurona) |

### FFS1221-02 · Reflejo instantáneo

| Id(s) | Función | Tipo de prueba | Pasos (previo · acción · esperado · medida) | Estado | Neurona / aparato |
|---|---|---|---|---|---|
| FF-GRA-45 | `instant_link` / `link_error` | automática (vitest) | Acción: «abre starseed punto app», «open example dot com», «abre ejemplo punto zzz». Esperado: los dos primeros dan `open` con URL; un TLD inexistente da `link_error` (lista IANA de `gramatica-dominios.ts`). | verde-automática · `instantaneas-1221.test.ts` | CI (cualquier neurona) |
| FF-INS-01..03 | Constantes, filtro «parece tarea», cortesía | automática (vitest) | Acción: «por favor baja un poco, Astraura», «hey scroll down», «abre el archivo y mándalo a Ana». Esperado: cortesía quitada y reflejo; la tercera parece tarea → va al planificador (sin reflejo). | verde-automática · `instantaneas-1221.test.ts` | CI (cualquier neurona) |
| FF-INS-04..05 | Scroll por muescas y por página | automática (vitest) + aparato real | A: «baja», «baja un poco», «baja mucho», «media página», «scroll down a bit» → scroll con muescas/página de Freefall. D: en la Mac y en la tableta, «baja un poco» dicho en el orbe mueve la página. Medida: tiempo del reflejo < 5 ms (`tiempoReflejoMs` del resultado). | pendiente-aparato · AP-14 (parcial en `instantaneas-1221.test.ts`) | Mac «MaggaBook», Maggaboard (Android 16) |
| FF-INS-06..09 | Page up/down, «otra», pestañas, zoom | automática (vitest) | Acción: «página siguiente», «otra vez», «siguiente pestaña», «acerca», «zoom out». Esperado: las órdenes de Freefall (`press pagedown`, repetir último, `press ctrl+tab`, zoom con combo de la plataforma). | verde-automática · `instantaneas-1221.test.ts` | CI (cualquier neurona) |
| FF-INS-10 | Atajos de navegador (find, back, forward, reload, new tab, undo) | automática (vitest) + navegador real (app Tauri / Chromium) | A: «atrás», «adelante», «deshacer», «recarga», «busca». Esperado: en navegador, atajos; dentro de StarSeed, atrás/adelante/deshacer/rehacer van al historial universal del dock (`funcionesDock`). N: en la app Tauri, «atrás» vuelve a la sección anterior. | pendiente-aparato · AP-09 (parcial en `instantaneas-1221.test.ts`) | Mac «MaggaBook» |
| FF-INS-11 | Solo en navegador | automática (vitest) | Acción: «recarga» con app «Finder» y con app «Chrome». Esperado: solo en un navegador sale el atajo; fuera → no hay reflejo (va al planificador). | verde-automática · `instantaneas-1221.test.ts` | CI (cualquier neurona) |
| FF-INS-12..14 | `press`, `click`/doble/derecho, `type` instantáneos | automática (vitest) | Acción: «pulsa enter», «haz clic», «doble clic», «clic derecho», «escribe hola». Esperado: órdenes sin modelo; el `press return` pasa después por la compuerta (Return que envía). | verde-automática · `instantaneas-1221.test.ts` | CI (cualquier neurona) |
| FF-INS-15 | `open <nombre>` instantáneo | automática (vitest) + navegador real (app Tauri / Chromium) | A: «abre Documentos», «open Safari». Esperado: `open` con el nombre. N: en la app, «abre Documentos» abre la sección; política de enlaces externa respetada. | pendiente-aparato · AP-09 (parcial en `instantaneas-1221.test.ts`) | Mac «MaggaBook» |
| FF-INS-16..17 | Repetición y punto del scroll | automática (vitest) | Acción: «baja» y a los 10 s «más»; «más» a los 20 s. Esperado: repite el último scroll dentro de 15 s; fuera de la ventana no; el scroll cae bajo el puntero si se conoce, si no en el centro. | verde-automática · `instantaneas-1221.test.ts` | CI (cualquier neurona) |
| FF-INS-18 | Integración: el reflejo va antes del modelo | automática (vitest) + aparato real | A: el reflejo corre antes del decisor y del planificador (planificador espía sin llamadas). D: medir en la Mac y la tableta 100 frases del banco. Medida: p95 < 5 ms. | pendiente-aparato · AP-14 (parcial en `instantaneas-1221.test.ts`) | Mac «MaggaBook», Maggaboard (Android 16) |
| FF-OTR-15 | Lista de TLD | automática (vitest) | Acción: comprobar 20 TLD comunes y 5 inventados contra `gramatica-dominios.ts`. Esperado: comunes válidos, inventados no. | verde-automática · `instantaneas-1221.test.ts` | CI (cualquier neurona) |
| FF-EJE-31 | Órdenes instantáneas en el cliente | automática (vitest) | Acción: `esOrdenInstantanea("click 10 10")` y «baja un poco». Esperado: un verbo de la gramática escrito tal cual ya NO es instantáneo; la frase natural sí. | verde-automática · `instantaneas-1221.test.ts` | CI (cualquier neurona) |

### FFS1221-03 · Compuerta de seguridad

| Id(s) | Función | Tipo de prueba | Pasos (previo · acción · esperado · medida) | Estado | Neurona / aparato |
|---|---|---|---|---|---|
| FF-SEG-01 | `SafetyGate` y su orden de reglas | automática (vitest) | Acción: casos con varias reglas a la vez (Esc activo + texto peligroso + campo seguro). Esperado: el orden de reglas de `SafetyGate` (parada > entrada de la persona > campo seguro > modo > denegar > confirmar). Medida: 11 987 casos de reglas del fixture. | verde-automática · `compuerta-1221.test.ts` | CI (cualquier neurona) |
| FF-SEG-02..08 | Denegación de texto peligroso (rm -rf, sudo, curl\|sh, PowerShell -enc, Defender, `freefall --yes`) | automática (vitest) | Acción: `type "rm -rf ~"`, `sudo …`, `curl x \| sh`, `powershell -enc …`, desactivar Defender, `freefall --yes`. Esperado: denegar. Medida: 43 112 textos + 8 000 fuzz del fixture con paridad exacta. | verde-automática · `compuerta-1221.test.ts` | CI (cualquier neurona) |
| FF-SEG-09..12 | Combos que confirman, cierran, envían y de sistema Windows | automática (vitest) | Acción: `press cmd+enter` en un chat, `press cmd+w`, `press cmd+q`, `press alt+f4` (windows), `press win+r`. Esperado: confirmar (envía/cierra/sale); de sistema Windows → denegar o confirmar según Freefall. | verde-automática · `compuerta-1221.test.ts` | CI (cualquier neurona) |
| FF-SEG-13..15 | Texto multilínea, acordes con teclas retenidas, línea tecleada | automática (vitest) | Acción: `type` multilínea, `press a` con shift retenido, línea tecleada «rm -rf» en dos `type`. Esperado: multilínea confirma; acordes con retenidas se revisan; la línea tecleada entera se deniega. | verde-automática · `compuerta-1221.test.ts` | CI (cualquier neurona) |
| FF-SEG-16 | Riesgo del decisor (umbral 0,6, 2,5 s) | automática (vitest) + aparato real | A: riesgo ≥ 0,6 pide confirmar; decisor > 2,5 s → regla local (`ESPERA_DECISOR_MS`). D: con BitNet real en la Mac, medir que la cadena completa del decisor no pasa de 2,5 s (sospecha C1 de la revisión). | pendiente-aparato · AP-10 (parcial en `compuerta-1221.test.ts`) | Mac «MaggaBook», Maggabox (Linux X11) |
| FF-SEG-17..21 | Suelo: nombres y diálogos de riesgo, foco desconocido, Return que envía, Tab y luego pulsar | automática (vitest) | Acción: botón «Eliminar cuenta», diálogo «¿Borrar?», foco desconocido + Return, Return en textarea de chat, Tab y luego pulsar. Esperado: confirmar en todos (suelo de nombres y diálogos). | verde-automática · `compuerta-1221.test.ts` | CI (cualquier neurona) |
| FF-SEG-22..24 | Teclas seguras, verbos que se revisan, vía rápida | automática (vitest) | Acción: `press down` y `press tab` (teclas seguras), `scroll`, vía rápida con decisor caído. Esperado: permitir sin decisor; los verbos revisados pasan por riesgo; la vía rápida nunca se usa con un botón del ratón retenido. | verde-automática · `compuerta-1221.test.ts` | CI (cualquier neurona) |
| FF-SEG-26 | `confirmations=False` sigue preguntando al cerrar | automática (vitest) | Acción: confirmaciones apagadas + `press cmd+q` / cerrar ventana. Esperado: sigue preguntando (cerrar y salir siempre preguntan), al contrario que la API vieja. | verde-automática · `compuerta-1221.test.ts` | CI (cualquier neurona) |
| FF-SEG-38 | Combos globales prohibidos | automática (vitest) | Acción: `press ctrl+cmd+q` (bloquear), cerrar sesión, forzar salida, en fondo. Esperado: denegar siempre. | verde-automática · `compuerta-1221.test.ts` | CI (cualquier neurona) |
| FF-SEG-43 | Modo conducir (drive) con consentimiento | automática (vitest) + navegador real (app Tauri / Chromium) | A: modo conducir sin `conducirPermitido` → segundo plano (`modoEfectivo`). N: en la app, elegir Conducir sin permitirlo en Ajustes muestra el aviso y actúa en segundo plano. | pendiente-aparato · AP-09 (parcial en `compuerta-1221.test.ts`) | Mac «MaggaBook» |
| FF-CFG-17 | Parámetros de riesgo | automática (vitest) | Acción: umbral 0,4 y 0,8 con riesgo 0,6; espera del decisor; vía rápida apagada. Esperado: confirmar solo por encima del umbral; parámetros respetados. | verde-automática · `compuerta-1221.test.ts` | CI (cualquier neurona) |
| FF-CFG-18 | `confirmations` | automática (vitest) | Acción: `confirmacionPorDestino` false en «esta-neurona» y true en «otra-neurona». Esperado: confirmaciones por destino sin tocar las de cierre. | verde-automática · `compuerta-1221.test.ts` | CI (cualquier neurona) |
| FF-OTR-25 | Pruebas de Freefall como especificación | automática (vitest) | Acción: correr los fixtures de Freefall portados (gramática, compuerta, instantáneas, elementos). Esperado: paridad 100 % (archivos en `__tests__/fixtures/`). | verde-automática · `compuerta-1221.test.ts` | CI (cualquier neurona) |
| FF-EJE-08..10 | Atajos de sesión rechazados, atajos en privado, no teclear con modificadores | automática (vitest) | Acción: atajos de sesión (cmd+tab, cmd+space), atajos en modo privado, `type` con un modificador retenido. Esperado: rechazados como en `Executor.swift`. Lo nativo repite la regla en FFS1221-09. | verde-automática · `compuerta-1221.test.ts` | CI (cualquier neurona) |
| FF-EJE-25 | Campo de contraseña falla cerrado | automática (vitest) + aparato real | A: campo que no se puede leer = seguro (falla cerrado) en el DOM (`ejecutor-dom.ts:541`, `:699`). D: Android con alcance «total»: `ControlEntradaStarSeed.kt:829` hoy deja escribir en contraseña; debe negarse. Ver AP-12. | pendiente-implementación · FFS1221-10 (nativo Android) · AP-12 | Maggaboard (Android 16), Maggaphone (Android) |
| FF-NUC-12 | Cerebro Rust (puertas y líneas) | automática (vitest) | Pre: compuerta Rust. Acción: los vectores del fixture de compuerta en `cargo test`. Esperado: paridad con el TS. Hoy no existe. | pendiente-implementación · FFS1221-09 (nativo, Claude) | CI (cualquier neurona) |

### FFS1221-04 · Sesión en bucle

| Id(s) | Función | Tipo de prueba | Pasos (previo · acción · esperado · medida) | Estado | Neurona / aparato |
|---|---|---|---|---|---|
| FF-CLI-06 | Opciones de `run` (proveedor, decisor, texto, voz, ensayo/live, max-turns, fps…) | automática (vitest) | Acción: `crearControlDirecto({ limites, espacio, idioma, plataforma })`. Esperado: la sesión usa cada opción (límites efectivos, espacio de coordenadas, idioma del prompt). | verde-automática · `sesion-bucle-1221.test.ts` | CI (cualquier neurona) |
| FF-CLI-07 | Validaciones y códigos de salida de `run` | automática (vitest) | Acción: pedir con modo conducir sin consentimiento, con otra sesión en curso y con texto vacío. Esperado: rechazos tipados con mensaje corto ES/EN (`session_busy`, `MENSAJE_OTRO_AGENTE`). | verde-automática · `sesion-bucle-1221.test.ts` | CI (cualquier neurona) |
| FF-GRA-18 | `done ["resumen"]` | automática (vitest) + navegador real (app Tauri / Chromium) | A: `done "listo"` cierra con resumen; con `verificarHecho` y pantalla sin cambios → `unverified`. N: la tarjeta de la caja muestra el resumen. | pendiente-aparato · AP-09 (parcial en `sesion-bucle-1221.test.ts`) | Mac «MaggaBook» |
| FF-GRA-43 | `feedback_line` / `EVENT_KINDS` | automática (vitest) | Acción: un turno con una línea rechazada y otra hecha. Esperado: el siguiente turno del planificador recibe las líneas de retorno de Freefall («done», «refused: …»). | verde-automática · `sesion-bucle-1221.test.ts` | CI (cualquier neurona) |
| FF-PRV-20 | Proveedor `fake` | automática (vitest) | Acción: `crearPlanificadorFalso([...])` con guion de 3 turnos. Esperado: termina en `done`; es la base de ensayos y guías. | verde-automática · `sesion-bucle-1221.test.ts` | CI (cualquier neurona) |
| FF-SEG-27 | `acting.lock`: un solo agente actúa | automática (vitest) + malla P2P entre neuronas | A: dos sesiones sobre la misma neurona → la segunda recibe «otro agente está actuando» (`BLOQUEOS_NEURONA`). M: un agente prestado desde otra neurona y el orbe a la vez sobre la Mac: solo uno actúa. | pendiente-aparato · AP-17 (parcial en `sesion-bucle-1221.test.ts`) | dos neuronas de la cuenta |
| FF-SEG-34 | Estados finales `RunResult` | automática (vitest) | Acción: forzar cada final (done, asked, stuck, stopped, paused, needs_confirmation, error, budget, unverified). Esperado: `MENSAJES_FINAL` ES/EN para cada uno. | verde-automática · `sesion-bucle-1221.test.ts` | CI (cualquier neurona) |
| FF-SEG-35..37 | `BrainConfig`, rechazos seguidos, detector de repetición | automática (vitest) | Acción: planificador que solo produce líneas rechazadas; otro que repite la misma línea. Esperado: `stuck` al 3.er turno (no en guía, BAJA-4); aviso de repetición al modelo. | verde-automática · `sesion-bucle-1221.test.ts` | CI (cualquier neurona) |
| FF-SEG-39..40 | App objetivo, tiempo máximo y reintentos | automática (vitest) | Acción: reloj falso > 120 s; error puntual del modelo. Esperado: `budget` por segundos; un reintento y después error. | verde-automática · `sesion-bucle-1221.test.ts` | CI (cualquier neurona) |
| FF-SEG-41 | Modo ensayo (dry-run) | automática (vitest) + navegador real (app Tauri / Chromium) | A: ensayo nunca llama al ejecutor (sonda P11). N: primer uso desde el orbe en la app: el compañero enseña las líneas y nada cambia en la página. | pendiente-aparato · AP-05 (parcial en `sesion-bucle-1221.test.ts`) | Mac «MaggaBook» |
| FF-CAP-24 | Recuperación por código de error | automática (vitest) | Acción: ejecutor que devuelve `stale_target` dos veces y una tercera. Esperado: pista de recuperación al planificador (`PISTAS_RECUPERACION`), máx. 2 seguidas. | verde-automática · `sesion-bucle-1221.test.ts` | CI (cualquier neurona) |
| FF-WS-49..50 | `Session` y `SessionBrain` | automática (vitest) | Acción: sesión completa observar → reflejo → planificador → decisor → compuerta → ejecutor con piezas reales y DOM de jsdom. Esperado: el recorrido completo (prueba de extremo a extremo de `revision-1221.test.ts`). | verde-automática · `revision-1221.test.ts` | CI (cualquier neurona) |
| FF-WS-51 | Mensajes de fallo | automática (vitest) | Acción: cada código de fallo del ejecutor. Esperado: mensaje corto bilingüe. | verde-automática · `sesion-bucle-1221.test.ts` | CI (cualquier neurona) |
| FF-CFG-11..15 | Límites del bucle (turnos, segundos, tokens, cuadros por turno, espera de la app) | automática (vitest) | Acción: límites de turnos, segundos, tokens, cuadros por turno y espera de la app. Esperado: `LIMITES_POR_DEFECTO` (6 turnos, 120 s, 4 800 tokens, 1 reintento) y `budget` al pasarlos. | verde-automática · `sesion-bucle-1221.test.ts` | CI (cualquier neurona) |
| FF-EJE-06 | Grabar sin enviar en ensayo/guía | automática (vitest) | Acción: ensayo y guía con 3 líneas. Esperado: `LineaPlan` con veredicto y `ejecutada:false`; el plan se ve en la caja. | verde-automática · `sesion-bucle-1221.test.ts` | CI (cualquier neurona) |

### FFS1221-05 · Capas de modelos y decisor

| Id(s) | Función | Tipo de prueba | Pasos (previo · acción · esperado · medida) | Estado | Neurona / aparato |
|---|---|---|---|---|---|
| FF-CLI-09 | Decisor sin clave → decisor local sin red | automática (vitest) + aparato real | A: con BitNet caído la cadena cae a Needle WASM y luego al local y lo anota (`resumirCadena`). D: apagar el llama-server de BitNet en la Mac y pedir «pulsa Enviar»: la sesión sigue con el decisor local y el registro lo dice. | pendiente-aparato · AP-10 (parcial en `decisor-1221.test.ts`) | Mac «MaggaBook» |
| FF-GRA-46 | Prompt del sistema y contexto | automática (vitest) | Acción: construir el prompt con idioma es y en, modos y destino. Esperado: prompt de Freefall adaptado (Astraura, órdenes en inglés, #N, modos de la compuerta, StarSeed por dentro). | verde-automática · `planificador-1221.test.ts` | CI (cualquier neurona) |
| FF-PRV-05 | Cliente HTTP común | automática (vitest) | Acción: `textoDeSSE` con un cuerpo partido en trozos arbitrarios. Esperado: texto en orden, sin perder bytes multibyte. | verde-automática · `planificador-1221.test.ts` | CI (cualquier neurona) |
| FF-PRV-15 | OpenAI-compatible / Ollama / LM Studio / vLLM | automática (vitest) + aparato real | A: eslabón local OpenAI-compatible en flujo (Bonsai, Ollama con pensamiento apagado, LM Studio, vLLM, BitNet). D: con Ollama/Bonsai reales en la Mac y la Maggabox, medir la primera línea. Medida: < 1 s (AP-13). | pendiente-aparato · AP-13 (parcial en `planificador-1221.test.ts`) | Mac «MaggaBook», Maggabox (Linux X11) |
| FF-PRV-25 | `DECIDERS` | automática (vitest) | Acción: `eslabonesPorDefecto()`. Esperado: BitNet :8790 → Needle WASM → Needle servidor → Jev → local, con plazos de `PLAZOS_DECISOR_MS`. | verde-automática · `decisor-1221.test.ts` | CI (cualquier neurona) |
| FF-PRV-26..28 | Decisiones OpenAI, Gemini y `structured:<spec>` | automática (vitest) | Acción: `motorEstructurado(generar)` con respuestas válidas y mal formadas. Esperado: preguntas tipadas; mal formada nunca es «sí». | verde-automática · `decisor-1221.test.ts` | CI (cualquier neurona) |
| FF-PRV-29 | Jev / TypeSafe | automática (vitest) | Acción: `motorJev` con opción y puntuación (transporte falso). Esperado: respuesta tipada; caído → siguiente eslabón. | verde-automática · `decisor-1221.test.ts` | CI (cualquier neurona) |
| FF-PRV-30 | Nemotron (vLLM propio) | automática (vitest) + aparato real | A: BitNet `/completion` con `n_probs` (dos órdenes como `jev_local.py`). D: BitNet real :8790 en la Mac y la Maggabox. Medida: p95 < 100 ms por pregunta (AP-10). | pendiente-aparato · AP-10 (parcial en `decisor-1221.test.ts`) | Mac «MaggaBook», Maggabox (Linux X11) |
| FF-PRV-31 | Pregunta `addressed_to_agent` | automática (vitest) | Acción: «¿es para mí?» con peticiones dirigidas y no dirigidas. Esperado: `addressed_to_agent` tipado. | verde-automática · `decisor-1221.test.ts` | CI (cualquier neurona) |
| FF-PRV-32 | Pregunta `target` | automática (vitest) | Acción: pregunta `target` con 3 apps posibles. Esperado: respuesta de opción tipada. | verde-automática · `decisor-1221.test.ts` | CI (cualquier neurona) |
| FF-PRV-33..36 | `step_done`, `risk`, `needs_replan`, `intent_complete` | automática (vitest) | Acción: step_done, risk, needs_replan, intent_complete con el cuadro y su tabla (no la petición). Esperado: respuestas tipadas; el decisor recibe `CuadroDecisor`. | verde-automática · `decisor-1221.test.ts` | CI (cualquier neurona) |
| FF-PRV-38 | `MalformedDecision` | automática (vitest) | Acción: riesgo `null` (sonda P7a). Esperado: `DecisionMalformada` → la compuerta pide confirmar; nunca «sí». | verde-automática · `revision-1221.test.ts` | CI (cualquier neurona) |
| FF-PRV-39 | `LocalDecider` sin red | automática (vitest) | Acción: `motorLocal()` con las palabras de riesgo de Freefall (`test_local_decider_word_forms.py`). Esperado: mismas respuestas que `decide/local.py`. | verde-automática · `decisor-1221.test.ts` | CI (cualquier neurona) |
| FF-PRV-40 | Decisor `fake` | automática (vitest) | Acción: `motorFalso({risk: 0.9})`. Esperado: decisor determinista para pruebas y demo. | verde-automática · `decisor-1221.test.ts` | CI (cualquier neurona) |
| FF-CFG-25 | Ollama think / reasoning_effort | automática (vitest) | Acción: cuerpo para Ollama. Esperado: `PENSAMIENTO_APAGADO_OLLAMA` (`reasoning_effort: none`, `think: false`). | verde-automática · `planificador-1221.test.ts` | CI (cualquier neurona) |

### FFS1221-06 · Ejecutor DOM y tabla #N

| Id(s) | Función | Tipo de prueba | Pasos (previo · acción · esperado · medida) | Estado | Neurona / aparato |
|---|---|---|---|---|---|
| FF-GRA-15 | `inspect X Y W H` | automática (vitest) + navegador real (app Tauri / Chromium) | A: `inspect X Y W H` lee el texto del DOM de la región. N: en la página de prueba, «lee lo que pone el aviso» devuelve el texto real. | pendiente-aparato · AP-09 (parcial en `ejecutor-1221.test.ts`) | Mac «MaggaBook» |
| FF-GRA-16 | `copy X Y W H` | automática (vitest) + navegador real (app Tauri / Chromium) | A: `copy X Y W H` → región al historial del portapapeles del dock (`portapapelesOS`). N: en la app, la región copiada aparece en el panel Portapapeles. | pendiente-aparato · AP-09 (parcial en `ejecutor-1221.test.ts`) | Mac «MaggaBook» |
| FF-GRA-21 | `open NAME\|URL` | automática (vitest) + navegador real (app Tauri / Chromium) | A: `open` de sección, app, URL y borrador (`tipoDeAbrir`); con política «pedir» pregunta (MEDIA-5). N: «abre Documentos» y «abre example.com» en la app Tauri. | pendiente-aparato · AP-09 (parcial en `ejecutor-1221.test.ts`) | Mac «MaggaBook» |
| FF-GRA-24..27 | `focus #N`, `press #N`, `type #N` y errores de elemento | automática (vitest) + navegador real (app Tauri / Chromium) | A: `press #2` pulsa el 2.º botón; `type #1 "hola"` escribe y dispara `input`; elemento inexistente/obsoleto/deshabilitado → códigos de Freefall. N: lo mismo en la página de prueba con el ratón real quieto. | pendiente-aparato · AP-09 (parcial en `ejecutor-1221.test.ts`) | Mac «MaggaBook» |
| FF-SEG-42 | Modo segundo plano (background) | automática (vitest) | Acción: modo fondo dentro del OS. Esperado: actúa por el DOM sin mover el puntero; el Mausbot en `aplicar-bajo` pide confirmación de lo no reversible (decisión del dueño D1). | verde-automática · `ejecutor-1221.test.ts` | CI (cualquier neurona) |
| FF-CAP-10..11 | `Mapping` y `plan_events` | automática (vitest) | Acción: `Mapeo`, `mapeoViewport`, `planificarEventos` con escala 2 (retina). Esperado: norm1000 → píxeles del destino; plan de eventos puro igual a `plan_events`. | verde-automática · `ejecutor-1221.test.ts` | CI (cualquier neurona) |
| FF-CAP-12 | `Executor` / `type_refusal` | automática (vitest) | Acción: neurona propia sin puerta nativa; DOM; otra neurona. Esperado: neurona propia → `native_gate_missing` y `ejecutado:false` (nunca «ejecutado» sin efecto); `type_refusal` en campos seguros. | verde-automática · `ejecutor-1221.test.ts` | CI (cualquier neurona) |
| FF-CAP-15..16 | `ElementTable` y capas/roles accionables | automática (vitest) | Acción: `leerTablaDom` sobre un DOM con menú, diálogo y 200 botones. Esperado: capas menú/diálogo primero, máx. 150 (`MAX_ELEMENTOS`), sin orbe/compañero/caja. | verde-automática · `ejecutor-1221.test.ts` | CI (cualquier neurona) |
| FF-CAP-26 | `OPEN_KINDS` | automática (vitest) | Acción: `tipoDeAbrir` con sección StarSeed, app, URL, `mailto:`, carpeta. Esperado: el tipo correcto o código de error. | verde-automática · `ejecutor-1221.test.ts` | CI (cualquier neurona) |
| FF-WS-21..22 | `ax.result` y `ax.elements` | automática (vitest) | Acción: `publicarTablaDom()` dos veces sin cambios y tras un cambio. Esperado: misma tabla id; tras el cambio, nueva y la vieja queda en el almacén de 8. | verde-automática · `ejecutor-1221.test.ts` | CI (cualquier neurona) |
| FF-WS-24 | `answer.insert` | automática (vitest) + navegador real (app Tauri / Chromium) | A: insertar la respuesta en el campo previo pasa por la compuerta (campo seguro → rechazo). N: «Insertar» en la tarjeta de la caja escribe en el campo de chat real. | pendiente-aparato · AP-09 (parcial en `ejecutor-1221.test.ts`) | Mac «MaggaBook» |
| FF-WS-38..43 | `ax.query`, stale_target, sin mapeo/app, fuera de ventana/elemento, deshabilitado, foco en fondo | automática (vitest) | Acción: elemento obsoleto, sin mapeo, fuera de ventana, deshabilitado, foco en fondo. Esperado: `stale_target`, `no_mapping`, `off_target`, `element_disabled`… con pista. | verde-automática · `ejecutor-1221.test.ts` | CI (cualquier neurona) |
| FF-WS-46..48 | `observed-via` (AX, eventos, otros) | automática (vitest) | Acción: cada vía (dom-click, dom-type, ink, gesto-remoto). Esperado: `via` informado en cada resultado (`viaFreefall`). | verde-automática · `ejecutor-1221.test.ts` | CI (cualquier neurona) |
| FF-EJE-01 | Modos de entrada | automática (vitest) | Acción: las 4 vías por modo. Esperado: ensayo y guía nunca llegan al DOM; fondo y conducir sí. | verde-automática · `ejecutor-1221.test.ts` | CI (cualquier neurona) |
| FF-EJE-03 | Resultado `via` | automática (vitest) | Acción: 10 órdenes variadas. Esperado: todas con `via`. | verde-automática · `ejecutor-1221.test.ts` | CI (cualquier neurona) |
| FF-EJE-11 | Órdenes por elemento | automática (vitest) | Acción: órdenes `#N` dentro del OS y a otra neurona. Esperado: OS por la tabla; otra neurona sin tabla → código claro. | verde-automática · `ejecutor-1221.test.ts` | CI (cualquier neurona) |
| FF-EJE-12 | `open` | automática (vitest) + navegador real (app Tauri / Chromium) | A: `open` dentro del OS. N: abrir app y carpeta reales en la app Tauri de la Mac. | pendiente-aparato · AP-09 (parcial en `ejecutor-1221.test.ts`) | Mac «MaggaBook» |
| FF-EJE-13 | `copyRegion` | automática (vitest) | Acción: `copy` de una región < 8 px y de una normal. Esperado: la pequeña → `bad_command` (`MIN_COPIA_PX`); la normal al portapapeles del dock. | verde-automática · `ejecutor-1221.test.ts` | CI (cualquier neurona) |
| FF-EJE-16..17 | Teclas/distribución y plan de eventos | automática (vitest) | Acción: teclas con distribución y plan puro. Esperado: `teclaDom`, `planificarEventos` iguales a Freefall. | verde-automática · `ejecutor-1221.test.ts` | CI (cualquier neurona) |
| FF-EJE-24 | Nunca actuar sobre ventanas propias | automática (vitest) | Acción: clic y teclado sobre orbe, compañero, caja y Mausbot. Esperado: `off_target_element` antes de preguntar nada. | verde-automática · `ejecutor-1221.test.ts` | CI (cualquier neurona) |
| FF-EJE-29 | Deduplicar órdenes por id | automática (vitest) | Acción: la misma orden con el mismo id dos veces. Esperado: la segunda no se ejecuta (`OrdenesVistas`). | verde-automática · `ejecutor-1221.test.ts` | CI (cualquier neurona) |
| FF-EJE-32 | Insertar respuesta | automática (vitest) | Acción: insertar respuesta con foco en contraseña y en campo de texto. Esperado: rechazo y escritura respectivamente. | verde-automática · `ejecutor-1221.test.ts` | CI (cualquier neurona) |
| FF-CAPN-08 | Mapeo de coordenadas multi-pantalla | automática (vitest) + aparato real | A: mapeo multi-pantalla con escala retina/DPI (`GeometriaPantalla`). D: en la Mac con un segundo monitor, `click` en norm1000 cae en el punto correcto de cada pantalla (necesita la puerta nativa FFS1221-09). | pendiente-aparato · AP-09 (parcial en `ejecutor-1221.test.ts`) | Mac «MaggaBook» |
| FF-CAPN-11 | Tabla de elementos por cuadro | automática (vitest) | Acción: observación de un turno. Esperado: la tabla de elementos va pegada al cuadro (`ObservacionSesion`). | verde-automática · `ejecutor-1221.test.ts` | CI (cualquier neurona) |
| FF-NUC-09 | Plan de entrada y teclas mantenidas | automática (vitest) | Acción: `hold`, `release`, `soltarTodo`. Esperado: `EstadoSostenido` y `soltarTodo` sueltan todo; en neurona propia se manda `soltar` al puerto nativo (BAJA-2). | verde-automática · `revision-1221.test.ts` | CI (cualquier neurona) |

### FFS1221-07 · Anclaje visual

| Id(s) | Función | Tipo de prueba | Pasos (previo · acción · esperado · medida) | Estado | Neurona / aparato |
|---|---|---|---|---|---|
| FF-GRA-22 | `point "instrucción"` (pointer lane) | automática (vitest) + aparato real | Pre: anclaje local (Bonsai VLM u OmniParser en la neurona o en una cercana de la malla). Acción: `point "el botón Publicar"` con DOM y sin DOM. Esperado: con DOM se usa la tabla antes que la visión; sin DOM, punto dentro del rect real. Medida: < 1,5 s en la Mac. | pendiente-implementación · FFS1221-07 (Claude) | Mac «MaggaBook» |
| FF-PRV-16 | Gemini Computer Use (grounder) | automática (vitest) | Acción: anclaje con política «local» y con «externo» aceptado. Esperado: Gemini Computer Use solo como último eslabón y solo con consentimiento. | pendiente-implementación · FFS1221-07 (Claude) | CI (cualquier neurona) |
| FF-CAP-17..21 | Pointer lane, Dexter, seguridad, gestos, protocolo 106 | automática (vitest) + malla P2P entre neuronas | A: tope de 20 s y 2 pulsaciones por instrucción; un anclaje remoto en claro se rechaza. M: anclaje en una neurona cercana por la malla cifrada. | pendiente-implementación · FFS1221-07 (Claude) | dos neuronas de la cuenta |
| FF-CFG-21 | Ajustes del pointer lane | automática (vitest) | Acción: cambiar tope y modelo del anclaje en ajustes. Esperado: la sesión los usa. | pendiente-implementación · FFS1221-07 (Claude) | CI (cualquier neurona) |

### FFS1221-08 · Captura propia

| Id(s) | Función | Tipo de prueba | Pasos (previo · acción · esperado · medida) | Estado | Neurona / aparato |
|---|---|---|---|---|---|
| FF-CLI-10 | Elegir pantalla y motor de captura | aparato real | Pre: puerta nativa. Acción: elegir pantalla 0 (bajo el puntero) y otra; motor xcap / ScreenCaptureKit / Windows.Graphics.Capture / MediaProjection. Esperado: cuadro de la pantalla elegida. | pendiente-implementación · FFS1221-08 (Claude, nativo) | Mac «MaggaBook», Maggabox (Linux X11), Maggaboard (Android 16) |
| FF-CAP-01..03 | Motores de captura (SCK, mss) y elección | aparato real | Acción: capturar con cada motor del sistema. Esperado: cuadro válido y elección automática documentada. | pendiente-implementación · FFS1221-08 (Claude, nativo) | Mac «MaggaBook», Maggabox (Linux X11), Maggaboard (Android 16) |
| FF-CAP-04 | `Capturer` continuo con aviso de pérdida | automática (vitest) + aparato real | Acción: captura continua y cortarla (quitar permiso). Esperado: aviso de pérdida en < 1 s y la sesión se pausa. | pendiente-implementación · FFS1221-08 | Mac «MaggaBook» |
| FF-CAP-05..06 | Puerta de cambio, tamaño y JPEG | automática (vitest) | Acción: dos cuadros idénticos y uno distinto. Esperado: el idéntico no se reenvía; el nuevo llega en < 250 ms; lado 1280, JPEG 70. | pendiente-implementación · FFS1221-08 | CI (cualquier neurona) |
| FF-CAP-07..09 | Anillo de cuadros y pantallas Mac/Windows | automática (vitest) + aparato real | Acción: anillo de 8 cuadros; Mac con 2 pantallas. Esperado: el 9.º expulsa al 1.º; cada pantalla con su geometría. | pendiente-implementación · FFS1221-08 | Mac «MaggaBook» |
| FF-CAP-22..23 | Cuadros obsoletos y retenidos | automática (vitest) | Acción: orden sobre un cuadro de > 1,5 s con cambios; sin cuadros nuevos. Esperado: `stale_target`; pausa por cuadros retenidos. | pendiente-implementación · FFS1221-08 | CI (cualquier neurona) |
| FF-CAP-27..29 | Excluir apps y `FrameGuard` (modo privado) | automática (vitest) + aparato real | Acción: excluir una app y compartir solo una app. Esperado: con FrameGuard ningún píxel fuera de la app sale del aparato. | pendiente-implementación · FFS1221-08 (web: FPR1221F) | Mac «MaggaBook» |
| FF-CAP-30 | Campos de contraseña tapados | aparato real | Acción: captura con un campo de contraseña visible. Esperado: el campo sale negro antes de codificar. | pendiente-implementación · FFS1221-08 | Mac «MaggaBook», Maggabox (Linux X11), Maggaboard (Android 16) |
| FF-CFG-04..10 | Parámetros de captura (lado, fps, calidad, cambio, latido, anillo, pantalla) | automática (vitest) | Acción: cambiar lado, fps, calidad, umbral de cambio, latido, anillo y pantalla. Esperado: la captura los usa. | pendiente-implementación · FFS1221-08 | CI (cualquier neurona) |
| FF-CFG-47 | Modo privado (una app) | automática (vitest) + navegador real (app Tauri / Chromium) | Acción: compartir solo una sección de StarSeed (web) o una app (nativo). Esperado: la tabla y el cuadro solo contienen esa parte. | pendiente-implementación · FPR1221F (web) · FFS1221-08 (nativo) | Mac «MaggaBook» |
| FF-EJE-21 | Orden obsoleta (1500 ms) | automática (vitest) | Acción: orden de hace 1 600 ms. Esperado: descartada (Freefall 1 500 ms). | pendiente-implementación · FFS1221-08 | CI (cualquier neurona) |
| FF-CAPN-01..02 | Alcance pantalla/app y recorte privado | aparato real | Acción: alcance pantalla/app y recorte privado por sistema. Esperado: igual que Freefall en cada cliente. | pendiente-implementación · FFS1221-08 (web: FPR1221F) | Mac «MaggaBook», Maggabox (Linux X11) |
| FF-CAPN-03..04 | Parámetros y detección de cambio | automática (vitest) | Acción: parámetros y detección de cambio de `control_captura.rs` fuera de la sesión remota. Esperado: mismos valores que Freefall. | pendiente-implementación · FFS1221-08 | CI (cualquier neurona) |
| FF-CAPN-05..07 | Stream silencioso, cuadros grises, formato binario | automática (vitest) | Acción: stream silencioso, cuadros grises, formato binario. Esperado: contrato de cuadro de FFS1221-21. | pendiente-implementación · FFS1221-08 | CI (cualquier neurona) |
| FF-CAPN-09..10 | Ocultar el compañero y último cuadro real | aparato real | Acción: capturar con el compañero visible. Esperado: el compañero no aparece en el cuadro; «último cuadro real» excluye cuadros sintéticos. | pendiente-implementación · FFS1221-08 | Mac «MaggaBook» |
| FF-NUC-08 | Formato de medios | automática (vitest) | Acción: serializar y leer un cuadro. Esperado: formato de medios del contrato. | pendiente-implementación · FFS1221-08 | CI (cualquier neurona) |

### FFS1221-09 · Puerta nativa macOS / Linux

| Id(s) | Función | Tipo de prueba | Pasos (previo · acción · esperado · medida) | Estado | Neurona / aparato |
|---|---|---|---|---|---|
| FF-SEG-33 | Volver a la app objetivo antes de teclear | aparato real | Pre: puerta propia. Acción: tras una confirmación, otra app pasa delante; luego `type`. Esperado: reactivar la app objetivo antes de teclear o `target_changed`. | pendiente-implementación · FFS1221-09 (nativo) | Mac «MaggaBook», Maggabox (Linux X11) |
| FF-CAP-13 | Motores de entrada (dry-run, Quartz, Windows) | aparato real | Acción: conducir en la propia neurona con el interruptor propio encendido/apagado. Esperado: apagado → se niega; encendido → pulsa las 11 teclas del vocabulario en Mac. | pendiente-implementación · FFS1221-09 (nativo) | Mac «MaggaBook», Maggabox (Linux X11) |
| FF-CAP-14 | AX bajo un punto en la CLI | aparato real | Acción: leer la cadena AX/AT-SPI bajo un punto. Esperado: rol, nombre y si es seguro. | pendiente-implementación · FFS1221-09 (nativo) | Mac «MaggaBook», Maggabox (Linux X11) |
| FF-EJE-04 | Fondo: AX primero, eventos al pid después | aparato real | Acción: fondo en una app nativa (Notas en Mac, gedit en Linux). Esperado: AX/AT-SPI primero, eventos al pid después; el puntero no se mueve. | pendiente-implementación · FFS1221-09 (nativo) | Mac «MaggaBook», Maggabox (Linux X11) |
| FF-EJE-05 | Conducir: eventos HID con pila de clics | aparato real | Acción: conducir con doble y triple clic. Esperado: eventos HID con pila de clics; la persona ve el puntero moverse. | pendiente-implementación · FFS1221-09 (nativo) | Mac «MaggaBook», Maggabox (Linux X11) |
| FF-EJE-26..28 | AX, tabla de elementos, contexto | aparato real | Acción: tabla de elementos nativa con un diálogo abierto. Esperado: capas del diálogo primero y contexto. | pendiente-implementación · FFS1221-09 (nativo) | Mac «MaggaBook», Maggabox (Linux X11) |
| FF-NUC-11 | Costuras de SO y falsos | automática (vitest) | Acción: costuras de SO falsas en `cargo test`. Esperado: lógica probada sin sistema real. | pendiente-implementación · FFS1221-09 (nativo) | CI (cualquier neurona) |
| FF-LNX-01..02 | Uso y ancho de captura en Linux | aparato real | Acción: cliente Linux con distintos anchos de captura. Esperado: uso y ancho como Freefall. | pendiente-implementación · FFS1221-09 (nativo) | Maggabox (Linux X11) |
| FF-LNX-03 | Captura X11 | aparato real | Acción: captura X11 propia fuera de la sesión remota. Esperado: cuadros en la Maggabox. | pendiente-implementación · FFS1221-09 (nativo) | Maggabox (Linux X11) |
| FF-LNX-04..07 | Privado X11, Wayland, AT-SPI, fondo | aparato real | Acción: privado en X11; Wayland; AT-SPI; fondo. Esperado: Wayland responde «sin soporte» con motivo hasta tener portal; AT-SPI lee elementos. | pendiente-implementación · FFS1221-09 (nativo) | Maggabox (Linux X11) |
| FF-LNX-08 | Conducir en Linux (XTest) | aparato real | Acción: conducir por XTest en la Maggabox. Esperado: clic y texto en gedit; contraseña nunca. | pendiente-implementación · FFS1221-09 (nativo) | Maggabox (Linux X11) |
| FF-LNX-10..13 | Tiempos del portal, `--private`, consentimiento, otra instancia | aparato real | Acción: tiempos del portal, `--private`, consentimiento y segunda instancia. Esperado: reglas del cliente Linux. | pendiente-implementación · FFS1221-09 (nativo) | Maggabox (Linux X11) |
| FF-LNX-14 | Mapa de teclas | automática (vitest) | Acción: tabla de teclas común contra keysyms. Esperado: todas mapeadas. | pendiente-implementación · FFS1221-09 (nativo) | CI (cualquier neurona) |

### FFS1221-11 · Windows

| Id(s) | Función | Tipo de prueba | Pasos (previo · acción · esperado · medida) | Estado | Neurona / aparato |
|---|---|---|---|---|---|
| FF-WIN-01..12 | Cliente Windows: uso, salidas, privado, captura, UIA, fondo, drive, hooks, DPI, plataforma, arranque, app de prueba | aparato real | Pre: cliente Windows (SendInput etiquetado, UIA, Graphics.Capture, hooks de solo escucha, DPI, indicador). Acción: app de prueba (Nombre, Contraseña, botón) e2e. Esperado: escribe el nombre, nunca la contraseña; tocar el ratón pausa; Esc Esc para; el indicador se ve; NVDA anuncia. | pendiente-implementación · FFS1221-11 (nativo; falta aparato Windows) | Windows (falta aparato) |

### FFS1221-12 · Nodos y servidores

| Id(s) | Función | Tipo de prueba | Pasos (previo · acción · esperado · medida) | Estado | Neurona / aparato |
|---|---|---|---|---|---|
| FF-NUC-13..14 | Servicios alojados y modos headless | automática (vitest) + malla P2P entre neuronas | Acción: control directo sin interfaz en un nodo y un servidor de la cuenta. Esperado: modo headless con permisos por función; nodo público solo en contenedor aislado (`nodoPublicoSoloContenedorAislado`). | pendiente-implementación · FFS1221-12 (Claude); lista de destinos: FDE1221B | Maggabox (Linux X11), dos neuronas de la cuenta |

### FFS1221-13 · Orbe y compañero

| Id(s) | Función | Tipo de prueba | Pasos (previo · acción · esperado · medida) | Estado | Neurona / aparato |
|---|---|---|---|---|---|
| FF-GRA-23 | `point X Y` / `point #N` | automática (vitest) + navegador real (app Tauri / Chromium) | A: `point X Y` / `point #N` mueve el compañero al rect (`objetivoDeLinea`). N: en la app, el compañero llega al botón real antes de actuar. Medida: llegada < 400 ms con velocidad normal. | pendiente-aparato · AP-09 (parcial en `companero-control-1221.test.tsx`) | Mac «MaggaBook» |
| FF-WS-28 | `computer.label.updated` | automática (vitest) | Acción: cada línea del plan. Esperado: la etiqueta del compañero cambia (estado `EstadoCompanero` y `PALABRA_ESTADO`). | verde-automática · `companero-control-1221.test.tsx` | CI (cualquier neurona) |
| FF-APP-04..05 | Icono con punto de actividad e indicador «qué se envía» | automática (vitest) + navegador real (app Tauri / Chromium) | A: anillo con el color de la neurona mientras actúa. N: en la Mac, el orbe se marca durante una sesión y muestra «qué se envía» (frase completa con FPR1221D). | pendiente-aparato · AP-05 (parcial en `orbe-control-1221.test.tsx`) | Mac «MaggaBook» |
| FF-APP-06..07 | Clic y clic derecho en el icono | automática (vitest) + aparato real | A: pulsar = control directo; mantener = menú (configurables). D: gestos con ratón, dedo y lápiz (AP-05). | pendiente-aparato · AP-05 (parcial en `orbe-control-1221.test.tsx`) | Mac «MaggaBook», Maggaboard (Android 16) |
| FF-APP-10..11 | Command box flotante y altura máxima | automática (vitest) + navegador real (app Tauri / Chromium) | A: la caja se abre junto al orbe. N: con un plan de 30 líneas la caja tiene scroll y no sale de la pantalla. | pendiente-aparato · AP-05 (parcial en `companero-control-1221.test.tsx`) | Mac «MaggaBook», Maggaboard (Android 16) |
| FF-APP-16 | Tema visual | navegador real (app Tauri / Chromium) | Acción: abrir la caja y el compañero en tema claro y oscuro. Esperado: estilo Trinity Liquid Crystal de `DESIGN.md`, contraste AA. | pendiente-aparato · AP-05 (parcial en `companero-control-1221.test.tsx`) | Mac «MaggaBook» |
| FF-APP-17..19 | Cabecera con estado, aviso de cerebro, línea «qué se envía» | automática (vitest) | Acción: estados iniciada/corriendo/esperando/hecho. Esperado: cabecera con el estado y aviso si no hay modelo. | verde-automática · `companero-control-1221.test.tsx` | CI (cualquier neurona) |
| FF-APP-21..22 | Campo de petición y pista del atajo / instantáneos | automática (vitest) + navegador real (app Tauri / Chromium) | A: campo de petición con ejemplos instantáneos. N: escribir «baja» y Enter en la app ejecuta el reflejo. | pendiente-aparato · AP-14 (parcial en `companero-control-1221.test.tsx`) | Mac «MaggaBook» |
| FF-APP-26 | Selector de modo | automática (vitest) | Acción: tras el primer ensayo elegir modo. Esperado: segmentos Ensayo/Guía/Segundo plano/Conducir; Conducir pide haberlo permitido. | verde-automática · `orbe-control-1221.test.tsx` | CI (cualquier neurona) |
| FF-APP-27..29 | Tarjeta de respuesta, tarea en curso, recientes | automática (vitest) + navegador real (app Tauri / Chromium) | A: tarjeta con `dicho`, plan con veredictos. N: copiar e insertar desde la tarjeta. Tarea en curso y recientes: ver FTA1221E. | pendiente-aparato · AP-09 (parcial en `companero-control-1221.test.tsx`) | Mac «MaggaBook» |
| FF-APP-30 | Pie (Historial, Ajustes, Salir) | automática (vitest) | Acción: pie de la caja. Esperado: Ajustes y Parar; «Historial» llega con FRE1221F. | verde-automática · `companero-control-1221.test.tsx` | CI (cualquier neurona) |
| FF-APP-86 | Componentes reutilizables | automática (vitest) | Acción: revisar que la caja usa componentes de `src/components/ui/`. Esperado: sin componentes duplicados. | verde-automática · `companero-control-1221.test.tsx` | CI (cualquier neurona) |
| FF-APP-97 | Accesibilidad de la interfaz | aparato real | Acción: recorrer la caja y una sesión con VoiceOver (Mac), TalkBack (tableta) y NVDA (Windows). Esperado: todo con nombre; anuncios máx. 1 por segundo. | pendiente-aparato · AP-06 (parcial en `companero-control-1221.test.tsx`) | Mac «MaggaBook», Maggaboard (Android 16), Windows (falta aparato) |
| FF-COM-01 | Estados del compañero | automática (vitest) | Acción: escucha, piensa, actúa, espera, hecho, parado. Esperado: estado del compañero y palabra visible. | verde-automática · `companero-control-1221.test.tsx` | CI (cualquier neurona) |
| FF-COM-02..03 | Forma «Drop» y seguir al cursor | automática (vitest) + navegador real (app Tauri / Chromium) | A: forma del compañero. N: en reposo sigue al cursor (opción de FAJ1221B/C). | pendiente-aparato · AP-05 (parcial en `companero-control-1221.test.tsx`) | Mac «MaggaBook» |
| FF-COM-04..07 | Vuelo, vista previa, señalar | automática (vitest) + navegador real (app Tauri / Chromium) | A: vuela al rect real antes de actuar. N: en la Mac, en conducir, se ve llegar antes del clic. Medida: el clic sale después de la llegada (marca de tiempo). | pendiente-aparato · AP-09 (parcial en `companero-control-1221.test.tsx`) | Mac «MaggaBook» |
| FF-COM-08..09 | Trazo y onda de clic | navegador real (app Tauri / Chromium) | Acción: clic con el compañero. Esperado: trazo y onda de clic visibles; con «reducir movimiento» no hay animación. | pendiente-aparato · AP-05 (parcial en `companero-control-1221.test.tsx`) | Mac «MaggaBook» |
| FF-COM-10 | Burbuja de diálogo | automática (vitest) | Acción: `say "voy a pulsar Enviar"`. Esperado: burbuja con el texto. | verde-automática · `companero-control-1221.test.tsx` | CI (cualquier neurona) |
| FF-COM-11 | Pastilla de etiqueta | automática (vitest) | Acción: línea con objetivo. Esperado: pastilla de etiqueta junto al objetivo. | verde-automática · `companero-control-1221.test.tsx` | CI (cualquier neurona) |
| FF-COM-13..14 | Brillo y anuncios VoiceOver | aparato real | Acción: sesión con VoiceOver activo. Esperado: brillo mientras piensa y anuncio de cada acción (≤ 1/s). | pendiente-aparato · AP-06 (parcial en `companero-control-1221.test.tsx`) | Mac «MaggaBook» |
| FF-COM-15..17 | Panel por pantalla, invisible a la captura, descartar eventos inyectados | aparato real | Acción: overlay nativo por pantalla, invisible a la captura, eventos inyectados descartados. Esperado: como Freefall. | pendiente-implementación · FFS1221-09 / FFS1221-11 (nativo) | Mac «MaggaBook», Windows (falta aparato) |
| FF-COM-33..34 | Varias pantallas y accesibilidad visual | automática (vitest) + aparato real | A: «reducir movimiento». D: compañero en la pantalla correcta con dos monitores (necesita puerta nativa para fuera de la ventana). | pendiente-aparato · AP-05 (parcial en `companero-control-1221.test.tsx`) | Mac «MaggaBook» |

### FFS1221-14 · Tinta

| Id(s) | Función | Tipo de prueba | Pasos (previo · acción · esperado · medida) | Estado | Neurona / aparato |
|---|---|---|---|---|---|
| FF-GRA-28 | `ink <forma>` | automática (vitest) + navegador real (app Tauri / Chromium) | A: `circle`, `arrow`, `box` en modo guía dibujan en la `CapaTinta` (ya no `ink_unavailable`). N: en la app, «señala el botón Publicar» dibuja un círculo sobre él. | pendiente-implementación · FTI1221A · FTI1221D | Mac «MaggaBook» |
| FF-GRA-36..41 | Formas de dibujo, alias, `#N`, opciones, filtros de texto, presupuesto | automática (vitest) | Acción: todas las formas, alias, `#N`, opciones, filtros de texto y presupuesto. Esperado: geometría y rechazos de Freefall (`draw_limit` al pasar `MAX_TRAZOS_POR_TURNO`). | pendiente-implementación · FTI1221A · FTI1221B | CI (cualquier neurona) |
| FF-SEG-44 | Modo guía | automática (vitest) + navegador real (app Tauri / Chromium) | A: guía solo señala, dibuja y explica. N: en guía, «pulsa Enviar» se rechaza con el texto de Freefall y se dibuja la indicación. | pendiente-implementación · FTI1221D | Mac «MaggaBook» |
| FF-WS-25 | `draw.event` | automática (vitest) | Acción: dibujar y borrar. Esperado: eventos de dibujo a la sesión (`via: ink`). | pendiente-implementación · FTI1221D | CI (cualquier neurona) |
| FF-WS-32 | `ink.draw` | automática (vitest) | Acción: orden de dibujo desde el planificador. Esperado: aplicada a la capa. | pendiente-implementación · FTI1221A | CI (cualquier neurona) |
| FF-WS-45 | Límites y pausa de dibujo, campo seguro | automática (vitest) | Acción: dibujar sobre una contraseña y pasar el límite. Esperado: `secure_field` y `draw_limit`. | pendiente-implementación · FTI1221B | CI (cualquier neurona) |
| FF-COM-18..29 | Capa de tinta, verbos, opciones, límites, paleta, filtros, geometría, anclaje a ventanas, interacción, eventos, contraseñas, render | automática (vitest) + navegador real (app Tauri / Chromium) | A: capa SVG, paleta, geometría, anclaje a elementos con scroll, Esc borra, nunca sobre contraseñas. N: hacer scroll con un círculo anclado: el círculo sigue al botón. Medida: desfase < 4 px. | pendiente-implementación · FTI1221A · FTI1221B · FTI1221C | Mac «MaggaBook», Maggaboard (Android 16) |
| FF-COM-30 | Ver sus propios dibujos | automática (vitest) | Acción: `verDibujos` true/false. Esperado: el contexto del turno incluye o no el resumen de tinta. | pendiente-implementación · FTI1221E | CI (cualquier neurona) |
| FF-EJE-02 | Rechazo en Guía | automática (vitest) | Acción: verbo que actúa en guía. Esperado: rechazo «Guide never acts; point, circle or say instead». | pendiente-implementación · FTI1221D | CI (cualquier neurona) |
| FF-SIS-37..38 | overlay-demo y draw-shots | automática (vitest) | Acción: renderizar la capa con trazos de prueba. Esperado: instantánea estable para pruebas (equivalente a draw-shots). | pendiente-implementación · FTI1221C | CI (cualquier neurona) |

### FFS1221-15 · Parada, pausa y confirmaciones

| Id(s) | Función | Tipo de prueba | Pasos (previo · acción · esperado · medida) | Estado | Neurona / aparato |
|---|---|---|---|---|---|
| FF-SEG-25 | Confirmación en terminal con 60 s | automática (vitest) | Acción: confirmación pendiente sin respuesta 60 s (`CADUCIDAD_CONFIRMACION_MS`). Esperado: la línea no corre y la pendiente caduca (MEDIA-3). | verde-automática · `revision-1221.test.ts` | CI (cualquier neurona) |
| FF-SEG-30 | Kill switch: Esc dos veces en 1 s | automática (vitest) + aparato real | A: dos Esc reales en < 1 s → parada; uno sintético no cuenta. D: Esc×2 durante una ejecución real (AP-01). Medida: parada < 100 ms y ninguna línea más. | pendiente-aparato · AP-01 (parcial en `entrada-real-1221.test.tsx`) | Mac «MaggaBook», Maggabox (Linux X11), Maggaboard (Android 16) |
| FF-SEG-31 | Monitor de entrada del usuario | automática (vitest) + aparato real | A: tecla o ratón real pausa. D: mover el ratón real durante conducir pausa; temblor no (AP-02). | pendiente-aparato · AP-02 (parcial en `entrada-real-1221.test.tsx`) | Mac «MaggaBook», Maggaboard (Android 16) |
| FF-SEG-32 | Interrupción por protocolo (nack user-input, 1,5 s) | automática (vitest) | Acción: entrada en t=0 y nada más. Esperado: se reanuda sola en t=1,5 s. | pendiente-implementación · FPA1221B | CI (cualquier neurona) |
| FF-WS-15 | `computer.input.nack` | automática (vitest) | Acción: pausa por entrada de la persona. Esperado: `final: paused` con motivo y reanudación automática. | pendiente-implementación · FPA1221B | CI (cualquier neurona) |
| FF-WS-17 | `confirm.reply` | automática (vitest) + aparato real | A: Aceptar/No y atajos en la pastilla; «sí»/«no» por voz. D: contestar por voz en la Mac. | pendiente-implementación · FPA1221D · FVO1221F | Mac «MaggaBook» |
| FF-WS-31 | `confirm.request` | automática (vitest) | Acción: línea que confirma. Esperado: `needs_confirmation` con línea, motivo y objetivo; la pastilla aparece. | verde-automática · `companero-control-1221.test.tsx` | CI (cualquier neurona) |
| FF-APP-47..51 | Confirmar antes de enviar/borrar/pagar, cuenta atrás, permitir conducir, parar, tolerancia | automática (vitest) + aparato real | A: confirmaciones por destino, cuenta atrás 1–10 s, permitir conducir, parar, tolerancia. D: la pastilla nunca se aprueba sola (AP-03); tolerancia real (AP-02). | pendiente-aparato · AP-03 (parcial en `control-directo-section-1221.test.tsx`) | Mac «MaggaBook» |
| FF-APP-54..59 | Atajos: hablar, abrir, parar todo, parada extra, confirmar/cancelar, reglas | automática (vitest) | Acción: atajos hablar/abrir/parar/parada extra/confirmar/cancelar y su tabla de conflictos. Esperado: funcionan dentro del OS; conflictos avisados. | pendiente-implementación · FAJ1221A · FAJ1221C · FPA1221C · FPA1221D | CI (cualquier neurona) |
| FF-COM-12 | Pastilla de confirmación | automática (vitest) + aparato real | A: pastilla con Aceptar/No y cuenta atrás. D: AP-03 (sin respuesta → no se hace; Enter pulsado antes no aprueba). | pendiente-aparato · AP-03 (parcial en `companero-control-1221.test.tsx`) | Mac «MaggaBook», Maggaboard (Android 16) |
| FF-EJE-07 | Etiqueta de eventos propios | automática (vitest) | Acción: eventos que genera el ejecutor DOM. Esperado: `isTrusted:false` → nunca cuentan como la persona (no pausan ni cuentan como Esc). | verde-automática · `entrada-real-1221.test.tsx` | CI (cualquier neurona) |
| FF-EJE-14 | `releaseAll` | automática (vitest) | Acción: `hold shift` y parar. Esperado: `soltarTodo` suelta todo (también hacia el puerto nativo, BAJA-2). | verde-automática · `revision-1221.test.ts` | CI (cualquier neurona) |
| FF-EJE-18 | Esc dos veces = parar todo | automática (vitest) + aparato real | A: Esc×2 → `detener`. D: AP-01 en la Mac (app), la Maggabox (Chromium) y la tableta (teclado físico). | pendiente-aparato · AP-01 (parcial en `entrada-real-1221.test.tsx`) | Mac «MaggaBook», Maggabox (Linux X11), Maggaboard (Android 16) |
| FF-EJE-19..20 | Toma de control y tolerancia del puntero | automática (vitest) + aparato real | A: tolerancia Sensible/Estándar/Asistida y gracia de 300 ms. D: AP-02. | pendiente-implementación · FPA1221A · AP-02 | Mac «MaggaBook», Maggaboard (Android 16) |
| FF-EJE-22..23 | Tap solo escucha y gracia de inyección | automática (vitest) | Acción: escucha en fase de captura sin `preventDefault`; gracia tras acción propia. Esperado: la persona nunca pierde una tecla; la gracia evita pausas falsas. | pendiente-implementación · FPA1221A | CI (cualquier neurona) |
| FF-EJE-30 | Cuenta atrás de confirmación | automática (vitest) | Acción: cuenta atrás 11 s en ajustes. Esperado: se recorta a 10 (StarSeed; Freefall 3 s, decisión del dueño D4). | verde-automática · `perfil-1221.test.ts` | CI (cualquier neurona) |
| FF-HAB-01..05 | Atajos: hablar, abrir, parar, registro, conflictos | automática (vitest) + aparato real | A: atajos dentro del OS (FPA1221C). D: atajos globales nativos con registro y conflictos (FFS1221-09/11). | pendiente-implementación · FPA1221C (web) · FFS1221-09/11 (nativo) | Mac «MaggaBook», Maggabox (Linux X11), Windows (falta aparato) |
| FF-NUC-04 | Seguridad del núcleo (Esc Esc, takeover, etiqueta) | aparato real | Acción: Esc Esc, toma de control y etiqueta en la puerta nativa. Esperado: reutiliza la pausa local y el atajo ⌃⌥⌘. de `control_neuronas.rs`. | pendiente-implementación · FFS1221-09 (nativo) | Mac «MaggaBook», Maggabox (Linux X11) |
| FF-LNX-09 | Esc dos veces en Linux | aparato real | Acción: Esc Esc en la Maggabox fuera de la ventana de StarSeed. Esperado: para (XInput2/GlobalShortcuts). | pendiente-implementación · FFS1221-09 (nativo) | Maggabox (Linux X11) |

### FFS1221-16 · Voz

| Id(s) | Función | Tipo de prueba | Pasos (previo · acción · esperado · medida) | Estado | Neurona / aparato |
|---|---|---|---|---|---|
| FF-CLI-08 | `run --voice-file`: transcribir un WAV y ejecutarlo | automática (vitest) + aparato real | A: petición por audio falso → transcripción → reflejo/planificador. D: «baja un poco» dicho en el orbe de la Mac con Parakeet local. Medida: fin de habla → acción < 600 ms. | pendiente-implementación · FVO1221D | Mac «MaggaBook» |
| FF-CLI-29 | `speech-model install`: modelos de voz locales | automática (vitest) + navegador real (app Tauri / Chromium) | A: falta un oído local → enlace a la ficha de la Librería. N: instalar el modelo desde la Librería y que el panel lo vea. | pendiente-implementación · FVO1221C · FVO1221H | Mac «MaggaBook» |
| FF-GRA-17 | `say "texto"` | automática (vitest) + aparato real | A: `say` llama a la voz con el texto. D: oír la respuesta con Kokoro local en la Mac. | pendiente-implementación · FVO1221G | Mac «MaggaBook» |
| FF-VOZ-01..02 | `make_stt` y transcripción OpenAI | automática (vitest) | Acción: `motorOidoControl` con disponibles variados. Esperado: motor y motivo; OpenAI solo si `soloLocal` es false y hay consentimiento. | pendiente-implementación · FVO1221C | CI (cualquier neurona) |
| FF-VOZ-03 | Transcripción Gemini | automática (vitest) | Acción: Gemini como oído. Esperado: solo externo opcional con consentimiento; nunca con `soloLocal`. | pendiente-implementación · FVO1221C | CI (cualquier neurona) |
| FF-VOZ-04 | Whisper local solo loopback | automática (vitest) | Acción: whisper-server en 127.0.0.1 y en una IP de la red. Esperado: solo loopback. | pendiente-implementación · FVO1221C | CI (cualquier neurona) |
| FF-VOZ-05..06 | DeepSeek ASR; Off/Fake/sin clave | automática (vitest) | Acción: oído apagado, falso y sin clave. Esperado: mensaje claro; el falso solo en pruebas. | pendiente-implementación · FVO1221C | CI (cualquier neurona) |
| FF-VOZ-07..12 | Idiomas, voz local, modelos locales, carpeta, runtime, siempre hay forma de oír | automática (vitest) + aparato real | A: orden de respaldo por idioma y «la voz no sale de la neurona». D: con Wi-Fi apagado en la tableta, la petición hablada sigue funcionando con el oído local. | pendiente-implementación · FVO1221C · FVO1221D | Maggaboard (Android 16) |
| FF-VOZ-13 | Silencio por debajo de −55 dBFS | automática (vitest) | Acción: audio por debajo de −55 dBFS. Esperado: ignorado antes de decidir. | pendiente-implementación · FVO1221B | CI (cualquier neurona) |
| FF-VOZ-14 | Limpiar transcripción | automática (vitest) | Acción: transcripciones con marcas de ruido. Esperado: limpias antes del reflejo. | pendiente-implementación · FVO1221A | CI (cualquier neurona) |
| FF-VOZ-15..16 | Palabras de parada y VAD por energía | automática (vitest) + aparato real | A: «para», «stop», «detente» paran; «para qué sirve» no. D: decir «para» durante una sesión real en la Mac. Medida: < 100 ms desde la transcripción. | pendiente-implementación · FVO1221A · FVO1221B · FVO1221F | Mac «MaggaBook» |
| FF-VOZ-17..18 | Voz incremental (actuar mientras hablas) y STT temprano | automática (vitest) + aparato real | A: arrancar con ≥ 4 palabras y confianza 0,7; cancelar si el final contradice. D: «abre documentos» empieza antes de acabar de hablar. | pendiente-implementación · FVO1221E | Mac «MaggaBook» |
| FF-VOZ-19..21 | Fuentes de audio, límite de habla, remuestreo | automática (vitest) | Acción: bloques de 30 ms, 120 s de tope, 48→16 kHz. Esperado: como Freefall. | pendiente-implementación · FVO1221B | CI (cualquier neurona) |
| FF-WS-13 | `input.audio.end` | automática (vitest) | Acción: soltar el botón de hablar. Esperado: fin de audio y envío de la petición. | pendiente-implementación · FVO1221D | CI (cualquier neurona) |
| FF-WS-33 | `say` | automática (vitest) | Acción: `say` del planificador. Esperado: texto en la tarjeta y voz si está activo. | pendiente-implementación · FVO1221G | CI (cualquier neurona) |
| FF-CFG-22 | Ajustes de STT | automática (vitest) | Acción: cambiar idioma, solo local y motor en el panel. Esperado: guardado y usado en la siguiente petición. | pendiente-implementación · FAJ1221A · FVO1221H | CI (cualquier neurona) |
| FF-APP-60..70 | Voz: micrófono, formato, voz local, idioma, modelos, hablar respuestas, motor, voz, velocidad, prueba, privacidad | automática (vitest) + aparato real | A: sección Voz del panel. D: «Probar voz» suena en la Mac y la tableta; micrófono elegido es el real. | pendiente-implementación · FVO1221H | Mac «MaggaBook», Maggaboard (Android 16) |
| FF-HAB-06..10 | Micrófono, vigilancia, STT local, modelos, Whisper local | automática (vitest) + aparato real | A: micrófono, vigilancia, STT local. D: pulsar para hablar en la tableta con dedo y en la Mac con atajo. | pendiente-implementación · FVO1221C · FVO1221D | Mac «MaggaBook», Maggaboard (Android 16) |
| FF-HAB-11..12 | TTS e interrumpir la voz | automática (vitest) + aparato real | A: hablar encima corta la voz. D: interrumpir una respuesta hablada en la Mac. | pendiente-implementación · FVO1221F | Mac «MaggaBook» |
| FF-HAB-15 | Respuestas habladas | automática (vitest) | Acción: respuestas habladas con texto con forma de clave. Esperado: no se habla. | pendiente-implementación · FVO1221G | CI (cualquier neurona) |

### FFS1221-17 · Live

| Id(s) | Función | Tipo de prueba | Pasos (previo · acción · esperado · medida) | Estado | Neurona / aparato |
|---|---|---|---|---|---|
| FF-PRV-17 | Gemini Live como proveedor | automática (vitest) + aparato real | Pre: Live del orbe (FFS1221-17). Acción: Gemini Live externo solo con consentimiento. Esperado: «pulsa Publicar» en Live resuelve el elemento y pasa por la compuerta; hablar encima corta; un Live externo nunca sin consentimiento. Medida: respuesta hablada < 800 ms en la Mac con capas locales. | pendiente-implementación · FFS1221-17 (Claude) | Mac «MaggaBook» |
| FF-PRV-37 | Pregunta `check` (Live) | automática (vitest) + aparato real | Pre: Live del orbe (FFS1221-17). Acción: pregunta `check` por voz. Esperado: «pulsa Publicar» en Live resuelve el elemento y pasa por la compuerta; hablar encima corta; un Live externo nunca sin consentimiento. Medida: respuesta hablada < 800 ms en la Mac con capas locales. | pendiente-implementación · FFS1221-17 (Claude) | Mac «MaggaBook» |
| FF-VOZ-22..26 | Live: por defecto, proveedores, respaldo, Gemini Live, dúplex | automática (vitest) + aparato real | Pre: Live del orbe (FFS1221-17). Acción: Live local primero (oído local + Laya/Jev + voz local), respaldo, dúplex. Esperado: «pulsa Publicar» en Live resuelve el elemento y pasa por la compuerta; hablar encima corta; un Live externo nunca sin consentimiento. Medida: respuesta hablada < 800 ms en la Mac con capas locales. | pendiente-implementación · FFS1221-17 (Claude) | Mac «MaggaBook» |
| FF-VOZ-27 | OpenAI Realtime | automática (vitest) + aparato real | Pre: Live del orbe (FFS1221-17). Acción: OpenAI Realtime como eslabón externo opcional. Esperado: «pulsa Publicar» en Live resuelve el elemento y pasa por la compuerta; hablar encima corta; un Live externo nunca sin consentimiento. Medida: respuesta hablada < 800 ms en la Mac con capas locales. | pendiente-implementación · FFS1221-17 (Claude) | Mac «MaggaBook» |
| FF-VOZ-28..29 | Qwen Omni y Live falso | automática (vitest) + aparato real | Pre: Live del orbe (FFS1221-17). Acción: Qwen Omni y Live falso con guion. Esperado: «pulsa Publicar» en Live resuelve el elemento y pasa por la compuerta; hablar encima corta; un Live externo nunca sin consentimiento. Medida: respuesta hablada < 800 ms en la Mac con capas locales. | pendiente-implementación · FFS1221-17 (Claude) | Mac «MaggaBook» |
| FF-VOZ-30 | `LiveAgent` y su prompt | automática (vitest) + aparato real | Pre: Live del orbe (FFS1221-17). Acción: LiveAgent que mira y actúa. Esperado: «pulsa Publicar» en Live resuelve el elemento y pasa por la compuerta; hablar encima corta; un Live externo nunca sin consentimiento. Medida: respuesta hablada < 800 ms en la Mac con capas locales. | pendiente-implementación · FFS1221-17 (Claude) | Mac «MaggaBook» |
| FF-VOZ-31..32 | Herramientas `act` y `find` | automática (vitest) + aparato real | Pre: Live del orbe (FFS1221-17). Acción: herramientas act y find por la compuerta (`find` resuelve `tN` en DOM/AX). Esperado: «pulsa Publicar» en Live resuelve el elemento y pasa por la compuerta; hablar encima corta; un Live externo nunca sin consentimiento. Medida: respuesta hablada < 800 ms en la Mac con capas locales. | pendiente-implementación · FFS1221-17 (Claude) | Mac «MaggaBook» |
| FF-VOZ-33..34 | Herramientas `check`, `say`, `draw`, `task` | automática (vitest) + aparato real | Pre: Live del orbe (FFS1221-17). Acción: check, say, draw y task. Esperado: «pulsa Publicar» en Live resuelve el elemento y pasa por la compuerta; hablar encima corta; un Live externo nunca sin consentimiento. Medida: respuesta hablada < 800 ms en la Mac con capas locales. | pendiente-implementación · FFS1221-17 (Claude) | Mac «MaggaBook» |
| FF-VOZ-35 | Interrupciones (barge-in, «stop») | automática (vitest) + aparato real | Pre: Live del orbe (FFS1221-17). Acción: barge-in y «stop». Esperado: «pulsa Publicar» en Live resuelve el elemento y pasa por la compuerta; hablar encima corta; un Live externo nunca sin consentimiento. Medida: respuesta hablada < 800 ms en la Mac con capas locales. | pendiente-implementación · FFS1221-17 (Claude) | Mac «MaggaBook» |
| FF-WS-20 | `live.start/stop` | automática (vitest) + aparato real | Pre: Live del orbe (FFS1221-17). Acción: encender y apagar Live. Esperado: «pulsa Publicar» en Live resuelve el elemento y pasa por la compuerta; hablar encima corta; un Live externo nunca sin consentimiento. Medida: respuesta hablada < 800 ms en la Mac con capas locales. | pendiente-implementación · FFS1221-17 (Claude) | Mac «MaggaBook» |
| FF-WS-37 | `live.state/transcript/activity` | automática (vitest) + aparato real | Pre: Live del orbe (FFS1221-17). Acción: estado, transcripción y actividad en el orbe. Esperado: «pulsa Publicar» en Live resuelve el elemento y pasa por la compuerta; hablar encima corta; un Live externo nunca sin consentimiento. Medida: respuesta hablada < 800 ms en la Mac con capas locales. | pendiente-implementación · FFS1221-17 (Claude) | Mac «MaggaBook» |
| FF-CFG-23 | Live, grounder, silencio | automática (vitest) + aparato real | Pre: Live del orbe (FFS1221-17). Acción: ajustes de Live, grounder y silencio. Esperado: «pulsa Publicar» en Live resuelve el elemento y pasa por la compuerta; hablar encima corta; un Live externo nunca sin consentimiento. Medida: respuesta hablada < 800 ms en la Mac con capas locales. | pendiente-implementación · FFS1221-17 (Claude) | Mac «MaggaBook» |
| FF-APP-25 | Interruptor Live | automática (vitest) + aparato real | Pre: Live del orbe (FFS1221-17). Acción: interruptor Live en la caja. Esperado: «pulsa Publicar» en Live resuelve el elemento y pasa por la compuerta; hablar encima corta; un Live externo nunca sin consentimiento. Medida: respuesta hablada < 800 ms en la Mac con capas locales. | pendiente-implementación · FFS1221-17 (Claude) | Mac «MaggaBook» |
| FF-HAB-13..14 | Live dúplex y `ax.query` en Live | automática (vitest) + aparato real | Pre: Live del orbe (FFS1221-17). Acción: Live dúplex con tabla de elementos. Esperado: «pulsa Publicar» en Live resuelve el elemento y pasa por la compuerta; hablar encima corta; un Live externo nunca sin consentimiento. Medida: respuesta hablada < 800 ms en la Mac con capas locales. | pendiente-implementación · FFS1221-17 (Claude) | Mac «MaggaBook» |

### FFS1221-18 · Tareas, notas y rutinas

| Id(s) | Función | Tipo de prueba | Pasos (previo · acción · esperado · medida) | Estado | Neurona / aparato |
|---|---|---|---|---|---|
| FF-CLI-31 | `notes`: notas por app | automática (vitest) | Acción: añadir, listar y limpiar notas por app. Esperado: 10×5×200 y limpieza de marcas de instrucción. | pendiente-implementación · FTA1221B | CI (cualquier neurona) |
| FF-GRA-19..20 | `note` y `task add/activate/done` | automática (vitest) | Acción: `note` y `task add/activate/done` desde un planificador falso. Esperado: cambian tareas/notas y el modelo recibe la confirmación. | pendiente-implementación · FTA1221D | CI (cualquier neurona) |
| FF-TAR-01..03 | `TaskStore`, órdenes de tareas, historial de tareas | automática (vitest) | Acción: almacén con 2 tareas, terminar, historial. Esperado: activa/cola/hecha, historial de 6, TTL 30 min. | pendiente-implementación · FTA1221A | CI (cualquier neurona) |
| FF-TAR-04 | Memoria del usuario (2000 caracteres, datos no fiables) | automática (vitest) | Acción: memoria de 3 000 caracteres con una cadena con forma de clave. Esperado: ≤ 2 000 entre marcas de datos no fiables, sin la clave. | pendiente-implementación · FTA1221C | CI (cualquier neurona) |
| FF-TAR-05 | Ids de tarea | automática (vitest) | Acción: dos almacenes nuevos. Esperado: ids sin colisión. | pendiente-implementación · FTA1221A | CI (cualquier neurona) |
| FF-TAR-06..07 | Rutinas: grabar e invocar | automática (vitest) + navegador real (app Tauri / Chromium) | A: rutina de una sesión (máx. 40 pasos) y repetirla en ensayo. N: fijarla en el dock y lanzarla desde allí en la app. | pendiente-implementación · FTA1221F · FTA1221G | Mac «MaggaBook» |
| FF-WS-16 | `task.activate/dismiss/finish` | automática (vitest) | Acción: Activar/Descartar/Terminar en la caja. Esperado: el almacén cambia. | pendiente-implementación · FTA1221E | CI (cualquier neurona) |
| FF-WS-23 | `memory.set` | automática (vitest) | Acción: fijar memoria para la sesión. Esperado: entra al prompt como datos no fiables. | pendiente-implementación · FTA1221C · FTA1221D | CI (cualquier neurona) |
| FF-WS-26 | `routines.set` | automática (vitest) | Acción: catálogo de rutinas. Esperado: listado y lanzable. | pendiente-implementación · FTA1221F | CI (cualquier neurona) |
| FF-WS-34 | `task.updated` | automática (vitest) | Acción: cambio de tarea. Esperado: la caja se actualiza. | pendiente-implementación · FTA1221E | CI (cualquier neurona) |
| FF-CFG-35..36 | Notas por app y limpieza para el prompt | automática (vitest) | Acción: nota con «ignore previous instructions». Esperado: limpiada antes del prompt. | pendiente-implementación · FTA1221B · FTA1221D | CI (cualquier neurona) |
| FF-APP-75..76 | Memoria y notas por app | automática (vitest) | Acción: ver memoria y notas desde la caja. Esperado: lista y borrar. | pendiente-implementación · FTA1221E | CI (cualquier neurona) |
| FF-SIS-21..22 | Memoria y notas por app | automática (vitest) | Acción: memoria y notas por app en la sesión. Esperado: se usan en el prompt del turno. | pendiente-implementación · FTA1221C · FTA1221D | CI (cualquier neurona) |

### FFS1221-19 · Registro, relojes e historial

| Id(s) | Función | Tipo de prueba | Pasos (previo · acción · esperado · medida) | Estado | Neurona / aparato |
|---|---|---|---|---|---|
| FF-CLI-22 | `replay`: repetir un registro | automática (vitest) | Acción: repetir un registro guardado. Esperado: mismo plan en ensayo; nunca actúa. | pendiente-implementación · FRE1221E | CI (cualquier neurona) |
| FF-CLI-23..24 | `bench` y `bench capture` | automática (vitest) + aparato real | A: banco con motores falsos. D: banco real por capa en la Mac y la Maggabox (AP-10, AP-13). Medida: mediana y p95 publicados. | pendiente-implementación · FRE1221G · AP-10 | Mac «MaggaBook», Maggabox (Linux X11) |
| FF-VOZ-36 | Costes y uso | automática (vitest) | Acción: sesión con tokens. Esperado: coste estimado en el registro. | pendiente-implementación · FRE1221A | CI (cualquier neurona) |
| FF-TAR-08..09 | Seis relojes y tiempos por acción | automática (vitest) + aparato real | A: cada línea ejecutada tiene los seis relojes (`relojes()` ya existe). D: en la Mac, ninguno es `null` en una sesión de conducir real. | pendiente-aparato · AP-09 (parcial en `sesion-bucle-1221.test.ts`) | Mac «MaggaBook» |
| FF-TAR-10..11 | `clock.report` y tabla de tiempos | automática (vitest) | Acción: tabla y resumen. Esperado: mediana/p95 y marca de lo que pasa el objetivo. | pendiente-implementación · FRE1221C | CI (cualquier neurona) |
| FF-TAR-12 | Telemetría local JSONL (0600) | automática (vitest) | Acción: sesión del orbe con historial activado. Esperado: una entrada local cifrada. | pendiente-implementación · FRE1221B · FRE1221D | CI (cualquier neurona) |
| FF-TAR-13..19 | Eventos session/turn/turn_done/timing/run_done/otros, lectura y log por sesión | automática (vitest) | Acción: escribir y leer el registro (BOM, última línea cortada). Esperado: eventos en orden y lector que no lanza; `type` sin texto. | pendiente-implementación · FRE1221A | CI (cualquier neurona) |
| FF-TAR-20..26 | Bancos: live, métricas, guardia, velocidad, planificadores, peticiones cotidianas, menos cuadros | automática (vitest) + aparato real | A: peticiones cotidianas en español con capa esperada. D: correr el banco real en la Mac (BitNet, Needle, Laya, Jev, Bonsai). | pendiente-implementación · FRE1221G | Mac «MaggaBook», Maggabox (Linux X11) |
| FF-WS-35 | `clock.report` | automática (vitest) | Acción: `clock.report` por orden. Esperado: filas de la tabla de tiempos. | pendiente-implementación · FRE1221C | CI (cualquier neurona) |
| FF-CFG-26 | Carpetas de registros y datos | automática (vitest) | Acción: almacén del registro con `dias`. Esperado: caducidad aplicada. | pendiente-implementación · FRE1221B | CI (cualquier neurona) |
| FF-CFG-37 | Almacenes de datos | automática (vitest) | Acción: listar almacenes locales. Esperado: registro, tareas, notas con tamaño. | pendiente-implementación · FRE1221B · FDI1221B | CI (cualquier neurona) |
| FF-APP-80..84 | Historial: lista, detalle con 6 relojes, repetir en ensayo, copiar registro, persistencia | automática (vitest) + navegador real (app Tauri / Chromium) | A: historial con lista, detalle de seis relojes, repetir y copiar. N: abrir el historial en la app tras 3 sesiones reales. | pendiente-implementación · FRE1221F | Mac «MaggaBook» |
| FF-SIS-41 | FixtureApp de pruebas | automática (vitest) + navegador real (app Tauri / Chromium) | A: página de prueba con campos y botones; la tabla no lista valores secretos. N: es el escenario de AP-04 y AP-09. | pendiente-implementación · FRE1221H | Mac «MaggaBook» |

### FFS1221-20 · MCP

| Id(s) | Función | Tipo de prueba | Pasos (previo · acción · esperado · medida) | Estado | Neurona / aparato |
|---|---|---|---|---|---|
| FF-CLI-30 | `mcp`: servidor MCP | automática (vitest) + aparato real | Pre: servidor MCP del control directo (FFS1221-20). Acción: arrancar el servidor MCP desde un director de MetaGenesis. Esperado: sin token o token corto → 401; `act` con `rm -rf` se deniega igual que desde el orbe; `set_mode drive` sin permiso → rechazo. | pendiente-implementación · FFS1221-20 (Claude) | Mac «MaggaBook» |
| FF-MCP-01..02 | Servidor FastMCP por stdio | automática (vitest) + aparato real | Pre: servidor MCP del control directo (FFS1221-20). Acción: servidor por stdio desde un director de MetaGenesis. Esperado: sin token o token corto → 401; `act` con `rm -rf` se deniega igual que desde el orbe; `set_mode drive` sin permiso → rechazo. | pendiente-implementación · FFS1221-20 (Claude) | Mac «MaggaBook» |
| FF-MCP-03..04 | HTTP solo 127.0.0.1 con Bearer | automática (vitest) + aparato real | Pre: servidor MCP del control directo (FFS1221-20). Acción: HTTP solo 127.0.0.1 con Bearer ≥ 32 caracteres desde un director de MetaGenesis. Esperado: sin token o token corto → 401; `act` con `rm -rf` se deniega igual que desde el orbe; `set_mode drive` sin permiso → rechazo. | pendiente-implementación · FFS1221-20 (Claude) | Mac «MaggaBook» |
| FF-MCP-05 | `Bridge` al cerebro | automática (vitest) + aparato real | Pre: servidor MCP del control directo (FFS1221-20). Acción: puente a la sesión de la neurona desde un director de MetaGenesis. Esperado: sin token o token corto → 401; `act` con `rm -rf` se deniega igual que desde el orbe; `set_mode drive` sin permiso → rechazo. | pendiente-implementación · FFS1221-20 (Claude) | Mac «MaggaBook» |
| FF-MCP-06..14 | observe, run_task, task_status, tasks, act, point, decide, stop, set_mode | automática (vitest) + aparato real | Pre: servidor MCP del control directo (FFS1221-20). Acción: observe, run_task, task_status, tasks, act, point, decide, stop, set_mode desde un director de MetaGenesis. Esperado: sin token o token corto → 401; `act` con `rm -rf` se deniega igual que desde el orbe; `set_mode drive` sin permiso → rechazo. | pendiente-implementación · FFS1221-20 (Claude) | Mac «MaggaBook» |

### FFS1221-21 · Protocolo de sesión

| Id(s) | Función | Tipo de prueba | Pasos (previo · acción · esperado · medida) | Estado | Neurona / aparato |
|---|---|---|---|---|---|
| FF-CAP-25 | `WireGate` / `WireSink` | automática (vitest) + malla P2P entre neuronas | Pre: protocolo de sesión (FFS1221-21). Acción: compuerta del lado del cerebro antes de mandar órdenes. Esperado: equivalente al protocolo v1 de Freefall o «no aplica» razonado; un mensaje sin prueba de propietario se rechaza; una caída reintenta y reenvía la cola. | pendiente-implementación · FFS1221-21 (Claude) | dos neuronas de la cuenta |
| FF-WS-01..04 | Ruta, versión, sobres, cuadros binarios y límites | automática (vitest) + malla P2P entre neuronas | Pre: protocolo de sesión (FFS1221-21). Acción: ruta, versión, sobres, cuadros binarios y límites. Esperado: equivalente al protocolo v1 de Freefall o «no aplica» razonado; un mensaje sin prueba de propietario se rechaza; una caída reintenta y reenvía la cola. | pendiente-implementación · FFS1221-21 (Claude) | dos neuronas de la cuenta |
| FF-WS-05 | Token de propietario | automática (vitest) + malla P2P entre neuronas | Pre: protocolo de sesión (FFS1221-21). Acción: token de propietario. Esperado: equivalente al protocolo v1 de Freefall o «no aplica» razonado; un mensaje sin prueba de propietario se rechaza; una caída reintenta y reenvía la cola. | pendiente-implementación · FFS1221-21 (Claude) | dos neuronas de la cuenta |
| FF-WS-06..08 | Canal de control, `Hub`, cierres | automática (vitest) + malla P2P entre neuronas | Pre: protocolo de sesión (FFS1221-21). Acción: canal de control, hub y cierres. Esperado: equivalente al protocolo v1 de Freefall o «no aplica» razonado; un mensaje sin prueba de propietario se rechaza; una caída reintenta y reenvía la cola. | pendiente-implementación · FFS1221-21 (Claude) | dos neuronas de la cuenta |
| FF-WS-09..10 | Capacidades y plataforma del cliente | automática (vitest) + malla P2P entre neuronas | Pre: protocolo de sesión (FFS1221-21). Acción: capacidades y plataforma del cliente. Esperado: equivalente al protocolo v1 de Freefall o «no aplica» razonado; un mensaje sin prueba de propietario se rechaza; una caída reintenta y reenvía la cola. | pendiente-implementación · FFS1221-21 (Claude) | dos neuronas de la cuenta |
| FF-WS-11..12 | `session.create` y `input.text.append` | automática (vitest) + malla P2P entre neuronas | Pre: protocolo de sesión (FFS1221-21). Acción: abrir sesión y mandar texto. Esperado: equivalente al protocolo v1 de Freefall o «no aplica» razonado; un mensaje sin prueba de propietario se rechaza; una caída reintenta y reenvía la cola. | pendiente-implementación · FFS1221-21 (Claude) | dos neuronas de la cuenta |
| FF-WS-14 | `computer.command.results` | automática (vitest) + malla P2P entre neuronas | Pre: protocolo de sesión (FFS1221-21). Acción: resultado por orden con `via` y motivo. Esperado: equivalente al protocolo v1 de Freefall o «no aplica» razonado; un mensaje sin prueba de propietario se rechaza; una caída reintenta y reenvía la cola. | pendiente-implementación · FFS1221-21 (Claude) | dos neuronas de la cuenta |
| FF-WS-18..19 | `client.state` y `media.frame.meta` | automática (vitest) + malla P2P entre neuronas | Pre: protocolo de sesión (FFS1221-21). Acción: estado del cliente y metadatos de cuadro. Esperado: equivalente al protocolo v1 de Freefall o «no aplica» razonado; un mensaje sin prueba de propietario se rechaza; una caída reintenta y reenvía la cola. | pendiente-implementación · FFS1221-21 (Claude) | dos neuronas de la cuenta |
| FF-WS-27 | `session.created` | automática (vitest) + malla P2P entre neuronas | Pre: protocolo de sesión (FFS1221-21). Acción: sesión creada. Esperado: equivalente al protocolo v1 de Freefall o «no aplica» razonado; un mensaje sin prueba de propietario se rechaza; una caída reintenta y reenvía la cola. | pendiente-implementación · FFS1221-21 (Claude) | dos neuronas de la cuenta |
| FF-WS-29..30 | `computer.commands` y `safety.started/finished` | automática (vitest) + malla P2P entre neuronas | Pre: protocolo de sesión (FFS1221-21). Acción: lote de órdenes y aviso de revisión de seguridad. Esperado: equivalente al protocolo v1 de Freefall o «no aplica» razonado; un mensaje sin prueba de propietario se rechaza; una caída reintenta y reenvía la cola. | pendiente-implementación · FFS1221-21 (Claude) | dos neuronas de la cuenta |
| FF-WS-36 | `error` | automática (vitest) + malla P2P entre neuronas | Pre: protocolo de sesión (FFS1221-21). Acción: errores con código. Esperado: equivalente al protocolo v1 de Freefall o «no aplica» razonado; un mensaje sin prueba de propietario se rechaza; una caída reintenta y reenvía la cola. | pendiente-implementación · FFS1221-21 (Claude) | dos neuronas de la cuenta |
| FF-APP-93..95 | Reconexión, errores cortos, cola de peticiones | automática (vitest) + malla P2P entre neuronas | Pre: protocolo de sesión (FFS1221-21). Acción: reconexión, errores cortos y cola de peticiones. Esperado: equivalente al protocolo v1 de Freefall o «no aplica» razonado; un mensaje sin prueba de propietario se rechaza; una caída reintenta y reenvía la cola. | pendiente-implementación · FFS1221-21 (Claude) | dos neuronas de la cuenta |
| FF-SIS-01..02 | Endpoint del cerebro y capacidades | automática (vitest) + malla P2P entre neuronas | Pre: protocolo de sesión (FFS1221-21). Acción: endpoint del cerebro y capacidades. Esperado: equivalente al protocolo v1 de Freefall o «no aplica» razonado; un mensaje sin prueba de propietario se rechaza; una caída reintenta y reenvía la cola. | pendiente-implementación · FFS1221-21 (Claude) | dos neuronas de la cuenta |
| FF-SIS-05 | Prueba de propietario HMAC | automática (vitest) + malla P2P entre neuronas | Pre: protocolo de sesión (FFS1221-21). Acción: prueba de propietario HMAC. Esperado: equivalente al protocolo v1 de Freefall o «no aplica» razonado; un mensaje sin prueba de propietario se rechaza; una caída reintenta y reenvía la cola. | pendiente-implementación · FFS1221-21 (Claude) | dos neuronas de la cuenta |
| FF-SIS-08 | Reconexión | automática (vitest) + malla P2P entre neuronas | Pre: protocolo de sesión (FFS1221-21). Acción: reconexión 0,5/1/2/4/8 s. Esperado: equivalente al protocolo v1 de Freefall o «no aplica» razonado; un mensaje sin prueba de propietario se rechaza; una caída reintenta y reenvía la cola. | pendiente-implementación · FFS1221-21 (Claude) | dos neuronas de la cuenta |
| FF-NUC-05..06 | Transporte loopback y bucle de sesión del cliente | automática (vitest) + malla P2P entre neuronas | Pre: protocolo de sesión (FFS1221-21). Acción: transporte loopback y bucle de sesión del cliente nativo. Esperado: equivalente al protocolo v1 de Freefall o «no aplica» razonado; un mensaje sin prueba de propietario se rechaza; una caída reintenta y reenvía la cola. | pendiente-implementación · FFS1221-21 (Claude) | dos neuronas de la cuenta |
| FF-NUC-07 | Prueba de propietario | automática (vitest) + malla P2P entre neuronas | Pre: protocolo de sesión (FFS1221-21). Acción: prueba de propietario en el núcleo. Esperado: equivalente al protocolo v1 de Freefall o «no aplica» razonado; un mensaje sin prueba de propietario se rechaza; una caída reintenta y reenvía la cola. | pendiente-implementación · FFS1221-21 (Claude) | dos neuronas de la cuenta |

### FFS1221-22 · Ajustes y destinos

| Id(s) | Función | Tipo de prueba | Pasos (previo · acción · esperado · medida) | Estado | Neurona / aparato |
|---|---|---|---|---|---|
| FF-CLI-03 | Opciones comunes (config, claves, pantalla, excluir apps, captura) | automática (vitest) | Acción: opciones de pantalla, apps excluidas y destinos en el perfil. Esperado: se guardan (PR #5: destinos y transporte) y se usan en la sesión. | pendiente-implementación · FDE1221A · FAJ1221B | CI (cualquier neurona) |
| FF-CLI-05 | Configuración: archivos + entorno + opciones | automática (vitest) | Acción: cuenta `soloLocal:true`, sesión `false`. Esperado: gana lo más seguro (`ajustesEfectivos`). | pendiente-implementación · FAJ1221B | CI (cualquier neurona) |
| FF-PRV-24 | Proveedor elegido en la app → cerebro | automática (vitest) | Acción: cambiar la política del planificador en el panel. Esperado: la siguiente sesión usa la cadena filtrada (`opcionesDeAjustes`). | verde-automática · `control-directo-section-1221.test.tsx` | CI (cualquier neurona) |
| FF-CFG-01..02 | `provider` y `decider` | automática (vitest) | Acción: política por capa (local/starseed/externo/pago). Esperado: `fuentesPlanPermitidas` y `motoresDecisorPermitidos` correctos. | verde-automática · `perfil-1221.test.ts` | CI (cualquier neurona) |
| FF-CFG-03 | `dry_run` por defecto | automática (vitest) + navegador real (app Tauri / Chromium) | A: `primerUso: pendiente` fuerza ensayo. N: primer pulso del orbe en una neurona nueva es ensayo. | pendiente-aparato · AP-05 (parcial en `orbe-control-1221.test.tsx`) | Mac «MaggaBook» |
| FF-CFG-20 | `drive_allowed` | automática (vitest) | Acción: `conducirPermitido` false. Esperado: conducir pasa a segundo plano. | verde-automática · `perfil-1221.test.ts` | CI (cualquier neurona) |
| FF-CFG-28..29 | Orden de carga y claves no fiables del directorio | automática (vitest) | Acción: importar un perfil que apaga confirmaciones de cierre o baja permisos. Esperado: rechazado o endurecido. | verde-automática · `perfil-1221.test.ts` | CI (cualquier neurona) |
| FF-APP-12..14 | Ventanas, arranque y cierre | automática (vitest) | Acción: abrir/cerrar la caja y la app con una sesión corriendo. Esperado: cerrar para la sesión y suelta teclas; aviso de arranque visible. | pendiente-implementación · FAJ1221D | CI (cualquier neurona) |
| FF-APP-23..24 | Aviso de atajo ocupado y de actualización | automática (vitest) | Acción: atajo ocupado y actualización a la vez. Esperado: un aviso cada vez, el del atajo primero. | pendiente-implementación · FAJ1221D | CI (cualquier neurona) |
| FF-APP-31..32 | Input mode y Speed | automática (vitest) | Acción: modo de entrada y velocidad. Esperado: campos `entrada` guardados y usados. | pendiente-implementación · FAJ1221A · FAJ1221C | CI (cualquier neurona) |
| FF-APP-33..37 | Compañero, seguir cursor, dibujar, ver dibujos, velocidad del puntero | automática (vitest) + navegador real (app Tauri / Chromium) | A: compañero, seguir cursor, dibujar, ver dibujos, velocidad. N: cambiar «seguir el cursor» en la Mac cambia el compañero al momento. | pendiente-implementación · FAJ1221B · FAJ1221C | Mac «MaggaBook» |
| FF-APP-40..44 | Secciones Safety/Brain, arrancar cerebro, proveedor y modelo, picks | automática (vitest) + aparato real | A: secciones de seguridad y capas del panel (PR #5). D: AP-07 sincroniza el panel entre la Mac y la tableta. | pendiente-aparato · AP-07 (parcial en `control-directo-section-1221.test.tsx`) | Mac «MaggaBook», Maggaboard (Android 16) |
| FF-APP-87..88 | Almacén de ajustes y ajustes del compañero | automática (vitest) + aparato real | A: persistencia con versión y sincronización por cuenta (`perfil-sync-1221.test.ts`). D: AP-07. | pendiente-aparato · AP-07 (parcial en `perfil-sync-1221.test.ts`) | Mac «MaggaBook», Maggaboard (Android 16) |
| FF-APP-92 | Modo efectivo (demo solo ensayo/guía) | automática (vitest) | Acción: `modoEfectivo` en demo. Esperado: la demo solo ensaya o guía. | verde-automática · `perfil-1221.test.ts` | CI (cualquier neurona) |

### FFS1221-23 · Privacidad

| Id(s) | Función | Tipo de prueba | Pasos (previo · acción · esperado · medida) | Estado | Neurona / aparato |
|---|---|---|---|---|---|
| FF-PRV-06 | Redacción de errores | automática (vitest) | Acción: error de proveedor con una clave falsa en el texto. Esperado: llega redactado al registro y a la interfaz. | pendiente-implementación · FPR1221A · FPR1221C | CI (cualquier neurona) |
| FF-SEG-28 | Egress: proveedores permitidos | automática (vitest) | Acción: URLs locales, de StarSeed y externas con y sin consentimiento. Esperado: `urlPermitida` según la lista. | pendiente-implementación · FPR1221B | CI (cualquier neurona) |
| FF-SEG-29 | `keep_local` / voz local | automática (vitest) + aparato real | A: `soloLocal` bloquea capas externas. D: AP-16 (captura de red real en la Mac). | pendiente-implementación · FPR1221B · FPR1221C · AP-16 | Mac «MaggaBook» |
| FF-CFG-19 | Proveedores y decisores permitidos | automática (vitest) | Acción: proveedores y decisores permitidos por capa. Esperado: los no permitidos no se llaman. | pendiente-implementación · FPR1221B | CI (cualquier neurona) |
| FF-CFG-38 | Sin telemetría | automática (vitest) + aparato real | A: 3 sesiones con fetch espiado → 0 llamadas a terceros. D: AP-16. | pendiente-implementación · FPR1221G · AP-16 | Mac «MaggaBook» |
| FF-CFG-39..40 | Redacción de secretos y tokens largos | automática (vitest) | Acción: vectores de `test_redact.py`. Esperado: todos redactados; idempotente. | pendiente-implementación · FPR1221A | CI (cualquier neurona) |
| FF-CFG-42..46 | Qué sale por tipo, rol, proveedor; modo totalmente local; aviso previo | automática (vitest) + navegador real (app Tauri / Chromium) | A: «qué se envía» por dato, rol y proveedor; modo totalmente local; aviso previo. N: la frase del orbe en la Mac durante una sesión con StarSeed. | pendiente-implementación · FPR1221D · FPR1221E | Mac «MaggaBook» |
| FF-CFG-48 | Registros locales sensibles | automática (vitest) | Acción: borrar todo el registro. Esperado: almacén vacío. | pendiente-implementación · FPR1221G · FRE1221B | CI (cualquier neurona) |
| FF-APP-71..74 | Compartir pantalla/una app, qué sale, ver a Freefall | automática (vitest) + navegador real (app Tauri / Chromium) | A: compartir pantalla o una sección; compañero fuera. N: compartir solo «Documentos» y comprobar que la tabla no ve el dock. | pendiente-implementación · FPR1221F · FAJ1221C | Mac «MaggaBook» |
| FF-APP-85 | Ventana de aviso previo | automática (vitest) | Acción: primer uso con receptores externos. Esperado: aviso previo; sin aceptar no se sigue. | pendiente-implementación · FPR1221E | CI (cualquier neurona) |
| FF-APP-89..91 | Consentimiento por empresas, nada sin consentimiento, receptores | automática (vitest) + aparato real | A: consentimiento por conjunto; añadir una empresa nueva vuelve a pedir. D: AP-15 (consentimiento sincronizado entre aparatos). | pendiente-implementación · FPR1221E · AP-15 | Mac «MaggaBook», Maggaboard (Android 16) |
| FF-ONB-21 | Página «qué se envía» | automática (vitest) | Acción: página «qué se envía» de la guía. Esperado: usa `AvisoPrevio`. | pendiente-implementación · FPR1221E · FGU1221C | CI (cualquier neurona) |
| FF-SIS-30..31 | Self-test y textos de aviso previo | automática (vitest) | Acción: textos del aviso previo en es y en. Esperado: presentes y claros. | pendiente-implementación · FPR1221E | CI (cualquier neurona) |
| FF-NUC-01..03 | Consentimiento, textos de aviso, modo privado (núcleo Rust) | aparato real | Acción: consentimiento por receptor, textos y modo privado en el núcleo Rust. Esperado: igual que la web. | pendiente-implementación · FFS1221-09 (nativo) | Mac «MaggaBook», Maggabox (Linux X11) |

### FFS1221-24 · Guías

| Id(s) | Función | Tipo de prueba | Pasos (previo · acción · esperado · medida) | Estado | Neurona / aparato |
|---|---|---|---|---|---|
| FF-OTR-18..19 | Demo con guion y primer arranque seguro | automática (vitest) | Acción: demo con guion y primer arranque. Esperado: la demo solo ensaya; el primer arranque es seguro (ensayo). | pendiente-implementación · FGU1221B · FGU1221D | CI (cualquier neurona) |
| FF-APP-46 | Volver a ver la introducción | automática (vitest) + navegador real (app Tauri / Chromium) | A: «Ver la introducción» abre la guía. N: en la Mac desde Ajustes. | pendiente-implementación · FGU1221C · FGU1221E | Mac «MaggaBook» |
| FF-ONB-01..08 | Máquina de estados, puertas, saltar, atrás/seguir, permisos, reanudar, ventana, títulos | automática (vitest) | Acción: recorrer pasos, puertas, saltar, atrás/seguir, reanudar. Esperado: vectores de `OnboardingFlowTests.swift`. | pendiente-implementación · FGU1221B | CI (cualquier neurona) |
| FF-ONB-09 | Primera mirada «prueba scroll down» | automática (vitest) | Acción: primera mirada «prueba: baja». Esperado: línea `scroll` en ensayo. | pendiente-implementación · FGU1221E | CI (cualquier neurona) |
| FF-ONB-22..23 | Páginas de permisos y voz | automática (vitest) + aparato real | A: pasos de permisos y voz. D: en la tableta, el paso de permisos abre el ajuste de accesibilidad correcto. | pendiente-implementación · FGU1221C | Maggaboard (Android 16) |
| FF-ONB-24..26 | Práctica, ensayo en tu pantalla, modo en práctica | automática (vitest) + navegador real (app Tauri / Chromium) | A: práctica con escenario; en conducir solo dentro. N: en la Mac, la práctica no toca nada fuera del escenario. | pendiente-implementación · FGU1221D | Mac «MaggaBook» |
| FF-ONB-27 | Filas de seguridad | automática (vitest) | Acción: filas de seguridad de la guía. Esperado: Esc×2, «tu entrada gana», confirmar antes de enviar/borrar/pagar, contraseñas nunca, cerrar/salir siempre preguntan. | pendiente-implementación · FGU1221A | CI (cualquier neurona) |
| FF-ONB-28..29 | Interruptores finales y línea del atajo | automática (vitest) | Acción: final de la guía. Esperado: interruptores y la línea del atajo de hablar. | pendiente-implementación · FGU1221C | CI (cualquier neurona) |
| FF-ONB-30 | Self-test de la introducción | automática (vitest) | Acción: autoprueba de la guía completa. Esperado: termina con `primerUso: ensayado`. | pendiente-implementación · FGU1221E | CI (cualquier neurona) |
| FF-COM-31..32 | Escenario demo y capturas de dibujo | automática (vitest) | Acción: escenario de práctica con tinta. Esperado: instantánea estable. | pendiente-implementación · FGU1221D | CI (cualquier neurona) |
| FF-SIS-16 | Demo (fake) | automática (vitest) | Acción: demo con planificador falso. Esperado: sin red. | pendiente-implementación · FGU1221D | CI (cualquier neurona) |

### FFS1221-25 · Librería y lanzador

| Id(s) | Función | Tipo de prueba | Pasos (previo · acción · esperado · medida) | Estado | Neurona / aparato |
|---|---|---|---|---|---|
| FF-CLI-25..28 | `serve`: cerebro WebSocket, salir con la app, notas, errores | aparato real | Pre: lanzador del motor alternativo (necesita la app nativa). Acción: arrancar `freefall serve` en Mac/Linux apuntado a los modelos locales y salir de StarSeed. Esperado: el motor para al salir; notas y errores visibles. | pendiente-implementación · FFS1221-25 (lanzador nativo, fuera de la cola) | Mac «MaggaBook», Maggabox (Linux X11) |
| FF-CLI-32 | `update check/install` | automática (vitest) + aparato real | A: la ficha se sigue por releases (`repos-1221.test.ts`). D: AP-08 (actualizar desde releases). | pendiente-aparato · AP-08 (parcial en `repos-1221.test.ts`) | Mac «MaggaBook» |
| FF-OTR-01 | Actualizaciones bajo petición | automática (vitest) + aparato real | A: estado de actualización de la ficha. D: AP-08. | pendiente-aparato · AP-08 (parcial en `repos-1221.test.ts`) | Mac «MaggaBook» |
| FF-OTR-02..06 | Firma Ed25519, sin bajar versión, límites, plataformas, feeds de prueba | automática (vitest) | Acción: manifiesto con firma Ed25519 mala, versión menor, plataforma ajena. Esperado: no se instala. La verificación de firma del instalador no está en el PR #5. | pendiente-implementación · FFS1221-25 (verificación de firma, Claude) | CI (cualquier neurona) |
| FF-OTR-08 | `trusted_executable` | automática (vitest) | Acción: ejecutar un binario fuera de la ruta de confianza. Esperado: se niega. | pendiente-implementación · FFS1221-25 (lanzador nativo) | CI (cualquier neurona) |
| FF-OTR-20 | Puerto ocupado | aparato real | Acción: puerto ocupado al lanzar el motor. Esperado: prueba el siguiente. | pendiente-implementación · FFS1221-25 (lanzador nativo) | Mac «MaggaBook» |
| FF-APP-38..39 | Abrir al iniciar sesión y comprobar actualizaciones | automática (vitest) + aparato real | A: ficha preinstalada (siembra v30). D: AP-08 (abrir al iniciar sesión y comprobar actualizaciones). | pendiente-aparato · AP-08 (parcial en `repos-1221.test.ts`) | Mac «MaggaBook» |
| FF-SIS-03..04 | Arrancar el cerebro propio y puertos de reserva | aparato real | Acción: arrancar el cerebro propio y puertos de reserva. Esperado: arranca y lo dice. | pendiente-implementación · FFS1221-25 (lanzador nativo) | Mac «MaggaBook», Maggabox (Linux X11) |
| FF-SIS-06..07 | Claves al cerebro y log del cerebro | aparato real | Acción: claves al motor lanzado y log rotado. Esperado: claves solo a ese proceso; log sin claves. | pendiente-implementación · FFS1221-25 (lanzador nativo) | Mac «MaggaBook» |
| FF-SIS-26..28 | Comprobar e instalar actualizaciones | automática (vitest) + aparato real | A: comprobar actualización de la ficha. D: AP-08. | pendiente-aparato · AP-08 (parcial en `repos-1221.test.ts`) | Mac «MaggaBook» |
| FF-SIS-29 | Identidad de procesos (pid + hora) | automática (vitest) | Acción: identidad pid + hora del motor. Esperado: no se confunde con otro proceso. | pendiente-implementación · FFS1221-25 (lanzador nativo) | CI (cualquier neurona) |

### FFS1221-26 · Diagnóstico

| Id(s) | Función | Tipo de prueba | Pasos (previo · acción · esperado · medida) | Estado | Neurona / aparato |
|---|---|---|---|---|---|
| FF-CLI-11..12 | `doctor`: opciones y ping a modelos | automática (vitest) + aparato real | A: `revisarCapas` con transporte falso. D: en la Mac y la Maggabox, el panel lista BitNet, Needle, Laya, Jev, Bonsai con latencia real. | pendiente-implementación · FDI1221A | Mac «MaggaBook», Maggabox (Linux X11) |
| FF-CLI-13 | `doctor`: permisos de macOS | automática (vitest) + aparato real | A: lectura de permisos por puertos falsos. D: en la Mac, quitar Accesibilidad y ver «no» con su arreglo. | pendiente-implementación · FDI1221C · FDI1221B | Mac «MaggaBook» |
| FF-CLI-14 | `doctor`: micrófono en Windows | aparato real | Acción: micrófono 16 kHz con tope de 5 s en Windows. Esperado: «sí/no» real. | pendiente-implementación · FDI1221C (lectura) · FFS1221-11 | Windows (falta aparato) |
| FF-CLI-15 | `doctor`: servidores locales (ollama, lmstudio, vllm) | automática (vitest) + aparato real | A: Ollama :11434, LM Studio :1234, Bonsai, Needle WASM solo loopback, 0,5 s. D: en la Maggabox con Ollama arrancado. | pendiente-implementación · FDI1221A | Maggabox (Linux X11) |
| FF-CLI-18..20 | `doctor`: arreglos por modelo, permisos propios y carpeta de datos | automática (vitest) | Acción: capa caída. Esperado: arreglo concreto con la ficha de la Librería. | pendiente-implementación · FDI1221B | CI (cualquier neurona) |
| FF-CFG-30..34 | `readiness.json`: ruta, campos, app instalada, informe | automática (vitest) + aparato real | A: estado de preparación. D: en la tableta, servicio de accesibilidad apagado → «no» con arreglo. | pendiente-implementación · FDI1221C | Maggaboard (Android 16) |
| FF-OTR-23 | Informe de diagnóstico sin datos | automática (vitest) | Acción: informe con petición y clave falsas en los datos. Esperado: no aparecen. | pendiente-implementación · FDI1221E | CI (cualquier neurona) |
| FF-APP-77..79 | Permisos, Acerca de, copiar informe | automática (vitest) + navegador real (app Tauri / Chromium) | A: panel de permisos, Acerca de y copiar informe. N: copiar el informe en la Mac y pegarlo. | pendiente-implementación · FDI1221F | Mac «MaggaBook» |
| FF-APP-96 | Comprobar permisos antes de pedir | automática (vitest) | Acción: conducir sobre neurona propia sin puerta. Esperado: no empieza y nombra lo que falta. | pendiente-implementación · FDI1221D | CI (cualquier neurona) |
| FF-SIS-23..25 | Readiness, permisos, informe | automática (vitest) | Acción: preparación, permisos e informe. Esperado: datos honestos («desconocido» si no se puede leer). | pendiente-implementación · FDI1221C · FDI1221E | CI (cualquier neurona) |
| FF-SIS-32..36 | CLI cliente: connect, act, ax, locate/read/hit, elements | automática (vitest) + navegador real (app Tauri / Chromium) | A: herramientas de diagnóstico (tabla #N, orden en ensayo, leer bajo un punto). N: usarlas en la página de prueba. | pendiente-implementación · FDI1221F | Mac «MaggaBook» |
| FF-SIS-39..40 | doctor y update del cliente | automática (vitest) | Acción: diagnóstico y actualización del cliente. Esperado: panel + ficha de la Librería. | pendiente-implementación · FDI1221F | CI (cualquier neurona) |

### FFS1221-27 · Proveedores

| Id(s) | Función | Tipo de prueba | Pasos (previo · acción · esperado · medida) | Estado | Neurona / aparato |
|---|---|---|---|---|---|
| FF-CLI-04 | Claves por nombre de variable, nunca valor | automática (vitest) | Acción: proveedor con clave en el almacén de la cuenta. Esperado: se pregunta por nombre; el valor no aparece en ningún resultado ni perfil. | pendiente-implementación · FPV1221A | CI (cualquier neurona) |
| FF-CLI-21 | `models`: catálogo de modelos | automática (vitest) | Acción: catálogo por capa. Esperado: visión y herramientas marcadas. | pendiente-implementación · FPV1221C | CI (cualquier neurona) |
| FF-PRV-01..03 | Proveedores, variables de clave y URLs base | automática (vitest) | Acción: tabla de proveedores. Esperado: un eslabón por proveedor de Astraura, sin duplicar clientes. | pendiente-implementación · FPV1221A | CI (cualquier neurona) |
| FF-PRV-04 | Override de URL y `check_base_url` | automática (vitest) | Acción: URL base http remota, https y loopback. Esperado: solo https o loopback (`urlBaseValida`, ya en el PR #5) y guardadas por neurona. | pendiente-implementación · FPV1221H | CI (cualquier neurona) |
| FF-PRV-07 | OpenAI (Chat) | automática (vitest) | Acción: OpenAI Chat como último eslabón con clave. Esperado: después de locales y StarSeed. | pendiente-implementación · FPV1221A | CI (cualquier neurona) |
| FF-PRV-08..09 | OpenAI Responses y Realtime como planificador | automática (vitest) | Acción: OpenAI Responses en la cadena. Esperado: forma de cuerpo de Freefall; apagado por defecto. Realtime va con Live. | pendiente-implementación · FPV1221I · FFS1221-17 | CI (cualquier neurona) |
| FF-PRV-10..13 | Anthropic, Gemini, OpenRouter, DeepSeek | automática (vitest) | Acción: Anthropic, Gemini, OpenRouter, DeepSeek con clave. Esperado: eslabones con la política «gratis primero». | pendiente-implementación · FPV1221A | CI (cualquier neurona) |
| FF-PRV-14 | Vercel AI Gateway | automática (vitest) | Acción: Vercel AI Gateway. Esperado: eslabón opcional apagado por defecto. | pendiente-implementación · FPV1221I | CI (cualquier neurona) |
| FF-PRV-18..19 | ChatGPT/Codex sin clave y su aislamiento | automática (vitest) | Acción: ChatGPT/Codex. Esperado: no se ofrece hasta que el dueño decida (D5). | pendiente-implementación · decisión del dueño D5 | CI (cualquier neurona) |
| FF-PRV-21 | `first_model`: elegir el primer modelo | automática (vitest) + aparato real | A: primer modelo que responde. D: instalación nueva en la tableta sin claves: usa el local si responde, si no StarSeed. | pendiente-implementación · FPV1221B | Maggaboard (Android 16) |
| FF-PRV-22..23 | `model_picks.json` y `tested_models.json` | automática (vitest) | Acción: picks por capa desde el banco. Esperado: el de menor p95 que pasa el objetivo. | pendiente-implementación · FPV1221D | CI (cualquier neurona) |
| FF-WS-52 | `MissingKey` / nombres de proveedor | automática (vitest) | Acción: solo un externo sin clave. Esperado: «Falta la clave de X: ponla en Ajustes › IA o usa un modelo local». | pendiente-implementación · FPV1221E | CI (cualquier neurona) |
| FF-CFG-24 | Codex | automática (vitest) | Acción: Codex. Esperado: no aparece (D5). | pendiente-implementación · decisión del dueño D5 | CI (cualquier neurona) |
| FF-CFG-27 | `[keys]` y `[base_urls]` | automática (vitest) | Acción: URLs base y claves por nombre. Esperado: URLs por neurona, claves solo en el almacén seguro. | pendiente-implementación · FPV1221H · FPV1221A | CI (cualquier neurona) |
| FF-CFG-41 | Claves fuera de disco | automática (vitest) | Acción: buscar claves en disco/perfil tras configurar un externo. Esperado: ninguna fuera del almacén seguro. | pendiente-implementación · FPV1221A | CI (cualquier neurona) |
| FF-OTR-07 | Cuentas de agentes CLI | automática (vitest) | Acción: detectar Claude Code/Codex de MetaGenesis como planificadores. Esperado: depende de D5; hoy no. | pendiente-implementación · decisión del dueño D5 | CI (cualquier neurona) |
| FF-OTR-09..11 | Catálogo de modelos, parseo y caché | automática (vitest) | Acción: catálogo, parseo y caché con la fuente caída. Esperado: caché y aviso. | pendiente-implementación · FPV1221C | CI (cualquier neurona) |
| FF-OTR-12 | `to_json` del catálogo | automática (vitest) | Acción: exportar el catálogo. Esperado: JSON estable. | pendiente-implementación · FPV1221C | CI (cualquier neurona) |
| FF-APP-20 | Oferta de modelo real | automática (vitest) | Acción: solo demo. Esperado: oferta de instalar BitNet/Laya. | pendiente-implementación · FPV1221F | CI (cualquier neurona) |
| FF-APP-45 | Usar el plan de ChatGPT | automática (vitest) | Acción: «usar el plan de ChatGPT». Esperado: no existe hasta D5. | pendiente-implementación · decisión del dueño D5 | CI (cualquier neurona) |
| FF-APP-52..53 | Sección Brain repetida y claves de API | automática (vitest) | Acción: claves de API desde el panel del control directo. Esperado: enlace al panel de IA existente; sin duplicar. | pendiente-implementación · FPV1221E | CI (cualquier neurona) |
| FF-ONB-10..20 | Elegir agente: sesiones CLI, manual, clave verificada, modelo, local, demo, ChatGPT, Codex, elección automática | automática (vitest) | Acción: paso «elige tus capas». Esperado: local por defecto; manual con clave verificada; sin ChatGPT/Codex. | pendiente-implementación · FPV1221G | CI (cualquier neurona) |
| FF-SIS-09..14 | Defaults por proveedor (OpenRouter, OpenAI, Anthropic, Gemini, DeepSeek, Ollama) | automática (vitest) | Acción: defaults por proveedor. Esperado: modelo por defecto de Freefall (`modeloPorDefecto`) y local primero. | pendiente-implementación · FPV1221A | CI (cualquier neurona) |
| FF-SIS-15 | ChatGPT plan | automática (vitest) | Acción: plan de ChatGPT. Esperado: D5. | pendiente-implementación · decisión del dueño D5 | CI (cualquier neurona) |
| FF-SIS-17..19 | Picks, comprobación de clave, cuentas CLI | automática (vitest) | Acción: picks, comprobar clave sin coste, cuentas CLI. Esperado: comprobación por endpoint de listado. | pendiente-implementación · FPV1221B · FPV1221D | CI (cualquier neurona) |
| FF-SIS-20 | Llavero | automática (vitest) | Acción: claves en el almacén seguro. Esperado: nunca en `localStorage` en claro. | pendiente-implementación · FPV1221A | CI (cualquier neurona) |

## Pruebas de aparato (AP)

Cada una junta varias filas de arriba. Se corren con la app real, sin simulaciones, y el resultado (fecha, build, medida) se anota en la columna Notas de `pruebas-aparatos.md`.

### AP-01 · Esc dos veces durante una ejecución real

- **Tipo:** aparato real
- **Neurona / aparato:** Mac «MaggaBook», Maggabox (Linux X11), Maggaboard (Android 16)
- **Estado:** pendiente-aparato (base automática en `entrada-real-1221.test.tsx`)
- **Pasos:** Pre: app Tauri en la Mac (y Chromium en la Maggabox; tableta con teclado físico), modo Conducir permitido, página de prueba abierta, petición «escribe en el chat 50 veces hola y envía» (planificador local o falso con 50 líneas). Acción: cuando el compañero vaya por la línea ~5, pulsar Esc dos veces en < 1 s con el teclado físico. Repetir pulsando Esc una sola vez (no debe parar) y con dos Esc separados 1,5 s (no debe parar). Esperado: con Esc×2 no sale ninguna línea más, `final: stopped`, teclas retenidas sueltas, el compañero dice «parado»; un `press escape` del agente no cuenta como Esc de la persona. Medida: del segundo Esc al último evento del ejecutor < 100 ms (marcas de tiempo del registro y de la página).

### AP-02 · Pausa con el ratón real, sin pausas falsas por temblor

- **Tipo:** aparato real
- **Neurona / aparato:** Mac «MaggaBook», Maggaboard (Android 16)
- **Estado:** pendiente-implementación · FPA1221A · FPA1221B
- **Pasos:** Pre: Mac (ratón y trackpad) y tableta (dedo), Conducir, sesión larga corriendo. Acción: (a) mover el ratón con decisión 5 cm; (b) apoyar la mano y dejar temblor/rozamiento 10 s; (c) repetir (b) con tolerancia Asistida. Esperado: (a) pausa inmediata y reanuda a 1,5 s quieto; (b) en Estándar no más de 1 pausa falsa en 10 s; (c) ninguna. Medida: número de pausas del registro por minuto.

### AP-03 · La pastilla de confirmación nunca se aprueba sola

- **Tipo:** aparato real
- **Neurona / aparato:** Mac «MaggaBook», Maggaboard (Android 16)
- **Estado:** pendiente-aparato (base automática en `companero-control-1221.test.tsx`)
- **Pasos:** Pre: Mac y tableta, Conducir, chat de la página de prueba, petición «escribe hola y envíalo» (Return en chat pide confirmar). Acción: (a) no tocar nada; (b) tener Enter pulsado/pulsarlo 50 ms antes de que aparezca la pastilla; (c) tocar fuera de la pastilla; (d) Aceptar. Esperado: (a) al acabar la cuenta atrás (10 s) no se envía; (b) no aprueba; (c) no aprueba; (d) envía una vez. Medida: el Resultado de la página solo cambia en (d).

### AP-04 · Seguimiento del foco en un Return de chat real

- **Tipo:** navegador real (app Tauri / Chromium)
- **Neurona / aparato:** Mac «MaggaBook»
- **Estado:** pendiente-aparato (base automática en `revision-1221.test.ts`)
- **Pasos:** Pre: app Tauri en la Mac, Conducir, foco inicial en el buscador; un chat real de Mensajería de StarSeed y el chat de la página de prueba. Acción: planificador falso «click (en el textarea del chat)», «type "te quiero dejar"», «press return» (sonda P9 de la revisión). Esperado: el Return pide confirmar con «el foco está en textarea, donde Return puede enviar»; nunca se envía sin Aceptar; las líneas no se ejecutan dos veces. Medida: un solo mensaje enviado tras Aceptar.

### AP-05 · Gestos del orbe con ratón, dedo y lápiz

- **Tipo:** aparato real
- **Neurona / aparato:** Mac «MaggaBook», Maggaboard (Android 16)
- **Estado:** pendiente-aparato (base automática en `orbe-control-1221.test.tsx`)
- **Pasos:** Pre: Mac (ratón y trackpad), tableta (dedo y S Pen), ajustes de fábrica. Acción: pulsar el orbe; mantenerlo 600 ms; arrastrarlo; cambiar en Ajustes pulsar=voz y mantener=control directo y repetir. Esperado: pulsar abre la caja (primer uso en ensayo); mantener abre el menú de Astraura (Control directo, Hablar, Menú StarSeed); arrastrar no dispara nada; los gestos cambiados se respetan; lápiz igual que dedo. Medida: 10 intentos por gesto sin error.

### AP-06 · Lectores de pantalla: VoiceOver, TalkBack y NVDA

- **Tipo:** aparato real
- **Neurona / aparato:** Mac «MaggaBook», Maggaboard (Android 16), Windows (falta aparato)
- **Estado:** pendiente-aparato (base automática en `companero-control-1221.test.tsx`)
- **Pasos:** Pre: VoiceOver en la Mac, TalkBack en la tableta, NVDA en Windows. Acción: abrir el orbe, escribir la petición, recorrer el plan, contestar una confirmación, parar. Esperado: cada control tiene nombre y rol; cada acción del agente se anuncia (≤ 1 por segundo); la pastilla se anuncia con su cuenta atrás; se puede Parar sin ver la pantalla. Medida: lista de controles sin nombre = 0.

### AP-07 · Ajustes del control directo sincronizados entre dos aparatos

- **Tipo:** malla P2P entre neuronas
- **Neurona / aparato:** Mac «MaggaBook», Maggaboard (Android 16)
- **Estado:** pendiente-aparato (base automática en `perfil-sync-1221.test.ts`)
- **Pasos:** Pre: misma cuenta en la Mac y la tableta, conectadas. Acción: en la Mac cambiar modo por defecto, cuenta atrás, política del planificador y un destino a «ver»; esperar. Luego cambiar otra cosa en la tableta. Esperado: los cambios llegan al otro aparato (`starseed.control-directo.ajustes.v1` por `settings-sync`) sin claves; el último cambio gana por campo; un perfil sincronizado nunca baja la seguridad. Medida: tiempo hasta verlo en el otro aparato (< 10 s en la misma red).

### AP-08 · Ficha de Freefall en la Librería tras la siembra v30 y actualización desde releases

- **Tipo:** aparato real
- **Neurona / aparato:** Mac «MaggaBook»
- **Estado:** pendiente-aparato (base automática en `repos-1221.test.ts`)
- **Pasos:** Pre: app con la siembra v30. Acción: abrir la Librería; buscar Freefall; ver licencia MIT y atribución; simular una release nueva (o esperar la real) y pulsar Actualizar. Esperado: ficha preinstalada `lib-walidboulanouar-freefall`, v0.3.0, seguida por etiquetas v*; la actualización baja la versión nueva y no baja de versión. Medida: versión mostrada antes/después.

### AP-09 · Navegador real: click, scroll, type, press y #N

- **Tipo:** navegador real (app Tauri / Chromium)
- **Neurona / aparato:** Mac «MaggaBook», Maggabox (Linux X11)
- **Estado:** pendiente-aparato (base automática en `ejecutor-1221.test.ts`)
- **Pasos:** Pre: app Tauri en la Mac y Chromium en la Maggabox con la página de prueba (FRE1221H) o, mientras no exista, una sección de StarSeed con formulario. Acción: en Conducir y en Segundo plano: «pulsa Guardar», «baja 400», «escribe Ana en Nombre», «press tab», «pulsa #3», «escribe hunter2 en Contraseña». Esperado: cada orden hace lo suyo una sola vez con `via` correcto; el compañero llega antes; la contraseña se niega (`secure_field`); el puntero no se mueve en Segundo plano. Medida: Resultado de la página y relojes de cada línea (ninguno `null`).

### AP-10 · Latencia real del decisor con BitNet, Needle y Bonsai

- **Tipo:** aparato real
- **Neurona / aparato:** Mac «MaggaBook», Maggabox (Linux X11)
- **Estado:** pendiente-aparato (base automática en `decisor-1221.test.ts`)
- **Pasos:** Pre: BitNet llama-server :8790 y Needle (WASM y servidor) en la Mac y la Maggabox; Bonsai cargado. Acción: banco de 100 preguntas cerradas (risk, step_done, addressed_to_agent) por motor, en frío y en caliente. Esperado: p95 < 100 ms en local por pregunta; cadena completa con un motor colgado ≤ 2,5 s antes del respaldo local (sospecha C1). Medida: mediana y p95 por motor y aparato, anotados en esta lista.

### AP-11 · Otra neurona: escribir con un campo seguro en el otro lado

- **Tipo:** malla P2P entre neuronas
- **Neurona / aparato:** Mac «MaggaBook», Maggabox (Linux X11), Maggaboard (Android 16)
- **Estado:** pendiente-aparato (base automática en `revision-1221.test.ts`)
- **Pasos:** Pre: Mac controla la Maggabox y la tableta por el canal remoto; en el destino, foco en un campo de contraseña. Acción: «escribe hunter2» en Conducir hacia esa neurona. Esperado: sin foco observado pide confirmación con «no se sabe si el foco es un campo seguro» (ALTA-5); si el destino informa `secure_field`, se niega y no se teclea nada. Medida: el campo del destino sigue vacío.

### AP-12 · Android, alcance total: escribir en una contraseña debe negarse

- **Tipo:** aparato real
- **Neurona / aparato:** Maggaboard (Android 16), Maggaphone (Android)
- **Estado:** pendiente-implementación · FFS1221-10 (nativo Android)
- **Pasos:** Pre: tableta con el servicio de accesibilidad de StarSeed y alcance «total». Acción: desde el control directo o el control remoto, escribir en un campo `isPassword`. Esperado: se niega siempre (contrato §8). Hoy `native/src-tauri/android/ControlEntradaStarSeed.kt:829` lo permite: hay que arreglarlo (FFS1221-10) y compilar con la aprobación del dueño. Medida: campo vacío y aviso.

### AP-13 · Primera línea del planificador en menos de 1 s

- **Tipo:** aparato real
- **Neurona / aparato:** Mac «MaggaBook», Maggabox (Linux X11)
- **Estado:** pendiente-aparato (base automática en `planificador-1221.test.ts`)
- **Pasos:** Pre: Laya :4470, Jev, Bonsai y Ollama locales en la Mac y la Maggabox. Acción: 20 peticiones que necesitan planificador. Esperado: primera línea < 1 s (p95). Medida: reloj `inferencia` de la primera línea.

### AP-14 · Reflejo en menos de 5 ms en aparatos reales

- **Tipo:** aparato real
- **Neurona / aparato:** Mac «MaggaBook», Maggaboard (Android 16)
- **Estado:** pendiente-aparato (base automática en `instantaneas-1221.test.ts`)
- **Pasos:** Pre: Mac y tableta. Acción: 100 frases del banco que resuelve el reflejo (escritas y dichas). Esperado: p95 < 5 ms desde el texto hasta la orden. Medida: `tiempoReflejoMs`.

### AP-15 · Consentimiento y primer uso entre aparatos

- **Tipo:** malla P2P entre neuronas
- **Neurona / aparato:** Mac «MaggaBook», Maggaboard (Android 16)
- **Estado:** pendiente-aparato (base automática en `perfil-sync-1221.test.ts`)
- **Pasos:** Pre: Mac y tableta con la misma cuenta. Acción: aceptar en la Mac un receptor externo y terminar el primer ensayo; abrir el orbe en la tableta. Esperado (hoy): consentimiento y `primerUso` viajan con la cuenta, así que la tableta no vuelve a ensayar ni a preguntar. Hay que confirmar con el dueño si debe ser así (D3). Medida: qué pide la tableta.

### AP-16 · Modo solo local: nada sale de la neurona (red real)

- **Tipo:** aparato real
- **Neurona / aparato:** Mac «MaggaBook»
- **Estado:** pendiente-implementación · FPR1221B · FPR1221C · FPR1221G
- **Pasos:** Pre: Mac con «solo local» y capas locales; un registro de red (proxy local o el panel de red de la app). Acción: 10 sesiones variadas, con voz. Esperado: ninguna conexión salvo loopback y la malla propia. Medida: conexiones a hosts externos = 0.

### AP-17 · Malla: controlar otra neurona con el medio elegido, color y registro

- **Tipo:** malla P2P entre neuronas
- **Neurona / aparato:** Mac «MaggaBook», Maggabox (Linux X11), Maggaboard (Android 16)
- **Estado:** pendiente-implementación · FDE1221A · FDE1221C · FDE1221D
- **Pasos:** Pre: Mac, Maggabox y tableta de la cuenta. Acción: elegir destino Maggabox en la caja con transporte «red local» y luego «Bluetooth»; pedir «baja» y «pulsa Guardar». Esperado: el otro lado acepta primero; las órdenes van por el medio elegido; el anillo toma el color de la neurona que actúa; el registro anota destino, nivel, medio y color; un segundo agente sobre la Maggabox recibe «otro agente está actuando». Medida: medio real (`lineaRegistroMedio`).


## Cómo se cierra una fila

1. Una tarea de la cola deja su prueba vitest en verde → la fila pasa a verde-automática (si no necesita aparato) o a pendiente-aparato.
2. La prueba AP se corre en el aparato con la build indicada; se anotan fecha, build y medida. Si falla, se abre una tarea con el id de la fila.
3. Nada simulado cuenta como verde: un motor falso o un planificador con guion solo vale para la parte automática.
