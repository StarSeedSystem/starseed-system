# Guion de la ronda de pruebas en aparatos reales · 20-12 (rama `pruebas/malla-1220`)

Para Maggasukha (manos) y la dirección (terminal). Todo en palabras llanas; lo que no está en las fuentes se dice como «no sé» o como «propuesta».

**Fuentes leídas:** `claude/pruebas/ronda-prueba87-1216.md` (última ronda y su continuación del 17-12), `claude/tareas-y-pruebas-1217.md` (sección 3), `catalogo-malla-completo-1130.md`, `plan-pruebas-1201.md`, `bateria-malla-completa-1118.md`, `starseed_memory_root/pruebas/catalogo-malla-1130.json` (767 pruebas), `scripts/puente/catalogo_malla.py`, `pruebas_malla.py`, `comprobaciones_prueba.py`, `banco_llamadas_logica.py`, `director_pruebas.py`, `architecture/pruebas/simulacion-malla-1216.md`, `src/components/mando/ronda-aparatos.tsx`, `src/lib/banco-llamadas/ordenes-malla.ts`.

**Aparatos (neuronas):**

| Nombre | Qué es | Notas |
|---|---|---|
| MaggaBook | Mac, app nativa | Es donde se ve Genesis y donde cae la línea `prueba-fin`. |
| Maggaboard | Tableta Samsung SM-X900, Android 16 | La que debe quedarse sin Wi-Fi de verdad. |
| Maggaphone | SM-A165M, Android 16 | Tercera punta del multisalto. |
| Maggabox | Linux x86_64, `starseed-nodo-1` | Nodo; se maneja por SSH; relevo del multisalto. |
| iPhone | posible (c15) | Solo como cámara; no hay app StarSeed para iOS en el catálogo («sin aparato»). |
| OBS | posible (c16) | Cámara virtual en la Mac. |

---

## 0. Cómo se mide en esta ronda (lee esto una vez)

**Quién hace qué**
- **Maggasukha (manos, lo mínimo):** apagar y encender el Wi-Fi de la tableta, tocar botones en pantalla, alejar o acercar un aparato, aceptar permisos y controladores (nadie lo hace por ella o por él), mirar la imagen y escuchar la voz, y decir «bien» o «mal» en voz alta cuando se le pida.
- **Dirección (terminal de la Mac, más SSH a la Maggabox):** abrir y cerrar la ronda de aparatos, lanzar las órdenes del banco, leer los registros, recortarlos a la ventana de cada prueba, guardar la evidencia y anotar.

**Reglas que no cambian** (de `plan-pruebas-1201.md` y `bateria-malla-completa-1118.md`)
- Ningún agente acepta controladores, permisos, actualizaciones ni diálogos por Maggasukha.
- No se compila «para probar» en medio de la ronda.
- El veredicto de una prueba automática sale de la línea `prueba-fin` del aparato que origina, no del conductor.
- Una prueba por pareja y por vez.
- Si no hay evidencia, no hay «bien». «Aceptada» no es «ok».

**La línea `prueba-fin`.** Los aparatos escriben (en `src/lib/banco-llamadas/ordenes-malla.ts` y `src/lib/control-remoto/prueba-control.ts`):

`prueba-fin id=<id de la orden> resultado=<ok|fallo> motivo=<motivo> destino=<8 hex> dur=<s> …`

El control añade `via-pedida`, `via-video`, `via-entrada`, `via-ordenes`, `fps`, `cuadros` y `latencia`.

Qué cuenta como «bien» (regla de `catalogo_malla.py::veredicto`):

| Familia | Cuándo da `ok` | Lo que NO da |
|---|---|---|
| Mensaje (F2) | `resultado=ok` y, si se pidió un carril, `via=` igual al pedido. Si llegó por otro, `parcial`. | Llegar sin `via=` → `ok` con «camino sin anotar». |
| Control (F4) | `resultado=ok` y `fps` ≥ 5. Con menos, `parcial`. | Abrir sin `fps` → `parcial`. |
| Archivo (F3) | **Nunca `ok` solo**: queda `parcial` («la app aún no lee la huella en el aparato que recibe»). | El `ok` de un archivo lo da la comprobación a mano del SHA-256 en los dos extremos (ver ficha M-ARCH). |
| Llamada (F5) | **Nunca `ok` solo**: queda `parcial` («la app aún no mide audio ni vídeo de cada lado»). | El `ok` de una llamada lo dan los registros de voz y vídeo de los dos lados más lo que Maggasukha ve y oye. |

Motivos que NO son fallo: `espera-permiso`, `sin-permiso`, `no-aceptado`, `apagado` → «pendiente-persona». `carril-no-disponible`, `ocupado`, `duracion`, `argumentos` → «sin-dato» (no se pudo medir).

**Aviso de formato.** `src/lib/malla/veredicto-prueba-fin.ts` espera otra forma (`prueba-fin <id> ok|fallo …`, sin `id=`), y hoy solo la usa su propia prueba (la busqué en el repo). Lo que manda para anotar es el formato con `id=… resultado=…`. No uses ese módulo para dar veredictos de esta ronda.

**Cómo se anota**
- Pruebas del catálogo (ids como `F2-MB-MX-auto`):
  1. Automática, solo si origen = Mac (mensaje, archivo y llamada) o cualquiera (control):
     `python3 scripts/puente/pruebas_malla.py catalogo correr <id>`
     Lanza la orden, espera la línea `prueba-fin`, guarda `prueba-fin.log` como evidencia y anota solo.
  2. A mano:
     `python3 scripts/puente/pruebas_malla.py catalogo anotar <id> --estado <ok|parcial|fallo|sin-dato|pendiente-persona> --nota "…" --version 0.6.1-prueba.N --evidencia <archivo>`
     El estado `ok` **exige** `--evidencia` con una línea `resultado=ok`. Para comprobaciones manuales sin línea (por ejemplo, un archivo cuyo SHA coincide), anota `parcial` y escribe en la nota el SHA de los dos lados, o pide a la dirección que decida si hace falta otra regla. No «fabriques» una línea `prueba-fin` a mano.
  3. Si falta un aparato vivo: «No es un fallo: falta el aparato».
