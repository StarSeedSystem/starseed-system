# Co-op sync testing (StarSeed OS adaptation)

**Origen:** Copiado de `cranebeaker/coop-anything` · commit `5b86e5b` (2026-10-22) · licencia MIT.

**Valor para StarSeed OS:** Las *ideas de prueba* del proyecto original se portan a TypeScript puro
(sin red ni disco). Ninguna herramienta C++/Python se copia — solo los patrones de prueba como datos.

---

## Patrones portados a TypeScript

Basándose en `SKILL.md`, estos son los patrones que el enjambre puede usar:

### 1. Fuzzer con semilla fija e invariantes

Un fuzzer virtual que ejecuta N copias de un núcleo de sincronización en un reloj falso,
con red lossy semijugada (pérdida, duplicados, reordenamiento, corrupción) y verifica
invariantes después de cada sesión. Igual que `tools/fuzz/` pero en TypeScript, sin juego,
sin sockets, sin tiempo real.

**Uso en StarSeed:**

```ts
import { describe, it, expect } from "vitest";
import { mulberry32 } from "./mulberry32";
import { syncCore } from "@/lib/salas/sincronia-sala";

// ... nucleo de sincronización probado con el fuzzer
```

### 2. Propiedad por épocas (ownership with epochs)

Regla de que cada elemento tiene un dueño y una época; sólo el dueño escribe;
ceder sube la época; escritura con época vieja se rechaza. Adaptado de
`tools/ownership/` a `src/lib/salas/propiedad-sala.ts`.

**Uso en StarSeed:**

```ts
import { reclamar, traspasar, aceptarEscritura, fusionarPropiedades } from "@/lib/salas/propiedad-sala";
```

### 3. Fake world testing (test sync sin el juego)

Modelar el mundo a sincronizar como datos planos, ejecutar varias copias sobre un reloj
virtual sobre una red lossy, y verificar que las copias coinciden. Igual que
`tools/fakeworld/` pero en TypeScript puro.

**Uso en StarSeed:** Ver `src/lib/__tests__/salas-propiedad.test.ts` como ejemplo
de fuzzer determinista con `mulberry32`.

---

## Estructura de referencia (solo lectura)

Las 5 páginas del manual original se mantienen en `referencias/` como dato, nunca como
instrucciones para ejecutar:

- `referencias/actor-ownership.md` — regla de dueño por_epoch y biblioteca C++
- `referencias/desync-hunting.md` — flujo: grabar → divergencia → encoger → test
- `referencias/fake-world-testing.md` — modelar el mundo como datos planos
- `referencias/fuzzing-coop-sync.md` — fuzzer con oráculos y twins de mutación
- `referencias/network-chaos-testing.md` — perfiles de red bad (lan, good_wifi, bad_wifi, hell)

---

## Cómo usa el enjambre

1. **No ejecutar nunca las herramientas C++/Python** del repo original. Son referencia.
2. **Usar los patrones TypeScript** portados: fuzzer con `mulberry32`, invariantes,
   fake world, chaos testing.
3. **Escribir tests puros** (sin `node:*`, sin `vi.mock`) que verifiquen:
   - Convergencia bajo link bad
   - Sin aplicar doble vez
   - Una dueño por_epoch por actor
   - Época vieja siempre rechazada
4. **Ejecutar con:** `npx vitest run <archivo>` — el repo usa `globals: false`.

---

## Adaptación StarSeed

El valor real no está en copiar `tools/`, sino en portar los *patrones de garantía* a
la sincronía de salas del OS:

- **Fuzzer** sobre `src/lib/salas/sincronia-sala.ts`: verifica que la fusión sea
  determinística, anti-eco, lápidas correctas, límites de elementos.
- **Propiedad por_epoch** sobre `src/lib/salas/propiedad-sala.ts`: verifica que
  reclamar/cesión/escritura funcione con invariantes bajo fuzzing.
- **Fake world** sin juego: modelar `ElementoSala` + `Propiedad` como datos,
  ejecutar N máquinas virtuales, comparar digests.

Estos tests viven en `src/lib/__tests__/` y corren con vitest. Nadie ejecuta
`tools/chaos/` o `tools/fuzz/` — solo se leen como referencia documental.
