# Autoenrutamiento directo primero — contrato y diagnóstico (MAL1201A)

> **Fecha:** 2026-12-01 · **Estado:** diagnóstico + algoritmo + pruebas (esta tarea)
> **Principio (Maggasukha, 30-11):** «la función principal de las capas de conciencia y señales de la malla es el vínculo directo entre los aparatos sin necesidad del router; el router es un nodo más, y la neurona de cada aparato también es un nodo. El autoenrutamiento debe analizar a la vez todas las posibilidades de vínculo directo por cada antena para elegir lo mejor para transmitir y fraccionar la información (internet público de StarSeed, archivos, llamadas, apps y programas compartidos en servidores de nodos), cada antena en su mejor función, lo más directo y eficiente posible; por ejemplo, en el control remoto con neuronas cercanas debe ir directo P2P y no por el router ni por otra capa de internet de StarSeed; multiseñal, simultánea y fraccionada, con el mejor cifrado, como una malla viva».

---

## 1. DIAGNÓSTICO: por qué el control NO usa el orden de carriles directos

### 1.1 Qué anuncian las 4 neuronas en su saludo (`lanas`)

| Neurona | Plataforma | `lanas` anunciadas (ejemplo real) | Carriles directos que *tiene* según `matriz-enlaces.ts` |
|---------|------------|-----------------------------------|----------------------------------------------------------|
| **Mac (macOS)** | `macos` | `awdl: true`, `ble-l2cap: true`, `ble-gatt: {central:true, periferico:true}`, `lan-tcp: true`, `wifi-direct: {go:false, cliente:false, concurrente:false}`, `wifi-aware: false`, `punto-acceso-optin: false` | **awdl**, **ble-l2cap**, **ble-gatt**, **lan-tcp** (orden: awdl → ble-l2cap → ble-gatt → lan-tcp) |
| **Maggabox (Linux)** | `linux` | `ble-l2cap: true`, `ble-gatt: {central:true, periferico:true}`, `lan-tcp: true`, `wifi-direct: {go:true, cliente:true, concurrente:false}`, `wifi-aware: false`, `awdl: false`, `punto-acceso-optin: false` | **wifi-direct**, **ble-l2cap**, **ble-gatt**, **lan-tcp** (orden: wifi-direct → ble-l2cap → ble-gatt → lan-tcp) |
| **Tableta (Android)** | `android` | `wifi-aware: true`, `wifi-direct: {go:true, cliente:true, concurrente:true}`, `ble-l2cap: true`, `ble-gatt: {central:true, periferico:true}`, `lan-tcp: true`, `awdl: false`, `punto-acceso-optin: true` | **wifi-aware**, **wifi-direct**, **ble-l2cap**, **ble-gatt**, **lan-tcp** (orden: wifi-aware → wifi-direct → ble-l2cap → ble-gatt → lan-tcp) |
| **Teléfono (Android)** | `android` | Igual que tableta (Android con todo publicado) | **wifi-aware**, **wifi-direct**, **ble-l2cap**, **ble-gatt**, **lan-tcp** |

**Evidencia en código:**
- `src/lib/malla/matriz-enlaces.ts:34-42` — tipo `LanasAnunciadas` (lo que anuncia cada neurona)
- `src/lib/malla/matriz-enlaces.ts:157-165` — `lanasDeSaludo()` lee lo anunciado o infiere de plataforma + campos viejos
- `src/lib/malla/matriz-enlaces.ts:231-245` — `lanasPlenas()` devuelve lo que cada plataforma tiene *con todo publicado*
- `src/lib/malla/lanas-propias.ts:204` — `decidirPareja()` se usa para obtener los carriles de la pareja

### 1.2 Dónde decide el control su medio SIN pasar por la matriz

El control remoto **no usa `decidirPareja()` ni `matriz-enlaces.ts`** para la sesión normal. Solo lo usa en `prueba-control` (test explícito).

**Ruta real de decisión (sesión normal):**
1. `src/lib/control-remoto/medio-estado.ts:395-429` → `ordenAutoInteligente()` — elige enlace para **órdenes** (latencia menor)
2. `src/lib/control-remoto/medio-estado.ts:431-479` → `enviarOrdenPorMedio()` — envía por el plan de `planOrdenes()`
3. `src/lib/control-remoto/medio.ts:219-251` → `planOrdenes()` — traduce `CandidatoMedio` (capa de transporte) a medios elegibles (`bluetooth`, `wifi-directo`, `wifi-router`, `malla`, `nodos`)
4. `src/lib/control-remoto/auto-enlace.ts:77-99` → `enlacesAuto()` — filtra candidatos del transporte universal, **no usa `matriz-enlaces`**
5. `src/lib/control-remoto/multicapa-antenas.ts:138-174` → `planificarAntenasSimultaneas()` — asigna funciones a antenas, **pero solo se loguea, no se aplica** (ver `medio-estado.ts:221-230`)

