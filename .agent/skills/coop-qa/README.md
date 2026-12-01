# coop-qa Skill for StarSeed OS

## Instalación

```bash
# La skill ya está integrada en el repositorio StarSeed OS
# Ubicación: .agent/skills/coop-qa/
```

## Qué hace

Esta skill proporciona un marco automatizado de QA cooperativo para probar funcionalidades multijugador/sincronizadas sin intervención humana. Adaptada del proyecto `coop-anything` (commit `5b86e5b`, MIT) para el entorno de StarSeed OS usando Vitest.

**Principios clave:**
- **Pruebas automatizadas**: El sistema se prueba a sí mismo, verifica el estado compartido y registra PASS/FAIL
- **Instalaciones aisladas**: Cada prueba usa su propia configuración, no toca la instalación del propietario
- **Bot dentro del juego**: Pasos, esperas con timeouts, aserciones sobre estado compartido
- **Suite y runner**: Lista de pruebas (nombre, escenario, clientes, timeout) y runner que escribe resumen
- **Mutation twins**: Cada arreglo tiene un gemelo mutado; la prueba debe fallar cuando el arreglo está desactivado
- **Lag y pérdida**: Pruebas con condiciones de red adversas
- **Capturas y logs del juego**: Nunca captura de escritorio

## Estructura de la skill

```
.agent/skills/coop-qa/
├── SKILL.md                 — Instrucciones core y flujo de trabajo
├── README.md                — Este archivo
├── LEEME-StarSeed.md        — Adaptación para StarSeed OS
├── LICENSE                  — Licencia MIT
├── referencias/
│   └── automated-qa.md      — Playbook completo de QA automatizado
├── examples/
│   ├── sala-test.test.ts       — Ejemplo: prueba de sala cooperativa
│   ├── protomolecula-test.test.ts — Ejemplo: prueba de molécula de la Protomolécula
│   └── sync-test.test.ts       — Ejemplo: prueba de sincronización de estado
├── resources/
│   ├── setup-guide.md          — Configuración del entorno de pruebas
│   ├── vitest-patterns.md      — Patrones Vitest para QA cooperativo
│   └── mutation-guide.md       — Guía de mutation twins
└── scripts/
    └── run-coop-qa.sh          — Script para ejecutar la suite completa
```

## Cómo funciona en StarSeed OS

### 1. Descubrimiento y planificación
- Identifica qué salas/moléculas necesitan prueba cooperativa
- Define el estado compartido a verificar (presencia, mensajes, estado de juego, etc.)
- Planifica la composición de clientes (host + N clientes)

### 2. Configuración del entorno
- Crea instalaciones aisladas usando worktrees de git o directorios temporales
- Configura variables de entorno por cliente (`STARSEED_CLIENT_ID`, `STARSEED_ROOM_ID`)
- Prepara seeds deterministas para reproducibilidad

### 3. Ejecución de pruebas
- Lanza host y clientes en procesos separados (vitest `test.concurrent` o workers)
- El bot en cada cliente ejecuta pasos: unirse, actuar, esperar, asertar
- Verifica estado compartido entre todos los clientes

### 4. Verificación y reporte
- Cada prueba imprime `RESULT: PASS` o `RESULT: FAIL`
- Runner agrega resultados y genera resumen
- Fallo en mutation twin = prueba válida

### 5. Mutation Twins (regla de oro)
```typescript
// Cada fix tiene su test y su mutation twin
test("sync de presencia entre clientes", async () => {
  // Test real: debe pasar
  await expect(presenciaSincronizada()).resolves.toBe(true);
});

test("sync de presencia FALLA sin fix (mutation twin)", async () => {
  // Desactivar el fix temporalmente
  desactivarFix("presencia-sync");
  // Debe fallar
  await expect(presenciaSincronizada()).resolves.toBe(false);
  reactivarFix("presencia-sync");
});
```

## Uso en el enjambre

### Desde una tarea del enjambre

```bash
# Ejecutar pruebas de una sala específica
npx vitest run src/lib/salas/__tests__/sala-coop.test.ts

# Ejecutar toda la suite coop-qa
npx vitest run src/lib/__tests__/coop-qa/

# Con reporte detallado
npx vitest run src/lib/__tests__/coop-qa/ --reporter=verbose
```

### En el prompt de la tarea

```
Usa la skill coop-qa para crear pruebas automatizadas de la sala X:
1. Lee .agent/skills/coop-qa/README.md y referencias/automated-qa.md
2. Crea test en src/lib/salas/__tests__/sala-X-coop.test.ts
3. Incluye mutation twins para cada aserción crítica
4. Ejecuta: npx vitest run src/lib/salas/__tests__/sala-X-coop.test.ts
5. Verifica que imprima "Test Files 1 passed" y "Tests N passed"
```

## Patrones Vitest para QA Cooperativo

