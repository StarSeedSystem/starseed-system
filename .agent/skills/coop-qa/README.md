# Skill coop-qa — Pruebas automatizadas de cooperación sin playtest humano

Esta skill adapta el método **coop-qa** (origen: `cranebeaker/coop-anything`, commit `5b86e5b`) al flujo de trabajo de StarSeed OS. El principio central: **no pidas a un humano que haga playtest**; el código se prueba a sí mismo con clientes reales, aserciones sobre estado compartido y mutation twins.

---

## Qué aporta esta skill

| Necesidad | Herramienta de la skill | Uso en StarSeed |
|-----------|------------------------|-----------------|
| Probar salas / juegos de la Protomolécula sin humanos | Instalaciones aisladas + launcher host + N clientes | Vitest con fake-world + fuzzing |
| Detectar desincronizaciones entre clientes | Flight recorder + chaos box (lag/pérdida) | `tools/flight`, `tools/chaos` de `coop-sync-testing` |
| Verificar que cada fix tiene test que lo atrapa | Mutation twins (apaga el fix → test debe fallar) | Tests comentados `MUTANT:` en ejemplos |
| Probar condiciones de red reales | Launcher con emulación de paquetes | `PktLag`, `PktLoss` en suite |
| Comprobar descarga de mod en cliente limpio | Segunda instalación sin el paquete | Suite con `gamepool` slot limpio |

---

## Cómo se usa en el enjambre

### 1. Escribe la lógica pura en un módulo TypeScript (≤120 líneas)

```typescript
// src/lib/salas/sincronia-sala.ts
export type EstadoSala = { salaId: string; elementos: Record<string, ElementoSala>; reloj: number };
export function fusionarEstados(local: EstadoSala, remoto: EstadoSala, miDispositivo: string): ResultadoFusion { … }
export function prioridadDeElemento(el: ElementoSala): 0 | 1 | 2 | 3 { … }
export function resumirDivergencia(local: EstadoSala, remoto: EstadoSala): string { … }
```

### 2. Crea el test fake-world en `__tests__/` junto al módulo

```typescript
// src/lib/salas/__tests__/sincronia-sala.test.ts
import { describe, it, expect } from "vitest";
import { fusionarEstados, prioridadDeElemento, resumirDivergencia } from "../sincronia-sala";
// … utilidades SeededRNG, VirtualClock, oráculos …
describe("sincronia-sala fake-world", () => {
  it("1000 semillas: fusión simétrica, idempotente, anti-eco, lápidas, reloj, conflictos", () => {
    for (let seed = 0; seed < 1000; seed++) {
      const base = crearEstadoSalaSemilla(seed, "sala", 30, "dev");
      const { local, remoto } = simularEdicionConcurrente(base, "A", "B", 15, seed + 5000);
      const r = ejecutarOraclesSiempre(local, remoto, "A");
      expect(r.ok).toBe(true);
    }
  });
  // Escenarios específicos, mutation twins comentados…
});
```

### 3. Ejecuta la prueba

```bash
npx vitest run src/lib/salas/__tests__/sincronia-sala.test.ts
```

**Regla:** el test debe imprimir el resumen final (`Test Files … passed`, `Tests … passed`). Si no lo ves, no has comprobado nada: repite sin tuberías.

### 4. Verifica el mutation twin (regla de oro)

Descomenta el bloque `MUTANT:` correspondiente, ejecuta el test → **debe fallar**. Si pasa, el oráculo es débil: refuérzalo. Vuelve a la versión correcta: test pasa.

---

## Patrones obligatorios (adaptados de `automated-qa.md`)

1. **Instalaciones aisladas** → en vitest: semilla determinista, sin red, sin disco, `SeededRNG` + `VirtualClock`.
2. **Launcher host + N clientes** → en vitest: `simularEdicionConcurrente(local, remoto, …)` genera dos estados que fusión compara.
3. **Bot dentro del juego** → en vitest: los "pasos" son llamadas directas a `fusionarEstados`, `prioridadDeElemento`, etc., con `wait` simulado via `VirtualClock.tick()`.
4. **Suite y runner** → `describe` + `it` de vitest; `npx vitest run <archivo>` es el runner.
5. **Mutation twins** → bloques `MUTANT:` comentados en el mismo archivo de test.
6. **Asertar el modo** → `expect(r.conflictos).toContain("limite-excedido")`, `expect(resumirDivergencia(...)).toContain("cambios sin sincronizar")`.
7. **Lag y pérdida** → suite separada con `chaos` tool (fuera de vitest, en `tools/chaos`).
8. **Logs y capturas del juego** → en vitest: `console.error` en fallo de oráculo muestra seed y fallos; screenshots no aplican (lógica pura).
9. **Herramientas ready-made** → usa `tools/` de `coop-sync-testing` para chaos, flight recorder, fuzzer, ownership, fakeworld, gameslot, scenarios, bots, animcheck.

---

## Estructura de archivos en el repo

