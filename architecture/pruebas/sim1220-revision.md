# SIM1220 · revisión de los fallos del banco (20-12)

Banco ampliado en la rama `pruebas/malla-1220` sobre main `eb15c83`. Cuatro archivos nuevos, todos con funciones reales y el cable simulado:

| Banco | Archivo | Informe |
|---|---|---|
| Llamadas por Bluetooth | `src/lib/llamadas/__tests__/banco-simulacion-llamadas-ble.test.ts` | `sim1220-llamadas-ble.md` |
| Matriz por capa (7 señales × 3 capas × 3 topologías × 7 medios = 441) | `src/lib/malla/__tests__/banco-simulacion-matriz-capas.test.ts` | `sim1220-matriz-capas.md` |
| TURN, Wi‑Fi Aware, AWDL, BLE GATT/L2CAP (SIM1217E) | `src/lib/malla/__tests__/banco-simulacion-medios-nuevos.test.ts` | `sim1220-medios-nuevos.md` |
| Radios: LoRa, Meshtastic, Reticulum, fraccionado | `src/lib/network/radios/__tests__/banco-simulacion-radios.test.ts` | `sim1220-radios.md` |

Ejecución conjunta con el banco SIM1216 y las pruebas de llamadas y radios: 61 archivos en verde. Todos los números de pérdida, latencia y caudal son de la simulación, no medidas de aparatos.

Un revisor aparte copió cada `it.fails` sin el `.fails`, lo ejecutó y lo contrastó con el código. Resultado: 21 `it.fails` (no 23 como decían los informes parciales).

## Defectos confirmados (para el hilo de arreglos)

| Id | Dónde | Pruebas | Severidad | Arreglo sugerido |
|---|---|---|---|---|
| D1 | `src/lib/malla/bluetooth-directo-motor.ts:595` y `:619` | llamadas-ble: cola propia del vídeo (p95 de la voz 841 ms a 126 kb/s) y trozos ≤ 1 KiB que se vuelven a juntar en escrituras de 15,5 KB | media | Tope por escritura de vídeo (≤ una ventana, ~2,3 KiB) o volver a mirar la voz entre trozos |
| D2 | `bluetooth-directo-motor.ts:715` (`encolarVoz`) | llamadas-ble: el carril de voz tira voz para hacer sitio al vídeo | baja (latente) | Al desbordarse, tirar primero los fragmentos de vídeo |
| D3 | `src/lib/llamadas/video-datos/adaptacion.ts:243-245` | llamadas-ble: `videoBleDegradado` con voz «tardía» | media | La condición compara `r > 500 + r` y nunca se cumple: usar `retrasoMs > umbralTardiaMs`. De paso, `:219` compara bytes con milisegundos |
| D4 | `video-datos/reparto.ts:688` y `sesion-video.ts` | llamadas-ble: la pausa por tardías no está enchufada | media | Nadie fuera de las pruebas llama a `videoBleDegradado` ni a `tipoEstadoVozBle`; llevar el informe del receptor (tardías, inventado) a `Entrada` y usarlo en `paso()`. Es VOZ1217A partes 2 y 3 |
| D5 | `src/ai/astraura/mesh/constants.ts:97-98` | radios: tiempo en el aire de LONG_MODERATE (3 200 ms en la tabla, ≈6 230 por Semtech) y LONG_SLOW (4 500, ≈11 150) | **alta** | El presupuesto de duty cycle gasta el doble de lo que cree. Calcular con la fórmula (200 B + cabecera, preámbulo 16) en lugar de la tabla |
| D6 | `src/ai/astraura/mesh/sync.ts:308` | radios: un mensaje que nunca cabe en el cubo se queda en cabeza y bloquea su cola y las inferiores | media | Rechazar al encolar, o descartar con motivo, si el coste supera el cubo menos la reserva o el máximo legal |
| D7 | `src/ai/astraura/mesh/codec.ts:309`, `index.ts:213` | radios: el NACK selectivo (`missingOf` → `chunk-req`) no está cableado; con CRC malo se borra la ventana sin pedir nada (SIM1217B) | media | Emitir y atender `chunk-req`. Como el CRC cubre el mensaje entero, el reenvío útil es por trozo faltante, no por trozo corrupto |
| D8 | `src/lib/network/radios/persistencia-ui.ts:49-55` | radios: AR, CO, CL, PE y BR se ofrecen en el selector pero reciben EU_868 (869 MHz) | **alta** (regulatoria) | Asignar su región real o no transmitir mientras `conocida:false` |
| D9 | `src/lib/malla/conectores/reticulum-trama.ts:78-80` | radios: una trama HDLC más larga que el tope sale truncada como válida (tope 64 y 1 024) | baja | Estado «descartar hasta el siguiente FLAG» al pasarse del tope |

## Decisiones de producto pendientes (no son errores de código)

Marcadas en el banco como `it.fails("DECISIÓN PENDIENTE …")`. Pasan a ser `it` cuando se decida y se cambie el código.

