# SOP — Autoenrutamiento directo primero (MAL1201A)

> **Fecha:** 2026-12-01 · **Estado:** fuente de verdad de esta tarea.
> Implementa el principio de Maggasukha: el control remoto (y futuros archivos, llamadas, internet compartido, apps en nodos) usa a la vez todas las antenas directas entre neuronas cercanas; el router es solo un nodo más.

---

## 1. Principio de Maggasukha (30-11, palabras suyas resumidas)

> «La función principal de las capas de conciencia y señales de la malla es el vínculo directo entre los aparatos sin necesidad del router; el router es un nodo más, y la neurona de cada aparato también es un nodo. El autoenrutamiento debe analizar a la vez todas las posibilidades de vínculo directo por cada antena para elegir lo mejor para transmitir y fraccionar la información (internet público de StarSeed, archivos, llamadas, apps y programas compartidos en servidores de nodos), cada antena en su mejor función, lo más directo y eficiente posible; por ejemplo, en el control remoto con neuronas cercanas debe ir directo P2P y no por el router ni por otra capa de internet de StarSeed; multiseñal, simultánea y fraccionada, con el mejor cifrado, como una malla viva.»

---

## 2. Diagnóstico del problema anterior

**Evidencia (ronda de control .86, 30-11, 12 de 12 bien):**
- En TODAS las sesiones vídeo, entrada y órdenes fueron por el router: `control-multicapa … Wi‑Fi router (nativo:IP) llevan video, entrada, ordenes`
- `control-medio elegido=auto ordenes=directo:red-local`
- Bluetooth solo telemetría
- Wi‑Fi Direct, Wi‑Fi Aware y BLE L2CAP no llevaron nada, aunque `matriz-enlaces.ts` ya ordena los carriles de más directo a menos: `awdl`, `wifi-aware`, `wifi-direct`, `ble-l2cap`, `ble-gatt`, `lan-tcp` (router al final)

**Causa raíz (archivo y línea):**
1. `src/lib/control-remoto/auto-enlace.ts:91-113` — `enlacesAuto()` usa `medioDeEnlaceUsado()` que mapea a `TipoMedio` (`bluetooth`, `wifi-directo`, `red-local`, `internet`, `nodo`, `turn`, `servidor`, `lora`), **no a `Lana`** (`awdl`, `wifi-aware`, `wifi-direct`, `ble-l2cap`, `ble-gatt`, `lan-tcp`).
2. `src/lib/mensajeria/medios/medios.ts:97-119` — `medioDeEnlace()` traduce `EnlaceDisponible.tipo` a medios de transmisión, perdiendo el detalle de la lana (p.ej. `nativo:awdl:` → `local`, `nativo:fe80:` → `wifi-local`).
3. `src/lib/control-remoto/medio-estado.ts:191-239` — `refrescarContexto()` usa `candidatosAAntenaDisponible()` que mapea a `AntenaDisponible.tipo` (`bluetooth`, `wifi-directo`, `wifi-router`, `malla`, `turn`, `servidor`), **no a las 6 lanas de `matriz-enlaces.ts`**.
4. El elector antiguo (`elegirOrdenesAuto`/`elegirPantallaAuto`) elige **un solo enlace** por latencia o caudal, sin fragmentación ni medición simultánea de todos los carriles.

**Resultado:** el control remoto nunca ve las lanas `awdl`, `wifi-aware`, `wifi-direct`, `ble-l2cap` como opciones distintas; todo cae en `wifi-router` (lan-tcp) o `bluetooth` (ble-gatt).

---

## 3. Algoritmo del elector único (`src/lib/malla/elector-caminos.ts`)

### 3.1 Entradas
- **Neurona A** (controladora) y **Neurona B** (controlada): cada una con su `plataforma` y `lanas` anunciadas (firmadas en su saludo).
- **Enlaces reales** del transporte universal hacia B (`EnlaceDisponible[]`).
- **Funciones activas**: `ordenes`, `entrada`, `video`, `telemetria`, `archivo`, `llamada`.
- **Medidas previas**: caudal, latencia, pérdidas por `enlaceId` (de envíos reales).
- **Carriles caídos** recientes (histéresis).

### 3.2 Pasos

1. **Decisión de la pareja** (`matriz-enlaces.ts:decidirPareja`): devuelve las 6 lanas en orden fijo de preferencia (awdl → wifi-aware → wifi-direct → ble-l2cap → ble-gatt → lan-tcp), con roles GO/central-periférico, y descarta las que no aplican a esta pareja de plataformas. Es **pura y simétrica** (las dos puntas calculan igual sin hablar).