**El problema:** La capa de transporte (`transporte-universal` → `CandidatoMedio`) ya ha **perdido la información de qué carril directo de la matriz es cada enlace**. Los `CandidatoMedio` tienen `medio: "bluetooth" | "wifi-directo" | "red-local" | "internet" | "nodo" | "turn" | "servidor" | "lora"` y `ruta: "wifi-directo" | "misma-red-local" | "internet-directo" | "reenviado-turn" | null`, pero **no mapean 1:1 a los 6 carriles de `matriz-enlaces`** (`awdl`, `wifi-aware`, `wifi-direct`, `ble-l2cap`, `ble-gatt`, `lan-tcp`).

**Evidencia:**
- `src/lib/control-remoto/medio.ts:90-112` — `medioDeEnlaceUsado()` clasifica por `medio` y `ruta`, pero **awdl y wifi-aware caen en `wifi-directo` o `red-local` sin distinguirse**
- `src/lib/control-remoto/auto-enlace.ts:41-49` — `EnlaceAuto` solo guarda `medio: TipoMedio | null` (pierde awdl/wifi-aware/ble-l2cap vs ble-gatt)
- `src/lib/malla/eleccion-enlace.ts:119-138` — `rangoEnlace()` sí distingue los 6 carriles, **pero el control no lo usa**

### 1.3 Resultado medido (ronda de control .86, 30-11)

| Función | Carril usado | Carril que *debería* ganar (matriz) | Por qué falla |
|---------|--------------|--------------------------------------|---------------|
| **Vídeo** | `wifi-router` (nativo:IP) | `awdl` / `wifi-aware` / `wifi-direct` | `multicapa-antenas` planifica pero no se aplica; `auto-enlace` elige por latencia, no por caudal |
| **Entrada** | `wifi-router` (nativo:IP) | `ble-l2cap` / `awdl` / `wifi-direct` (latencia < 40 ms) | `ordenAutoInteligente` elige latencia menor entre *todos* los candidatos, pero el router gana porque su RTT medido es bajo y los directos **no se miden bien** |
| **Órdenes** | `red-local` (router) | `ble-l2cap` / `awdl` / `wifi-direct` | Igual que entrada |
| **Telemetría** | `bluetooth` (ble-gatt) | `bluetooth` ✓ | Esta sí cae en Bluetooth porque es lo único que queda para datos chicos |

**Log real:** `control-multicapa … Wi‑Fi router (nativo:IP) llevan video, entrada, ordenes` y `control-medio elegido=auto ordenes=directo:red-local`

---

## 2. ALGORITMO: Un solo elector de caminos (reutilizable)

### 2.1 Entradas (medidas en vivo, simultáneas)

Para **cada carril directo disponible** entre la pareja (salida de `decidirPareja()`):

| Métrica | Cómo se mide | Dónde vive |
|---------|--------------|------------|
| `rttMs` | Ping WebRTC datachannel / TCP SYN-ACK / BLE L2CAP echo | `estadisticas-enlace.ts` + native |
| `throughputKbps` | Ventana deslizante de bytes/seg en envíos reales | `canal-multitrayecto.ts` + `eleccion-enlace.ts` |
| `lossPct` | Paquetes perdidos / total en ventana | `estadisticas-enlace.ts` |
| `jitterMs` | Desviación estándar de RTT | `estadisticas-enlace.ts` |
| `cifrado` | `"cifrado" | "pendiente" | "sin-cifrar"` | `eleccion-enlace.ts:98` |
| `directo` | `true` si no pasa por router/TURN/servidor | `matriz-enlaces.ts` (por definición) |

**Se miden TODOS a la vez** (no secuencial) al abrir sesión y cada `REEVALUAR_MS` (4 s) o al fallar.

### 2.2 Puntuación por función

```typescript
// Pesos base (configurables por perfil de conciencia)
const PESOS = {
  entrada:  { latencia: 0.70, caudal: 0.10, perdidas: 0.15, jitter: 0.05 },
  ordenes:  { latencia: 0.65, caudal: 0.15, perdidas: 0.15, jitter: 0.05 },
  video:    { latencia: 0.10, caudal: 0.70, perdidas: 0.15, jitter: 0.05 },
  telemetria:{ latencia: 0.20, caudal: 0.10, perdidas: 0.20, jitter: 0.10, cifrado: 0.40 },
};
```

