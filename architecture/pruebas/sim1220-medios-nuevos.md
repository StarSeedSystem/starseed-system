# SIM1220-MEDIOS · TURN, Wi‑Fi Aware, AWDL y Bluetooth GATT/L2CAP en el banco

Archivo: `src/lib/malla/__tests__/banco-simulacion-medios-nuevos.test.ts` (82 casos: 68 pasan, 2 `it.fails` con «FALLO REAL», 12 `it.todo`; ~33 s).
Funciones reales del sistema; solo el cable es simulado (`banco-simulacion-arnes.ts`). Ningún número de cable (ms, B/ms, jitter, kbps) es medida de aparato.

## Tabla

| Medio | Qué se prueba | Estado |
|---|---|---|
| TURN | ICE real (`servidoresIce`, `resumenIce`, caída del servidor → solo STUN con aviso) | pasa |
| TURN | Ruta por candidatos (`resumirRuta`): host/srflx/relay; el RTT del relé sale de la medida | pasa |
| TURN | Orden del planificador: red local › internet directo › TURN › relé; el rango manda sobre la latencia | pasa (límite de diseño) |
| TURN | Archivo 700 KB: íntegro, más lento que el directo; el directo cae y el TURN sigue; el TURN cae sin otro medio: error honesto + propuesta | pasa |
| TURN | Voz (planificador: audio como datos; cable con 80 ms + jitter 40 ms: ≥ 90 % de tramas) y control remoto (completo; «Malla» no lo usa, «Por nodos» sí) | pasa |
| TURN | Cifrado: ficha «propio», política E2E obligatoria para privado/interno, cristal lo ve como `webrtc` | pasa |
| TURN | Handshake DTLS‑SRTP real; latencia extra dentro del orden | todo (no modelado) |
| AWDL / Aware | Reconocimiento por id (`nativo:awdl:`, `nativo:fe80::…%ámbito`), etiqueta, matriz de pareja (solo Apple / solo Android) | pasa |
| AWDL / Aware | 700 KB (trozo de 46 KiB), descubrimiento tardío (reintento y error honesto), cambio de canal (corte 300 ms), caída → BLE L2CAP, fallo de carril → siguiente carril | pasa |
| AWDL / Aware | Voz, vídeo (baja a voz salvo enlace local WebRTC), control, «Exigir cifrado» (rechaza «sin cifrar»; «pendiente» y «no dice» pasan: límite) | pasa |
| AWDL / Aware | «Directo primero» en el planificador sin medidas | **it.fails** (FALLO REAL 1) |
| AWDL / Aware | Radio real (descubrimiento NAN, salto de canal AWDL), AWDL como vía de órdenes de prueba | todo |
| BLE GATT / L2CAP | La app nativa distingue carril, kbps, PSM, paquete; límites de trama iguales (16 KiB, trozo 10 KiB) | pasa |
| BLE GATT / L2CAP | Planificador: mismo tipo `ble`, solo cambia el caudal medido; 700 KB → miniatura primero, sin reparto; tiempos 96 s vs 7 s; voz sí, vídeo no; control sí | pasa |
| BLE GATT / L2CAP | 700 KB con motor real por ambos (L2CAP ≫ más rápido); L2CAP cierra a mitad y sigue GATT; MTU menor que el trozo no cuelga | pasa |
| BLE GATT / L2CAP | `lanaDeEnlace` no distingue L2CAP | **it.fails** (FALLO REAL 2) |
| BLE GATT / L2CAP | Carril en `EnlaceDisponible`, trama mayor para L2CAP, MTU ATT, capacidad del cristal | todo |
| Cruce | 6 medios × 3 formatos × (público/privado/interno): plan idéntico por capa (límite conocido, pendiente 6); «Exigir cifrado» frena los seis | pasa |

## Fallos reales

1. **`src/lib/malla/conectores/planificador-vias.ts:155-165`** (`evaluarEnlaces`): el orden no usa `puntuar` ni la lana del enlace. Un Wi‑Fi Aware o AWDL sin medir pierde frente a la LAN del router (desempate por id: `nativo:192…` < `nativo:awdl:…` < `nativo:fe80…`), contra «directo primero» (MAL1201A, que solo vive en la matriz de pareja y en `elector-caminos.ts`). Ningún código de producción pasa `puntuar`.
2. **`src/lib/malla/matriz-enlaces.ts:441`** (`lanaDeEnlace`): tipo `ble` → siempre `ble-gatt`. Un fallo del canal rápido L2CAP se registra como GATT (`fallos-enlaces.ts:79`) y la pareja aparta el carril equivocado. Falta el carril en `EnlaceDisponible` (`bluetooth-directo.ts:389-402` lo descarta aunque `leerEstadoBle` lo lee).

Observaciones sin fallo: el canal DIRECTO de llamadas nunca recibe TURN (`decision-ice.ts`); `VIAS` no incluye `awdl`; cuenta y relé comparten el medio «nodos»; el cristal no tiene `turn`/`awdl`/`wifi-aware`/`ble-l2cap` y da 1000 kbps a todo BLE.

## Qué medir en aparatos

- TURN: RTT y caudal reales del relevo (`getStats`, par `relay`) frente al directo; si el rango fijo 3 debe ser dinámico.
- Aware (dos Android) y AWDL (Mac/iPhone): tiempo de descubrimiento, duración del corte al cambiar de canal y si el TCP 47071 sobrevive; caída en segundo plano de iOS.
- BLE: kbps GATT vs L2CAP con 700 KB, efecto de tramas de 32/64 KiB en L2CAP, momento real del cierre del canal rápido y la bajada a GATT.
- Voz sobre cada medio con audio real de cada lado (catálogo `catalogo-malla-1130`).
