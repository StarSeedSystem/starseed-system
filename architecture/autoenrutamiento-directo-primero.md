# Autoenrutamiento directo primero

El principio de Maggasukha: la función principal de las capas de conciencia y señales de la malla es el vínculo directo entre los aparatos sin necesidad del router. El router es un nodo más, y la neurona de cada aparato también es un nodo.

## Algoritmo y Métricas

### 1. Análisis simultáneo de carriles directos

La matriz `matriz-enlaces.ts` define el orden de preferencia para cada pareja de plataformas:

| Plataforma | Wi‑Fi Directo | Wi‑Fi Aware | AWDL | Bluetooth L2CAP | Bluetooth GATT | LAN TCP |
|------------|---------------|-------------|------|-----------------|----------------|---------|
| macOS      | No            | No          | Sí   | Sí              | Sí             | Sí      |
| iOS        | No            | No          | Sí   | Sí              | Sí             | Sí      |
| Windows    | Sí            | No          | No   | Sí              | Sí             | Sí      |
| Linux      | Sí            | No          | No   | Sí              | Sí             | Sí      |
| Android    | Sí (concurrente) | Sí      | No   | Sí              | Sí             | Sí      |
| Web/PWA    | No            | No          | No   | No              | No             | No      |

**Orden por antena (del más directo al menos directo):**
1. AWDL (solo Apple ↔ Apple)
2. Wi‑Fi Aware (solo Android ↔ Android)
3. Wi‑Fi Direct (Android/Windows/Linux ↔ cualquiera de esos)
4. Bluetooth L2CAP (con roles compatibles)
5. Bluetooth GATT (con roles compatibles)
6. LAN TCP (red local)

### 2. Selección de medios por función

**Órdenes y entrada (gestos, teclas): menor latencia medida.**
- Si hay varios con la misma latencia (o sin medir), gana el de mayor capacidad.
- Sin latencia medida, cuenta como 400 ms (peor que cualquiera medido razonable).

**Vídeo (cuadros por la malla): mayor caudal medido.**
- Prioriza Wi‑Fi Direct > Bluetooth > red local.
- Sin caudal medido, usa el orden de la matriz.

**Multitrayecto (archivos grandes):**
- Reparto proporcional a capacidad medida entre varios carriles a la vez.
- Fórmula del peso: `caudalKbps / (1 + latenciaMs / 250)`.
- Cada trozo va por UN solo enlace (no duplicado).

### 3. Métricas de medición

| Métrica | Unidad | Sin medir | Notas |
|---------|--------|-----------|-------|
| RTT | milisegundos | 400 ms (para ordenar) | Menor es mejor |
| Caudal | kbps | 0 (para video) | Mayor es mejor |
| Pérdidas | % | null | No se usa aún |

### 4. Registro honesto de sesión

Cada sesión deja constancia de:
- Carriles disponibles según la matriz (qué cabrían).
- Carriles medidos con sus valores (latencia, caudal, pérdidas).
- Motivo de la elección (latencia, caudal, orden de matriz).
- Ruta real por la que viajó cada función.

Ejemplo de registro:
```
carriles-disponibles=awdl,wifi-aware,wifi-direct,ble-l2cap,lan-tcp
carriles-medidos=awdl:rtt=15ms,caudal=5000kbps;wifi-direct:rtt=25ms,caudal=20000kbps
eleccion-ordenes=wifi-direct (menor latencia medida: 25 ms vs 15 ms de AWDL, pero AWDL no está abierto)
```

### 5. Extensión a otros contextos

**Archivos:** usa `canal-multitrayecto-vias.ts` para el reparto simultáneo.

**Llamadas (voz/video):** mismo selector, pero vídeo por caudal, voz por latencia.

**Internet compartido:** la elección se mantiene; el router entra en segundo plano.

**Apps en nodos:** los relés (cuenta, nodo, rele-starseed) tienen su propia lógica de caída y reintento.

## Implementación

### Selector unificado (MAL1201A)

El selector unificado está en `src/lib/malla/eleccion-enlace.ts`:

- `selectorUnificado(opts)`: devuelve la elección para órdenes, vídeo y multitrayecto.
- `routerGanaClaro(directo, router, umbral)`: detecta si el router gana claramente (mejora ≥ 30%).
- `MedidaCarril`: estructura para las medidas instantáneas.
- `RegistroSesion`: registro honesto de la decisión.

### Arquitectura del selector

```
┌─────────────────────────────────────────────────────────────────┐
│                    selectorUnificado                              │
│  ┌─────────────────┐  ┌─────────────────┐  ┌─────────────────┐  │
│  │ decidirPareja   │  │ Medidas por     │  │ Registro        │  │
│  │ (matriz-enlaces)│  │ carril           │  │ honesto         │  │
│  └────────┬────────┘  └────────┬────────┘  └────────┬────────┘  │
│           │                    │                    │           │
│           ▼                    ▼                    ▼           │
│  ┌─────────────────────────────────────────────────────────┐  │
│  │  Elección para cada función                            │  │
│  │  - Órdenes: menor latencia                            │  │
│  │  - Video: mayor caudal                                │  │
│  │  - Multitrayecto: división por capacidad              │  │
│  └─────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────┘
```

### Uso en el control remoto

El control remoto debe usar `selectorUnificado` en lugar de `planOrdenes`:

```typescript
const resultado = selectorUnificado({
  yo: comoNeuronaLanas("yo", lanasPropiasYa()),
  remota: comoNeuronaLanas(vecina, lanasDeVecina(vecina)!),
  mismaRed: true,
  medidas: mapaDeMedidas, // actualizado por el transporte
});

// Para órdenes: resultado.ordenes.lana
// Para vídeo: resultado.video.lana
// Para multitrayecto: resultado.multitrayecto
```

## Estado actual de la implementación

**COMPLETADO:**
- ✅ Selector unificado en `eleccion-enlace.ts`
- ✅ Tests en `selector-caminos.test.ts`
- ✅ Archivo de arquitectura

**PENDIENTE (parte 2 de MAL1201A):**
- ⏳ Integrar `selectorUnificado` en `auto-enlace.ts` (cambio de `planOrdenes`)
- ⏳ Actualizar `medio.ts` para usar las medidas del nuevo selector