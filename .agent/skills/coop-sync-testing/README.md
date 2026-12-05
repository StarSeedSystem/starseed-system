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
    ├── ownership-epoch-test.ts      — Test de propiedad por épocas
    └── sala-convergencia.test.ts    — Ejemplo mínimo de convergencia y lápidas
```

## Verificación rápida (comandos reales)

Los ejemplos viven fuera de `src/`, así que la configuración de Vitest del repo
(`include: ["src/**/*.{test,spec}.ts"]`) **no los recoge**: con `npx vitest run .agent/...`
la respuesta es «No test files found». Para correrlos se usa la configuración específica
que ya existe en la raíz, `vitest-examples.config.ts`:

```bash
# Los tres ejemplos de la skill (13 + 16 + 2 = 31 pruebas)
npx vitest run --config vitest-examples.config.ts

# Un solo ejemplo
npx vitest run --config vitest-examples.config.ts \
  .agent/skills/coop-sync-testing/examples/sincronia-sala-test.ts
```

El comando tiene que terminar con su resumen («Test Files 3 passed», «Tests 31 passed»).
Si aparece «No test files found», faltó `--config vitest-examples.config.ts`.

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

## Ejemplo de uso completo (mundo falso + oráculos)

Ejemplo mínimo, real y copiable: dos neuronas editan la misma nota y una la borra.
Los oráculos son convergencia (el orden de fusión no cambia el resultado), lápida que no
resucita y prioridad de malla correcta. No usa red, disco ni reloj del sistema.

```ts
// sala-convergencia.test.ts
import { describe, it, expect } from "vitest";
import {
  fusionarEstados,
  prioridadDeElemento,
  type ElementoSala,
  type EstadoSala,
} from "@/lib/salas/sincronia-sala";

function sala(elementos: ElementoSala[]): EstadoSala {
  return {
    salaId: "sala-demo",
    reloj: 0,
    elementos: Object.fromEntries(elementos.map((e) => [e.id, e])),
  };
}

const nota = (texto: string, en: number, dev: string): ElementoSala => ({
  id: "nota-1",
  tipo: "nota",
  datos: { texto },
  actualizadoEn: en,
  porDispositivo: dev,
});

describe("ejemplo: convergencia de una sala", () => {
  it("el orden de fusión no cambia el ganador (la edición más nueva)", () => {
    const mia = sala([nota("mía", 10, "neurona-a")]);
    const suya = sala([nota("suya", 20, "neurona-b")]);

    const a = fusionarEstados(mia, suya, "neurona-a").resultado;
    const b = fusionarEstados(suya, mia, "neurona-b").resultado;

    expect(a.elementos["nota-1"].datos).toEqual({ texto: "suya" });
    expect(b.elementos["nota-1"].datos).toEqual({ texto: "suya" });
  });

  it("la lápida más nueva no resucita con una edición vieja", () => {
    const borrada = sala([{ ...nota("x", 20, "neurona-b"), borrado: true }]);
    const vieja = sala([nota("vieja", 5, "neurona-c")]);

    const { resultado } = fusionarEstados(borrada, vieja, "neurona-a");

    expect(resultado.elementos["nota-1"].borrado).toBe(true);
    expect(prioridadDeElemento(resultado.elementos["nota-1"])).toBe(1);
  });
});
```

**Dónde ponerlo y cómo correrlo** (las dos formas valen):

```bash
# A) Como ejemplo de la skill (fuera de src/): guarda el archivo en examples/
npx vitest run --config vitest-examples.config.ts \
  .agent/skills/coop-sync-testing/examples/sala-convergencia.test.ts

# B) Ya graduado a prueba del repo: guárdalo en src/lib/__tests__/
bash scripts/enjambre/tsc-turno.sh
npx vitest run src/lib/__tests__/sala-convergencia.test.ts
```

Regla de la skill: cuando el ejemplo pasa a `src/`, el fix que motivó la prueba lleva
también un **gemelo mutante** (un flag que reactiva el bug) y la prueba debe fallar con
el bug y pasar sin él. Ver `examples/sincronia-sala-test.ts` para los cuatro gemelos
comentados al final del archivo.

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

1. Lee `SKILL.md` para el flujo y confirma que la tarea toca sincronía, ownership o salas.
2. Consulta `referencias/` según la necesidad (empieza por `fake-world-testing.md`).
3. Mira `examples/` para los patrones TypeScript ya adaptados y **corre la suite de ejemplos**
   con `npx vitest run --config vitest-examples.config.ts` antes de escribir nada.
4. Escribe la prueba nueva en `src/lib/__tests__/` (p. ej. `salas-sincronia-fuzz.test.ts`)
   importando `@/lib/salas/sincronia-sala`; los ejemplos de `.agent/skills/` son andamio,
   no el destino final.
5. Pasa las puertas: `bash scripts/enjambre/tsc-turno.sh` → `npx vitest run <archivo>` →
   revisión → integración. Cada `vitest` debe imprimir su resumen completo (`Tests … passed`);
   si no, no se comprobó nada.

Checklist rápida antes de dar la tarea por terminada:

- [ ] La prueba es determinista (semilla fija, sin `Date.now()`, sin red, sin disco).
- [ ] Oráculos explícitos: convergencia, idempotencia, anti-eco, lápidas, un owner por época.
- [ ] El caso que motivó el fix tiene su gemelo mutante y falla al reactivar el bug.
- [ ] El archivo nuevo es un módulo puro (no importa `node:*` ni un `route.ts`).
- [ ] `tsc-turno.sh` y el `vitest` del archivo terminan en verde con su resumen.

## Licencia

MIT — ver `LICENSE`. Origen: cranebeaker/coop-anything commit `5b86e5b` (2026-10-22).