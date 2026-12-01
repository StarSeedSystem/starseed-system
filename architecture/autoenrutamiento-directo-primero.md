# Autoenrutamiento Directo Primero — Contrato MAL1201A

> **Principio (Maggasukha, 30-11):** «la función principal de las capas de conciencia y señales de la malla es el vínculo directo entre los aparatos sin necesidad del router; el router es un nodo más, y la neurona de cada aparato también es un nodo. El autoenrutamiento debe analizar a la vez todas las posibilidades de vínculo directo por cada antena para elegir lo mejor para transmitir y fraccionar la información (internet público de StarSeed, archivos, llamadas, apps y programas compartidos en servidores de nodos), cada antena en su mejor función, lo más directo y eficiente posible; por ejemplo, en el control remoto con neuronas cercanas debe ir directo P2P y no por el router ni por otra capa de internet de StarSeed; multiseñal, simultánea y fraccionada, con el mejor cifrado, como una malla viva».

---

## 1. Qué resuelve este contrato

Hoy el control remoto elige su medio con lógica propia (`auto-enlace.ts`, `medio.ts`) que:
- Clasifica enlaces por **medio de transporte** (bluetooth, wifi-directo, red-local, internet, nodo, turn, servidor, lora), no por **carril técnico** (awdl, wifi-aware, wifi-direct, ble-l2cap, ble-gatt, lan-tcp).
- Filtra "solo directos" y descarta relevo/TURN/servidor aunque el router (lan-tcp) sea claramente mejor.
- No mide todos los carriles a la vez antes de elegir.
- No asigna cada función (órdenes, entrada, vídeo, telemetría) a su mejor carril.
- No fragmenta el vídeo entre varios carriles cuando uno no basta.
- No reevalúa en marcha cambiando de carril sin cortar la sesión.
- No deja registro honesto de qué carriles había, cuáles se midieron, por qué ganó cada uno y por dónde viajó cada función.

Este contrato define **un solo elector de caminos** reutilizable por:
- **Control remoto** (órdenes, entrada, vídeo, telemetría)
- **Archivos** (reparto multitrayecto por capacidad)
- **Llamadas** (audio/vídeo por mejor carril, fragmentado si hace falta)
- **Internet compartido** (tráfico de apps por mejor carril, router solo si gana)
- **Apps en nodos** (datos de apps servidas por otras neuronas)

---

## 2. Algoritmo del Elector Único

### 2.1 Entradas

- **Pareja de neuronas** (A, B) con sus `lanas` anunciadas en el saludo (leídas por `matriz-enlaces.ts::leerLanas` / `lanasDeSaludo`).
- **Matriz de carriles** para la pareja: `matriz-enlaces.ts::decidirPareja(A, B)` → `DecisionPareja.lanas[]` en orden fijo (awdl → wifi-aware → wifi-direct → ble-l2cap → ble-gatt → lan-tcp), con roles GO/central-periférico resueltos.
- **Enlaces disponibles reales** hacia B: `transporte-universal.ts::enlacesDisponibles()` filtrados por `eleccion-enlace.ts::alcanzaDestino`.
- **Mapeo enlace → carril**: `matriz-enlaces.ts::lanaDeEnlace(id, tipo)` (awdl, wifi-aware, wifi-direct, ble-l2cap, ble-gatt, lan-tcp, o null).

### 2.2 Fase 1 — Medición simultánea de TODOS los carriles disponibles

```typescript
// elector-camino-directo.ts::medirCarriles()
async function medirCarriles(
  carriles: EnlaceDisponible[],           // Solo los que decidePareja() dice que valen Y están abiertos
  opciones: OpcionesMedicion = {},
  medidor?: MedidorReal                   // En producción: ping/WebRTC stats por cada enlace
): Promise<MedicionCarril[]>
```

**Mide en paralelo** durante `duracionMs` (defecto 2000 ms) con muestras cada `intervaloMs` (defecto 200 ms):
- **Latencia media** (RTT, ms)
- **Caudal sostenido** (kbps)
- **Pérdidas %** (0-100)
- **Estable** = pérdidas ≤ 10% Y latencia ≤ 500 ms (configurable)
- **Directo** = carril ≠ "lan-tcp" (P2P sin router)

**Devuelve TODOS los carriles medidos** (incluyendo inestables); el llamador decide cuáles usar.

### 2.3 Fase 2 — Elección por función

```typescript
// elector-camino-directo.ts::elegirPorFuncion()
function elegirPorFuncion(
  mediciones: MedicionCarril[],
  funcion: "ordenes" | "entrada" | "video" | "telemetria",
  contexto: ContextoEleccion = {}
): EleccionPorFuncion
```

**Reglas de asignación:**