2. **Construye carriles medidos**: para cada lana en la decisión, busca el `EnlaceDisponible` correspondiente y adjunta sus métricas reales (latencia, caudal, pérdidas) o las previas. Marca `fuente: "sonda" | "envio" | "estimado" | "sin-medir"`.

3. **Puntúa cada carril por función**:
   - `ordenes`, `entrada`, `llamada` → prioridad **latencia** (umbral 50/30/40 ms).
   - `video`, `archivo` → prioridad **caudal** (umbral 2000/1000 kbps).
   - `telemetria` → **flexible** (prefiere directo, luego menor latencia).

4. **Asigna carriles a funciones** (orden: latencia primero, luego caudal):
   - El mejor carril para cada función (puntuación menor = mejor).
   - **Fragmentación**: si `video` o `archivo` no alcanzan su umbral de caudal con un solo carril, añade carriles hasta cubrirlo (selector ponderado de `canal-multitrayecto.ts`).
   - Un carril puede servir a varias funciones de la misma prioridad (caudal comparte caudal).

5. **Histéresis y re-evaluación** (`reevaluarCaminos`):
   - No cambia antes de `PERMANENCIA_MS` (6 s) salvo fallo.
   - Solo cambia si el nuevo carril gana **claramente** (≥ 30 % y ≥ 15 ms en latencia; ≥ 50 % más caudal).
   - Re-evalúa cada `REEVALUAR_MS` (4 s) o al fallar.

6. **Salida honesta**: `EleccionSesion` con:
   - `pareja`: decisión completa con lanas disponibles y descartadas con motivo.
   - `carrilesMedidos`: métricas reales de cada carril y su fuente.
   - `asignaciones`: qué carril lleva cada función, por qué, y si está fragmentado.
   - `saludos`: qué anunció cada neurona en su saludo.
   - `resumen`: línea de log `control-caminos …`.

---

## 4. Métricas y umbrales

| Parámetro | Valor | Dónde |
|---|---|---|
| `PERMANENCIA_MS` | 6 000 ms | `auto-enlace.ts` |
| `REEVALUAR_MS` | 4 000 ms | `auto-enlace.ts` |
| `MEJORA_RTT_FRACCION` | 0.30 | `auto-enlace.ts` |
| `MEJORA_RTT_MS` | 15 ms | `auto-enlace.ts` |
| `MEJORA_CAUDAL_FRACCION` | 0.50 | `auto-enlace.ts` |
| `RTT_SIN_MEDIR_MS` | 400 ms | `auto-enlace.ts` |
| Umbral latencia órdenes | 50 ms | `elector-caminos.ts` |
| Umbral latencia entrada | 30 ms | `elector-caminos.ts` |
| Umbral latencia llamada | 40 ms | `elector-caminos.ts` |
| Umbral caudal vídeo | 2 000 kbps | `elector-caminos.ts` |
| Umbral caudal archivo | 1 000 kbps | `elector-caminos.ts` |
| Umbral claro (fracción) | 0.30 | `elector-caminos.ts` |
| `CASTIGO_FALLO_MS` | 15 000 ms | `medio-estado.ts` |

---

## 5. Registro honesto por sesión

Cada sesión deja en el log (canal `starseed:control-medio-cambio` + consola):

1. **Saludos**: qué lanas anunció cada neurona (`control-caminos … carriles=awdl,wifi-direct,ble-l2cap,lan-tcp`).
2. **Carriles medidos**: para cada lana, `latenciaMs`, `caudalKbps`, `perdidasPct`, `fuente`.
3. **Asignación**: `ordenes=awdl:12ms entrada=awdl:12ms video=fragmentado:wifi-direct+lan-tcp telemetria=ble-l2cap:sin-medir`.
4. **Cambios**: `control-medio cambio uso=ordenes de=lan-tcp a=awdl causa=mejor-latencia ms=12 kbps=25000`.
5. **Fragmentación**: `control-multicapa Wi‑Fi directo (id1) lleva video, entrada; Wi‑Fi router (id2) lleva video, telemetría`.

**Nada se inventa**: sin medida → `sin-medir`; carril caído → `caida: true` en descartadas; router solo si gana claramente o no hay directo.

---

