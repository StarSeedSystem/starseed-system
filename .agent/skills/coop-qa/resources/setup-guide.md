# Guía de Configuración para coop-qa en StarSeed OS

## Requisitos Previos

1. **Node.js 20.19+** (ver `.nvmrc` en la raíz del repo)
2. **StarSeed OS compilado**: `next build` ejecutado al menos una vez
3. **Variables de entorno** en `~/.starseed/env`:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (solo para tests que lo requieran)
4. **Vitest** instalado (ya en `package.json`)

## Estructura de Directorios para Tests

```
src/
├── lib/
│   ├── salas/
│   │   └── __tests__/
│   │       └── sala-X-coop.test.ts     # Tests cooperativos por sala
│   ├── protomolecula/
│   │   └── __tests__/
│   │       └── ola-X-coop.test.ts      # Tests de olas de la Protomolécula
│   └── __tests__/
│       └── coop-qa/                    # Suite general coop-qa
├── components/
│   └── salas/
│       └── __tests__/
│           └── SalaX-coop.test.tsx     # Tests de componentes React
```

## Configuración de Vitest (ya en `vitest.config.ts`)

El proyecto ya tiene configuración para:
- Entorno `node` por defecto, `jsdom` para `.test.tsx`
- `globals: false` (importar `describe, it, expect` de `vitest`)
- `STARSEED_ROOT` apuntando a directorio temporal aislado
- `NODE_ENV=test` y `TZ=UTC` forzados
- Timeout 20s para tests, 30s para hooks

## Ejecutar Tests

```bash
# Test individual
npx vitest run src/lib/salas/__tests__/sala-mi-sala-coop.test.ts

# Todos los tests coop-qa
npx vitest run src/lib/__tests__/coop-qa/

# Con reporte verbose
npx vitest run src/lib/salas/__tests__/sala-mi-sala-coop.test.ts --reporter=verbose

# Watch mode durante desarrollo
npx vitest src/lib/salas/__tests__/sala-mi-sala-coop.test.ts
```

## Verificar que las pruebas pasan

**IMPORTANTE**: Cada `vitest` debe terminar imprimiendo su resumen completo:
```
Test Files  1 passed (1)
Tests  5 passed (5)
```

Si no ves ese resumen (salida vacía, cortada, proceso muerto), **NO has comprobado nada**: repite el comando sin tuberías y léelo entero.

## Crear un Nuevo Test Coop-QA

### 1. Ubicación
```
src/lib/salas/__tests__/sala-<nombre>-coop.test.ts
```

### 2. Estructura Mínima
```typescript
import { describe, it, expect, beforeAll, afterAll } from "vitest";

// Tipos e interfaces
interface EstadoCompartido { ... }
interface ClienteSimulado { ... }

// Helpers
function crearCliente(id: string): ClienteSimulado { ... }
class BotPrueba { ... }

// Estado global y sincronizador
let estadoGlobal: EstadoCompartido;
let clientes: ClienteSimulado[];
let sincronizadorActivo = true;

function propagarEstado(origen: ClienteSimulado) { ... }

describe("Sala <nombre> - cooperativa", () => {
  beforeAll(async () => { ... });
  afterAll(async () => { ... });
  
  it("caso de uso principal", async () => { ... });
});

describe("MUTATION TWINS - <nombre> sin sincronizador", () => {
  beforeAll(async () => {
    sincronizadorActivo = false;
    // setup...
  });
  afterAll(async () => { sincronizadorActivo = true; });
  
  it("MUTATION: debe fallar sin sincronizador", async () => { ... });
});
```

### 3. Reglas Obligatorias

1. **Mutation twins**: Cada aserción crítica debe tener su test mutation que falle cuando el fix está desactivado
2. **Aserción de modo**: Verificar que estás en el modo correcto (número de clientes, sala, flags) antes de asertar resultados
3. **Polling con timeout**: Nunca comprobar una vez; usar `esperarEstado(predicado, timeout)`
4. **Limpieza**: `afterAll` debe desconectar todos los clientes
5. **Sin `vi.mock` de módulos Node**: Solo funciones puras
6. **Importar de vitest**: `import { describe, it, expect } from "vitest"`

## Ejemplo Completo Mínimo

Ver `.agent/skills/coop-qa/examples/sala-test.test.ts` para un ejemplo funcional completo.

## Integración con CI/CD

Los tests coop-qa corren en la puerta `vitest` del orquestador:
1. `npx tsc --noEmit` (vía `bash scripts/enjambre/tsc-turno.sh`)
2. `npx vitest run <archivos-cambiados>`
3. `npx next build` (solo en integración, nunca con enjambre vivo)

## Troubleshooting

### "Test timeout"
- Aumentar timeout en `vitest.config.ts` o en el test: `it("...", async () => {...}, 30000)`
- Verificar que `esperarEstado` no tiene predicados imposibles

### "Cliente no conectado"
- Verificar `beforeAll` llama `conectar()` en todos
- Verificar `afterAll` no se ejecuta antes de tiempo

### "Mutation twin no falla"
- El fix no está realmente desactivado
- El predicado de la aserción es demasiado laxo
- Verificar que `sincronizadorActivo = false` se propaga correctamente

### Tests flaky
- Usar seeds deterministas
- Aumentar timeouts
- Verificar que no hay estado compartido entre tests (usar `beforeAll` fresco)