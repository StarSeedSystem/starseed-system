# Patrones Vitest para QA Cooperativo en StarSeed OS

## Importaciones Estándar

```typescript
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from "vitest";
```

**NUNCA** usar `vi.mock` de módulos de Node (`node:*`, `fs`, `path`, etc.).
**NUNCA** importar un `route.ts` desde un test.

## Estructura de Test Coop-QA

### 1. Tipos e Interfaces Primero

```typescript
interface EstadoCompartido {
  // Estado que se sincroniza entre clientes
}

interface ClienteSimulado {
  id: string;
  estado: EstadoCompartido;
  conectar(): Promise<void>;
  desconectar(): Promise<void>;
  enviar(accion: string, datos: unknown): Promise<void>;
  esperarEstado(predicado: (e: EstadoCompartido) => boolean, timeoutMs: number): Promise<boolean>;
}
```

### 2. Helpers de Creación

```typescript
function crearCliente(id: string, estadoCompartido: EstadoCompartido): ClienteSimulado {
  // Implementación que usa el estado compartido por referencia
}

class BotPrueba {
  constructor(private cliente: ClienteSimulado) {}
  
  async accion1() { ... }
  async asertarEstado(clave: string, esperado: unknown) { ... }
}
```

### 3. Estado Global y Sincronizador

```typescript
let estadoGlobal: EstadoCompartido;
let host: ClienteSimulado;
let clientes: ClienteSimulado[];
let sincronizadorActivo = true;

function propagarEstado(origen: ClienteSimulado) {
  if (!sincronizadorActivo) return;
  // Propagar cambios a otros clientes
}
```

### 4. Setup y Teardown

```typescript
describe("Nombre de la feature", () => {
  beforeAll(async () => {
    estadoGlobal = crearEstadoInicial();
    host = crearCliente("host", estadoGlobal);
    clientes = [1, 2].map(i => crearCliente(`cliente-${i}`, estadoGlobal));
    
    await Promise.all([host.conectar(), ...clientes.map(c => c.conectar())]);
    
    // Registrar propagador
    host.on("*", propagarEstado);
    clientes.forEach(c => c.on("*", propagarEstado));
  });
  
  afterAll(async () => {
    await Promise.all([host.desconectar(), ...clientes.map(c => c.desconectar())]);
  });
  
  // Tests...
});
```

### 5. Mutation Twins (OBLIGATORIO)

```typescript
describe("MUTATION TWINS - Feature sin sincronizador", () => {
  beforeAll(async () => {
    sincronizadorActivo = false;
    // Setup fresco SIN sincronizador
  });
  
  afterAll(() => {
    sincronizadorActivo = true;
  });
  
  it("MUTATION: descripción de qué debe fallar", async () => {
    // Ejecutar misma acción que test principal
    // Verificar que FALLA (estado no sincronizado, error, etc.)
    await expect(accion()).rejects.toThrow();
    // O verificar estado divergente
    expect(cliente1.estado.x).not.toEqual(cliente2.estado.x);
  });
});
```

## Patrones de Aserción

### Polling con Timeout (OBLIGATORIO)

```typescript
// ❌ MAL: comprobación única
expect(cliente.estado.jugadores.size).toBe(3);

// ✅ BIEN: polling con timeout
const ok = await cliente.esperarEstado(e => e.jugadores.size >= 3, 3000);
expect(ok).toBe(true);
```

### Aserción de Modo (OBLIGATORIO)

```typescript
it("test principal", async () => {
  // 1. Aserción de modo: verificar configuración
  expect(host.estado.salaId).toBe("sala-test");
  expect(clientes.length).toBe(2);
  expect(sincronizadorActivo).toBe(true);
  
  // 2. Acción
  await bot.unirse("sala-test");
  
  // 3. Aserción de resultado
  await bot.asertarEstadoCompartido("jugadores", 3);
});
```

### Verificación de Estado Compartido

```typescript
async function verificarEstadoCompartido(
  clientes: ClienteSimulado[],
  predicado: (estado: EstadoCompartido) => boolean
) {
  for (const cliente of clientes) {
    const ok = await cliente.esperarEstado(predicado, 3000);
    if (!ok) throw new Error(`Cliente ${cliente.id} no cumple predicado`);
  }
}
```

## Patrones de Red Adversa

### Wrapper con Chaos

```typescript
import { withNetworkChaos } from "@/test-utils/network-chaos";

it("funciona con lag y pérdida", async () => {
  await withNetworkChaos({ lagMs: 150, lossPct: 5 }, async () => {
    await pruebaNormal();
  });
});
```

## Tests de Componentes React (.test.tsx)

```typescript
import { describe, it, expect } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { SalaComponent } from "@/components/salas/SalaComponent";

describe("SalaComponent - cooperativo", () => {
  it("renderiza lista de jugadores conectados", async () => {
    render(<SalaComponent salaId="test" jugadores={[{ id: "1", nombre: "Ana", conectado: true }]} />);
    
    await waitFor(() => {
      expect(screen.getByText("Ana")).toBeInTheDocument();
    });
  });
});
```

**Regla**: Tests de componentes van en `jsdom` (configurado automáticamente por `environmentMatchGlobs`).

## Ejecutar Tests

```bash
# Archivo específico
npx vitest run src/lib/salas/__tests__/sala-X-coop.test.ts

# Carpeta
npx vitest run src/lib/salas/__tests__/

# Patrón
npx vitest run --testNamePattern="mutation"

# Con coverage
npx vitest run --coverage
```

## Verificación de Éxito

**CADA** ejecución debe terminar con:
```
Test Files  N passed (N)
Tests  M passed (M)
```

Sin este resumen, el test NO pasó.

## Anti-Patrones a Evitar

| Anti-patrón | Correcto |
|-------------|----------|
| `vi.mock("fs")` | No mockear módulos Node; usar abstracciones testeables |
| `import route from "..."` | No importar routes; probar funciones puras |
| `expect(x).toBe(y)` sin polling | `await esperarEstado(...)` |
| Test sin mutation twin | Cada fix crítico tiene su twin |
| Estado compartido entre tests | `beforeAll` fresco por `describe` |
| `globals: true` en config | `globals: false`, importar de vitest |