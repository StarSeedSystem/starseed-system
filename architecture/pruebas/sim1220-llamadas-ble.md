# Banco de simulación · llamadas de voz y vídeo solo por Bluetooth y carriles de la llamada (SIM1220-BLE)

Rama `pruebas/malla-1220`. Un archivo: `src/lib/llamadas/__tests__/banco-simulacion-llamadas-ble.test.ts` (describe «SIM1220-BLE ·»).
Corre en ≈ 2 s, sin red y con reloj simulado (temporizadores falsos de vitest):
`NODE_ENV=test npx vitest run src/lib/llamadas/__tests__/banco-simulacion-llamadas-ble.test.ts`.
Tipos comprobados con `tsc` sobre ese archivo (sin errores).

**Qué es real y qué es simulado.** Se usan las funciones REALES: la bomba del Bluetooth (`crearRedBle`, `malla/bluetooth-directo-motor.ts`:
colas de control, voz y vídeo, su prioridad, el lote de varios mensajes por escritura `armarTrama` y la cubeta de 7,2 escrituras/s), los paquetes
reales de voz (`armarPaquete` con ADPCM) y los fragmentos reales de vídeo (`fragmentar`/`armarFragmento`), `ventanaBytes`/`mtuParaVentana` y
`ControlReparto` (`video-datos/reparto.ts`), la adaptación VOZ1217A-d1 (`video-datos/adaptacion.ts`), el selector de carriles y `decidirCorteEnlace`
(`carriles.ts`), `decidirAccionMedio` (`voz-datos/decision.ts`) y la reserva de la voz (`voz-datos/reserva.ts`).
Lo simulado: el cable (cada escritura tarda `42 ms de acuse + bytes / capacidad`, parada y espera), las capacidades de **126 y 409 kb/s** (números de
PRUEBA, del orden de lo que midió la radio el 17-12, no medidas), la voz con silencios (rachas de 0,8–3 s de habla y pausas de 0,3–1,2 s, con semilla), el
vídeo (4 fps, clave de 9 000 B cada 2 s, diferenciales de 2 500 B) y, en el caso 5, la espera de la voz según la carga del carril (modelo de prueba:
≈ 1,2 ciclos holgado, ≈ 3 ciclos pasado el 85 %).
Una sola pieza está copiada y no importada: la puerta de la sesión de vídeo con reparto (`sesion-video.ts`, `vaciarSalida`: el vídeo entra en el carril
de la voz solo si cabe en dos ventanas; un diferencial que llega con el anterior saliendo se tira). Son seis líneas; está dicho en el código.
**Ningún número de este informe es una medida de un aparato.**

Resultado: **23 pruebas, 15 pasan como `it` y 8 son `it.fails`** (pasan mientras el fallo real exista), **0 `todo`**.
Con el archivo también se comprobó que `voz1216.test.ts` y `llamada-ble-solo.test.ts` (motor entero) siguen en verde (17/17).

## Números de la simulación (cola de la voz: de encolar el paquete a que empieza la escritura que lo lleva)

| Capacidad | Forma de mandar el vídeo | p50 | p95 | máx. | voz tirada | mayor escritura con vídeo |
|---|---|---|---|---|---|---|
| 126 kb/s | sin vídeo (referencia) | 82 ms | 187 ms | 225 ms | 0 | — |
| 126 kb/s | carril de la voz + ventana del reparto | 90 ms | 186 ms | 250 ms | 1 | 2 335 B |
| 126 kb/s | cola propia del vídeo (`enviarVideo`) | 125 ms | **841 ms** | **990 ms** | **67** | **15 108 B** |
| 126 kb/s | cola propia con trozos ≤ 1 KiB | 187 ms | **847 ms** | **978 ms** | **103** | **15 524 B** |
| 409 kb/s | sin vídeo (referencia) | 30 ms | 191 ms | 221 ms | 0 | — |
| 409 kb/s | carril de la voz + ventana del reparto | 72 ms | 174 ms | 195 ms | 2 | 5 161 B |
| 409 kb/s | cola propia del vídeo (exploración) | 77 ms | 214 ms | 334 ms | 0 | 15 009 B |

(Semilla 1220; con la semilla 7 el carril con ventana da 183/255 ms a 126 kb/s y 149/196 ms a 409 kb/s.)
Alejarse (reparto real): objetivo del vídeo al final de cada escalón 409 → 115, 160 → 79, 60 → 0 (pausa), 30 → 0 (pausa) kb/s.
Vuelta tras pausa: se reanuda a los 5 s de volver la capacidad, con una sola pausa.

## Tabla de casos