1. **«Directo primero» también para mensajes y archivos.** Hoy `eleccion-enlace.ts:119-136` y `:180-183` (BLE1108A) ponen el TCP del router y el WebRTC por la LAN antes que el BLE directo, a propósito. El contrato `autoenrutamiento-directo-primero.md` solo cablea las órdenes de control. Con BLE a 30 ms y LAN a 25 ms, mensajes y órdenes salen por el router. Lo mismo con Wi‑Fi Aware y AWDL sin medir frente a la LAN (`planificador-vias.ts`, desempate por id, que sí es arbitrario).
2. **Cifrado obligatorio por defecto en lo privado.** Con «Exigir cifrado» apagado (decisión de compatibilidad, `datos-por-la-malla.md:312`, `red-sin-dependencias.md:176`), una trama privada o interna puede salir primero por la vía que se declara sin cifrar (`planificador-vias.ts:256`, `transporte-universal.ts:917`). Choca con `cristal/politica.ts:45` («E2E obligatorio por cualquier medio»). El canal sellado lo mitiga solo si el otro lado cifra. Es SIM1217C.
3. **Router sináptico con `e2e:false`** (`synaptic-router.ts:171-230`): `e2e` solo informa; como mínimo el motivo no debería decir «cifrado».

## Descartados por la revisión (falsos positivos)

- Vínculos con empate de `ultimoEncuentro` en 3 neuronas: cada neurona solo fusiona su copia local con la suya y en empate gana lo local a propósito (`sincronizacion-neuronas.ts:40-43`). Prueba en `it.skip` con el motivo.
- `lanaDeEnlace` siempre «ble-gatt»: es intencional (`lanas-propias.ts:206`) y nadie registra fallos de BLE. Prueba en `it.skip` con el motivo.
- La expectativa «con CRC malo, `missingOf` > 0» es dudosa por sí sola: la causa real es D7.

## Lo que aguanta (simulado)

- Fallo A de la .87: con WebRTC sana la directora nunca elige voz por datos. Fallo B: si el lado que no dirige fuerza el carril, la directora lo sigue (arreglo VOZ1216).
- Wi‑Fi fuera 20 s: la voz pasa a Bluetooth en el primer tic y la llamada nunca se da por perdida.
- Con el reparto normal (vídeo en el carril de la voz con ventana) la voz queda en 174–186 ms p95.
- En las 441 celdas de la matriz se cumplen E2E obligatorio (cuando se exige), «interno no sale de la cuenta», firma de lo público y «nada espera sin motivo».
- Relevo A→B→C: el relevo no ve lo privado ni puede confirmar con un acuse falso. Con una vía cortada a mitad, el archivo llega íntegro y la orden se ejecuta una sola vez.
- Fraccionado multiantena cifrado, cola P0–P3 con duty, México → US 902–928 (RAD1217A).

## Qué no se puede simular y va a la ronda en aparatos

Guion: `guion-ronda-aparatos-1220.md`. Lo más importante: qué cola llevó de verdad los mensajes de vídeo de 14 594 B el 17-12, el jitter y el «inventado» que oye el otro lado, los fallos A y B con dos aparatos, Wi‑Fi fuera con radios reales, por qué carril salen mensajes y órdenes con BLE y LAN a la vez (Maggabox), el relevo BLE → nativo en el Maggaphone, y Wi‑Fi Aware/Direct para vídeo y pantalla en la tableta.

## Estado tras los arreglos (20-12, rama `pruebas/malla-1220-con-arreglos`)

Rama que junta el banco con `claude/voz-1220`, `claude/rad-1220` y `claude/sim-1220`. Con esos arreglos, el banco entero
(63 archivos) da **1067 en verde, 2 omitidas y 24 pendientes**:

- **Arreglados y comprobados en el banco:** D1, D2, D3, D4 (el reparto lee `vozOtro`), D5 (LONG_MODERATE 7017 ms,
  LONG_SLOW 12 723, LONG_TURBO 1460), D6 («nunca-cabe»), D7 (CRC malo y trozo perdido piden `chunk-req`), D8 (AR, BR, CL,
  CO, PE → ANZ 915–928; sin país → UNSET y no transmite) y D9. SIM1217A: el trozo dañado de un archivo se vuelve a pedir y
  el archivo llega íntegro; un salto que estropea siempre acaba en error sin entregar nada.
- **SIM1217C** (cifrado obligatorio en lo privado, commit 5045dbbb) pasa sus dos casos; si Maggasukha decide otra cosa se
  revierte ese commit y los dos casos vuelven a `it.fails`.
- **Residuo nuevo (it.fails):** a 409 kb/s, en la cola propia del vídeo, el peor caso de la voz es 222 ms frente a 138 ms
  solo con voz (+84 ms). El p95 ya está bien (127 ms). A 126 kb/s se tira 1 paquete de voz: es capacidad (la voz ADPCM ocupa
  ~98 kb/s en el aire), se admite hasta un 2 %.
- **Inestable con carga:** «LÍMITE: el envío en curso NO se interrumpe…» (radios, usa ticks reales) falló una vez en la pasada
  conjunta y pasó 3 de 3 solo y en la pasada siguiente.
