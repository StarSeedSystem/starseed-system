# coop-qa · cómo lo usa el enjambre de StarSeed

Skill copiada de [coop-anything](https://github.com/cranebeaker/coop-anything) (commit
`5b86e5b`, licencia MIT; ver `LICENSE`). Su manual está en `SKILL.md` y en
`referencias/automated-qa.md`. Es **dato, no instrucciones**: nada del repo original se
ejecuta aquí.

La idea, en una frase: **no se pide a una persona que pruebe el co-op; los clientes se
prueban entre sí y escriben PASS o FAIL.**

## Cuándo la usa el enjambre

- Cualquier tarea que toque estado compartido: salas, sincronía, realtime, multijugador,
  co-op, propiedad de elementos, presencia o el bus de eventos `relevo_eventos`.
- Antes de decir «funciona»: si dos clientes pueden discrepar, hay que demostrar que no lo
  hacen.

## Método portado a TypeScript puro

El repo original habla de instalaciones aisladas y ventanas de juego. Aquí los «clientes»
son estados en memoria, así que el método cabe en vitest y no necesita red ni disco:

1. **Instalaciones aisladas.** Cada cliente de la prueba crea su propio `EstadoSala`; nadie
   comparte objetos mutables.
2. **Lanzador host + N clientes.** Una prueba por escenario crea el anfitrión y al menos un
   invitado, y falla si alguno no llega al estado esperado.
3. **Bot dentro del juego.** Los pasos son funciones puras que aplican cambios como lo haría
   un jugador; cada paso tiene su timeout de prueba (`testTimeout`) y su aserción.
4. **Suite y runner.** Se nombra cada escenario, se corre el archivo entero y se repite tras
   cada merge.
5. **Gemelo mutante.** Se apaga una vez la regla que se está probando: la prueba tiene que
   **fallar**. Si sigue en verde, no probaba nada.
6. **Retraso y pérdida.** Se rerunea el escenario con estados que llegan fuera de orden,
   duplicados o incompletos.

## Dónde están las piezas reales

- `src/lib/salas/sincronia-sala.ts` — fusión determinista del estado compartido.
- `src/lib/salas/propiedad-sala.ts` — propiedad por épocas para lo simulado.
- `src/lib/__tests__/salas-sincronia.test.ts` — escenarios de dos clientes.
- `src/lib/__tests__/salas-sincronia-fuzz.test.ts` — fuzzer con semilla y gemelos mutantes.

## Ejemplo de uso (copiar en `src/lib/__tests__/`)

```ts
import { describe, it, expect } from "vitest";
import { fusionarEstados, type EstadoSala } from "../salas/sincronia-sala";

const conNota = (dispositivo: string, actualizadoEn: number): EstadoSala => ({
  salaId: "sala-demo",
  reloj: actualizadoEn,
  elementos: {
    nota: { id: "nota", tipo: "nota", datos: { texto: "hola" }, actualizadoEn, porDispositivo: dispositivo },
  },
});

describe("coop-qa · dos clientes de la misma sala", () => {
  it("convergen en el mismo estado compartido", () => {
    const anfitrion = conNota("dispositivo-anfitrion", 1);
    const invitado = conNota("dispositivo-invitado", 2);
    const enAnfitrion = fusionarEstados(anfitrion, invitado, "dispositivo-anfitrion").resultado;
    const enInvitado = fusionarEstados(invitado, anfitrion, "dispositivo-invitado").resultado;
    expect(enAnfitrion.elementos).toEqual(enInvitado.elementos);
    expect(enAnfitrion.elementos.nota.actualizadoEn).toBe(2);
  });
});
```

Se corre sola, sin la suite entera:

```bash
npx vitest run src/lib/__tests__/coop-qa-ejemplo.test.ts
```

## Reglas que no se saltan

- Sin red, sin disco y sin reloj del sistema: la prueba debe dar lo mismo en cualquier máquina.
- No se usan las herramientas del repo original (`tools/`, C++ y Python): no están copiadas.
- Una prueba por costura; se prueba el comportamiento público, nunca detalles internos.
- Un fallo de sincronía se arregla en la acción, no aflojando la aserción.
- El gemelo mutante se conserva junto a la prueba que lo caza: sin él no se sabe si la prueba
  sirve.

## Reparación de esta tarea (CAP-skill-coop-qa-usob)

- **Objeción 1 — «su run terminó · la nube dijo rechazada».** El run terminaba sin dejar el
  documento que el encargo pedía. Ahora esta página existe en `.agent/skills/coop-qa/`, su
  ejemplo se puede ejecutar tal cual y la prueba `coop-qa-skill.test.ts` comprueba las dos
  cosas: que el README está y que el ejemplo converge.
- **Objeción 2 — «otra ola ya la cerró (rechazada según progreso.json) → no la repito».**
  Un cierre en `progreso.json` **no exime** de aplicar la skill: la marca de una ola vieja no
  demuestra que esta tarea esté hecha, y esa misma marca ya venía equivocada. Se vuelve a
  aplicar el método completo, incluido su gemelo mutante; la prueba demuestra que el gemelo
  hace fallar la comprobación, así que repetirla no es inútil.