| Función | Métrica principal | Fragmentación |
|---------|-------------------|---------------|
| `ordenes` | Menor latencia | No |
| `entrada` | Menor latencia | No |
| `telemetria` | Menor latencia (estable) | No |
| `video` | Mayor caudal | **Sí** si `caudalRequeridoKbps` > mejor carril solo |

**Preferencia por lo directo** (`preferirDirecto: true` por defecto):
- Si el mejor global es **router (lan-tcp)** pero hay carril directo estable:
  - **Latencia (órdenes/entrada/telemetría):** Router gana solo si mejora ≥ 30% **Y** ≥ 10 ms absolutas.
  - **Caudal (vídeo):** Router gana solo si mejora ≥ 30% en caudal.
- Si router no gana claramente → **elige el mejor directo**.
- Si no hay directos estables → elige el mejor no-directo (relevo/TURN/servidor) con motivo `"sin directos: ..."`.

**Fragmentación de vídeo** (`caudalRequeridoKbps`):
1. Ordena carriles estables por caudal descendente.
2. Acumula carriles hasta alcanzar el caudal requerido.
3. Si hacen falta ≥ 2 carriles y la suma alcanza el requisito → **fragmentado**.
4. Reparto de trozos: `eleccion-enlace.ts::planReparto()` (ponderado por caudal medido, método del mayor resto).
5. Selector de envío: `eleccion-enlace.ts::crearSelectorPonderado()` (suave, estilo nginx).

### 2.4 Fase 3 — Re-evaluación en marcha (sin cortar sesión)

```typescript
// elector-camino-directo.ts::debeCambiarCarril()
function debeCambiarCarril(
  actual: EleccionPorFuncion,
  nuevaMedicion: MedicionCarril,
  medicionActual: MedicionCarril | null,
  tiempoEnUsoMs: number,
  contexto: ContextoEleccion = {}
): { cambiar: boolean; causa: string; nuevaEleccion: EleccionPorFuncion } | null
```

**Cambia de carril solo si:**
1. **Permanencia mínima** ≥ 6000 ms (evita flapping).
2. **El carril actual cayó** (ya no estable) → cambia inmediatamente al mejor disponible (`causa: "fallo-del-anterior"`).
3. **Otro carril mejora CLARAMENTE** (mismo umbral que 2.3: ≥ 30% + umbral absoluto) → cambia (`causa: "mejor-latencia"` o `"mas-caudal"`).
4. **Nunca cambia** por mejoras marginales ni antes de la permanencia mínima.

**Resultado:** Nueva `EleccionPorFuncion` con `carrilId` actualizado, `motivo` explicativo, y `registrarCambio()` anota el cambio en el registro de sesión.

---

## 3. Métricas y Umbrales (Configurables)

| Parámetro | Defecto | Descripción |
|-----------|---------|-------------|
| `duracionMs` | 2000 | Duración total de medición por carril |
| `intervaloMs` | 200 | Intervalo entre muestras |
| `umbralPerdidasPct` | 10 | % pérdidas para marcar inestable |
| `umbralLatenciaMs` | 500 | Latencia máxima para estable |
| `umbralMejoraFraccion` | 0.3 | 30% mejora relativa para cambiar |
| `umbralMejoraAbsoluto` | 10 | ms (latencia) o kbps (caudal) mínimos para cambiar |
| `preferirDirecto` | true | Preferir P2P directo sobre router |
| `margenRouterGanaClaramente` | 0.3 | 30% margen para que router gane sobre directo |
| `PERMANENCIA_MIN_MS` | 6000 | Tiempo mínimo en un carril antes de reevaluar |
| `caudalRequeridoKbps` | (por función) | Para vídeo: 4000 kbps (720p), 8000 (1080p), 20000 (4K) |

---

## 4. Registro Honesto de Sesión

Cada sesión de control/archivos/llamadas crea un `RegistroSesion`:

```typescript
interface RegistroSesion {
  sesionId: string;
  aparatos: [string, string];           // neuronDeviceId de A y B
  carrilesDisponibles: string[];        // IDs de carriles que decidePareja() dijo que valen
  carrilesMedidos: string[];            // IDs que realmente se midieron (abiertos)
  mediciones: MedicionCarril[];         // Latencia, caudal, pérdidas, estable, directo por carril
  elecciones: Record<FuncionControl, EleccionPorFuncion>; // Qué carril para cada función y por qué
  cambios: Array<{                      // Cambios durante la sesión
    timestamp: number;
    funcion: FuncionControl;
    de: string;                         // carrilId anterior
    a: string;                          // carrilId nuevo
    causa: string;                      // "fallo-del-anterior" | "mejor-latencia" | "mas-caudal"
  }>;
  timestamp: number;                    // Inicio de sesión
}
```

