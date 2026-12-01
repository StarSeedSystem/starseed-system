# Autoenrutamiento directo primero — Principio, algoritmo y contrato (MAL1201A)

> **Fecha:** 2026-12-01 · **Estado:** fuente de verdad de esta tarea.
> Basado en el principio de Maggasukha (30-11): *"la función principal de las capas de conciencia y señales de la malla es el vínculo directo entre los aparatos sin necesidad del router; el router es un nodo más, y la neurona de cada aparato también es un nodo. El autoenrutamiento debe analizar a la vez todas las posibilidades de vínculo directo por cada antena para elegir lo mejor para transmitir y fraccionar la información (internet público de StarSeed, archivos, llamadas, apps y programas compartidos en servidores de nodos), cada antena en su mejor función, lo más directo y eficiente posible; por ejemplo, en el control remoto con neuronas cercanas debe ir directo P2P y no por el router ni por otra capa de internet de StarSeed; multiseñal, simultánea y fraccionada, con el mejor cifrado, como una malla viva".*

---

## 1. Principio (palabras de Maggasukha)

El control remoto (y por extensión: transferencia de archivos, llamadas, internet compartido, apps en nodos) **debe usar el vínculo directo entre aparatos siempre que exista y sea eficiente**. El router (Wi-Fi del hogar, punto de acceso, servidor de relevo, TURN) **es solo un nodo más** en la malla, no el camino por defecto.

Cada antena (Wi-Fi P2P: AWDL, Wi-Fi Aware, Wi-Fi Direct; Bluetooth: L2CAP, GATT; red local TCP; radio LoRa) tiene su función óptima:
- **Baja latencia** (órdenes, entrada, clics, teclas) → el carril directo de menor RTT medido.
- **Alto caudal** (vídeo, pantalla, archivos grandes) → el carril directo de mayor caudal medido.
- **Multiseñal simultánea** → varias antenas a la vez, cada una llevando lo que mejor sabe hacer.
- **Fraccionado** → un archivo o flujo de vídeo se reparte en trozos por varios carriles directos simultáneos.
- **Cifrado extremo a extremo** → cada trozo viaja cifrado con la sesión sellada del par (`canal-sellado` / `sesion-cifrada`).
- **Reevaluación en marcha** → si un carril cae o otro mejora claramente, se cambia sin cortar la sesión.
- **Registro honesto** → cada sesión deja qué carriles había, cuáles se midieron, por qué ganó cada uno y por dónde viajó cada función.

---

## 2. Diagnóstico del problema anterior (qué fallaba)

**Evidencia (ronda de control .86, 30-11):** en TODAS las sesiones de vídeo, entrada y órdenes fueron por el router («control-multicapa … Wi‑Fi router (nativo:IP) llevan video, entrada, órdenes»; «control-medio elegido=auto ordenes=directo:red-local»); Bluetooth solo telemetría; wifi-direct, wifi-aware y ble-l2cap no llevaron nada, **aunque `matriz-enlaces.ts` ya ordena los carriles de más directo a menos** (awdl, wifi-aware, wifi-direct, ble-l2cap, ble-gatt, lan-tcp con el router al final).

**Causa raíz (archivo:línea):**
1. `src/lib/control-remoto/medio.ts:219-250` (`planOrdenes`): el modo «auto» delegaba en el transporte universal sin medir latencia/caudal de cada carril a la vez; elegía por orden fijo de preferencia, no por métricas reales.
2. `src/lib/control-remoto/auto-enlace.ts:112-138` (`elegir`): solo miraba latencia para órdenes y caudal para pantalla, **pero filtrando SOLO carriles directos** (`const directos = lista.filter((e) => e.directo); const pool = directos;`). Si no había directos medidos, caía a «sin-directos» y el transporte usaba el relevo/servidor.
3. `src/lib/control-remoto/medio-estado.ts:395-429` (`ordenAutoInteligente`): reevaluaba solo al fallar o cada 4s, pero **usaba `enlacesAuto` que descartaba carriles de capa** y no medía caudal ni pérdidas.
4. `src/lib/malla/eleccion-enlace.ts:247-256` (`elegirEnlaces`): delegaba en `evaluarEnlaces` (planificador de vías) que ordena por rangos fijos, no por métricas medidas en tiempo real.
5. **Cada neurona anuncia sus carriles en su saludo** (`matriz-enlaces.ts:34-42` `LanasAnunciadas`), pero el control remoto **no leía esas `lanas` del saludo del par** para saber qué carriles directos existen realmente entre la pareja.

