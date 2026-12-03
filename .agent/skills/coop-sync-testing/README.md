# Co-op Sync Testing Skill

## Qué hace

Esta skill documenta los patrones y herramientas para probar la sincronización cooperativa (co-op sync) en StarSeed OS. Proporciona una guía para que el enjambre use las ideas de testing del proyecto coop-anything (origen: https://github.com/cranebeaker/coop-anything, commit `5b86e5b`, licencia MIT) adaptadas a TypeScript puro sin dependencias de red ni disco.

**No ejecuta las herramientas originales** (que están en C++/Python en `tools/`): las ideas se portan a TypeScript para testear `src/lib/salas/sincronia-sala.ts` y la propiedad de elementos por épocas.

## Estructura de la skill

```
coop-sync-testing/
├── SKILL.md              — Instrucciones core y flujo de trabajo
├── README.md             — Este archivo
├── LEEME-StarSeed.md     — Contexto de adaptación a StarSeed OS
├── LICENSE               — Licencia MIT del origen
├── referencias/          — 5 páginas del manual (texto, sin ejecutables)
│   ├── actor-ownership.md           — Propiedad de actores por épocas
│   ├── desync-hunting.md            — Caza de desincronizaciones con trazas
│   ├── fake-world-testing.md        — Testing sin juego (modelo puro)
│   ├── fuzzing-coop-sync.md         — Fuzzing de sincronización cooperativa
│   └── network-chaos-testing.md     — Testing con red mala a propósito
└── examples/             — Ejemplos de uso en StarSeed OS
    ├── sincronia-sala-test.ts       — Test de sincronía de salas con fuzzer
    └── ownership-epoch-test.ts      — Test de propiedad por épocas
```

## Cómo usarla en el enjambre

### Cuándo activar esta skill

- Cuando una tarea toque `src/lib/salas/sincronia-sala.ts` o lógica de sincronización de salas
- Cuando se necesite testear propiedad de elementos compartidos entre usuarios
- Cuando se añada lógica de handoff/transferencia de ownership
- Cuando se implemente detección de desincronizaciones en tiempo real

### Prompts de ejemplo para el enjambre

```text
Usa la skill coop-sync-testing para añadir tests de fuzzing a sincronia-sala.ts con oráculos de invariantes (convergencia, nada aplicado dos veces, un owner por época).

Adapta el patrón de actor-ownership.md para implementar propiedad por épocas en los elementos de sala compartidos.

Crea un test de fake-world para la lógica de handoff de propiedad entre neuronas en una sala.
```

### Flujo de trabajo recomendado (orden que funciona)

1. **Modela el mundo primero** (`fake-world-testing.md`): escribe el estado que sincronizas como datos puros TypeScript con build semillado, digest y oráculos siempre válidos.
2. **Añade el grabador de vuelo** (`desync-hunting.md`): toda desincronización se convierte en traza encogida y test de regresión.
3. **Usa ownership con épocas** (`actor-ownership.md`): para cualquier elemento simulado (NPCs, objetos físicos, estado de sala).
4. **Luego clients reales**: `network-chaos-testing.md` para red mala, `fuzzing-coop-sync.md` para amplitud.
5. **Cada fix lleva test y mutante** que el test debe atrapar.
6. **Mantén la iteración corta**: swap del core sin reiniciar, saves preparados, `--from-step`, `--timescale`, pares paralelos.

## Referencias clave

| Necesidad | Documento | Qué aporta |
|-----------|-----------|------------|
| Propiedad por épocas, handoff sin duplicados | `referencias/actor-ownership.md` | Reglas, biblioteca, bug class "stale echo" |
| Encontrar primera divergencia, encoger, test de regresión | `referencias/desync-hunting.md` | Digests bucketed, flight recorder, shrinker |
| Testar sync sin juego, oráculos honestos, mutantes | `referencias/fake-world-testing.md` | Modelo puro, virtual clock, lossy link, cluster |
| Miles de sesiones semilladas, oráculos, shrinker | `referencias/fuzzing-coop-sync.md` | Fake session, random plan, heal/wait/compare |
| Lag, loss, reorder, duplicados, particiones | `referencias/network-chaos-testing.md` | Chaos box, perfiles, relay UDP, assertions |

## Reglas de StarSeed OS (de LEEME-StarSeed.md)

- **Solo ideas, no ejecutables**: las herramientas de `tools/` (chaos, flight, fuzz, ownership, fakeworld…) NO se copian ni ejecutan aquí.
- **TypeScript puro**: sin red, sin disco, sin dependencias de juego. Tests unitarios con `vitest`.
- **Oráculos estrictos**: convergencia, nada aplicado dos veces, un owner por época, nada stale, no eco, no duplicados, reparaciones se asientan.
- **Mutantes obligatorios**: cada fix lleva un flag que reactiva el bug; el test debe fallar con el flag y pasar sin él.
- **Semilla determinista**: mismo seed = misma ejecución. Un fallo es un seed + nombre de test.

## Integración con el enjambre

Esta skill se usa desde el orquestador como cualquier otra skill. El agente que la active:

1. Lee `SKILL.md` para el flujo
2. Consulta `referencias/` según la necesidad
3. Mira `examples/` para ver patrones TypeScript adaptados a StarSeed
4. Escribe tests en `src/lib/salas/__tests__/` o `src/lib/__tests__/`
5. Pasa las puertas: `bash scripts/enjambre/tsc-turno.sh` → `npx vitest run <archivo>` → revisión → integración

## Licencia

MIT — ver `LICENSE`. Origen: cranebeaker/coop-anything commit `5b86e5b` (2026-10-22).