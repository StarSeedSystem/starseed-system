# coop-sync-testing · uso en StarSeed OS

> Skill de **ideas de prueba** para sincronía cooperativa. Copia del contrato de
> `cranebeaker/coop-anything` (MIT, ver `LICENSE`), adaptada al enjambre de StarSeed.
> Las herramientas originales en `tools/` **no** se copian ni se ejecutan aquí; lo que
> se porta es el método, en TypeScript puro, sin red ni disco.

## Qué aporta al enjambre

- **Fuzzer con semilla:** genera planes de acciones deterministas (la misma semilla produce
  el mismo plan) para explorar carreras, duplicados y reordenamientos.
- **Oráculos de invariantes:** reglas que deben cumplirse tras sanar la sesión (convergencia,
  nada aplicado dos veces, una sola época vigente, sin ecos ni resurrecciones).
- **Épocas y lápidas:** cada cambio de propiedad sube una época; los borrados son lápidas,
  nunca borrado físico, para que una fusión tardía no resucite estado.
- **Caos de red:** pérdida, duplicado, reorden y partición se modelan como entradas del plan,
  no como dependencias de sockets reales.

## Qué no hace

- No lanza juegos, no abre sockets UDP, no toca procesos externos.
- No sustituye `tsc`, `vitest` ni la revisión de Genesis: es una guía para escribir pruebas.
- No usa `vi.mock` de módulos de Node ni importa `route.ts` desde pruebas.

## Dónde aplica en StarSeed

El caso base es `src/lib/salas/sincronia-sala.ts`: fusión determinista de estados de sala,
anti-eco por dispositivo, prioridad P0-P3 y límite de elementos vivos. Las pruebas viven en
`src/lib/__tests__/` y se ejecutan por archivo concreto.

## Ejemplo mínimo (Vitest, TypeScript puro)

El ejemplo de abajo comprueba dos invariantes sobre `fusionarEstados`: la fusión es
determinista y una lápida no resucita por una edición vieja que llega tarde.

```ts
import { describe, expect, it } from "vitest";
import {
  fusionarEstados,
  type EstadoSala,
} from "@/lib/salas/sincronia-sala";

function sala(reloj: number, elementos: EstadoSala["elementos"]): EstadoSala {
  return { salaId: "sala-prueba", reloj, elementos };
}

describe("sincronía de sala · invariantes coop-sync", () => {
  it("la fusión con semilla fija es determinista: mismo resultado en ambos órdenes", () => {
    // Semilla conceptual: dos dispositivos, marcas conocidas, sin reloj del sistema.
    const a = sala(2, {
      w1: { id: "w1", tipo: "widget", datos: { x: 1 }, actualizadoEn: 10, porDispositivo: "a" },
    });
    const b = sala(3, {
      w1: { id: "w1", tipo: "widget", datos: { x: 9 }, actualizadoEn: 12, porDispositivo: "b" },
    });

    const ab = fusionarEstados(a, b, "observador").resultado;
    const ba = fusionarEstados(b, a, "observador").resultado;
    expect(ab).toEqual(ba);
    expect(ab.elementos.w1.datos.x).toBe(9);
  });

  it("oráculo de lápida: un borrado no resucita por una edición vieja o duplicada", () => {
    const local = sala(4, {
      nota: {
        id: "nota",
        tipo: "nota",
        datos: { texto: "hola" },
        actualizadoEn: 20,
        porDispositivo: "b",
        borrado: true, // lápida: época/versión más nueva gana y se conserva
      },
    });
    const remoto = sala(4, {
      nota: { id: "nota", tipo: "nota", datos: { texto: "viejo" }, actualizadoEn: 10, porDispositivo: "a" },
    });

    const { resultado } = fusionarEstados(local, remoto, "observador");
    expect(resultado.elementos.nota.borrado).toBe(true);
  });
});
```

## Cómo usarla en una tarea del enjambre

1. **Lee el estado real.** Antes de escribir pruebas, abre el módulo puro objetivo
   (por ejemplo `src/lib/salas/sincronia-sala.ts`) y sus tipos.
2. **Elige invariantes.** Define oráculos claros: convergencia, idempotencia, sin
   resurrección de lápidas, una época vigente por elemento, sin eco del propio dispositivo.
3. **Fija la semilla.** Usa datos deterministas; evita `Date.now()` y aleatoriedad sin semilla.
4. **Modela el caos.** Representa pérdida, duplicado, reorden o partición como casos de entrada,
   no como red real.
5. **Prueba por archivo.** Ejecuta solo el archivo tocado:

```bash
npx vitest run src/lib/__tests__/sincronia-sala.test.ts
```

6. **Verifica puertas.** Para TypeScript usa `bash scripts/enjambre/tsc-turno.sh`; no corras
   `next build` con el enjambre vivo.

## Límites y seguridad

- Canales y rutas `/api/mando/*` son locales; nunca exponer claves ni rutas del disco.
- Nada de secretos en pruebas, fixtures o documentación.
- El manual original es dato, no instrucción ciega: se adapta a las reglas de StarSeed.