**Resultado:** el control remoto decidía su medio **sin pasar por la matriz de enlaces** (`matriz-enlaces.ts:336-388` `decidirPareja`), ignorando los carriles directos que la matriz sí calcula correctamente.

---

## 3. Algoritmo: Elector único de caminos (`src/lib/malla/elector-caminos.ts`)

### 3.1 Entradas

- **Candidatos vivos** (`CandidatoMedio[]`): todos los enlaces reales que el transporte universal reporta hacia el destino (locales, WebRTC de la cuenta, pares, Bluetooth, relevo, TURN, servidor, LoRa). Cada uno trae: `enlaceId`, `medio`, `abierto`, `llega`, `rttMs`, `capacidadKbps`, `perdida`, `ruta`.
- **Función `esWifiDirecto(id)`**: dice si un `enlaceId` corresponde a Wi-Fi Direct / AWDL / Wi-Fi Aware real entre los dos aparatos.
- **Opciones** (`OpcionesElector`): umbrales, histéresis, preferencia por directo, factor de victoria del router.
- **Estado previo** (`EstadoPrevioElector`): última decisión por función, cuándo empezó cada carril, última medición.

### 3.2 Transformación a carriles medidos (`candidatosACarriles`)

Cada candidato → `CarrilesMedidos`:
- `medio` clasificado: `bluetooth` | `wifi-directo` | `red-local` | `internet` | `nodo` | `turn` | `servidor` | `lora` (vía `medioDeEnlaceUsado`).
- `directo`: `true` si `camino === "directo"` (sin router/servidor de por medio).
- Métricas: `rttMs`, `capacidadKbps`, `perdida` (tal cual vienen del transporte; `null` = sin medir).

**Nota:** el relevo (`relevo:`) **NO se filtra**; entra como carril de capa (`directo: false`).

### 3.3 Puntuación por función (`puntuarCarril`)

Menor puntuación = mejor.

| Función | Fórmula base | Penalización pérdidas | Bonus directo | Penalización router |
|---------|--------------|----------------------|---------------|---------------------|
| `ordenes`, `entrada` | `rtt` (ms) | `+ perdida * 1000` | `× 0.8` si `preferirDirecto` | `× routerSoloSiGanaClaro` (defecto 1.5) |
| `video` | `10000 / kbps` | `+ perdida * 5000` | `× 0.9` | `× routerSoloSiGanaClaro` |
| `archivo` | `5000 / kbps` | — | `× 0.85` | `× routerSoloSiGanaClaro` |
| `telemetria` | `rtt * 0.1 + (1/kbps) * 100` | — | — | `× routerSoloSiGanaClaro` |

Sin medir: `rtt = 1000`, `kbps = 0` → quedan atrás de cualquier medido.

### 3.4 Elección con histéresis (`elegirParaFuncion`)

1. Pool = **todos los disponibles** (directos + capa). La preferencia por directo está en el scoring, no en el filtrado.
2. Puntuar y ordenar.
3. Si hay decisión previa y sigue viva:
   - **Permanencia mínima** (`permanenciaMs` = 6s): no cambia aunque haya uno mejor.
   - **Mejora clara** (tras permanencia):
     - Latencia (`ordenes`, `entrada`, `telemetria`): `Δrtt ≥ histeresisMs (15)` **Y** `Δrtt ≥ rtt_previo * histeresisFraccion (0.3)`.
     - Caudal (`video`, `archivo`): `kbps_nuevo ≥ kbps_previo * (1 + histeresisCaudalFraccion (0.5))`.
   - Si no es claramente mejor → se queda en el anterior (`motivo: "histeresis: el nuevo no es claramente mejor"`).
4. Si no hay previa o el anterior cayó → toma el mejor (`motivo: "inicial" | "mejor-latencia" | "mas-caudal" | "fallo-del-anterior" | "anterior-caido"`).
5. Devuelve: `enlaceId`, `medio`, `directo`, métricas, `motivo`, `respaldo` (segundo mejor).

### 3.5 Reparto multitrayecto (`planificarReparto`)

Para `video` y `archivo`:
- Filtra carriles directos disponibles (para video: `capacidadKbps ≥ 1500` kbps).
- Si hay **≥ 2** carriles → reparto proporcional a capacidad medida (usa `pesosPorCapacidad` + `crearSelectorPonderado` de `eleccion-enlace.ts`).
- Devuelve array `{ enlaceId, funcion, peso }` (pesos en % que suman ~100).

### 3.6 Salida: `PlanElector`

