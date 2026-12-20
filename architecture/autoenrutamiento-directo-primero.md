# Autoenrutamiento «directo primero» (MAL1201A · MAL1205A)

## Principio (Maggasukha, 30-11)

«La función principal de las capas de conciencia y señales de la malla es el vínculo directo entre los aparatos sin
necesidad del router; el router es un nodo más, y la neurona de cada aparato también es un nodo. El autoenrutamiento
debe analizar a la vez todas las posibilidades de vínculo directo por cada antena para elegir lo mejor para transmitir
y fraccionar la información (internet público de StarSeed, archivos, llamadas, apps y programas compartidos en
servidores de nodos), cada antena en su mejor función, lo más directo y eficiente posible; por ejemplo, en el control
remoto con neuronas cercanas debe ir directo P2P y no por el router ni por otra capa de internet de StarSeed;
multiseñal, simultánea y fraccionada, con el mejor cifrado, como una malla viva».

**Directo = sin router.** Son directos `awdl`, `wifi-aware`, `wifi-direct`, `ble-l2cap` y `ble-gatt`. No lo son
`lan-tcp`, los canales de cuenta o vínculo, el TURN, el relé ni el relevo.

## Diagnóstico (ronda .86, 30-11: vídeo, entrada y órdenes por el router)

Leído en el código, **sin medir las neuronas en vivo**:

- `src/lib/control-remoto/medio.ts:97` marca la red local como camino «directo», aunque pase por el router.
- `src/lib/control-remoto/auto-enlace.ts:85` y `:114` meten en el mismo grupo la red local y las antenas, y eligen
  solo por latencia o caudal. No consultan el orden de `matriz-enlaces.ts`.
- `src/lib/control-remoto/medio-estado.ts` (`planificarAntenasSimultaneas`) escribe la línea `control-multicapa` con
  `multicapa-antenas.ts`, que tampoco consulta la matriz.
- `src/lib/malla/transporte-universal.ts:913` sí usa la matriz, pero solo para el reparto de archivos.
- El control solo elige entre enlaces **ya abiertos**. Un Wi‑Fi directo o AWDL sin abrir no es candidato.

Carriles **previstos** por plataforma (tabla de `matriz-enlaces-directos.md`; el saludo real de cada neurona está
**pendiente de leer** en sus diagnósticos):

| Neurona | Carriles previstos |
|---|---|
| Mac (macOS) | `awdl` (solo con Apple), `ble-l2cap`, `ble-gatt`, `lan-tcp` |
| Maggabox (Linux) | `wifi-direct`, `ble-l2cap`, `ble-gatt`, `lan-tcp` |
| Tableta y teléfono (Android) | `wifi-aware`, `wifi-direct`, `ble-l2cap`, `ble-gatt`, `lan-tcp` |

Con el Mac, ninguna de las otras tres tiene Wi‑Fi sin router: solo Bluetooth.

## Algoritmo (`src/lib/malla/elector-caminos.ts`, puro)

1. Mide a la vez todos los carriles abiertos que llegan al destino. La medida se inyecta.
2. Entrada y órdenes: menor latencia. Vídeo: más caudal. Telemetría: directo y algo de caudal.
3. Un carril directo puntúa ×1,5. El router gana solo si es claramente mejor.
4. Si el vídeo no llega a 5000 kbps en un carril, propone más carriles. El selector reparte según el caudal.
5. Reevalúa con histéresis: ventana de 5 s, mejora ≥ 30 % y ≥ 15 ms. Volver a lo directo no exige esa mejora.
6. Si el carril en uso cae, cambia al instante. La sesión sigue.

**Métricas:** latencia (ms), caudal (kbps) y pérdidas (%). Lo que no se midió se anota «sin medir»; no se inventa.

## Qué está cableado hoy y qué no

| Pieza | Estado |
|---|---|
| Órdenes en «automático» | Cableado: el router pesa ×1,5 al comparar; conserva saludo, histéresis y castigo de CTL1118M |
| Registro `control-elector` | Cableado: carriles, medidas, motivos y **plan** por función |
| Por dónde salió cada orden | `control-medio cambio` (ya existía) |
| Vídeo al carril elegido, fragmentado en vivo | **No cableado** |
| Pérdidas y caudal medidos en vivo | **No cableado**: se usa lo que trae cada enlace |
| Abrir Wi‑Fi directo o AWDL para el control | **No cableado** |

Límite conocido: si las órdenes ya van por el router y aparece un carril directo apenas distinto, la histéresis de
CTL1118M (≥ 15 ms y ≥ 30 %) mantiene el router.

## Cifrado

Cada fragmento va cifrado de extremo a extremo con `canal-sellado` y `sesion-cifrada`. El elector no cifra ni ve
contenido: solo elige carriles. El reensamblado es de `canal-multitrayecto.ts`.

## Permisos