- Comprobaciones numeradas c1–c18 (las de cada versión de prueba):
  `python3 scripts/puente/comprobaciones_prueba.py marcar <N de la prueba> cX bien|falla --nota "…" --quien director`
  (`ver <N>` las lista). El banco puede sugerir, nunca marca. La aprobación final solo la da Maggasukha en Genesis.

**Registros** (de la batería del 18-11 y de `pruebas_malla.py`)
- Mac: `~/Library/Logs/app.starseed.os/enlaces.log`, `control-neuronas.log`, `servidor-local.log`.
- Maggabox: `~/.local/share/app.starseed.os/enlaces.log` (+ `.1`) y `control-neuronas.log`; SSH con la clave `~/.ssh/starseed_nodo1` a `maggasukha@starseed-nodo-1.local` (comando completo en la batería §0).
- Tableta y teléfono: **no sé** de un camino directo a su registro. En la ronda del 17-12 «falta el registro de la tableta: sin Wi-Fi no se reenvió». Regla de este guion: cuando una prueba corra sin Wi-Fi en la tableta, **al terminar se enciende el Wi-Fi y se espera a que el registro de la tableta llegue a la Mac** (o se recoge con `adb logcat` si ya está emparejado; no hay constancia de que lo esté). Si no llega, la prueba queda «sin-dato» o «parcial» y se dice por qué.
- Líneas que se buscan en las llamadas (las vimos en la .87): `bajo-suelo rx audio-inventado=…`, `activarVozDatos(…)`, `hola-ignorado motivo=director-en-webrtc`, `sigue-al-director`, y las tardías/jitter/perd de cada lado.

---

## 1. Requisitos previos

### 1.1 Versión y arreglos que deben estar en main
Mínimo: una versión de prueba **posterior a la 0.6.1-prueba.87** que incluya, en main, con CI verde:

| Arreglo | Para qué lo necesitan estas pruebas |
|---|---|
| **VOZ1217A** (partes 1, 2 y 3) | c2–c6: voz antes que vídeo en Bluetooth, vídeo en trozos ≤ 1 KiB, pausa del vídeo por las tardías que mide el otro lado. En la .87 la voz de tableta→Mac iba con 60–99 % inventado. Pides «2 y 3»: **no sé** qué parte es cada una; comprueba que los commits de las tres partes estén. |
| **SIM1217A** | Un trozo de archivo corrupto se vuelve a pedir; los estados finales de A y B coinciden con 50 % de pérdida. |
| **SIM1217B** | Un trozo de radio con CRC malo pide reenvío. |
| **SIM1217C** | El multitrayecto respeta la privacidad por capa. |
| **SIM1217D** | Hash por fragmento de vídeo (depende de VOZ1217A). |
| **RAD1217B** | El espectrograma lee el escaneo nativo propio (Wi-Fi/BLE). **Es código nativo**: llega solo con una compilación, no por la capa web. |
| RAD1217A (recomendado) | Región de radios desde el país real (México → US 902–928) y selector de país. En esta ronda se comprueba lo que se vea. |
| NAT1217A / NAT1217B (aviso) | El pánico nativo (`tokio-rt-worker`, «cannot unwind») sigue abierto. Si la app se cierra sola, se anota (ver M-NAT). |

SIM1217E (TURN, Wi-Fi Aware, AWDL en el banco) no hace falta para los aparatos.

**Cómo comprobar que están en main (dirección):**
`git log --oneline main | grep -E "VOZ1217A|SIM1217[A-D]|RAD1217B"`
(En esta carpeta no hay git ni lo toqué: no pude comprobarlo.) La publicación web llega sola a las apps (autopublicación, sin compilar); lo nativo no. Si RAD1217B no está dentro de una compilación instalada, M-RAD no podrá dar «bien» en el escaneo nativo.

### 1.2 Versión instalada en cada aparato
En cada aparato: **Mensajes › Neuronas**. Cada neurona muestra «0.6.1-prueba.N (según su registro, informada hace N min)» y la conexión («en línea · vía red local» en la .87).
- Las cuatro deben tener **la misma N** y esa N debe ser la compilada con los arreglos nativos. Si una dice otra, se actualiza antes de empezar (nadie acepta la actualización por Maggasukha).
- «Informada hace N min» grande significa registro viejo: se espera o se reabre la app.
- Apunta N, hora y el commit web que sirve la capa (en la .87: `ff6473c950` / `a6b2fd4c89`).

### 1.3 Wi-Fi apagado DE VERDAD en la tableta
En la .87 la tableta seguía con WebRTC conectado (rtt 11 ms) cuando se creía sin Wi-Fi, así que esas pruebas no valen. Para este guion «sin Wi-Fi» significa las tres cosas a la vez:
1. Wi-Fi apagado en Ajustes de la tableta (no solo «sin internet»).
2. **Datos móviles apagados** (si tiene SIM; si no, no aplica). No sé si la tableta tiene datos, así que se mira.
3. Bluetooth encendido, sin modo avión.

Comprobación (dirección, antes de cada prueba solo-Bluetooth): en Mensajes › Neuronas, la tableta debe aparecer **«vía Bluetooth»** y no «vía red local»; y en el registro de la Mac no debe haber WebRTC conectado con la tableta (`enlaces.log`: nada de `webrtc` en estado conectado con su id, `e0b9faf2`). Si hay WebRTC, no empieces: pide a Maggasukha que revise el Wi-Fi y el modo «datos».
Al acabar el bloque, se **vuelve a encender el Wi-Fi** para recuperar el registro de la tableta.

### 1.4 Otras condiciones
- La Mac **en calma**: en la .87 tenía carga 10–12 y swap de 8,2/9,2 GB, lo que ensucia las medidas de llamada. Antes de cada bloque: sin compilaciones, sin pruebas pesadas, cerrar lo que sobre. La ronda de aparatos (ficha c18) sirve para esto.
- Pantalla de la tableta **encendida** y sin reposo durante todo el bloque: al apagarse deja de responder (robustez F12, pendiente).
- Permisos de cámara y micrófono dados en la tableta y el teléfono; control remoto: permiso encendido y controlador aceptado en cada par que se vaya a usar (lo hace Maggasukha, una vez por compilación).
- La Maggabox despierta y alcanzable por SSH.
- Batería de la tableta y del teléfono > 50 %.
- Cargador y espacio para las capturas.

---

## 2. Orden recomendado por bloques

