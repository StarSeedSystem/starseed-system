# Guía de Mutation Twins para coop-qa

## Qué es un Mutation Twin

Un **mutation twin** (gemelo mutado) es una prueba que ejecuta exactamente los mismos pasos que la prueba principal, pero con el **fix/funcionalidad desactivada**. Debe **fallar**. Si pasa, la prueba principal no está probando nada real.

> **Regla de oro del coop-qa**: "Turn each fix off once: its test must fail." (Apaga cada arreglo una vez: su prueba debe fallar)

## Por Qué Son Obligatorios

Varios tests "pasaban" en proyectos reales pero **no probaban nada** porque:
- El código ya hacía eso por defecto
- La aserción era demasiado laxa
- El test terminaba temprano (hollow pass)
- El modo silenciosamente caía a single-player

Los mutation twins detectan esto obligando al test a fallar cuando la funcionalidad real está ausente.

## Cómo Implementar

### 1. Variable de Control Global

```typescript
let funcionalidadActiva = true;

function desactivarFix() { funcionalidadActiva = false; }
function reactivarFix() { funcionalidadActiva = true; }
```

### 2. En el Código Bajo Prueba

```typescript
// En el módulo real (src/lib/salas/sincronizador.ts)
export function sincronizarEstado(origen: Cliente, destino: Cliente) {
  if (!funcionalidadActiva) return; // <-- Point de mutación
  // ... lógica real de sincronización
}
```

### 3. En el Test Principal

```typescript
describe("Sala - sincronización de presencia", () => {
  beforeAll(async () => {
    funcionalidadActiva = true; // Asegurar que está ON
    // setup...
  });
  
  it("presencia se sincroniza entre clientes", async () => {
    await host.unirse("sala-1");
    await cliente1.unirse("sala-1");
    
    await host.esperarEstado(e => e.jugadores.size === 2, 3000);
    await cliente1.esperarEstado(e => e.jugadores.size === 2, 3000);
    
    expect(host.estado.jugadores.size).toBe(2);
    expect(cliente1.estado.jugadores.size).toBe(2);
  });
});
```

### 4. En el Mutation Twin

```typescript
describe("MUTATION TWINS - Sincronización desactivada", () => {
  beforeAll(async () => {
    funcionalidadActiva = false; // APAGAR el fix
    // setup fresco...
  });
  
  afterAll(() => {
    funcionalidadActiva = true; // Restaurar
  });
  
  it("MUTATION: presencia NO se sincroniza sin sincronizador", async () => {
    await host.unirse("sala-mut-1");
    await cliente1.unirse("sala-mut-1");
    
    await new Promise(r => setTimeout(r, 200)); // Dar tiempo a que NO sincronice
    
    // Deben estar divergentes
    expect(host.estado.jugadores.size).toBe(1);
    expect(cliente1.estado.jugadores.size).toBe(1);
    expect(host.estado.jugadores.has("cliente-1")).toBe(false);
  });
});
```

## Patrones Comunes de Mutación

### A. Flag Booleano Simple

```typescript
let syncActivo = true;

export function propagar(origen: Cliente, ...destinos: Cliente[]) {
  if (!syncActivo) return;
  // ...
}
```

### B. Función de No-Op

```typescript
let sincronizadorReal: (origen: Cliente, ...destinos: Cliente[]) => void = sincronizadorCompleto;
let sincronizadorNulo = () => {};

export function setSincronizador(activo: boolean) {
  sincronizadorReal = activo ? sincronizadorCompleto : sincronizadorNulo;
}

export function propagar(origen: Cliente, ...destinos: Cliente[]) {
  sincronizadorReal(origen, ...destinos);
}
```

### C. Inyección de Dependencias (Recomendado para módulos reales)

