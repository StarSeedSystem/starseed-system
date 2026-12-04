# Co-op QA Skill

## Qué hace

Esta skill documenta los patrones y herramientas para testing automatizado de cooperación (co-op QA) en StarSeed OS. Proporciona una guía para que el enjambre use las ideas de testing del proyecto coop-anything (origen: https://github.com/cranebeaker/coop-anything, commit `5b86e5b`, licencia MIT) adaptadas a TypeScript puro con vitest, sin dependencias de red ni disco ni motores de juego.

**No ejecuta las herramientas originales** (que están en C++/Python en `tools/` del repo origen): las ideas se portan a TypeScript para testear la lógica de salas, sincronía y cooperación de StarSeed OS con tests unitarios deterministas.

## Estructura de la skill

```
coop-qa/
├── SKILL.md              — Instrucciones core y flujo de trabajo
├── README.md             — Este archivo
├── LEEME-StarSeed.md     — Contexto de adaptación a StarSeed OS
├── LICENSE               — Licencia MIT del origen
├── referencias/          — Páginas del manual (texto, sin ejecutables)
│   └── automated-qa.md   — Manual completo de QA automatizado co-op
└── examples/             — Ejemplos de uso en StarSeed OS
    └── coop-qa-test.ts   — Test de ejemplo: bot en juego, aserciones estado compartido, mutantes
```

## Cómo usarla en el enjambre

### Cuándo activar esta skill

- Cuando una tarea toque lógica de salas cooperativas (`src/lib/salas/`)
- Cuando se necesite testear comportamiento multi-usuario en tiempo real
- Cuando se añada lógica de bots o agentes que simulan usuarios
- Cuando se implemente detección de crashes, hangs o desincronizaciones
- Cuando se necesiten tests de lag/pérdida de paquetes simulados

### Prompts de ejemplo para el enjambre

```text
Usa la skill coop-qa para añadir tests de bot en juego a la lógica de salas con aserciones sobre estado compartido (presencia, cursores, ediciones concurrentes).

Adapta el patrón de automated-qa.md §22-35 para crear un harness de test que lance N clientes simulados, ejecute pasos y verifique convergencia.

Crea mutation twins para cada fix de sincronía: el test debe fallar con el bug reactivado y pasar sin él.
```

### Flujo de trabajo recomendado (orden que funciona)

1. **Modela el mundo primero** (`automated-qa.md` §22-26): escribe el estado que sincronizas como datos puros TypeScript con RNG semillado, reloj virtual y oráculos siempre válidos.
2. **Bot dentro del juego** (`automated-qa.md` §27-31): el bot vive en el mismo código, usa las mismas RPC que un jugador, hace pasos con timeouts y aserciones.
3. **Harness aislado** (`automated-qa.md` §22-28): instalaciones aisladas (en nuestro caso, instancias TypeScript separadas), launcher que imprime `RESULT: PASS/FAIL`.
4. **Suite y runner** (`automated-qa.md` §32-34): lista de tests (nombre, escenario, clientes, timeout) y runner que resume.
5. **Lag y loss** (`automated-qa.md` §88-101): re-ejecuta la suite con emulación de red mala.
6. **Mutantes obligatorios** (`automated-qa.md` §54-57): cada fix lleva flag que reactiva el bug; el test debe fallar con flag y pasar sin él.

## Referencias clave

| Necesidad | Documento | Qué aporta |
|-----------|-----------|------------|
| Policy completo, harness shape, reglas duras, testing online | `referencias/automated-qa.md` | La guía completa adaptada de 4 engines distintos |

## Reglas de StarSeed OS (de LEEME-StarSeed.md)

- **Solo ideas, no ejecutables**: las herramientas de `tools/` (chaos box, flight recorder, fuzzer, game slot, pool, scenarios, bots, animation checker) NO se copian ni ejecutan aquí.
- **TypeScript puro + vitest**: sin red, sin disco, sin dependencias de juego. Tests unitarios deterministas.
- **Oráculos estrictos**: convergencia, nada aplicado dos veces, un owner por época, nada stale, no eco, no duplicados, reparaciones se asientan.
- **Mutantes obligatorios**: cada fix lleva un flag que reactiva el bug; el test debe fallar con el flag y pasar sin él.
- **Semilla determinista**: mismo seed = misma ejecución. Un fallo es un seed + nombre de test.
- **Bot en el código**: el bot usa las mismas funciones/RPC que un usuario real, no simulación de input.

## Integración con el enjambre

Esta skill se usa desde el orquestador como cualquier otra skill. El agente que la active:

1. Lee `SKILL.md` para el flujo
2. Consulta `referencias/automated-qa.md` según la necesidad
3. Mira `examples/` para ver patrones TypeScript adaptados a StarSeed
4. Escribe tests en `src/lib/salas/__tests__/` o `src/lib/__tests__/`
5. Pasa las puertas: `bash scripts/enjambre/tsc-turno.sh` → `npx vitest run <archivo>` → revisión → integración

## Licencia

MIT — ver `LICENSE`. Origen: cranebeaker/coop-anything commit `5b86e5b` (2026-10-22).