Se agrupa por estado del Wi-Fi de la tableta y por cercanía de aparatos, para reconfigurar poco. **Duración total estimada: unas 5 h** (sin contar fallos y repeticiones). Son estimaciones mías, no medidas.

| Bloque | Qué se hace | Estado de la tableta | Duración | Pruebas |
|---|---|---|---|---|
| **B0** Preparación | Versiones, arreglos en main, calma de la Mac, abrir la ronda de aparatos, copia del catálogo | Wi-Fi **encendido** | 20 min | Requisitos §1, c18 (empezar) |
| **B1** Con Wi-Fi, en paralelo a la hora de c7 | Se **arranca el cronómetro de c7** y, mientras corre, se hace lo demás de este bloque sin cortar el enlace Bluetooth. | Wi-Fi encendido | 75 min (la hora de c7 manda) | c7, c9, c11, c12, c14, c10 (con Wi-Fi), M-RAD |
| **B2** Solo Bluetooth | Apagar Wi-Fi de verdad en la tableta, comprobar, hacer las llamadas. | Wi-Fi **apagado de verdad** | 60 min | c2, c3, c4, c5, c6, c10 (sin Wi-Fi) |
| **B3** Recuperar registros | Encender Wi-Fi, esperar el registro de la tableta, cerrar y rehacer lo que fue «sin-dato». | Wi-Fi encendido | 15 min | recogida |
| **B4** Cámaras | iPhone lejos y OBS (necesitan la Mac con cámara externa). | Wi-Fi encendido | 30 min | c15, c16 |
| **B5** Matriz mesh, capa pública | Con Maggabox, Maggaphone y tableta. | encendido (cada medio se corta según la ficha) | 90 min | M-1 … M-21 |
| **B6** Matriz mesh, capa privada | Igual que B5 en la capa privada. | ídem | 60 min | M-22 … M-42 |
| **B7** Cierre | Terminar la ronda, anotar, resumen, informe. | — | 15 min | c18 (terminar), tabla final |

Razones del orden:
- **c7 (una hora de enlace Bluetooth con Wi-Fi)** empieza primero y no se toca durante esa hora: nada de apagar el Wi-Fi, mover aparatos ni reiniciar apps. Lo demás que corre en B1 no corta el Bluetooth.
- **B2 junto**: cada vez que se toca el Wi-Fi de la tableta hay que volver a comprobar que de verdad está apagado. Se apaga una vez y se hace todo.
- **La ronda de aparatos dura como máximo 90 min desde que empieza** (`ronda-aparatos.tsx`: «no se alarga más») y por defecto 30. Para esta ronda larga hay que **cerrar y abrir otra** por bloque (B0, B2, B5), no renovar sin fin.

---

## 3. Fichas por prueba

Formato de cada ficha: **Qué se comprueba · Aparatos · Preparación · Pasos · Criterio de «bien» · Evidencia y anotación · Quién**.

### c18 · Ronda de aparatos en el panel «Pruebas»

- **Qué se comprueba:** que Genesis › Pruebas › «Ronda de aparatos» abre y cierra una ronda y que, mientras dura, nada pesado empieza en la Mac.
- **Aparatos:** MaggaBook (Genesis local). Desde otra neurona solo se ve («Se pide desde Genesis en la Mac; desde aquí solo se ve»).
- **Preparación:** director de pruebas vivo (`python3 scripts/puente/director_pruebas.py estado`); si está en pausa, la sección dice por qué.
- **Pasos:**
  1. En Genesis abre **Pruebas**, sección **Ronda de aparatos** (chip «sin ronda»).
  2. Escribe en «Para qué es (obligatorio)»: «ronda 20-12 bloque B0». Prueba antes dejarlo vacío: debe decir «Escribe para qué es la ronda».
  3. Elige «Dura» 90 min y pulsa **Empezar la ronda**.
  4. Mira el chip: «en vigor», cuenta atrás y el recuadro de la Mac: «Mac tranquila» / «Mac ocupada» / «sin medir».
  5. Pulsa **Renovar** y comprueba que no pasa de 90 min desde el inicio (si ya está en su tope, el botón se desactiva y lo explica).
  6. Pulsa **Terminar la ronda** (sin confirmación) y comprueba «sin ronda».
- **Bien:** el chip cambia según la acción; la petición aparece en la lista de peticiones con su estado; la Mac se mide y la sección no afirma «tranquila» si la medición es vieja; el motivo es obligatorio.
- **Evidencia:** captura de la sección en cada estado; en la terminal `python3 scripts/puente/director_pruebas.py estado` antes y después. (Equivalente por terminal: `pedir ronda-iniciar --nota "…" --minutos 90 --quien alex` y `pedir ronda-terminar --quien alex`.)
- **Anotar:** `comprobaciones_prueba.py marcar <N> c18 bien|falla --nota "…"`. No hay línea `prueba-fin` para esta prueba.
- **Quién:** Maggasukha pulsa y mira; la dirección lee el estado y anota. (La dirección puede abrir y cerrar rondas por terminal en los demás bloques.)

### c9 · El nombre «Maggaboard» y sin avisos viejos

- **Qué se comprueba:** que la tableta se llama «Maggaboard» en todas partes y que no queda ningún aviso o chip antiguo (el nombre viejo, versiones viejas, «actualización disponible» ya instalada).
- **Aparatos:** Maggaboard, MaggaBook, Maggaphone.
- **Preparación:** las tres en la misma N (§1.2). **No sé** cuál era exactamente el nombre viejo (en las fuentes también aparece «tablet» y «Tab»); se busca cualquier nombre distinto de «Maggaboard».
- **Pasos:**
  1. En cada aparato: Mensajes › Neuronas. La tableta aparece como «Maggaboard», con su versión y «informada hace N min».
  2. Ajustes de la propia tableta: el nombre del aparato.
  3. Señales y el Mapa: la tableta con su nombre.
  4. Abre y cierra la app de la tableta; repite 1 (no vuelve el nombre viejo).
  5. Revisa que no haya avisos de versión (por ejemplo «hay una versión nueva») que ya no apliquen.
- **Bien:** en todas partes «Maggaboard»; ningún aviso viejo.
- **Evidencia:** una captura por aparato; en la Mac, `grep -i "maggaboard\|tablet" enlaces.log` recortado a la ventana, para ver qué nombre anuncia.
- **Anotar:** `comprobaciones_prueba.py marcar <N> c9 …`.
- **Quién:** Maggasukha mira cada pantalla; la dirección compara con el registro.

