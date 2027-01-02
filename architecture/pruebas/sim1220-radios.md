# SIM1220-RADIOS · radios y señales de baja capacidad

Archivo: `src/lib/network/radios/__tests__/banco-simulacion-radios.test.ts` (describe «SIM1220-RADIOS · …»).
Comando: `NODE_ENV=test npx vitest run src/lib/network/radios/__tests__/banco-simulacion-radios.test.ts` (≈ 1 s, sin red, determinista).

**Resultado: 72 pruebas → 62 pasan · 8 `it.fails` (fallos reales) · 2 `it.todo` (no modelado).**

**Real vs simulado.** Reales: `fraccionado.ts` (reparto, FEC, AES-GCM, ECDSA), códec de tramas con CRC-16 y `Reassembler`, el `drainOnce` de `sync.ts`
(cola P0–P3, cubo de aire, ventana legal), `regulacion.ts`, región por país, presets y tiempo en el aire, `viabilidad` del cristal, router sináptico,
HDLC/KISS/paquetes de Reticulum y exportadores de Meshtastic/Reticulum. Simulados: el reloj (relojes falsos de vitest), las pérdidas y la antena maliciosa.
Ningún número de tiempo o pérdida es una medida de aparato.

## Tabla de casos

| # | Caso | Esperado | Real | Estado |
|---|---|---|---|---|
| 1a | Archivo de 2 KB por LoRa+BLE+Wi-Fi, capa pública | reparte por las 3 antenas, reensambla íntegro, manifiesto firmado + SHA-256 | igual (Wi-Fi lleva casi todo) | pasa |
| 1b | Trozos LoRa por el códec real (CRC, 200 B) con trama perdida y reenvío selectivo | el conjunto se reensambla | igual | pasa |
| 1c | Cae una antena (cualquiera de 3), públ. y priv. | con FEC k=2 sigue; sin FEC falla con motivo y trozos que faltan | igual | pasa |
| 1d | Caen 2 antenas con FEC | falla con motivo, sin inventar | «la paridad no alcanza» | pasa |
| 1e | Capa privada nunca en claro | ni trozos ni manifiesto contienen el texto; sin sha256 ni firma; clave ajena/sin clave no abre | igual | pasa |
| 1f | Antena radioaficionado en capa privada | queda fuera (aviso) | igual; en pública sí entra | pasa |
| 1g | Antena maliciosa altera su fracción (priv./púb., con y sin FEC) | se detecta; no entrega contenido | GCM («integridad», y el trozo apunta a su antena por la asignación) / SHA-256; la FEC no lo «corrige» | pasa |
| 1h | Trozos intercambiados, de otro flujo, recortados; manifiesto alterado | rechazo | igual (AAD con id de flujo; firma) | pasa |
| 2a | Topes legales por región | EU_868 10 % (869,4–869,65), UA_868 1 %, US sin duty | igual. **Nota:** el «EU 868 al 1 %» del encargo es la sub-banda 868,0–868,6; el código sigue al firmware (10 %) | pasa |
| 2b | Cola: P0 adelanta a P3; P1/P2 por orden; P3 espera cubo | orden P0,P1,P2; P3 tras ~100 s | igual | pasa |
| 2c | Inundación P1 10 min (EU 2 %; US 4 %) | aire ≤ cubo, reserva P0 intacta, P0 sale al instante | igual | pasa |
| 2d | UA_868 1 % con cubo libre, 2 h | ≤ 36 000 ms por ventana de 1 h; reanuda al deslizar | igual | pasa |
| 2e | Envío en curso y llega P0 | (límite) no se interrumpe: espera al final del mensaje (hasta 24 trozos) | igual | límite |
| 2f | Región UNSET | TX bloqueada con motivo | igual | pasa |
| 2g | Aire estimado por trozo vs fórmula Semtech (200 B) | no subestimar | LONG_MODERATE 3 200 < 6 230 ms; LONG_SLOW 4 500 < 11 150 ms | **FALLO REAL ×2** |
| 2h | Mensaje que nunca cabe en el cubo | se descarta/trocea y no bloquea | se queda en la cabeza y bloquea su clase | **FALLO REAL** |
| 2i | US 915 dwell time | tope por transmisión | no modelado (`dentroDeLey` no mira la duración); LONG_FAST 200 B = 1,68 s | no modelado |
| 3a | CRC malo (SIM1217B), hoy | documentar | el CRC va en cada trozo pero cubre el mensaje; se comprueba al completar; ventana borrada, `missingOf`=[] , sin NACK | documentado |
| 3b | CRC malo → pedir reenvío | ventana conservada / reenvío | no | **FALLO REAL** |
| 3c | NACK `chunk-req` cableado | `missingOf` usado en producción | solo en pruebas; `chunk-req` ni se emite ni se atiende | **FALLO REAL** |
| 4a | México | LoRa US 902–928, Wi-Fi US, no EU 868 | igual; hasta el canal (US LongFast ranura 20 = 906,875 MHz) | pasa |
| 4b | España/Europa, JP, país desconocido | EU_868 / JP; desconocido → EU pero `conocida:false` | igual | pasa |
| 4c | Países del selector | todos con región conocida | AR, CO, CL, PE, BR → EU_868 `conocida:false` | **FALLO REAL** |
| 5 | LONG_FAST SF11/250 kHz/CR 4/5 | 1 074 bit/s; 1,68 s por 200 B; kbps de PRESET_SPECS = fórmula | igual | pasa |
| 5b | Veto por tamaño y llamada en LoRa | >1 600 B y toda `llamada` vetadas (motivo `lora`) | igual (por Wi-Fi/BLE sí) | pasa |
| 5c | Voz por LoRa | detector y cristal coinciden | el detector juzga la voz «apta» solo por tasa nominal en US; el cristal la veta; con latencia de 1,68 s pasa a «no apta» | límite documentado |
| 5d | Exportación Meshtastic | CLI, ranura, topes de saltos y potencia | igual | pasa |
| 6a | Reticulum MTU 500 | 500 B pasan (incluso todo escapado); 501 B se rechaza al leer y al tramar | igual | pasa |
| 6b | Anuncio / saltos | ida y vuelta, tipo 2, tope 128 saltos | igual | pasa |
| 6c | IFAC | bit IFAC en paquete → «no soportado»; la CONFIGURACIÓN IFAC se exporta sin escribir la frase | igual | límite (paquetes) / pasa (config) |
| 6d | HDLC cortado en cualquier punto (todas las posiciones, 400 cortes en 3 trozos, byte a byte) | siempre las mismas tramas | igual | pasa |
| 6e | Byte perdido / cierre y apertura perdidos | la trama siguiente llega; sin CRC se funden en una | igual (la integridad es de la capa superior) | pasa / límite |
| 6f | Trama que pasa del tope del destramador | se descarta entera | sale una cola truncada como trama válida (80 B con tope 64 → 15 B; con 1 024 → ~475 B) | **FALLO REAL ×2** |
| 6g | KISS con paquete de 500 B | ida y vuelta, orden y puerto | igual | pasa |

