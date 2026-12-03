# Skill coop-qa — Pruebas automatizadas de cooperación para StarSeed OS

## Propósito

Esta skill adapta el método **coop-qa** (origen: `cranebeaker/coop-anything`, commit `5b86e5b`, MIT) al flujo de trabajo del enjambre de StarSeed OS. Permite probar que las **salas** (`src/lib/salas/`) y los **juegos de la Protomolécula** funcionan en cooperación **sin intervención humana**, usando `vitest` y Typescript puro.

## Qué aporta al enjambre

| Concepto original | Adaptación StarSeed OS |
|---|---|
| Instalaciones aisladas (copias del juego) | Worktrees aislados por tarea + `vitest` en paralelo |
| Launcher host + N clientes | `vitest` ejecuta suites con `N` clientes simulados en proceso |
| Bot dentro del juego | Funciones puras `botPaso`, `botEspera`, `botAsercion` en `src/lib/salas/__tests__/bots.ts` |
| Aserciones sobre estado compartido | `expect(estadoCompartido.clienteA).toEqual(estadoCompartido.clienteB)` |
| Detección de crashes | `vitest` captura errores no controlados + `onTestFailed` |
| Runs con lag/pérdida | `caosRed({latenciaMs, perdidaPct})` inyectado en el bus de sincronía |
| Cliente sin mod para probar descarga | Mock de `sincroniaSala.descargarModulo()` en tests de integración |
| Mutation twins (apagar fix → test falla) | `mutationTwin(nombreFix, () => testOriginal)` en cada test crítico |

## Cómo se usa en el enjambre

### 1. Estructura de archivos de prueba

```
src/lib/salas/
├── sincronia-sala.ts           # Núcleo de sincronía (objetivo del fuzzer)
├── __tests__/
│   ├── bots.ts                 # Bot genérico: pasos, esperas, aserciones
│   ├── caos-red.ts             # Inyección de latencia/pérdida/duplicados
│   ├── mutation-twins.ts       # Utilidad para mutation testing
│   ├── coop-qa.test.ts         # Suite principal coop-qa
│   └── sincronia-sala.test.ts  # Tests unitarios del núcleo
```

### 2. Escribir un test coop-qa (patrón)

```typescript
// src/lib/salas/__tests__/coop-qa.test.ts
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { crearSala, SincroniaSala } from "../sincronia-sala";
import { botPaso, botEspera, botAsercion, crearBot } from "./bots";
import { caosRed } from "./caos-red";
import { mutationTwin } from "./mutation-twins";

describe("coop-qa: sincronía de sala 2 clientes", () => {
  let sala: SincroniaSala;
  let botA: ReturnType<typeof crearBot>;
  let botB: ReturnType<typeof crearBot>;

  beforeEach(() => {
    sala = crearSala({ mapa: "prueba", maxClientes: 2 });
    botA = crearBot(sala, "cliente-A");
    botB = crearBot(sala, "cliente-B");
  });

  afterEach(() => sala.cerrar());

  it("estado compartido coherente tras movimiento", async () => {
    // 1. Aserción de modo: estamos en cooperación real
    await botAsercion(botA, () => sala.clientes.size === 2, "2 clientes conectados");
    await botAsercion(botB, () => sala.clientes.size === 2, "2 clientes conectados");

    // 2. Bot ejecuta acción real (mismo RPC que usaría un jugador)
    await botPaso(botA, "mover", { x: 10, y: 20 });

    // 3. Espera con timeout (no check único)
    await botEspera(botB, () => sala.estadoCompartido.posiciones["cliente-A"]?.x === 10, 2000);

    // 4. Aserción de resultado en AMBOS clientes
    await botAsercion(botA, () => sala.estadoCompartido.posiciones["cliente-A"].x === 10);
    await botAsercion(botB, () => sala.estadoCompartido.posiciones["cliente-A"].x === 10);
  });

  // Mutation twin: apaga el fix y el test DEBE fallar
  it("mutation twin: sincronía de posición", () =>
    mutationTwin("sincronia-posicion", async () => {
      await botPaso(botA, "mover", { x: 5, y: 5 });
      await botEspera(botB, () => sala.estadoCompartido.posiciones["cliente-A"]?.x === 5, 1000);
      await botAsercion(botB, () => sala.estadoCompartido.posiciones["cliente-A"].x === 5);
    }));
});

describe("coop-qa: con lag y pérdida", () => {
  it("mantiene coherencia con 150ms latencia / 5% pérdida", async () => {
    const limpiar = caosRed({ latenciaMs: 150, perdidaPct: 5, duplicadosPct: 1 });
    try {
      await botPaso(botA, "mover", { x: 100, y: 100 });
      await botEspera(botB, () => sala.estadoCompartido.posiciones["cliente-A"]?.x === 100, 5000);
      await botAsercion(botB, () => sala.estadoCompartido.posiciones["cliente-A"].x === 100);
    } finally {
      limpiar();
    }
  });
});
```