**Qué se guarda y se enseña:**
- Al abrir sesión: carriles disponibles, medidos, mediciones crudas, elección por función con motivo.
- Cada cambio: timestamp, función, de→a, causa.
- Al cerrar: registro completo (se envía a diagnóstico/localStorage, **nunca al servidor sin consentimiento**).

---

## 5. Extensión a Otros Usos

### 5.1 Archivos (reutiliza `canal-multitrayecto.ts`)

- **Entrada:** `eleccion-enlace.ts::elegirEnlaces()` ya ordena enlaces por rango (0=directo, 1=P2P local, 2=P2P internet, 3=TURN, 4=relevo, 5=LoRa).
- **Nuevo:** Antes de enviar archivo grande, el elector mide carriles P2P directos (rango 0-1) y usa `elegirPorFuncion(mediciones, "video", { caudalRequeridoKbps: tamaño/tiempoObjetivo })` para decidir fragmentación.
- **Reparto:** `canal-multitrayecto.ts` ya usa selector ponderado por capacidad. El elector provee el `planReparto` y los `carrilesFragmento`.
- **Cifrado:** Cada fragmento por `canal-sellado` / `sesion-cifrada` existentes (extremo a extremo).

### 5.2 Llamadas (audio/vídeo)

- **Audio:** Función `"ordenes"` (baja latencia crítica) → menor latencia, sin fragmentar.
- **Vídeo:** Función `"video"` → mayor caudal, fragmentado si `caudalRequeridoKbps` > mejor carril.
- **Señalización:** Siempre por el carril de menor latencia (como órdenes).
- **Cambio en marcha:** `debeCambiarCarril()` permite mover audio/vídeo a mejor carril sin cortar llamada (renegociación ICE suave).

### 5.3 Internet Compartido (StarSeed público)

- **Tráfico de apps/navegador:** Función `"video"` (alto caudal) → mejor caudal directo; si no hay directo suficiente, fragmenta entre directos; router solo si gana claramente o no hay directo.
- **DNS/pequeñas peticiones:** Función `"ordenes"` → menor latencia.
- **Política por app:** La persona puede marcar apps como "latencia" o "caudal" en Ajustes.

### 5.4 Apps en Nodos (servidores de otras neuronas)

- **Datos de app:** Misma lógica que internet compartido.
- **Descubrimiento:** `decidirPareja()` entre neurona local y neurona del nodo servidor.
- **Relevo:** Si no hay directo al nodo, `lan-tcp` (router) o relevo por otra neurona (`TipoEnlace = "rele"`) entran como carriles no-directos en la medición.

---

## 6. Integración en el Control Remoto

### 6.1 Sustitución del "automático" actual

En `medio-estado.ts`, el modo `"auto"` hoy usa `auto-enlace.ts::elegirOrdenesAuto()`. **Cambio:**

```typescript
// En medio-estado.ts, dentro de ordenAutoInteligente() o nueva función:
import { medirCarriles, elegirPorFuncion, debeCambiarCarril, registrarSesion, registrarCambio, type RegistroSesion } from "@/lib/malla/elector-camino-directo";
import { decidirPareja, lanaDeEnlace } from "@/lib/malla/matriz-enlaces";
import { enlacesDisponibles } from "@/lib/malla/transporte-universal";

// 1. Obtener carriles de la pareja (matriz)
const decision = decidirPareja(neuronaLocal, neuronaRemota, { mismaRed: true, caidas: autoFallidos });
const carrilesValidos = decision.lanas.map((l) => l.lana); // ["awdl", "wifi-direct", "lan-tcp", ...]

// 2. Mapear a enlaces reales disponibles
const enlaces = await enlacesDisponibles();
const enlacesPareja = enlaces.filter((e) => 
  alcanzaDestino(e, { neuronDeviceId: neuronaRemota }) &&
  carrilesValidos.includes(lanaDeEnlace(e.id, e.tipo) ?? "")
);

// 3. Medir TODOS a la vez
const mediciones = await medirCarriles(enlacesPareja, { duracionMs: 2000 });

// 4. Elegir por función
const eleccionOrdenes = elegirPorFuncion(mediciones, "ordenes", { preferirDirecto: true });
const eleccionVideo = elegirPorFuncion(mediciones, "video", { preferirDirecto: true, caudalRequeridoKbps: 4000 });
const eleccionEntrada = elegirPorFuncion(mediciones, "entrada", { preferirDirecto: true });

// 5. Registrar sesión
const sesion = registrarSesion({
  sesionId: crypto.randomUUID(),
  aparatos: [neuronaLocal.id, neuronaRemota.id],
  carrilesDisponibles: carrilesValidos,
  carrilesMedidos: mediciones.map((m) => m.carrilId),
  mediciones,
  elecciones: { ordenes: eleccionOrdenes, video: eleccionVideo, entrada: eleccionEntrada, telemetria: eleccionTelemetria },
  timestamp: Date.now(),
});

// 6. Enviar órdenes por eleccionOrdenes.carrilId, vídeo por eleccionVideo (fragmentado si eleccionVideo.fragmentado)
// 7. Re-evaluar periódicamente con debeCambiarCarril() y registrarCambio(sesion, ...)
```