## Fallos reales (no corregidos aquí)

1. `src/ai/astraura/mesh/constants.ts:97-98` — `AIRTIME_MS_PER_CHUNK_BY_PRESET`: LONG_MODERATE (3 200) y LONG_SLOW (4 500) subestiman el aire de un trozo de 200 B (≈ 6 230 y ≈ 11 150 ms por la fórmula de Semtech); el presupuesto gasta el doble del duty que cree. LONG_TURBO no tiene entrada (cae en 2 000, que sobreestima).
2. `src/ai/astraura/mesh/sync.ts:308` — si el mensaje de la cabeza de la cola no cabe nunca (p. ej. P2 de ~12 trozos con LONG_SLOW > 36 000 ms), `return` sin descartar: bloquea esa cola para siempre y las clases inferiores.
3. `src/ai/astraura/mesh/codec.ts:361` — CRC malo: ventana borrada, sin NACK ni petición de reenvío (SIM1217B).
4. `src/ai/astraura/mesh/index.ts:213` (+ `sync.ts:61`) — `missingOf`/`chunk-req` no se usan en producción: no hay NACK selectivo real.
5. `src/lib/network/radios/persistencia-ui.ts:49-55` y `:58-64` — el selector ofrece AR, CO, CL, PE y BR pero `regionesPorPais` no los conoce (EU_868, banda no legal allí).
6. `src/lib/malla/conectores/reticulum-trama.ts:78-80` — una trama que excede `maxTrama` no se descarta entera: tras reiniciar, la cola sale como trama válida (posible paquete fantasma).

## Observaciones no fallos
- `viabilidad.ts:40`: el veto de tamaño en LoRa es `bytes > 200*8` = 1 600 **bytes** (el comentario sugiere otra unidad; conviene aclararlo).
- El planificador no preempta: una alerta espera a que termine el mensaje en curso (≤ 24 trozos).
- `leerPaquete` no soporta IFAC en el paquete (solo en la configuración).

## Qué medir con hardware real
- **Nodo Meshtastic (US 915 y EU 868):** tiempo en el aire real de un frame de 200 B por preset (LONG_FAST ≈ 1,68 s según fórmula; confirmar LONG_MODERATE/LONG_SLOW), duty efectivo con la cola P0–P3, y si el firmware impone dwell time en US; ranura real (906,875 MHz en US).
- **Pérdida real y CRC:** tasa de tramas con CRC malo a distintos SNR, para decidir el NACK; retardo de salto con 3 saltos.
- **RNode + Reticulum:** `airtime_limit_long/short`, `announce_cap`, comportamiento con IFAC y tasa útil real con MTU 500; cortes del puerto serie reales en HDLC/KISS.
- **Fraccionado:** capacidad real medida de cada antena (LoRa/BLE/Wi-Fi) y tiempo de reensamblado con una antena apagada.