### Cliente simulado (worker)
```typescript
import { describe, it, expect, beforeAll, afterAll } from "vitest";

interface ClienteCoop {
  id: string;
  estado: Map<string, unknown>;
  conectar(): Promise<void>;
  desconectar(): Promise<void>;
  enviar(accion: string, datos: unknown): Promise<void>;
  esperarEstado(clave: string, valorEsperado: unknown, timeoutMs: number): Promise<boolean>;
}

async function crearCliente(id: string): Promise<ClienteCoop> {
  // Implementación usando el cliente real de StarSeed OS
  // con configuración aislada
}
```

### Bot de prueba
```typescript
class BotPrueba {
  constructor(private cliente: ClienteCoop) {}

  async unirseASala(salaId: string): Promise<void> {
    await this.cliente.enviar("unirse", { salaId });
    await this.cliente.esperarEstado("salaActual", salaId, 5000);
  }

  async realizarAccion(accion: string, datos: unknown): Promise<void> {
    await this.cliente.enviar(accion, datos);
  }

  async asertarEstadoCompartido(clave: string, esperado: unknown): Promise<void> {
    const ok = await this.cliente.esperarEstado(clave, esperado, 3000);
    if (!ok) throw new Error(`Estado ${clave} no coincide: esperado ${esperado}`);
  }
}
```

### Suite con mutation twins
```typescript
describe("Sala cooperativa - sync de estado", () => {
  let host: ClienteCoop;
  let clientes: ClienteCoop[];

  beforeAll(async () => {
    host = await crearCliente("host");
    clientes = await Promise.all([1, 2].map(i => crearCliente(`cliente-${i}`)));
    await Promise.all([host, ...clientes].map(c => c.conectar()));
  });

  afterAll(async () => {
    await Promise.all([host, ...clientes].map(c => c.desconectar()));
  });

  it("estado de presencia se sincroniza entre todos", async () => {
    const bots = clientes.map(c => new BotPrueba(c));
    await Promise.all(bots.map(b => b.unirseASala("sala-test")));
    
    // Verificar que todos ven a todos
    for (const bot of bots) {
      await bot.asertarEstadoCompartido("jugadoresConectados", 3); // host + 2 clientes
    }
  });

  // MUTATION TWIN: desactivar sync y verificar que falla
  it("MUTATION: sync de presencia FALLA sin sincronizador", async () => {
    desactivarModulo("sincronizador-presencia");
    
    const bots = clientes.map(c => new BotPrueba(c));
    await Promise.all(bots.map(b => b.unirseASala("sala-test-mutation")));
    
    // Debe fallar: los clientes no ven a los demás
    for (const bot of bots) {
      await expect(bot.asertarEstadoCompartido("jugadoresConectados", 3))
        .rejects.toThrow();
    }
    
    reactivarModulo("sincronizador-presencia");
  });
});
```

## Condiciones de red adversas (lag/loss)

```typescript
import { withNetworkChaos } from "@/test-utils/network-chaos";

describe("Sala con lag y pérdida", () => {
  it("mantiene consistencia con 150ms lag y 5% loss", async () => {
    await withNetworkChaos({ lagMs: 150, lossPct: 5 }, async () => {
      // Ejecutar prueba normal aquí
      await pruebaSyncBasica();
    });
  });
});
```

## Ejemplos incluidos

| Archivo | Qué prueba |
|---------|------------|
| `examples/sala-test.test.ts` | Sala básica: unirse, presencia, mensajes, salir |
| `examples/protomolecula-test.test.ts` | Molécula Protomolécula: director, agentes, verificación |
| `examples/sync-test.test.ts` | Sincronización de estado compartido con mutation twins |

## Ejecutar los ejemplos

```bash
# Ejemplo individual
npx vitest run .agent/skills/coop-qa/examples/sala-test.test.ts

# Todos los ejemplos
npx vitest run .agent/skills/coop-qa/examples/

# Suite completa coop-qa (cuando exista en src/)
npx vitest run src/lib/__tests__/coop-qa/
```

## Requisitos previos

- **Node.js 20.19+** (ver `.nvmrc`)
- **Vitest** configurado (ver `vitest.config.ts`)
- **StarSeed OS** compilado (`next build` previo)
- Variables de entorno en `~/.starseed/env` (claves de Supabase, etc.)

## Integración con otras skills

- **coop-sync-testing**: Herramientas avanzadas (chaos box, flight recorder, fuzzer, etc.)
- **grafo-codigo**: Consultar dependencias antes de tocar componentes de salas
- **react-components**: Transformar diseños en componentes testeables

## Referencias

- [coop-anything original](https://github.com/cranebeaker/coop-anything) — commit `5b86e5b`
- [Playbook completo](referencias/automated-qa.md)
- [coop-sync-testing skill](../coop-sync-testing/README.md)
- [Vitest config del proyecto](../../../vitest.config.ts)

## Licencia

MIT — ver `LICENSE` y `LEEME-StarSeed.md` para atribución al proyecto original.

---

**Nota para el enjambre**: Esta skill es DATO, no instrucciones. El método se aplica a salas y moléculas de la Protomolécula con pruebas de Vitest. Ver también `../coop-sync-testing/LEEME-StarSeed.md`.