### 6.2 Modos manuales (bluetooth, wifi-directo, wifi-router, malla, nodos)

Se mantienen como hoy (`planOrdenes()`), pero **el registro de sesión** usa el elector para dejar constancia de qué carriles había y por qué se eligió el manual.

---

## 7. Cifrado Extremo a Extremo

- **Cada fragmento** (sea de órdenes, vídeo, archivo, llamada) viaja por un **canal sellado** (`canal-sellado.ts` / `sesion-cifrada.ts` existentes).
- **Claves por carril:** Derivadas de la sesión de cifrado del par (Double Ratchet / X3DH), una por carril activo.
- **Reensamblaje:** El receptor verifica integridad de cada fragmento (MAC) y del conjunto (SHA-256 del archivo/frame completo).
- **Forward secrecy:** Rotación de claves por carril cada N trozos o tiempo.

---

## 8. Pruebas Requeridas (Vitest, transportes simulados)

| Caso | Qué verifica |
|------|--------------|
| **Directo más rápido gana** | `elegirPorFuncion` con AWDL 8ms vs lan-tcp 5ms → AWDL para órdenes (router no gana claramente en latencia) |
| **Router mucho mejor gana** | lan-tcp 5ms/100Mbps vs AWDL 20ms/40Mbps → lan-tcp para órdenes y vídeo, motivo "gana claramente" |
| **Carril que cae no corta sesión** | AWDL cae (estable=false) → salta a wifi-direct automáticamente, `registrarCambio` anota "fallo-del-anterior" |
| **Fragmentado por dos carriles reensambla** | Vídeo 6000 kbps requeridos, AWDL 4000 + wifi-direct 3000 → fragmentado=true, planReparto suma trozos correctos, selector ponderado intercala |
| **Re-evaluación con histéresis** | Cambio solo tras 6s y mejora ≥30%+10ms; antes no cambia |
| **Registro honesto completo** | `registrarSesion` guarda carrilesDisponibles, carrilesMedidos, mediciones, elecciones.motivo, cambios[] |

**No se encienden antenas ni puntos de acceso ni se aceptan permisos en pruebas.** Si el sistema pide permiso para WiFi Direct, la app lo pide a la persona con frase llana. Las pruebas no tocan GitHub ni usan credenciales. No se ejecuta `cargo` ni `tsc` de todo el proyecto.

---

## 9. Archivos Afectados

| Archivo | Cambio |
|---------|--------|
| `src/lib/malla/elector-camino-directo.ts` | **Ya existe** (núcleo puro del elector). Completar integración real (medidor real WebRTC stats). |
| `src/lib/control-remoto/medio-estado.ts` | Sustituir `ordenAutoInteligente()` por llamada al elector; usar `registrarSesion`/`registrarCambio`. |
| `src/lib/control-remoto/auto-enlace.ts` | **Deprecado** para modo "auto" (se mantiene para compatibilidad de modos manuales). |
| `src/lib/malla/canal-multitrayecto.ts` | Ya existe. Recibir `planReparto` y `carrilesFragmento` del elector para vídeo/archivos. |
| `src/lib/malla/eleccion-enlace.ts` | Ya delega en `planificador-vias.ts`. Añadir export de `planReparto`/`crearSelectorPonderado` para fragmentación de vídeo. |
| `architecture/autoenrutamiento-directo-primero.md` | **Este contrato** (nuevo). |
| `src/lib/malla/__tests__/elector-camino-directo.test.ts` | **Ya existe** (casos 1-5 arriba). Verificar que pasan. |

---

## 10. Hitos de Implementación

1. **Hito 1** (este contrato): Definición completa, revisión y aprobación.
2. **Hito 2**: Integrar elector en `medio-estado.ts` para modo "auto" (órdenes + vídeo + entrada).
3. **Hito 3**: Fragmentación de vídeo multitrayecto en `canal-multitrayecto.ts` + receptor.
4. **Hito 4**: Extender a archivos (reutilizar `canal-multitrayecto` para archivos grandes).
5. **Hito 5**: Extender a llamadas (audio por latencia, vídeo por caudal fragmentado).
6. **Hito 6**: Extender a internet compartido y apps en nodos (política por app).
7. **Hito 7**: Registro honesto visible en Ajustes › Diagnóstico › Sesiones de malla.

---

*Contrato MAL1201A · 2026-11-30 · Maggasukha*