| # | Caso | Esperado | Real | Estado |
|---|---|---|---|---|
| 1a | Solo voz, 126 y 409 kb/s | ≤ 200 ms (p95), sin pérdida | 187 / 191 ms, 0 tiradas | pasa |
| 1b | Voz + vídeo en el carril de la voz con la ventana del reparto (camino normal con Bluetooth) | p95 ≤ 200 ms, máx. ≤ solo voz + 60 ms, ≤ 2 % tirado | 174–186 ms, máx. +25 ms, 0–2 tirados | pasa |
| 1c | Vídeo por su cola propia (`enviarVideo`), voz con silencios | p95 ≤ 200 ms, nada tirado | 841 ms p95, 990 ms máx., 67 paquetes tirados a 126 kb/s | **falla** (`it.fails`) |
| 1d | Parte 3 de VOZ1217A sola: trozos ≤ 1 KiB | ninguna escritura con > 2,3 KiB de vídeo | escrituras de 15,5 KB: la bomba junta los trozos | **falla** (`it.fails`) |
| 1e | Un fragmento de vídeo grande entra en el carril de la voz | se tira vídeo, nunca voz | se tiran los paquetes de voz más viejos y el vídeo se queda | **falla, latente** (`it.fails`) |
| 2a | Permiso y MTU del vídeo por BLE (parte 1) | trozos ≤ 1 KiB; vídeo sí a 126/409, no a 30 kb/s | igual | pasa |
| 2b | `videoBleDegradado("tardia", 640 ms)` | pausa | nunca pausa (condición imposible) | **falla** (`it.fails`) |
| 2c | `videoBleDegradado("inventada", …)` | pausa desde 2 s | igual | pasa |
| 2d | `tipoEstadoVozBle` | estado de la voz que oye el otro | mira la cola propia: un silencio con cola vacía sale «inventada» | límite |
| 2e | Reparto con suelo bueno y el otro informando 80 % inventado | pausa en ≤ 3 s | `Entrada` no tiene ese dato: el vídeo sigue | **falla** (`it.fails`) |
| 2f | ¿La pausa por tardías está enchufada en la sesión o el reparto? | sí | `videoBleDegradado`/`tipoEstadoVozBle` no se usan fuera de su prueba | **falla** (`it.fails`) |
| 3a | Un único director por pareja | uno y solo uno | igual | pasa |
| 3b | Fallo A · WebRTC conectado + Bluetooth | nunca «usar-datos» | «mantener» en todo momento | pasa |
| 3c | Fallo A · selector de la directora 60 s con WebRTC sana y BLE con mejor rtt | voz en WebRTC sin moverse | igual | pasa |
| 3d | Fallo B · fuerza Bluetooth el que no dirige | los dos en el mismo carril | el seguidor aplica «forzado», la directora `seguir` y no vuelve sola a WebRTC (con dos motores enteros: `voz1216.test.ts`, en verde) | pasa |
| 3e | Fallo B · forzado que no está arriba | elección automática | WebRTC | pasa |
| 4a | Wi-Fi fuera 20 s con BLE vivo | voz a BLE al momento, vídeo en ~1 s, nunca «terminar»; al volver, voz quieta y vídeo a WebRTC | voz 0 ms, vídeo ≤ 1,5 s, «seguir»/«mantener»; vídeo vuelve dentro del umbral de 10,5 s | pasa |
| 4b | Cae el ÚNICO enlace 20 s | «reconectando», fin solo a 90 s | igual | pasa |
| 4c | Bomba real: BLE fuera y vuelta | voz «cerrado» sin acumular; al volver sale en ≤ 200 ms | igual | pasa |
| 5a | Alejarse por escalones | baja con cada escalón; pausa en ≤ 4 s sin suelo; nunca > 3 s de vídeo encima de voz atascada | igual | pasa |
| 5b | Vuelta del vídeo tras pausa | sola, desde el suelo, sin parpadeo | a los 5 s, motivo «sitio-de-nuevo», sin parpadeo en 30 s | pasa |
| 5c | Mudo sin reserva de voz | el vídeo vuelve; al hablar, la voz recupera el sitio | vuelve a los 5 s; al volver a hablar se pausa al 3.er segundo | pasa |
| 5d | Mudo con la sesión de voz viva (reserva publicada) | el vídeo no se queda el sitio de la voz | sigue en pausa | pasa |
| — | Wi-Fi fuera con el MOTOR entero (dos `MotorLlamada` y reloj simulado) | — | aquí solo se prueban las decisiones puras y la bomba | no modelado en este archivo |

## FALLOS REALES (no se han arreglado aquí; los arregla otro equipo)