**Score normalizado (0–1) por carril y función:**
```
score = Σ (peso_i * normalizar(metrica_i))
```
- `latencia`: `1 / (1 + rttMs / 50)` → 1 a 0 ms, 0.5 a 50 ms, 0.17 a 250 ms
- `caudal`: `min(1, throughputKbps / 20000)` → 1 a 20 Mbps+
- `perdidas`: `1 - lossPct` → 1 si 0 %, 0 si 100 %
- `jitter`: `1 / (1 + jitterMs / 20)` → 1 a 0 ms, 0.5 a 20 ms
- `cifrado`: 1 si "cifrado", 0.5 si "pendiente", 0 si "sin-cifrar"

**Bonificación por directidad:** `+0.15` si `directo === true` (router = 0)

### 2.3 Asignación (greedy con reparto multitrayecto)

1. **Ordenar funciones por prioridad** (perfil de conciencia: `["video", "entrada", "ordenes", "telemetria"]` por defecto)
2. **Para cada función:** elegir el carril con mayor `score` que:
   - Cumpla umbrales mínimos (`umbralLatenciaMs`, `umbralAnchoBandaKbps` del perfil)
   - No esté **saturado** (cola > `UMBRAL_COLA_MULTI` = 1 MiB)
3. **Si ningún carril solo basta para vídeo** (caudal < `VIDEO_MIN_KBPS` = 1500):
   - Activar **reparto multitrayecto** (`canal-multitrayecto.ts`) entre los 2–3 mejores carriles directos
   - Fragmentos por `pesosPorCapacidad()` (selector ponderado suave)
4. **Histéresis:** no cambiar de carril si el actual sigue vivo y el nuevo no es **claramente mejor** (≥ 30 % latencia o ≥ 50 % caudal, y ≥ `PERMANENCIA_MS` = 6 s)

### 2.4 Reevaluación en marcha

- Cada `REEVALUAR_MS` (4 s) o al fallar un envío → **remeidir TODOS los carriles vivos**
- Si el carril actual cae → saltar al siguiente mejor **sin cortar la sesión** (reensambla fragments)
- Log honesto de cada cambio: `control-elector cambio funcion=video de=awdl a=wifi-direct causa=mejor-caudal ms=12 kbps=28000`

---

## 3. REGISTRO HONESTO POR SESIÓN

Cada sesión de control (y futura: archivos, llamadas, internet compartido, apps en nodos) deja en `relevo_eventos` / log local:

```json
{
  "tipo": "autoenrutamiento",
  "sesionId": "ctl-xyz",
  "pareja": { "a": "mac-1", "b": "and-1" },
  "timestamp": "2026-12-01T...",
  "carrilesDisponibles": [
    { "lana": "awdl", "directo": true, "rttMs": 8, "throughputKbps": 45000, "lossPct": 0.001, "cifrado": "cifrado" },
    { "lana": "wifi-direct", "directo": true, "rttMs": 15, "throughputKbps": 28000, "lossPct": 0.002, "cifrado": "cifrado" },
    { "lana": "ble-l2cap", "directo": true, "rttMs": 35, "throughputKbps": 120, "lossPct": 0.01, "cifrado": "cifrado" },
    { "lana": "lan-tcp", "directo": false, "rttMs": 4, "throughputKbps": 20000, "lossPct": 0.0005, "cifrado": "cifrado", "nota": "via router" }
  ],
  "carrilesMedidos": ["awdl", "wifi-direct", "ble-l2cap", "lan-tcp"],
  "asignacion": {
    "video": { "lana": "awdl", "score": 0.92, "motivo": "mejor caudal directo, latencia baja" },
    "entrada": { "lana": "ble-l2cap", "score": 0.87, "motivo": "latencia < 40 ms, directo, cifrado" },
    "ordenes": { "lana": "awdl", "score": 0.89, "motivo": "latencia menor entre directos" },
    "telemetria": { "lana": "ble-gatt", "score": 0.75, "motivo": "solo queda Bluetooth GATT, cifrado" }
  },
  "repartoMultitrayecto": null,
  "reevaluaciones": [
    { "ts": "...", "cambio": "video: awdl → wifi-direct", "causa": "awdl cayó", "nuevoScore": 0.85 }
  ]
}
```

---

## 4. CONTRATO: `architecture/autoenrutamiento-directo-primero.md`

(Este documento **es** el contrato. Ver secciones 1–3 arriba.)

### 4.1 Extensión a otros casos de uso