### c11 y c12 · Tableta: dock y permisos

**No sé** el texto exacto de c11 y c12; la lista dice «tableta: dock y permisos». Supuesto de este guion: **c11 = dock en la tableta** y **c12 = permisos**. Si la lista de comprobaciones de la versión (`comprobaciones_prueba.py ver <N>`) dice otra cosa, vale lo que diga esa lista.

**c11 · Dock en la tableta** (la prueba equivalente de la Mac, c13, salió bien en la .87)
- **Aparatos:** Maggaboard (más la Mac para comparar).
- **Pasos:** abre Genesis en la tableta; con el puntero/dedo abajo, haz salir el dock; abre y cierra una app del dock; durante una llamada (aprovecha B1/B2) haz salir el dock y pulsa «Silenciar».
- **Bien:** el dock sale y se puede usar; la ventana de la llamada no queda tapada y «Silenciar» se puede pulsar (igual que c13 en la Mac).
- **Evidencia:** captura o vídeo de pantalla; apunta si hace falta un gesto distinto del de la Mac.

**c12 · Permisos en la tableta**
- **Pasos:** primer uso de cámara y micrófono (o revisar en Ajustes de Android: Permisos); permiso de control remoto apagado por defecto → «Aceptar y encender el control»; «Quitar permiso» corta y apaga; «Terminar» corta solo la sesión; con la pantalla bloqueada o un diálogo abierto, la entrada se rechaza.
- **Bien:** cada permiso está apagado hasta que Maggasukha lo enciende; nada se concede solo; el rechazo llega con su motivo («no autorizado», no «sin respuesta»).
- **Evidencia:** capturas de los diálogos; `control-neuronas.log`.
- **Quién:** **solo Maggasukha** toca los permisos; la dirección lee el registro.
- **Anotar:** `comprobaciones_prueba.py marcar <N> c11|c12 …`.

### c7 · Enlace Bluetooth durante una hora, con Wi-Fi encendido

- **Qué se comprueba:** que el enlace BLE entre la Mac y la tableta se mantiene una hora seguida sin bucles de «conectar y desconectar» (la señal del banco se llama `enlace-ble-hora`: «una hora seguida de registro del enlace Bluetooth con la Mac y la tablet abiertas, ya con esta versión»).
- **Aparatos:** MaggaBook y Maggaboard (Maggabox y Maggaphone pueden estar presentes; el bucle Bluetooth de la Maggabox no debe volver: BLX1118A).
- **Preparación:** las dos con Wi-Fi **encendido**, Bluetooth encendido, apps abiertas en primer plano, pantalla de la tableta sin reposo, la Mac sin dormir.
- **Pasos:**
  1. Anota la hora de inicio (UTC y local).
  2. No toques nada de los dos aparatos durante 60 min (haz B1 con otros aparatos o en otra pantalla; si cambias algo del enlace, empieza otra hora).
  3. A los 60 min, la dirección recorta el `enlaces.log` de la Mac a esa ventana.
- **Bien:** la tableta figura «enlazada» por Bluetooth toda la hora (no sé si basta con «aparece» o hace falta un indicador de enlace; el criterio exacto lo da el banco con la señal `enlace-ble-hora`); no hay ráfagas repetidas de conexión y desconexión; la versión es la nueva.
- **Evidencia:** el recorte de `enlaces.log` (y, si se quiere, el de `control-neuronas.log`) con la hora de inicio y de fin.
- **Anotar:** `comprobaciones_prueba.py marcar <N> c7 bien|falla --nota "…"`.

### c10 · Llamada tableta → Mac, con y sin Wi-Fi

- **Qué se comprueba:** que la tableta puede llamar a la Mac y la llamada se establece y se sostiene con Wi-Fi y solo con Bluetooth.
- **Aparatos:** Maggaboard (llama) y MaggaBook (contesta).
- **Preparación (con Wi-Fi, en B1):** Wi-Fi de la tableta encendido; modo de pruebas de llamadas armado en la tableta (si no, el banco rechaza con `modo-apagado`).
- **Pasos con Wi-Fi:**
  1. Maggasukha llama desde la tableta a la Mac (vídeo).
  2. En la Mac, contestar; esperar 60 s; colgar desde la Mac.
  3. Alternativa de la dirección: `python3 scripts/puente/banco_llamadas.py serie --esc tableta-llama --rep N` (la tableta llama por orden y contesta la Mac; cuelga la Mac a los 30 s). Ojo: ese escenario está marcado «simulado» en el banco (no vale como prueba de Bluetooth).
- **Preparación (sin Wi-Fi, en B2):** §1.3 cumplido y comprobado.
- **Pasos sin Wi-Fi:** igual que arriba, con la tableta sin Wi-Fi. Dura al menos 2 min y la cuelga la Mac.
- **Bien:** la conexión de la llamada se establece en ≤ 20 s después de contestar (`CONECTA_S = 20` del banco); sin «La llamada falló» y sin «Reconectando…» mantenido; sin Wi-Fi la ventana dice «vía Bluetooth directo».
- **Evidencia:** recorte de `enlaces.log` de la Mac; recorte del registro de la tableta (se recupera en B3); `prueba-fin` si se usó el banco.
- **Anotar:** `comprobaciones_prueba.py marcar <N> c10 …` (una vez por variante: con y sin Wi-Fi).

### c2 – c6 · Llamadas solo por Bluetooth (voz, vídeo, mudo, alejar)

No tengo el texto exacto de c5 y c6. Las señales del banco (`comprobaciones_prueba.py`) y la agrupación que me diste dan este reparto **supuesto**; si la lista de la versión dice otra cosa, vale esa:

| Id | Qué | Señal del banco |
|---|---|---|
| c2 | Voz sin cortes | `voz-sin-corte` |
| c3 | Vídeo ligero sin negro, ≥ fps mínimos por Bluetooth | `video-sin-negro`, `video-fps-ble` (escenario `ble-video-2min`: 2 min, cuelga la Mac) |
| c4 | Mudo / silencio: el vídeo no se pausa por «mudo» | `video-sin-pausa-mudo` (escenario `mudo-camara`) |
| c5 | Vídeo pausado por poco ancho: avisa y vuelve | `video-pausa-ancho` |
| c6 | Alejar: con el enlace justo, la voz sigue limpia | `voz-limpia-lejos` |