## 6. Extensibilidad a archivos, llamadas, internet compartido, apps en nodos

El elector es **genérico** (`FuncionSesion` extensible). Para cada caso de uso:

| Caso de uso | Funciones | Prioridades | Fragmentación | Cifrado |
|---|---|---|---|---|
| **Control remoto** (actual) | ordenes, entrada, video, telemetria | latencia/latencia/caudal/flexible | video | `canal-sellado` / `sesion-cifrada` por fragmento |
| **Archivos** | archivo | caudal | Sí (siempre si > 1 carril) | `canal-sellado` por fragmento |
| **Llamadas** | llamada, video | latencia, caudal | video | `sesion-cifrada` (DTLS/SRTP) |
| **Internet compartido** | internet, telemetria | caudal, flexible | Sí | `canal-sellado` |
| **Apps en nodos** | app-data, telemetria | flexible, flexible | Opcional | `canal-sellado` |

**Integración:**
- `archivos-malla.ts` usa `canal-multitrayecto.ts` → recibe `aPlanMultitrayecto(eleccion)` para fragmentar.
- `llamadas-neurona.ts` usa `carrilesParaVideo` + `carrilParaEntrada` para audio/vídeo.
- `canal-sellado.ts` / `sesion-cifrada.ts` cifran cada fragmento extremo a extremo (clave por sesión + nonce por fragmento).

---

## 7. Archivos modificados/creados

| Archivo | Rol |
|---|---|
| `src/lib/malla/elector-caminos.ts` | **NUEVO** — Elector único puro (elige carriles, fragmenta, reevalúa, log honesto). |
| `src/lib/control-remoto/auto-enlace.ts` | Integración: `elegirCarrilesSesion`, `carrilParaOrdenes`, `carrilParaEntrada`, `carrilesParaVideo`, `lineaCaminos`, `candidatosAEnlacesTransporte`. |
| `src/lib/control-remoto/medio-estado.ts` | `refrescarContexto` ejecuta elector; `ordenAutoInteligente` usa `carrilParaOrdenes`; nuevas exports `registrarNeuronaControladora`, `actualizarFuncionesActivas`, `registrarMedidaCaudal/Latencia/Perdidas`, `marcarCarrilCaido`, `eleccionSesionActual`. |
| `src/lib/malla/canal-multitrayecto.ts` | Ya existe: selector ponderado suave para fragmentación (se usa vía `aPlanMultitrayecto`). |
| `src/lib/malla/matriz-enlaces.ts` | Ya existe: decisión de pareja por lanas (awdl→lan-tcp). |
| `architecture/autoenrutamiento-directo-primero.md` | **ESTE DOCUMENTO** — Contrato y algoritmo. |

---

## 8. Verificación (tests)

`vitest run src/lib/malla/__tests__/elector-caminos.test.ts` + `src/lib/control-remoto/__tests__/ctl1118m-auto-medio.test.ts` cubren:

1. **Directo más rápido gana el directo**: Mac↔Mac con AWDL 12 ms vs router 40 ms → órdenes/entrada por AWDL, vídeo por AWDL+router si hace falta.
2. **Router mucho mejor gana el router y lo dice**: Android↔Windows sin Wi‑Fi Direct, solo LAN 8 ms vs internet 80 ms → `lan-tcp` elegido, motivo «gana claramente».
3. **Un carril que cae no corta la sesión**: `marcarCarrilCaido` + reevalúa → salta al siguiente carril, log `causa=fallo-del-anterior`.
4. **Fragmentado por dos carriles reensambla bien**: vídeo 3000 kbps con wifi-direct 2000 + lan-tcp 2000 → `fragmentada=true`, `carrilesFragmento=[wifi-direct, lan-tcp]`, `canal-multitrayecto` reparte trozos ponderado.

---

## 9. Próximos pasos (fuera de esta tarea)

- Cablear `registrarMedidaCaudal/Latencia/Perdidas` desde `archivos-malla.ts` y `pantalla-destino.ts` tras cada envío.
- UI en Ajustes › Control remoto: mostrar tabla de carriles medidos por sesión (ya sale en `control-caminos` log).
- Extender `FuncionSesion` para `archivo`, `llamada`, `internet`, `app-data` en siguientes tareas.
- Medir en dispositivos reales (Mac, Maggabox Linux, tablet Android, teléfono Android) y ajustar umbrales.

---

**Fin del contrato.** Lo que no está escrito aquí no es parte de MAL1201A.