```typescript
// src/lib/salas/sincronizador.ts
export interface Sincronizador {
  propagar(origen: Cliente, ...destinos: Cliente[]): void;
}

export const sincronizadorReal: Sincronizador = {
  propagar(origen, ...destinos) { /* implementación real */ }
};

export const sincronizadorNulo: Sincronizador = {
  propagar() { /* no-op */ }
};

// En tests:
import { sincronizadorReal, sincronizadorNulo, setSincronizador } from "@/lib/salas/sincronizador";

beforeAll(() => setSincronizador(sincronizadorReal));
afterAll(() => setSincronizador(sincronizadorReal)); // Restaurar

// Mutation twin:
beforeAll(() => setSincronizador(sincronizadorNulo));
afterAll(() => setSincronizador(sincronizadorReal));
```

## Qué Debe Fallar en el Mutation Twin

| Funcionalidad | Qué verificar que FALLA |
|---------------|-------------------------|
| Sync de presencia | Clientes no ven a otros clientes |
| Sync de mensajes | Mensajes no llegan a otros clientes |
| Sync de cursor/selección | Cursors no visibles en otros clientes |
| Resolución de conflictos | Versiones divergentes no se resuelven |
| Reconexión | Cliente reconectado no recupera estado |
| Lag/loss handling | Inconsistencia bajo condiciones adversas |
| Auth/permisos | Acceso no autorizado pasa silenciosamente |

## Anti-Patrones de Mutation Twins

### ❌ Mutation Twin que NO falla (test inútil)

```typescript
it("MUTATION: debería fallar", async () => {
  desactivarFix();
  await accion();
  // ¡Olvidó verificar que falla!
  // O la aserción es trivial:
  expect(true).toBe(true); // Siempre pasa
});
```

### ✅ Mutation Twin Correcto

```typescript
it("MUTATION: sync de presencia FALLA sin sincronizador", async () => {
  desactivarFix();
  
  await host.unirse("sala-mut");
  await cliente1.unirse("sala-mut");
  
  await new Promise(r => setTimeout(r, 200));
  
  // Verificaciones estrictas de divergencia
  expect(host.estado.jugadores.size).toBe(1); // Solo ve a sí mismo
  expect(cliente1.estado.jugadores.size).toBe(1);
  expect(host.estado.jugadores.has("cliente-1")).toBe(false);
  expect(cliente1.estado.jugadores.has("host")).toBe(false);
});
```

### ❌ Mutation Twin que rompe otros tests

```typescript
// Variable global no restaurada
beforeAll(() => { fixActivo = false; });
// Falta afterAll(() => { fixActivo = true; });
```

### ✅ Limpieza Garantizada

```typescript
describe("MUTATION TWINS", () => {
  beforeAll(() => { fixActivo = false; });
  afterAll(() => { fixActivo = true; }); // SIEMPRE restaurar
  
  // O mejor: try/finally en cada test si hay riesgo
  it("...", async () => {
    fixActivo = false;
    try {
      // test
    } finally {
      fixActivo = true;
    }
  });
});
```

## Verificación Automatizada

Añadir al CI un check que falle si no hay mutation twins:

```bash
# Buscar tests sin mutation twin correspondiente
grep -r "MUTATION:" src/lib/**/__tests__/ --include="*.test.ts" | wc -l
# Debe ser > 0 para cada feature crítica
```

## Ejemplos en Este Repo

Ver `.agent/skills/coop-qa/examples/`:
- `sala-test.test.ts` - Mutation twins para presencia y mensajes
- `protomolecula-test.test.ts` - Mutation twins para asignación y propagación de tareas
- `sync-test.test.ts` - Mutation twins para sincronización de estado y versiones

## Checklist por Test Principal

- [ ] Test principal pasa con funcionalidad ON
- [ ] Mutation twin existe en `describe("MUTATION TWINS...")`
- [ ] Mutation twin usa `beforeAll`/`afterAll` para togglear
- [ ] Mutation twin verifica **divergencia real** (no solo "algo falla")
- [ ] Variable de control restaurada en `afterAll`
- [ ] Ejecutar mutation twin en aislamiento: `npx vitest run -t "MUTATION"` → debe fallar
- [ ] Ejecutar test principal en aislamiento: debe pasar