- **Aparatos:** MaggaBook y Maggaboard (Wi-Fi apagado de verdad, §1.3). Las 3 llamadas de la ronda del 17-12 también las tenía así; ahora esperan VOZ1217A.
- **Preparación:** Mac en calma; ronda de aparatos abierta; registros recortables; apunta la hora de inicio de cada llamada (UTC).
- **Pasos (una llamada larga de unos 5–6 min, con pausas para cada comprobación):**
  1. **c2/c3 (0:00–2:00):** llama Mac→tableta (o desde la tableta si la dirección lo quiere) con vídeo. Sin tocar nada. Cuelga la Mac a los 2:00.
  2. **c4 (segunda llamada, 2 min):** con la llamada en marcha, a los 20 s silencia el micrófono en los dos lados y a los 50 s lo reactiva (es el guion de `mudo-camara`). El vídeo no debe pausarse por el mudo.
  3. **c5:** deja el vídeo en el enlace justo (déjalos a la distancia que lo permita) hasta que aparezca «la señal solo alcanza para la voz»; luego vuelve al ancho normal y mira que el vídeo se reanude.
  4. **c6 (alejar):** Maggasukha **aleja** poco a poco la tableta de la Mac (puertas, otra habitación) hasta que el enlace esté justo y vuelve a acercarla. No sé a qué distancia empieza a degradarse el Bluetooth del SM-X900; se anota la distancia aproximada.
  5. Cuelga. Enciende el Wi-Fi (B3) y recupera el registro de la tableta.
- **Qué debe verse («bien»):**
  - Conecta y aguanta, «vía Bluetooth directo», sin «La llamada falló» ni «Reconectando…».
  - **Voz tableta → Mac** (era el fallo de la .87): paquetes tardíos bajos y jitter por debajo del tope de 640 ms; `audio-inventado` bajo (en la .87, 60–99 % durante ~70 s era «mal»; 3–21 % cuando el vídeo se pausaba era «mejor»). **No hay umbral fijado en las fuentes**; propuesta: «bien» si no hay más de 10 s seguidos con `inventado` > 50 % y la ventana no dice «en silencio» sostenido.
  - **Voz Mac → tableta:** cola de salida de la Mac sin esperas de segundos (la .87 tenía 2,4–4,7 s y tiraba 113–160 tramas).
  - **Vídeo:** el mensaje de vídeo más grande por el carril Bluetooth **≤ ~1 KiB por trozo** (en la .87 se vieron hasta 14 594 B). La voz se escucha antes que el vídeo (el vídeo se pausa si la voz sufre, por las tardías del **otro** lado).
  - **Mudo/pausa:** el vídeo no se pausa por silenciar; sí se pausa «por poco ancho» y la imagen no queda en negro.
  - **Alejar:** al estar justo, el vídeo se pausa y la voz queda limpia; al acercarse, vuelve.
- **Evidencia:** recortes de `enlaces.log` de la Mac y del registro de la tableta (B3) de cada ventana; busca `bajo-suelo rx audio-inventado`, `tardías`, `jitter`, `perd`, y el tamaño de los mensajes de vídeo. Captura de la ventana de la llamada con el aviso.
- **Anotar:** `comprobaciones_prueba.py marcar <N> c2 … c6 bien|falla --nota "…"`. Las llamadas forzadas a un carril no se lanzan con `catalogo correr`: la app solo confirma `auto` y `cuenta` en las órdenes (el resto da `carril-no-disponible` → «sin-dato»). El banco `ble-video-2min` existe pero está marcado «simulado»; sirve para ensayar, no para dar «bien».
- **Si falta el registro de la tableta:** anota «sin-dato» o «parcial» con la razón (como el 17-12); no marques «bien» con un solo lado.
- **Quién:** Maggasukha apaga/enciende el Wi-Fi, llama, silencia, aleja y pone «bien/mal» a lo que ve y oye; la dirección arma el modo de pruebas, recorta y anota.

### c14 · Botón de cámara

- **Qué se comprueba:** el botón de cámara de la ventana de llamada: apaga y enciende la cámara de la Mac y de la tableta, y cambiar de cámara conserva la elección (señales `camara-abre`, `camara-cambia`, `camara-conserva`).
- **Aparatos:** MaggaBook y Maggaboard (la llamada puede ser con Wi-Fi; se aprovecha B1).
- **Pasos:**
  1. En una llamada con vídeo, apaga la cámara de la Mac a los ~60 s y enciéndela a los ~75 s (guion de `mudo-camara`).
  2. Repite en la tableta.
  3. Cambia a la otra cámara (frontal/trasera en la tableta; en la Mac, otra cámara si hay).
  4. Cuelga y vuelve a llamar: la cámara elegida se conserva.
- **Bien:** el botón cambia de estado a la primera; la otra punta ve «cámara apagada», no un cuadro negro congelado; al encender, vuelve la imagen; la llamada no se cae.
- **Evidencia:** captura del botón en cada estado y recorte de registro de la ventana.
- **Anotar:** `comprobaciones_prueba.py marcar <N> c14 …`.

### c15 · Cámara del iPhone, lejos

- **Qué se comprueba:** que la Mac puede usar la cámara de un iPhone (Calidad › Cámara: «cambiar a la del iPhone y volver») aunque el iPhone esté lejos.
- **Aparatos:** MaggaBook y un iPhone **que Maggasukha aporte**. No sé si existe aún un modo propio de StarSeed para iPhone (el catálogo dice «sin aparato» para iOS); lo más probable es la «Cámara de continuidad» de macOS. **No inventamos esa ruta: Maggasukha dice qué usa.**
- **Pasos:** en una llamada (o en la vista previa), Calidad › Cámara → elige la del iPhone; comprueba imagen; aleja el iPhone (otra habitación, siempre dentro del alcance posible); acerca; vuelve a la cámara de la Mac.
- **Bien:** el selector muestra la cámara del iPhone (en una prueba anterior el selector salía vacío); la imagen llega; al alejarse, el vídeo se degrada o se pausa con aviso, no se congela en negro ni cierra la llamada; volver a la de la Mac funciona.
- **Evidencia:** capturas del selector y de la imagen; recorte de registro de la Mac.
- **Anotar:** `comprobaciones_prueba.py marcar <N> c15 …`. Si no hay iPhone: «sin-dato, falta aparato» (no cuenta como fallo).