El elector no enciende antenas ni puntos de acceso y no acepta permisos. Si el sistema pide permiso para Wi‑Fi directo,
la app se lo pide a la persona con una frase llana.

## Extensión a archivos, llamadas, internet compartido y apps en nodos

### Archivos (reparto por caudal)

- Usa `crearSelectorFragmentacionVideo` (ya existe en `canal-multitrayecto.ts`) con pesos por caudal medido.
- Cada fragmento de archivo viaja por el carril con más caudal disponible en ese instante.
- El elector devuelve un plan de fragmentación: `{ carrilId, bytesInicio, bytesFin }[]`.
- Reensamblado en destino por `canal-multitrayecto.ts` (idempotente, tolera fuera de orden).
- Registro: qué carriles se midieron, qué plan se generó, por dónde viajó cada fragmento.

### Llamadas (voz + vídeo)

- **Voz (órdenes de llamada):** carril de menor latencia (igual que entrada/órdenes de control).
- **Vídeo de llamada:** carril de más caudal (igual que vídeo de control).
- Si hay varios carriles, fragmenta el vídeo como en archivos; la voz va por uno solo (el de menor latencia).
- Cambio de carril en medio de llamada sin cortar: histéresis de 5 s, mejora ≥ 30 % y ≥ 15 ms.
- Registro: carril de voz, carril(es) de vídeo, cambios y motivo.

### Internet compartido (cada flujo pide su función)

- Cada flujo (navegación, descarga, streaming, gaming, etc.) declara su **función** al elector:
  - `latencia` → menor latencia (DNS, gaming, SSH, videollamada interactiva)
  - `caudal` → más caudal (descargas grandes, streaming 4K, actualizaciones)
  - `equilibrado` → mejor ratio latencia/caudal (navegación general)
- El router entra como un carril más en la comparativa; no tiene preferencia automática.
- El elector puede repartir un mismo flujo por varios carriles si la función es `caudal` y uno no basta.
- Registro por flujo: función declarada, carriles medidos, elegido(s), motivo.

### Apps en nodos (órdenes por latencia, datos por caudal)

- La app declara dos canales lógicos: `control` (órdenes, RPC, señales) y `datos` (payloads, blobs, streams).
- `control` → carril de menor latencia (preferencia directa ×1,5).
- `datos` → carril(es) de más caudal, fragmentado si hace falta.
- El elector devuelve dos planes independientes (uno por canal) que pueden usar carriles distintos.
- Reevalúa cada 5 s por canal; cambios independientes sin afectar al otro canal.
- Registro: plan de control, plan de datos, carriles usados, cambios y motivos.

## Registro honesto por sesión

Cada sesión deja un registro `control-elector` (o `elector-<tipo>` para extensiones) con:

1. **Carriles disponibles** al inicio (id, tipo, directo/no-directo, peer).
2. **Medidas** de cada carril (latencia ms, caudal kbps, pérdidas %) con timestamp.
3. **Decisiones** por función: qué carril ganó, por qué (métrica + factor directo), plan de fragmentación si aplica.
4. **Cambios** en marcha: timestamp, carril anterior → nuevo, métrica que disparó el cambio, histéresis aplicada.
5. **Caídas**: carril caído, función afectada, carril de respaldo elegido, tiempo de conmutación.
6. **Resumen final**: % de tiempo en cada carril por función, bytes totales por carril, incidencias.

El registro se escribe en `starseed_memory_root/registros/elector/<sesionId>.jsonl` (una línea por evento)
y se sincroniza con la cuenta vía `user_settings.prefs.electorLogs` (últimas 50 sesiones).
## Mensajes y archivos también van directo primero (DIR1220A · 20-12)

Maggasukha eligió «Ambos cambios» el 20-12: lo privado nunca sale por una vía sin cifrar (SIM1217C) y el
Bluetooth o Wi‑Fi directo va antes que el router también en **mensajes y archivos**, si no es claramente peor.
Deja atrás el «router primero» de BLE1108A dentro del rango 0.

- Dónde: `compararDirectoPrimero` en `src/lib/malla/eleccion-enlace.ts`, que usa `evaluarEnlaces`
  (`conectores/planificador-vias.ts`) justo después del rango y antes de `ordenEnRango`.
- Directo frente a router (los dos en el mismo rango): gana el directo salvo que el router sea claramente mejor
  con medidas de los dos, con el mismo factor ×1,5 del elector:
  - mensajes: latencia del router × 1,5 < latencia del directo;
  - archivos y flujos: tiempo estimado (latencia + bytes ÷ caudal) del router × 1,5 < el del directo; sin caudal
    medido de los dos, se compara la latencia; sin medidas, gana el directo.
- Se mantiene: un archivo de más de 256 KiB por Bluetooth baja de rango (BLE1108A) y el Bluetooth nunca reparte.
- El desempate por id deja de decidir entre un Wi‑Fi Aware o AWDL sin medir y la red local del router.