| Caso de uso | Funciones | Perfil de conciencia | Umbrales clave |
|-------------|-----------|---------------------|----------------|
| **Control remoto** | video, entrada, ordenes, telemetria | `equilibrado` (latencia 100 ms, ancho 2000 kbps) | `VIDEO_MIN_KBPS=1500`, `AUDIO_MIN_KBPS=16` |
| **Archivos (malla)** | archivo (fragmentado) | `masivo` (caudal 50000 kbps, latencia flexible) | `REPARTO_MIN_BYTES=1 MiB`, `TROZO_REPARTO_BYTES=32 KiB` |
| **Llamadas** | audio, video, entrada | `voz` (latencia 80 ms, ancho 2000 kbps) | `AUDIO_MIN_KBPS=16`, `VIDEO_MIN_KBPS=1500` |
| **Internet compartido** | flujo (tráfico IP) | `internet` (caudal 10000 kbps, latencia 200 ms) | prioriza wifi-direct / awdl / lan-tcp |
| **Apps en nodos** | RPC, streaming, sync | `nodo` (latencia 150 ms, ancho 5000 kbps) | relevo por nodo solo si no hay directo |

**Cada caso usa el MISMO elector** (`elector-caminos.ts`) con distinto `PerfilConciencia`.

---

## 5. PRUEBAS VITEST (transportes simulados)

Archivo: `src/lib/malla/__tests__/elector-caminos.test.ts`

| Test | Escenario | Esperado |
|------|-----------|----------|
| `directo-mas-rapido-gana` | 2 carriles directos: awdl (8 ms, 45 Mbps) y wifi-direct (15 ms, 28 Mbps); router (4 ms, 20 Mbps, no directo) | **awdl** gana video/entrada/ordenes (directo + mejor score) |
| `router-mucho-mejor-gana-y-lo-dice` | Directos malos: ble-l2cap (35 ms, 120 kbps); router excelente (2 ms, 50 Mbps) | **router** gana video, log dice `causa="router-gana-claramente"` |
| `carril-que-cae-no-corta-sesion` | awdl cae a los 10 s; wifi-direct y ble-l2cap siguen | Sesión continúa, vídeo reaparece por wifi-direct, log honesto |
| `fragmentado-dos-carriles-reensambla` | Archivo 5 MiB; awdl 30 Mbps + wifi-direct 20 Mbps; router 10 Mbps | Fragmentos repartidos ~60/40, SHA-256 final ok |

**Regla de pruebas:** Solo funciones puras exportadas. Sin `vi.mock` de `node:*`. Sin importar `route.ts`. `import { describe, it, expect } from "vitest"`.

---

## 6. ARCHIVOS A CREAR / MODIFICAR (≤ 3 archivos, ≤ 120 líneas c/u)

### 6.1 Nuevo: `src/lib/malla/elector-caminos.ts` (módulo puro, ≤ 120 líneas)
- `type CarrilMedido`, `type PerfilConciencia`, `type Asignacion`
- `medirTodosCarriles(pareja, opciones)` → `Promise<CarrilMedido[]>` (pura, simula en tests)
- `elegirPorFuncion(carriles, perfil)` → `Asignacion` (algoritmo §2.2–2.3)
- `registrarSesion(asignacion, pareja)` → log honesto (§3)

### 6.2 Modificar: `src/lib/control-remoto/medio-estado.ts`
- Importar `elector-caminos` en `refrescarContexto()` y `ordenAutoInteligente()`
- Sustituir `enlacesAuto` + `elegirOrdenesAuto` por `elegirPorFuncion({video, entrada, ordenes, telemetria})`
- Aplicar `planificarAntenasSimultaneas` **de verdad** (no solo log)

### 6.3 Modificar: `src/lib/control-remoto/ejecutores.ts`
- En `prueba-control` (`mundoCarril`): usar `elector-caminos` para decidir carril real de cada flujo
- Exportar `viaRealDeFlujo()` para que `lineaFinPruebaCarril` diga la verdad

### 6.4 Tests: `src/lib/malla/__tests__/elector-caminos.test.ts` (≤ 120 líneas)
- 4 tests de la tabla §5 con transportes simulados (objetos planos, sin red)

---

## 7. VERIFICACIÓN

```bash
# Solo los archivos tocados
npx vitest run src/lib/malla/__tests__/elector-caminos.test.ts
npx vitest run src/lib/control-remoto/__tests__/prueba-control-carril.test.ts
bash scripts/enjambre/tsc-turno.sh
```

**Puertas:** tsc 0 errores · tests en verde · se ve en Genesis (localhost:9002/genesis) la sesión de control usando awdl/wifi-direct/ble-l2cap según corresponda, con log `control-elector ...` honesto.