### c16 · OBS como cámara virtual

- **Qué se comprueba:** que la cámara virtual de OBS se ve como una cámara más en Calidad › Cámara y su imagen llega a la otra punta.
- **Aparatos:** MaggaBook (OBS instalado con la cámara virtual iniciada), Maggaboard o Maggaphone como destino.
- **Pasos:** abre OBS y «Iniciar cámara virtual»; en una llamada, Calidad › Cámara → elige la de OBS; en la otra punta, mira la imagen; cambia de escena en OBS y comprueba que cambia; detén la cámara virtual y vuelve a la cámara de la Mac.
- **Bien:** aparece en el selector, la imagen llega sin negro y el cambio de escena se ve; al detener OBS la app no se rompe.
- **Evidencia:** capturas de las dos pantallas; registro de la Mac.
- **Nota:** no sé si la app de macOS tiene permiso para ver cámaras virtuales; si no aparece, es el primer sospechoso. Si no hay OBS: «sin-dato».
- **Anotar:** `comprobaciones_prueba.py marcar <N> c16 …`.

### M-RAD · Router › Radios y espectro (región México, escaneo nativo)

- **Qué se comprueba:** (1) la región por defecto sigue la región real del aparato (México → US 902–928; en la .87 salía «EU 868» y «Europa (UE)»), con selector de país (RAD1217A); (2) el espectrograma recibe lecturas reales del propio aparato (Wi-Fi/BLE) sin pasar por simulación (RAD1217B).
- **Aparatos:** MaggaBook (app nativa). Si se puede, también la tableta.
- **Preparación:** compilación con RAD1217B instalada (§1.1). Anota si la Mac está en México (sí).
- **Pasos:**
  1. Abre Router › **Radios y espectro** (aparece «Radios por antena»).
  2. Región LoRa y Región Wi-Fi: mira lo que marcan por defecto. Debe decir región de Estados Unidos / 902–928 MHz (el valor de México). Cambia el país con el selector y mira que el país **se guarda** sin romper el campo «País / LAN CIDR».
  3. «Qué mira el detector»: debe decir que lee el escaneo del propio aparato, y no solo «desde Genesis local».
  4. Espectrograma en cascada **sin** pulsar «Simulación»: debe mostrar lecturas reales con su etiqueta, y no el aviso «sin lecturas reales».
  5. Pulsa la simulación: debe ir con la etiqueta «SIMULACIÓN» y detenerse al parar.
  6. «Mis antenas» y presets: LONG_FAST con SF11, 250 kHz, CR 4/5, 1,07 kbit/s teóricos y −131,5 dBm (valores de la .87 que no deben cambiar sin razón).
  7. Mira que **la app no se cierre sola** durante esta sesión (ver M-NAT).
- **Bien:** región correcta y editable; lecturas reales con etiqueta honesta; la simulación sigue marcada como tal; los presets coinciden.
- **Evidencia:** capturas de cada paso; recorte de `control-neuronas.log` de la Mac.
- **Límites ya conocidos (no son fallo de esta prueba):** perfiles Wi-Fi legales solo para UE, EE. UU. y JP (MX, BR, AR y otros necesitan la fuente de su regulador); falta el interruptor DFS por antena; `pushToOpenwisp` sigue sin enviar la NetJSON; el detector y `manual.ts` deciden en dos sitios.
- **Anotar:** como son mejoras de interfaz con id de tarea, anota en la nota del informe: «RAD1217A: bien/mal», «RAD1217B: bien/mal». No hay línea `prueba-fin`.

### M-NAT · Pánico nativo (vigilancia, no una prueba aparte)

- Durante toda la ronda, la dirección vigila si aparece un informe nuevo `starseed-native-*.ips` (hubo del 12, 13, 14, 15 y 17-12; el último: «panic in a function that cannot unwind» en `tokio-rt-worker`, ocho segundos después de «web-vigia recarga motivo=sin-latido»).
- Si la app se cierra sola: anota hora, qué se hacía y envía el informe (ver §5). Sigue abierto en NAT1217A/B; necesita compilación aprobada por Maggasukha.

---

## 4. Matriz mesh por capa

### 4.1 Qué se cruza
**2 capas × 3 topologías × 7 formatos = 42 celdas**, con la Maggabox, el Maggaphone y la tableta (y la Mac como origen de las órdenes).

- **Capa pública / privada** (la «interna» del código —solo la misma cuenta— queda fuera de esta ronda). Lo que dice la simulación (`simulacion-malla-1216.md`):
  - **Privada:** extremo a extremo y firmada. No debe viajar por ningún medio sin cifrar; el relevo solo ve texto cifrado.
  - **Pública:** firmada, sin cifrar.
  - **No sé** dónde se elige la capa en la interfaz de cada formato (no aparece en las fuentes que leí). Si la interfaz no la deja elegir, la dirección la fija según el tipo de contenido o cuenta y lo anota en la evidencia. Si no se puede forzar, esa celda queda «sin-dato» y se avisa.
- **Topologías:**
  - **Directo:** un salto (Mac→Maggabox, Mac→teléfono, Mac→tableta…).
  - **Multisalto:** Mac → Maggabox → teléfono, es decir **la Mac no puede llegar directo al teléfono**. En el catálogo eso es el carril `rele` («que no haya camino directo entre los dos», a cargo de una persona: `quien=persona`). **Cómo quitar el camino directo no está en las fuentes.** Propuestas, sin probar: (a) teléfono con Wi-Fi y Bluetooth apagados y conectado a la Maggabox por otra vía (si la hay); (b) teléfono pegado a la Maggabox y la Mac fuera de su alcance Bluetooth y en otra red; (c) teléfono con datos móviles y la Mac y la Maggabox en la LAN, usando el relevo por la cuenta. Elige una, anótala, y comprueba en el registro que la ruta tiene la Maggabox en medio.
  - **Multitrayecto:** dos caminos a la vez (Wi-Fi + Bluetooth, por ejemplo). Se prueba con Wi-Fi y Bluetooth encendidos entre la misma pareja; luego se corta el rápido (Wi-Fi) a mitad y el otro debe seguir (SIM1217C: respeta la privacidad por capa).
- **Formatos:** archivos, mensaje, voz, vídeo, pantalla, control remoto, sincronía.

