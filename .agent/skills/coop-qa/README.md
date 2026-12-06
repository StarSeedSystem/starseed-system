# Automated Co-op QA Skill

## Qué hace

Esta skill documenta los patrones y herramientas para probar funcionalidad cooperativa (co-op) de forma automatizada en StarSeed OS. Proporciona una guía para que el enjambre use las ideas de testing automatizado del proyecto coop-anything (origen: https://github.com/cranebeaker/coop-anything, commit `5b86e5b`, licencia MIT) adaptadas a TypeScript puro con vitest, sin dependencias de red ni disco ni motores de juego.

**No ejecuta las herramientas originales** (que están en C++/Python en `tools/` del repo original): las ideas se portan a TypeScript para testear lógica de salas, sincronización y estado compartido entre neuronas/usuarios.

## Estructura de la skill

```
coop-qa/
├── SKILL.md              — Instrucciones core y flujo de trabajo
├── README.md             — Este archivo
├── LEEME-StarSeed.md     — Contexto de adaptación a StarSeed OS
├── LICENSE               — Licencia MIT del origen
├── referencias/          — 1 página del manual (texto, sin ejecutables)
│   └── automated-qa.md   — Política y técnicas de QA automatizado
└── examples/             — Ejemplos de uso en StarSeed OS
    ├── sala-coop-qa-test.ts       — Test de QA automatizado para salas cooperativas
    └── shared-state-assertion-test.ts — Test de aserciones sobre estado compartido
```

## Cómo usarla en el enjambre

### Cuándo activar esta skill

- Cuando una tarea toque lógica de salas cooperativas (`src/lib/salas/*`)
- Cuando se necesite testear estado compartido entre múltiples usuarios/neuronas
- Cuando se implemente funcionalidad que requiera múltiples clientes simultáneos
- Cuando se añada lógica de handoff/transferencia de ownership en contexto cooperativo
- Cuando se necesite verificar que "funciona" sin testeo manual humano

### Prompts de ejemplo para el enjambre

```text
Usa la skill coop-qa para añadir tests de QA automatizado a la lógica de salas con instalaciones aisladas, bot in-game y aserciones de estado compartido.

Adapta el patrón de automated-qa.md para implementar pruebas de lag/pérdida en la sincronización de salas entre neuronas.

Crea un test de mutante para cada fix en lógica cooperativa: el test debe fallar cuando el fix está desactivado.
```

### Flujo de trabajo recomendado (orden que funciona)

1. **Instalaciones aisladas primero**: cada test corre en su propio contexto aislado (copia/hardlink), sin tocar estado global, con configuración determinista (ventana, sin intro, renderizador software si hace falta).
2. **Launcher que imprime RESULT**: un orquestador de test arranca host + N clientes, espera, recoge logs y escribe `RESULT: PASS` o `RESULT: FAIL`.
3. **Bot dentro del código** (no mouse/teclado falso): steps que usan los mismos RPC/acciones que un usuario real, esperas con timeout, aserciones sobre estado compartido, logging PASS/FAIL.
4. **Suite y runner**: lista de tests (nombre, mapa/escenario, clientes, timeout) y runner que ejecuta todo y resume. Re-ejecutar tras cada merge.
5. **Un puerto e instalación por agente paralelo**: para que varios agentes testeen a la vez sin matarse.
6. **Mutantes obligatorios**: cada fix lleva un flag que reactiva el bug; el test debe fallar con el flag y pasar sin él.
7. **Aserciones de modo primero**: antes de asertar resultados, asertar que estás en el modo que crees (número de jugadores, flags, mapa/sala).
8. **Lag y loss runs**: re-ejecutar la suite con emulación de red mala (lag, pérdida, reorden, duplicados, particiones).
8. **Cliente sin el mod**: mantener una instalación sin el paquete y verificar que lo descarga del host.

## Referencias clave

| Necesidad | Documento | Qué aporta |
|-----------|-----------|------------|
| Política QA, harness shape, reglas aprendidas, testing online en 1 PC | `referencias/automated-qa.md` | Instalaciones aisladas, launcher, bot in-game, suite, mutantes, hollow passes, crashes at exit, instrumentos mienten, teleports, ownership streamed, low memory, cleanup, scorer self-test, measure control, bots vs agents, invariant monitors, flakes, what other player sees, own processes, checksum validation, fixture boundaries, steam mock, network chaos, friend without mod, single-instance copies |

## Reglas de StarSeed OS (de LEEME-StarSeed.md)

- **Solo ideas, no ejecutables**: las herramientas de `tools/` (chaos, flight, fuzz, ownership, fakeworld, gameslot, gamepool, scenarios, bots, animcheck, bridge, inspect, hotreload, mutants, buildlock…) NO se copian ni ejecutan aquí.
- **TypeScript puro con vitest**: sin red, sin disco, sin dependencias de juego. Tests unitarios con `vitest` (`import { describe, it, expect } from "vitest"`).
- **Oráculos estrictos**: convergencia, nada aplicado dos veces, un owner por época, nada stale, no eco, no duplicados, reparaciones se asientan.
- **Mutantes obligatorios**: cada fix lleva un flag que reactiva el bug; el test debe fallar con el flag y pasar sin él.
- **Semilla determinista**: mismo seed = misma ejecución. Un fallo es un seed + nombre de test.
- **Aserciones de modo**: verificar número de jugadores, flags, sala/mapa antes de asertar resultados.
- **Logs y screenshots del juego**: nunca captura de escritorio.

## Integración con el enjambre

Esta skill se usa desde el orquestador como cualquier otra skill. El agente que la active:

1. Lee `SKILL.md` para el flujo
2. Consulta `referencias/automated-qa.md` según la necesidad
3. Mira `examples/` para ver patrones TypeScript adaptados a StarSeed
4. Escribe tests en `src/lib/salas/__tests__/` o `src/lib/__tests__/`
5. Pasa las puertas: `bash scripts/enjambre/tsc-turno.sh` → `npx vitest run <archivo>` → revisión → integración

## Licencia

MIT — ver `LICENSE`. Origen: cranebeaker/coop-anything commit `5b86e5b` (2026-10-22).