### 3. Ejecutar la suite coop-qa

```bash
# Ejecutar solo los tests coop-qa
npx vitest run src/lib/salas/__tests__/coop-qa.test.ts

# Ejecutar con reporte de mutation twins
npx vitest run src/lib/salas/__tests__/coop-qa.test.ts --reporter=verbose
```

### 4. Integrar en una tarea del enjambre

En el archivo de cola (ej. `starseed_memory_root/olas/cola-salas.json`):

```json
{
  "id": "SALA-QA-01",
  "ola": "salas-coop-qa",
  "titulo": "Suite coop-qa para sincronía de salas",
  "archivos": [
    "src/lib/salas/__tests__/bots.ts",
    "src/lib/salas/__tests__/caos-red.ts",
    "src/lib/salas/__tests__/mutation-twins.ts",
    "src/lib/salas/__tests__/coop-qa.test.ts"
  ],
  "depende": ["SALA-SYNC-01"],
  "prompt": "Implementar suite coop-qa completa para salas: bots, caos de red, mutation twins y tests de integración 2+ clientes. Ver .agent/skills/coop-qa/README.md para el patrón."
}
```

## Reglas de la skill (mandan sobre tu criterio)

1. **No pidas playtest humano**: "necesita playtest" es un hueco, no un paso. Construye la pieza que falte (bot, 2º cliente, mock).
2. **El bot vive en código Typescript puro**, no en inputs falsos de ratón/teclado. Usa los mismos RPC/métodos que un jugador real.
3. **Prueba cooperación CON cooperación**: ejecuta 2+ clientes simulados y compara estado compartido entre ellos.
4. **Usa logs y capturas del propio sistema**, nunca captura de escritorio.
5. **Check que el test puede fallar**: cada fix crítico tiene su `mutationTwin`. Si apagas el fix y el test pasa, el test no sirve.
6. **Aserción de modo al inicio**: verifica número de clientes, flags, mapa antes de asertar resultados.
7. **Poll con timeout**, nunca check único. Los checks prematuros fallan en falso.
8. **Limpieza**: cada test deja el estado como lo encontró. No mates procesos que no iniciaste.

## Herramientas listas en `tools/` (referencia, no se copian)

El repo original `coop-anything` incluye herramientas en C++/Python que **NO se copian aquí**. Sus ideas se portan a Typescript:

| Herramienta original | Puerto Typescript en StarSeed |
|---|---|
| `chaos` (UDP chaos box) | `src/lib/salas/__tests__/caos-red.ts` |
| `flight` (flight recorder) | `src/lib/salas/__tests__/flight-recorder.ts` (futuro) |
| `fuzz` (seeded fuzzer) | `src/lib/salas/__tests__/fuzzer-sync.ts` (futuro) |
| `ownership` (actor ownership) | `src/lib/salas/propiedad-epocas.ts` (futuro) |
| `fakeworld` (fake world model) | `src/lib/salas/__tests__/fake-world.ts` (futuro) |
| `gameslot`/`gamepool` | Worktrees + `vitest` pool (ya existe en enjambre) |
| `scenarios` | `src/lib/salas/__tests__/escenarios.ts` (futuro) |
| `bots` (co-op bots) | `src/lib/salas/__tests__/bots.ts` |
| `animcheck` | `src/lib/salas/__tests__/anim-check.ts` (futuro) |
| `bridge`/`inspect` | `src/lib/salas/__tests__/inspect.ts` (futuro) |
| `hotreload` | HMR de Vite + `vitest` watch (ya existe) |
| `mutants`/`buildlock` | `mutationTwin` + git worktrees (ya existe) |

## Referencias

- `SKILL.md` — definición de la skill
- `LEEME-StarSeed.md` — notas de adaptación para StarSeed OS
- `referencias/automated-qa.md` — manual completo del método original
- `../coop-sync-testing/README.md` — skill hermana con herramientas de sync

## Verificación

Antes de dar por hecha una tarea coop-qa:

```bash
# 1. Tests unitarios pasan
npx vitest run src/lib/salas/__tests__/sincronia-sala.test.ts

# 2. Suite coop-qa completa pasa
npx vitest run src/lib/salas/__tests__/coop-qa.test.ts

# 3. Mutation twins: cada test crítico falla si se apaga su fix
# (se verifica manualmente comentando el fix y re-ejecutando)

# 4. TypeScript limpio
bash scripts/enjambre/tsc-turno.sh

# 5. Se ve en Genesis (localhost:9002/genesis) → medidor "Pruebas"
```