### 4.2 Qué existe ya y qué es a mano

| Formato | ¿Orden automática? | Id del catálogo (ejemplos) | Qué mide hoy la línea |
|---|---|---|---|
| Mensaje | `prueba-mensaje`, solo desde la Mac | `F2-MB-MX-auto`, `F2-MB-TF-auto`, `F2-MB-TB-auto`; relevo: `F2-MB-TF-rele` (persona) | `via=` real |
| Archivo | `prueba-archivo`, solo desde la Mac (1 MiB, 15 s) | `F3-MB-MX-auto`, `F3-MB-MX-cuenta`, `F3-MB-MX-rele`, `F3-MB-MX-reanudar` | **No mide la huella del destino**: da `parcial` |
| Voz y vídeo | `prueba-llamada`, solo desde la Mac | `F5-MB-MX-auto`, `F5-MB-TF-auto`, `F5-MB-TB-auto`; relevo: `F5-MB-TF-rele` | Abre; **no mide audio ni vídeo de cada lado**: `parcial` |
| Pantalla | Sin orden propia. | `F9-MB-grupo` (compartir pantalla o control con las otras tres a la vez) | Mano + registro |
| Control remoto | `prueba-control`, desde cualquier neurona | `F4-MB-TF-auto`, `F4-TF-MX-auto`, `F4-MB-TF-rele` (persona) | `fps`, `via-*` reales |
| Sincronía | Sin orden. En el catálogo, la sincronía de cerebros (`F8-MB-TF-cerebro`, etc.) | `F8-…-cerebro` (dirección) | Mano + registro |

Los otros carriles que la orden acepta (`lan-tcp`, `ble-gatt`, `ble-l2cap`, `wifi-direct`, `wifi-aware`) la app **no los confirma** (solo `auto` y `cuenta`): daría `carril-no-disponible`. Por eso «forzar» un carril se hace a mano, cortando medios (Wi-Fi, Bluetooth) y mirando el `via=` real.

### 4.3 Formato común de cada celda `M-<n>`
- **Aparatos:** el par origen→destino que se indica en cada subbloque.
- **Preparación:** capa, topología, medios encendidos/apagados, Mac en calma, ronda abierta.
- **Pasos:** el que figura en la tabla de formatos de abajo.
- **Bien:** el criterio de la tabla de formatos, más lo de la capa:
  - **Privada:** el registro del relevo no muestra el contenido; no hay envío por ningún medio sin cifrar; otro destinatario no puede abrirlo.
  - **Pública:** llega firmado.
- **Evidencia:** la línea `prueba-fin` (cuando la orden existe) y recortes de registro de los dos aparatos y del relevo (la Maggabox, por SSH).
- **Anotar:** `catalogo anotar` con el id más parecido y una nota con la capa y la topología (el catálogo no tiene campo de capa: queda en la nota); o `catalogo correr` si es automática.

### 4.4 Pasos y criterio por formato (aplican a todas las celdas)

| Formato | Pasos exactos | «Bien» |
|---|---|---|
| **Mensaje** | `python3 scripts/puente/pruebas_malla.py catalogo correr F2-MB-MX-auto` (o a mano, un mensaje corto desde Mensajes). | Llega **una vez**, con acuse; `via=` es el esperado (si se forzó); en multisalto el relevo no ve el texto en privado. |
| **Archivo** | `catalogo correr F3-MB-MX-auto` (1 MiB) y a mano uno de ~700 KB. Con `sha256sum` (Linux) / `shasum -a 256` (Mac) compara origen y destino. Después corta el medio a mitad (Wi-Fi 20 s) y comprueba que se reanuda sin empezar de cero. | SHA-256 **idéntica** en los dos lados; sin archivo incompleto; si se corta, reanuda; con pérdida alta falla **diciendo por qué** (nunca entrega un archivo corrupto). |
| **Voz** | Llamada solo de voz del par; 2 min. | Se oye en los dos sentidos; en registro, sin 60–99 % de inventado sostenido. |
| **Vídeo** | Llamada con vídeo del par; 2 min. | Imagen en los dos lados, sin negro; si el ancho no alcanza, se pausa con aviso. |
| **Pantalla** | `F9-MB-grupo` desde la Mac o compartir pantalla de una neurona a otra. | La otra pantalla se ve; 1–5 cuadros por segundo o más; se puede terminar. |
| **Control remoto** | `catalogo correr F4-MB-TF-auto` (15 s; se necesita permiso encendido y controlador aceptado, lo hace Maggasukha). | `resultado=ok` con `fps` ≥ 5 (hacia Android se esperan 59–91 cuadros en 15 s; hacia computadoras, en la .86, solo 3–14: VID1130F). |
| **Sincronía** | Cambia un dato de cuenta (o un cerebro) en un aparato y mira que aparece en el otro: `F8-MB-TF-cerebro` o ajustes de cuenta. | El cambio llega a todas las neuronas, en cualquier orden converge igual, sin duplicados. |

### 4.5 Las 42 celdas (ordenadas para no reconfigurar)

Convención: **P** = pública, **R** = privada. **D** directo, **S** multisalto (Mac → Maggabox → teléfono), **T** multitrayecto.
Los números de celda: B5 (pública) `M-1…M-21`; B6 (privada) `M-22…M-42`.

| Subbloque | Topología | Preparación común | Celdas pública / privada (los 7 formatos) | Aparatos |
|---|---|---|---|---|
| **a** Directo, LAN | D | Todos con Wi-Fi, mismo router; nada de relevo. | M-1…M-7 / M-22…M-28 | Mac→Maggabox; Mac→teléfono; Mac→tableta |
| **b** Directo, Bluetooth | D | Wi-Fi apagado **de verdad** en tableta y teléfono (§1.3). Mac y Maggabox con Bluetooth. | (se repiten solo los formatos que caben: mensaje, archivo pequeño, voz, control) | Mac→tableta; Mac→teléfono |
| **c** Multisalto | S | Quitar el camino directo Mac→teléfono (ver §4.1). Comprobar la ruta con la Maggabox en medio. | M-8…M-14 / M-29…M-35 | Mac→(Maggabox)→teléfono |
| **d** Multitrayecto | T | Wi-Fi y Bluetooth encendidos en la pareja; luego cortar el Wi-Fi a mitad de cada envío. | M-15…M-21 / M-36…M-42 | Mac↔tableta y Mac↔Maggabox |

