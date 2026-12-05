# Autoenrutamiento «directo primero» (MAL1201A · MAL1205A)

## Principio (Maggasukha, 30-11)

«La función principal de las capas de conciencia y señales de la malla es el vínculo directo entre los aparatos sin
necesidad del router; el router es un nodo más, y la neurona de cada aparato también es un nodo. El autoenrutamiento
debe analizar a la vez todas las posibilidades de vínculo directo por cada antena para elegir lo mejor para transmitir
y fraccionar la información (internet público de StarSeed, archivos, llamadas, apps y programas compartidos en
servidores de nodos), cada antena en su mejor función, lo más directo y eficiente posible […] multiseñal, simultánea y
fraccionada, con el mejor cifrado, como una malla viva».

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

## Siguientes tareas: cómo se extiende

**Nada de esta lista está cableado.** Hoy, fuera de las pruebas, solo `control-remoto/medio-estado.ts` importa el
elector. `crearSelectorFragmentacionVideo` aún no lo usa nadie.

- **Archivos:** el reparto del transporte universal debe usar `crearSelectorFragmentacionVideo` (pesos por caudal).
- **Llamadas:** voz al carril de menor latencia; vídeo al de más caudal.
- **Internet compartido:** cada flujo pide su función al elector; el router entra como un carril más.
- **Apps en nodos:** órdenes por latencia, datos por caudal, con el mismo registro.
