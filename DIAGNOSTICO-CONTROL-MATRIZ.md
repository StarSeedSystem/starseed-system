# Diagnóstico: Por qué el control no usa el orden de carriles de matriz-enlaces.ts

## Resumen

El control remoto **no usa** `matriz-enlaces.ts::decidirPareja()` ni el orden `ORDEN_LANAS` (awdl → wifi-aware → wifi-direct → ble-l2cap → ble-gatt → lan-tcp). En su lugar, usa su propia lógica en `auto-enlace.ts` y `medio.ts` que clasifica los enlaces por **medio de transporte** (bluetooth, wifi-directo, red-local, internet, nodo, turn, servidor, lora) y filtra solo los "directos".

## Dónde se decide el medio del control (archivo y línea)

### 1. `src/lib/control-remoto/medio-estado.ts` — `refrescarContexto()` (líneas 208-256)
```typescript
// Obtiene candidatos del sistema de mensajería (NO de la matriz)
const [t, el, mm, wf, ice] = await Promise.all([
    import("@/lib/malla/transporte-universal"),
    import("@/lib/malla/eleccion-enlace"),
    import("@/lib/mensajeria/medios/medios"),
    import("@/lib/malla/enlace-wifi-orquestacion"),
    import("@/lib/llamadas/ice").catch(() => null),
]);
const enlaces = await t.enlacesDisponibles();
const candidatos: CandidatoMedio[] = mm.candidatosDesdeEnlaces(enlaces, ...);
```
**No llama a `decidirPareja()` ni usa `ORDEN_LANAS`.**

### 2. `src/lib/control-remoto/medio-estado.ts` — `candidatosAEnlacesDisponibles()` (líneas 270-290)
```typescript
// Traduce CandidatoMedio a EnlaceDisponible usando medioDeEnlaceUsado() de medio.ts
const real = medioDeEnlaceUsado(c, (id) => false);
const directo = real.camino === "directo";
return {
    tipo: c.enlaceId.startsWith("ble:") ? "ble" : c.enlaceId.startsWith("nativo:") || c.enlaceId.startsWith("local:") ? "nativo" : "cuenta",
    sinInternet: directo && c.medio !== "p2p-internet",
    ruta: c.ruta ?? (directo ? "misma-red-local" : null),
    // ...
};
```
Usa `medioDeEnlaceUsado()` de `medio.ts` (clasificación por medio de transporte), **no** `lanaDeEnlace()` de `matriz-enlaces.ts`.

### 3. `src/lib/control-remoto/auto-enlace.ts` — `enlacesAuto()` (líneas 77-99)
```typescript
// Filtra SOLO enlaces "directo" (camino === "directo" según medioDeEnlaceUsado)
const directos = lista.filter((e) => e.directo);
const pool = directos; // Los no-directos NI SE CONSIDERAN si hay directos
```
Ordena por latencia/caudal **dentro de los directos**, sin respetar el orden de carriles de la matriz.

### 4. `src/lib/control-remoto/medio.ts` — `planOrdenes()` (líneas 219-251)
```typescript
// Para cada medio elegido manualmente, filtra por TipoMedio (bluetooth, wifi-directo, red-local, internet)
const medioDe = (c: CandidatoMedio): TipoMedio | null => medioDeEnlaceUsado(c, wd).medio;
pasos = buenos.filter((c) => medioDe(c) === "bluetooth"); // o "wifi-directo", "red-local", etc.
```
De nuevo, usa la clasificación por `TipoMedio`, no los carriles de la matriz.

## Qué carriles anuncia cada neurona en su saludo

Las 4 neuronas anuncian sus `lanas` en el saludo firmado (campo `lanas`):