Cada celda se anota con la capa y la topología en la nota. Los resultados esperados vienen de la simulación (172 casos en verde), pero **todos los números de pérdida y latencia de aquella tabla son de la simulación, no de un aparato real**: aquí se mide por primera vez en real.

Lo que probablemente falle o salga «parcial» (conocido, no sorpresa):
- Archivos y llamadas: `parcial` siempre por la regla actual (sin huella ni medida de audio/vídeo del destino).
- Control hacia computadoras: fluidez baja (VID1130F).
- Voz por Bluetooth: ver c2–c6.
- Multisalto por `rele`: el catálogo lo marca «persona»; sin orden automática.
- Pérdida alta (50 %): honestamente falla; los estados finales de A y B deberían coincidir con SIM1217A.
- TURN, Wi-Fi Aware y AWDL no están modelados; Wi-Fi Directo en Linux depende de la tarjeta.

---

## 5. Tabla final de resumen y qué hacer si algo falla

### 5.1 Resumen (se rellena durante la ronda)

| Prueba | Qué es | Bloque | Quién la corre | Evidencia | Estado |
|---|---|---|---|---|---|
| c18 | Ronda de aparatos en Pruebas | B0 / B7 | Maggasukha pulsa; dirección lee | capturas + `director_pruebas.py estado` | |
| c7 | Enlace Bluetooth una hora, con Wi-Fi | B1 | Maggasukha deja quieto; dirección recorta | `enlaces.log` 60 min | |
| c9 | Nombre «Maggaboard», sin avisos viejos | B1 | Maggasukha mira; dirección compara | capturas + `enlaces.log` | |
| c11 | Tableta: dock (supuesto) | B1 | Maggasukha | captura/vídeo | |
| c12 | Tableta: permisos (supuesto) | B1 | **Solo Maggasukha** | capturas + `control-neuronas.log` | |
| c14 | Botón de cámara | B1 | Maggasukha | captura + registro | |
| c10 | Llamada tableta→Mac, con y sin Wi-Fi | B1 y B2 | Maggasukha llama; dirección registra | `enlaces.log` ambos lados | |
| M-RAD | Router › Radios y espectro (México, escaneo nativo) | B1 | Maggasukha mira; dirección captura | capturas + `control-neuronas.log` | |
| c2 | Bluetooth: voz | B2 | Maggasukha | registros dos lados | |
| c3 | Bluetooth: vídeo | B2 | Maggasukha | registros dos lados | |
| c4 | Bluetooth: mudo | B2 | Maggasukha | registros dos lados | |
| c5 | Bluetooth: pausa por ancho (supuesto) | B2 | Maggasukha | registros dos lados | |
| c6 | Bluetooth: alejar | B2 | Maggasukha | registros dos lados | |
| c15 | Cámara del iPhone, lejos | B4 | Maggasukha (iPhone) | capturas | |
| c16 | OBS como cámara virtual | B4 | Maggasukha | capturas | |
| M-1…M-21 | Matriz pública (D, S, T × 7 formatos) | B5 | Mixto | `prueba-fin` + registros | |
| M-22…M-42 | Matriz privada (D, S, T × 7 formatos) | B6 | Mixto | `prueba-fin` + registros | |
| M-NAT | Informe nuevo `starseed-native-*.ips` | toda la ronda | Dirección | lista de informes | |

### 5.2 Si algo falla: qué se manda y a quién

Regla: **nadie arregla en medio de la ronda**. Se anota «fallo» (o `falla`), se guarda la evidencia y se pasa al siguiente. Los arreglos se abren como encargo al enjambre con la evidencia y no se compila en medio.

| Si falla… | Registro y capturas que se mandan |
|---|---|
| Versiones o nombre (c9, c17) | Capturas de Mensajes › Neuronas de cada aparato; `enlaces.log` de la Mac recortado. |
| Llamadas Bluetooth (c2–c6, c10) | `enlaces.log` de la Mac y registro de la tableta de la ventana (con hora UTC de inicio y fin); líneas `bajo-suelo`, `audio-inventado`, `tardías`, `jitter`, tamaño de mensajes de vídeo, `activarVozDatos`, `hola-ignorado`; captura de la ventana; si había WebRTC (prueba inválida). |
| Cámara, iPhone, OBS (c14–c16) | Captura del selector Calidad › Cámara; registro de la Mac. |
| Radios y espectro | Capturas de cada paso, `control-neuronas.log`, si usó «SIMULACIÓN», país y región mostrados. |
| Matriz mesh | La línea `prueba-fin` (`prueba-fin.log` de la evidencia), `enlaces.log` de origen, destino y del relevo (Maggabox por SSH), SHA-256 de origen y destino (archivos), capa y topología. |
| Control remoto | Línea `prueba-fin` con `via-*` y `fps`; `control-neuronas.log`; motivo del rechazo. |
| App se cierra sola | Hora, qué se hacía, el informe `starseed-native-*.ips`, y el `enlaces.log` de ese minuto. Va a NAT1217A/B. |
| Ronda de aparatos (c18) | Captura de la sección y `director_pruebas.py estado`. |
| Maggabox no contesta | `journalctl --user` y `enlaces.log` por SSH; versión instalada. |

Informe final de la ronda (de `plan-pruebas-1201.md` §3): al canal principal, **una tabla y una frase, sin jerga**. Incluye N de la versión, cuántas bien/parcial/fallo/sin-dato y cuáles quedaron «sin aparato» (no cuentan como fallo).

### 5.3 Lo que no sé y hay que decidir antes de empezar
1. Qué es exactamente VOZ1217A «2 y 3» y cuál es la N de la compilación que los trae (sin eso, §1.2 no se puede cerrar).
2. Texto exacto de c5, c6, c11, c12, c15, c16; el reparto del guion es un supuesto.
3. Cómo elegir la capa pública/privada en cada formato desde la interfaz.
4. Cómo quitar de verdad el camino directo para el multisalto.
5. Si la tableta tiene datos móviles y cómo se recupera su registro sin Wi-Fi (en la .87 no se reenvió).
6. Umbral numérico de «voz sin cortes» (hoy no fijado: se propone ≤ 10 s seguidos con inventado > 50 %).
7. Si hay compilación nativa con RAD1217B y los arreglos del pánico (si no, M-RAD no cierra).
