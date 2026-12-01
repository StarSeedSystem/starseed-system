# coop-qa · cómo lo usa el enjambre de StarSeed

> Copia local de la habilidad `coop-qa` (origen `cranebeaker/coop-anything`, commit `5b86e5b`, MIT;
> ver `LICENSE`). El `SKILL.md` y `referencias/automated-qa.md` son el original; esta página los
> traduce al repo para que un agente los use sin inventarse un arnés nuevo. La técnica de sincronía
> vive en la skill hermana `../coop-sync-testing/`.

## Cuándo usarla

- Una función o pantalla coopera entre dos o más clientes (salas, cursores, widgets, avatares,
  pizarras, estaciones) y quieres probarlo **sin que una persona juegue**.
- Tocas `src/lib/salas/sincronia-sala.ts` o `propiedad-sala.ts` y necesitas demostrar que dos
  réplicas convergen, aguantan retraso y no pierden trabajo.
- Un arreglo de sincronía necesita su gemelo: apágalo una vez y comprueba que la prueba falla.

## El método, paso a paso

| Paso del `SKILL.md` | Cómo se hace en StarSeed OS |
| --- | --- |
| 1 · Instalaciones aisladas | Cada «cliente» es un `EstadoSala` propio en memoria; nunca se toca la sala real ni los datos de Maggasukha. |
| 2 · Launcher host + N clientes | Una prueba de vitest crea el estado del host y el de cada cliente y los fusiona; el resultado se lee como `RESULT: PASS` o `RESULT: FAIL`. |
| 3 · bot dentro del juego | Una función pura aplica las mismas acciones que haría una persona (mover, escribir, borrar); nada de simular ratón ni teclado. |
| 4 · suite y runner | Un archivo `.test.ts` por costura; se relanza tras cada merge con `npx vitest run <archivo>`. |
| 5 · mutación | Se escribe una fusión rota y la prueba debe fallar; si no falla, la prueba no probaba nada. |
| 6 · Afirma el modo | Antes del resultado se comprueba el número de clientes, el `salaId` y las banderas. |
| 7 · Retraso y pérdida (lag) | Se reordena, se duplica y se descarta una actualización; la convergencia tiene que aguantar. |
| 8 · Capturas y logs propios | Se usan `resumirDivergencia` y los avisos del propio módulo, nunca una captura del escritorio. |

## Ejemplo de uso · dos clientes en la misma sala

El ejemplo completo y ejecutable está en `src/lib/mando/__tests__/skill-coop-qa.test.ts`.
Se apoya en piezas reales del repo: `fusionarEstados` de `src/lib/salas/sincronia-sala.ts`.

```ts
const sala = "sala-prueba";
const notaA = { id: "nota-1", tipo: "nota", datos: { texto: "hola" }, actualizadoEn: 100, porDispositivo: "A" };
const notaB = { id: "nota-1", tipo: "nota", datos: { texto: "adiós" }, actualizadoEn: 200, porDispositivo: "B" };
const estadoA = { salaId: sala, elementos: { "nota-1": notaA }, reloj: 2 };
const estadoB = { salaId: sala, elementos: { "nota-1": notaB }, reloj: 2 };

const enA = fusionarEstados(estadoA, estadoB, "A").resultado;
const enB = fusionarEstados(estadoB, estadoA, "B").resultado;
// Gana la edición más nueva en las dos réplicas: RESULT: PASS.
expect(enA.elementos["nota-1"].datos).toEqual({ texto: "adiós" });
expect(enB.elementos["nota-1"].datos).toEqual({ texto: "adiós" });
```

La prueba del ejemplo hace tres cosas, como manda la skill: afirma el modo (misma sala, dos
clientes), entrega las actualizaciones con retraso, reorden y duplicado para simular lag y pérdida,
y por último apaga la regla de tiempo con una fusión ingenua para comprobar que la prueba **sí**
puede fallar (gemelo de mutación).

## Cómo lo lanza un agente

```bash
npx vitest run src/lib/mando/__tests__/skill-coop-qa.test.ts
bash scripts/enjambre/tsc-turno.sh
```

Cada `vitest` tiene que imprimir su resumen («Test Files … passed», «Tests … passed»); una salida
vacía o cortada no comprueba nada. Nunca se lanza la suite entera.

## Reglas para el enjambre

- Módulo puro: sin red, sin disco y sin reloj; los tipos compartidos van aparte.
- ≤ 3 archivos y ≤ 120 líneas por archivo; el cableado va en su propia tarea.
- Tests con `import { describe, it, expect } from "vitest"`; prohibido `vi.mock` de módulos de
  Node e importar un `route.ts`.
- Nada de `any`; textos y comentarios en español con acentos.
- No se toca la instalación, la sala ni los datos de una persona real.

## Una tarea rechazada se rehace; no se salta

Esta página existe por la reparación de CAP1119. Dos avisos del director dejaron la lección:

- Un run de la nube que termina en «rechazada» **no cierra la tarea**: el director la reabre y se
  entrega otra vez. La respuesta correcta es escribir el entregable y su prueba, no dejar un aviso
  de que ya estaba cerrada.
- Que `progreso.json` diga «rechazada» o que otra ola la haya marcado tampoco es motivo para no
  repetirla: la tarea sigue abierta hasta que el entregable existe y sus pruebas pasan.
- Por eso **no se salta**: se rehace. La prueba de esta regla está en
  `src/lib/mando/__tests__/skill-coop-qa.test.ts`, que comprueba que este README existe, que
  documenta el método completo y que conserva esta sección.