```
.agent/skills/coop-qa/
├── SKILL.md                    # Definición corta (la que lee el enjambre)
├── LEEME-StarSeed.md           # Contexto para StarSeed (este archivo)
├── referencias/
│   └── automated-qa.md         # Texto original del método (política, forma del harness, reglas, ejemplos)
├── README.md                   # ESTE ARCHIVO: cómo integrar en el flujo de trabajo
└── examples/
    └── sincronia-sala-test.ts  # Ejemplo completo (copia de coop-sync-testing/examples)
```

---

## Checklist para el agente que escribe una tarea de coop-qa

- [ ] Módulo puro nuevo en `src/lib/<algo>/` (≤3 archivos, ≤120 líneas cada uno)
- [ ] Test fake-world en `src/lib/<algo>/__tests__/<algo>.test.ts`
- [ ] Oráculos: fusión simétrica, idempotencia, anti-eco, lápidas persisten, reloj monótono, conflictos detectados
- [ ] Fuzzing: ≥100 semillas aleatorias (bucle `for` en test)
- [ ] Escenarios específicos: conflicto mismo timestamp, lápida vs edición, tipos efímeros, límite excedido, salas distintas
- [ ] Mutation twins comentados para cada oráculo principal
- [ ] `npx vitest run <archivo>` imprime resumen verde
- [ ] `bash scripts/enjambre/tsc-turno.sh` pasa
- [ ] Documenta en `memory/state.md` el cambio y la razón

---

## Referencias cruzadas

- `coop-sync-testing` skill: herramientas ready-made (`tools/chaos`, `tools/flight`, `tools/fuzz`, `tools/ownership`, `tools/fakeworld`, `tools/gameslot`, `tools/gamepool`, `tools/scenarios`, `tools/bots`, `tools/animcheck`, `tools/bridge`, `tools/inspect`, `tools/hotreload`, `tools/mutants`, `tools/buildlock`)
- `automated-qa.md` §54-87: reglas aprendidas a golpes (hollow passes, crash at exit, check too early, instruments lie, teleports fail silently, ownership, low memory, clean up, scorer self-test, control measurement, bots vs agents, invariant monitors, flake in action not assert, check other player sees)
- `architecture/astraura-158-sistema-primario.md`: Astraura 1.58-bit como sistema primario; las pruebas de coop-qa corren en la capa 0 (flota gratuita)
- `memory/orquestacion-economica.md` §0: pirámide de coste, tres puertas (tsc, vitest, next build), salida de motor = candidato

---

## Ejemplo mínimo de uso (copia y adapta)

```bash
# 1. Crea el módulo puro
mkdir -p src/lib/mi-sala
cat > src/lib/mi-sala/sincronia.ts <<'EOF'
export type Estado = { id: string; valor: number; version: number };
export function fusionar(a: Estado, b: Estado): Estado {
  return a.version >= b.version ? a : b; // último escritora gana
}
EOF

# 2. Crea el test fake-world
mkdir -p src/lib/mi-sala/__tests__
cat > src/lib/mi-sala/__tests__/sincronia.test.ts <<'EOF'
import { describe, it, expect } from "vitest";
import { fusionar, type Estado } from "../sincronia";

function crearEstado(seed: number): Estado {
  return { id: `s-${seed}`, valor: seed, version: seed };
}

describe("mi-sala sincronia fake-world", () => {
  it("fusionar es idempotente y determinista", () => {
    for (let seed = 0; seed < 100; seed++) {
      const a = crearEstado(seed);
      const b = crearEstado(seed + 1);
      const r1 = fusionar(a, b);
      const r2 = fusionar(r1, b);
      expect(r1).toEqual(r2); // idempotencia
      expect(r1.version).toBe(Math.max(a.version, b.version)); // determinista
    }
  });

  // MUTANT: comenta la línea `return a.version >= b.version ? a : b;`
  // y pon `return b;` → este test DEBE FALLAR
  // describe("MUTANT: noVersionCheck", () => {
  //   it("falla: sin versión gana siempre el segundo", () => {
  //     expect(fusionar({id:"x",valor:1,version:5}, {id:"x",valor:2,version:1})).toEqual({id:"x",valor:1,version:5});
  //   });
  // });
});
EOF

# 3. Ejecuta
npx vitest run src/lib/mi-sala/__tests__/sincronia.test.ts
bash scripts/enjambre/tsc-turno.sh
```

---

## Notas para el enjambre

- **No inventes harness nuevo**: usa `SeededRNG`, `VirtualClock`, `crearEstadoSalaSemilla`, `simularEdicionConcurrente`, `ejecutarOraclesSiempre` del ejemplo `sincronia-sala-test.ts`.
- **No uses `vi.mock` de módulos Node** ni importes `route.ts` desde test (regla del repo).
- **Tests solo de funciones puras**: el módulo no debe importar `node:*`, `next/*`, React, Supabase.
- **Textos en español con acentos** en mensajes de test y aserciones.
- **Un test, una costura**: cada `it` prueba una propiedad (idempotencia, simetría, anti-eco, etc.).
- **Si el test no imprime el resumen final de vitest, no cuenta**: repite sin `| tail`, sin `grep`, lee la salida completa.