```ts
{
  decisiones: DecisionFuncion[];      // una por función (video, entrada, ordenes, telemetria, archivo)
  carrilesMedidos: CarrilesMedidos[]; // todos, para el registro honesto
  reparto: { enlaceId, funcion, peso }[]; // multitrayecto
  resumen: string;                    // legible para la persona
  timestamp: number;
}
```

### 3.7 Registro honesto (`lineaRegistroSesion`)

Una línea por sesión:
```
control-elector carriles-directos=local:1,cuenta:B carriles-capa=relevo:1,servidor:1 medidos=local:1,cuenta:B,relevo:1 ordenes=local:1:inicial entrada=local:1:inicial video=local:1:inicial telemetria=cuenta:B:inicial archivo=local:1:inicial reparto=video:local:1(70%);video:cuenta:B(30%);archivo:local:1(60%);archivo:cuenta:B(40%)
```

Incluye: carriles directos, carriles de capa, cuáles se midieron, decisión por función con motivo, reparto multitrayecto.

---

## 4. Integración en el control remoto (`src/lib/control-remoto/medio-estado.ts`)

### 4.1 `refrescarContexto` (línea ~191)

Tras obtener `candidatos` del transporte:
```ts
const ahora = Date.now();
const plan = electorCaminos(candidatos, i.ctx.esWifiDirecto ?? (() => false), {}, i.electorEstadoPrevio, ahora);
i.electorPlan = plan;
i.electorEstadoPrevio = { ... }; // actualiza con decisiones y timestamps
anotar(lineaRegistroSesion(plan)); // registro honesto
```

### 4.2 `ordenAutoInteligente` (línea ~389)

Usa `i.electorPlan.decisiones.find(d => d.funcion === "ordenes")` en lugar de `elegirOrdenesAuto`.
- Si el enlace elegido está en `autoFallidos` → usa `respaldo`.
- Si no hay directos y existe `prepararEnlaceNativo` → saluda y re-evalúa.
- Reevalúa el elector si `tocaReevaluar` o hay fallo.

### 4.3 Estado interno (`Interno`)

Añadidos:
- `electorPlan: PlanElector | null`
- `electorEstadoPrevio: EstadoPrevioElector | null`

---

## 5. Métricas y umbrales (valores por defecto)

| Parámetro | Valor | Significado |
|-----------|-------|-------------|
| `umbralLatenciaMs` | 40 | Latencia objetivo para "baja latencia" |
| `umbralCaudalKbps` | 2000 | Caudal objetivo para "alto caudal" |
| `histeresisFraccion` | 0.3 | Mejora relativa mínima para cambiar (30%) |
| `histeresisMs` | 15 | Mejora absoluta mínima en latencia (ms) |
| `histeresisCaudalFraccion` | 0.5 | Mejora relativa mínima en caudal (50%) |
| `permanenciaMs` | 6000 | Tiempo mínimo en un carril antes de reevaluar (6s) |
| `preferirDirecto` | true | Directo tiene bonus en scoring |
| `routerSoloSiGanaClaro` | 1.5 | Router/capa debe ser 1.5x mejor para ganar |

---

## 6. Extensión a otros casos de uso

El mismo elector (`electorCaminos`) es **reutilizable** por ser un módulo puro:

| Caso de uso | Funciones relevantes | Adaptación |
|-------------|---------------------|------------|
| **Control remoto** | `ordenes`, `entrada`, `video`, `telemetria` | Ya integrado en `medio-estado.ts` |
| **Transferencia de archivos** | `archivo` (reparto multitrayecto) | `canal-multitrayecto.ts` usa `plan.reparto` |
| **Llamadas / videollamadas** | `video`, `entrada` (audio) | Mismo elector, prioridad `video` > `entrada` |
| **Internet compartido** | `archivo` (tráfico bulk), `ordenes` (DNS/control) | Añadir función `trafico` si hace falta |
| **Apps en nodos** | `ordenes` (comandos), `archivo` (datos), `video` (streaming) | Mismo elector, el nodo declara sus carriles en su saludo |

**Para cada caso:** se pasan los mismos `candidatos` (enlaces hacia el nodo/aparato destino) y el elector devuelve el plan óptimo. El registro honesto (`lineaRegistroSesion`) sirve para depuración y auditoría en todos los casos.

---

## 7. Lectura de `lanas` del saludo (pendiente de cableado completo)

Cada neurona anuncia en su saludo firmado sus `lanas` (`matriz-enlaces.ts:34-42`):
```ts
interface LanasAnunciadas {
  "lan-tcp": boolean;
  "ble-gatt": { central: boolean; periferico: boolean };
  "ble-l2cap": boolean;
  "wifi-direct": { go: boolean; cliente: boolean; concurrente: boolean };
  "wifi-aware": boolean;
  awdl: boolean;
  "punto-acceso-optin": boolean;
}
```