| Neurona | Plataforma | Carriles anunciados (`lanas`) | Fuente |
|---------|------------|------------------------------|--------|
| Mac (macOS) | macOS | awdl: true, ble-gatt: {central:true, periferico:true}, ble-l2cap: true, lan-tcp: true, wifi-direct: {go:false, cliente:false, concurrente:false} | `matriz-enlaces.ts:231-235` `lanasPlenas("macos")` |
| Maggabox (Linux) | linux | ble-gatt: {central:true, periferico:true}, ble-l2cap: true, lan-tcp: true, wifi-direct: {go:true, cliente:true, concurrente:false} | `matriz-enlaces.ts:238-239` `lanasPlenas("linux")` |
| Tableta (Android) | android | wifi-aware: true, wifi-direct: {go:true, cliente:true, concurrente:true}, ble-gatt: {central:true, periferico:true}, ble-l2cap: true, lan-tcp: true | `matriz-enlaces.ts:236-237` `lanasPlenas("android")` |
| Teléfono (Android) | android | Igual que tableta | `matriz-enlaces.ts:236-237` |

**Cómo se leen:** `matriz-enlaces.ts:106-119` `leerLanas()` lee el campo `lanas` del saludo; si no viene, `lanasDeSaludo()` (línea 157-164) infiere por plataforma vía `lanasInferidas()` (líneas 128-154).

## Qué carriles resultan para cada pareja (según la matriz)

Usando `decidirPareja()` con `lanasPlenas()`:

| Pareja | Carriles disponibles (orden matriz) | Notas |
|--------|-------------------------------------|-------|
| Mac ↔ Mac | awdl, ble-l2cap, ble-gatt, lan-tcp | Sin wifi-direct ni wifi-aware |
| Mac ↔ Linux | ble-l2cap, ble-gatt, lan-tcp | Sin AWDL (solo Apple), sin wifi-direct (macOS no lo tiene) |
| Mac ↔ Android | ble-l2cap, ble-gatt, lan-tcp | Sin AWDL, sin wifi-direct, sin wifi-aware |
| Linux ↔ Android | wifi-direct, ble-l2cap, ble-gatt, lan-tcp | WiFi Direct estándar (GO el que conserva WiFi) |
| Android ↔ Android | wifi-aware, wifi-direct, ble-l2cap, ble-gatt, lan-tcp | Orden completo salvo AWDL |

## Por qué el control no sigue este orden

1. **Clasificación distinta**: La matriz usa 6 carriles técnicos (`Lana`); el control usa 8 medios de transporte (`TipoMedio`). No hay mapeo 1:1 (ej: "wifi-directo" en control = wifi-direct + awdl + wifi-aware de la matriz).

2. **Filtro "solo directos"**: `auto-enlace.ts:114-118` descarta TODOS los no-directos (relevo, TURN, servidor) si queda ALGÚN directo. La matriz pone `lan-tcp` (router) al final pero **sí lo considera**.

3. **Sin medición simultánea**: El control mide latencia/caudal por enlace individual cuando envía (`auto-enlace.ts` usa `rttMs` y `kbps` ya medidos). La tarea pide **medir TODOS a la vez** antes de elegir.

4. **Elección por función ausente**: El control elige UN enlace para órdenes y OTRO para pantalla (vídeo), pero no fragmenta vídeo entre varios carriles ni asigna entrada/telemetría por separado.

5. **Registro incompleto**: `medio.ts:380-381` `lineaRegistroMedio` registra `elegido`, `ordenes`, `pantalla` pero **no** qué carriles existían, cuáles se midieron, por qué ganó cada uno, ni por dónde viajó cada función.

## Qué falta para cumplir la tarea

1. **Elector único** que use `matriz-enlaces.ts::decidirPareja()` para saber qué carriles caben entre la pareja, y luego los mida a todos en paralelo (`elector-camino-directo.ts::medirCarriles` ya existe).

2. **Asignación por función**: órdenes/entrada/telemetría → menor latencia; vídeo → mayor caudal; fragmentación si hace falta.

3. **Preferencia directa configurable**: router solo si gana claramente (margen 30% + umbral absoluto) o no hay directo.

4. **Re-evaluación en marcha** sin cortar sesión (`elector-camino-directo.ts::debeCambiarCarril` ya existe).

5. **Registro honesto de sesión** (`elector-camino-directo.ts::registrarSesion` y `registrarCambio` ya existen).

6. **Integración en `medio-estado.ts`** para que el modo "automático" use este elector en lugar de `auto-enlace.ts`.

7. **Contrato nuevo** `architecture/autoenrutamiento-directo-primero.md`.