1. **La voz espera detrás de escrituras de vídeo de ~15 KB en la cola propia del vídeo.**
   `src/lib/malla/bluetooth-directo-motor.ts:595` (el vídeo sale cuando la voz está vacía un instante) y `:619` (`armarTrama` llena la escritura
   hasta `maxTextoPorTrama`, ≈ 15,8 KB; el 17-12 se vieron 14 594 B). La prioridad «AUDIO > VÍDEO» es solo al elegir, no hay tope por escritura de
   vídeo y no hay forma de adelantar a una escritura en vuelo. Resultado simulado a 126 kb/s: 841 ms p95, 990 ms máx. y 67 paquetes de voz tirados
   (la cola de voz se desborda mientras espera, `:715`).
   Prueba: «FALLO REAL · vídeo por su cola propia (lo que se vio el 17-12)…».
2. **Trozos ≤ 1 KiB (parte 3 de VOZ1217A) no bastan.** La misma `:619` vuelve a juntarlos en escrituras de 15,5 KB. Hace falta además un tope por
   escritura cuando la fuente es el vídeo (p. ej. una ventana, ≤ 2,3 KiB) o volver a mirar la voz entre trozos.
   Prueba: «FALLO REAL · con trozos de vídeo ≤ 1 KiB (`MTU_VIDEO_BLE_BYTES`)…».
3. **(Latente) el carril de la voz tira VOZ para hacer sitio a vídeo.** `src/lib/malla/bluetooth-directo-motor.ts:715` (`encolarVoz` tira lo más
   viejo al pasar de `MAX_COLA_VOZ_BLE` sin mirar si es voz o vídeo). Hoy lo tapa la ventana de la sesión de vídeo; sin ella (exploración, vídeo sin
   puerta en el carril de la voz) se tiraron 116 paquetes de voz a 126 kb/s.
   Prueba: «FALLO REAL (latente) · el carril de la voz nunca tira voz…».
4. **`videoBleDegradado` no pausa nunca con voz «tardia».** `src/lib/llamadas/video-datos/adaptacion.ts:243-245`: `retrasoMs > UMBRAL_LATENCIA_VOZ_MS + retrasoMs`
   es siempre falso. Prueba: «FALLO REAL · `videoBleDegradado` pausa el vídeo con la voz «tardia»…».
5. **La pausa del vídeo no sabe nada de la voz que al OTRO le llega tarde.** `src/lib/llamadas/video-datos/reparto.ts:688` (`Entrada` de
   `ControlReparto.paso`: espera en MI carril, pérdida de fotogramas del receptor y suelo; ningún dato de tardías o inventado del otro). Y las funciones
   de la parte 1 (`videoBleDegradado`, `tipoEstadoVozBle`, `adaptacion.ts:203` y `:240`) no las llama ni la sesión de vídeo ni el reparto. Es el síntoma
   del 17-12: la pausa reaccionaba al suelo de capacidad y no a las tardías del otro.
   Pruebas: «FALLO REAL · con el suelo de capacidad bueno y el otro informando 80 % de voz inventada…» y «FALLO REAL · la pausa por tardías de la parte 1
   está enchufada…».

Límite anotado (no es fallo por sí solo): `tipoEstadoVozBle` (`adaptacion.ts:219`) mezcla unidades (`vozBytes < UMBRAL_LATENCIA_VOZ_MS`, bytes frente a
ms) y mide la cola propia; un silencio con la cola vacía sale «inventada». Si se enchufa a la pausa, tiene que leer el informe del receptor.

## Qué no se puede simular aquí y hay que medir en aparatos

- **Qué camino usó el vídeo el 17-12.** Con Bluetooth la sesión debería ir por el carril de la voz con ventana (`bytesEntrados` presente), que en la
  simulación da escrituras de ≤ 2,3 KB (126 kb/s) / ≤ 5,2 KB (409 kb/s). Las de 14 594 B solo salen en la simulación por la cola propia del vídeo (o por
  otra cosa que no se modela, p. ej. la pantalla compartida o el cifrado). Medir en la línea `video-datos reparto` y en las escrituras del carril qué
  cola lleva cada mensaje de vídeo y su tamaño.
- El acuse real por escritura (25–115 ms en la Mac, más en la tableta), las paradas de la radio, y la capacidad real L2CAP/GATT por aparato.
- El jitter y el «inventado» que oye el OTRO lado (búfer de jitter y audio real de los dos aparatos): la simulación solo mide la cola del emisor.
- Los fallos A y B con dos aparatos de verdad (rondas con WebRTC sana y forzado a mano en el lado que no dirige): aquí se cubren decisiones y, en
  `voz1216.test.ts`, dos motores en memoria.
- Wi-Fi fuera 20 s con el motor entero y las radios reales (tiempo de ICE para declarar la caída, enlace BLE que sigue vivo).
- El mudo real: si la sesión de voz en mudo sigue publicando su reserva (`fijarReservaVoz`) o la retira; la simulación prueba los dos casos.