**Cableado futuro (próxima tarea):** en `refrescarContexto`, cruzar `candidatos` del transporte con `lanas` del saludo del par (guardadas en `neuron_devices` o recibidas por faro) para:
- Validar que un candidato `wifi-direct` realmente tiene `go/cliente` compatible en ambos lados.
- Descartar candidatos que la matriz dice que no valen (`decidirPareja` devuelve `descartadas`).
- Usar `lanasParaPesado` (`matriz-enlaces.ts:394-399`) para saber qué carriles pueden ir simultáneos para carga pesada.

---

## 8. Cifrado extremo a extremo

Cada trozo/paquete viaja por `CanalSellado` (`sesion-cifrada` existente):
- La sesión de control remoto abre un `CanalSellado` por carril (o uno solo que multiplexa).
- `canal-multitrayecto.ts` ya envía trozos binarios o base64 según capacidad del enlace.
- El receptor reensambla y verifica SHA-256 (ya implementado en `archivos-malla.ts`).

---

## 9. Pruebas (vitest con transportes simulados)

Archivo: `src/lib/malla/__tests__/elector-caminos.test.ts`

| Prueba | Qué verifica |
|--------|--------------|
| `directo más rápido gana para órdenes y entrada` | `local:1` (5ms) gana a `cuenta:B` (50ms) y `relevo:1` |
| `video elige el de más caudal` | `local:1` (15Mbps) gana a `cuenta:B` (8Mbps) |
| `router solo gana si es CLARAMENTE mejor (1.5x)` | `servidor:1` (20ms) gana a `local:1` (100ms) pese a ser capa |
| `router NO gana si solo es ligeramente mejor` | `local:1` (30ms) sigue ganando vs `servidor:1` (25ms) |
| `histéresis: no cambia antes de 6s` | Decisión previa se mantiene aunque haya mejor |
| `cambio justificado tras 6s si claramente mejor` | Cambia a `cuenta:B` (10ms) desde `local:1` (50ms) |
| `carril que cae: respaldo toma el relevo` | `respaldo` = `cuenta:B` si `local:1` falla |
| `reparto multitrayecto video con 2+ directos` | Pesos ~70/30 según capacidad |
| `reparto multitrayecto archivo con 2+ directos` | Dos carriles en reparto |
| `sin carriles directos, usa el mejor de capa` | `relevo:1` (80ms) gana a `servidor:1` (100ms) |
| `registro honesto: carriles, medidos, motivos, reparto` | Línea `control-elector ...` completa |
| `preferirDirecto=false: router gana por métricas puras` | `servidor:1` gana si no hay bonus directo |
| `Bluetooth no se usa para video si hay alternativa` | `local:1` (15Mbps) gana a `ble:1` (120kbps) |
| `telemetría usa lo que haya` | El menos malo entre capa |

**Todas las pruebas pasan** (16/16).

---

## 10. Archivos modificados/creados

| Archivo | Cambio |
|---------|--------|
| `src/lib/malla/elector-caminos.ts` | **NUEVO** — Elector único de caminos (módulo puro) |
| `src/lib/malla/__tests__/elector-caminos.test.ts` | **NUEVO** — 16 pruebas con transportes simulados |
| `src/lib/control-remoto/medio-estado.ts` | Integra elector en `refrescarContexto` y `ordenAutoInteligente`; añade `electorPlan` y `electorEstadoPrevio` a `Interno`; log honesto con `lineaRegistroSesion` |
| `architecture/autoenrutamiento-directo-primero.md` | **ESTE DOCUMENTO** — Contrato, principio, algoritmo, métricas, extensión |

---

## 11. Próximos pasos (fuera de esta tarea)

1. **Cablear `lanas` del saludo** en `refrescarContexto` para validar candidatos contra la matriz real de la pareja.
2. **Unificar `multicapa-antenas.ts`** con el elector (hoy coexisten; el elector es más general y reemplaza la lógica de planificación de antenas).
3. **Extender a `archivos-malla.ts`** para que use `plan.reparto` del elector en lugar de su propia lógica de selección.
4. **Añadir métricas de pérdidas** reales desde `RTCPeerConnection.getStats()` (hoy `perdida` suele ser `null`).
5. **Interfaz en Genesis** para ver el registro honesto por sesión (`control-elector ...`).

---

*Fin del contrato MAL1201A. El principio de Maggasukha queda codificado: directo primero, router solo si gana claro, multiseñal simultánea, fraccionado, cifrado extremo a extremo, reevaluación viva, registro honesto.*