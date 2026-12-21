/**
 * FTA1221A · AlmacenTareas · store de tareas con reloj inyectable.
 * Vectores adaptados de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * tests/test_task_ids_across_sessions.py, tests/test_task_updates.py,
 * tests/test_task_queries.py, tests/test_task_asked.py, tests/test_cli_task_history.py.
 */
import { describe, it, expect } from "vitest";
import { AlmacenTareas, crearAlmacenTareas } from "../tareas";

describe("FTA1221A · AlmacenTareas", () => {
  const hacerStore = () => crearAlmacenTareas();

  it("agregar ×2 → la primera activa, la segunda en cola; terminar activa la siguiente", () => {
    const store = hacerStore();

    const id1 = store.agregar("Primera tarea");
    const id2 = store.agregar("Segunda tarea");

    expect(store.activa()?.args?.texto).toBe("Primera tarea");

    store.terminar();

    expect(store.activa()?.args?.texto).toBe("Segunda tarea");
  });

  it("7 hechas → el historial guarda 6; pasados 30 min (reloj falso) se borran", () => {
    const store = hacerStore();

    // Agregar 7 tareas
    for (let i = 0; i < 7; i++) {
      store.agregar(`Tarea ${i + 1}`);
    }

    // Terminar todas (cada terminar marca la activa como hecha y activa la siguiente)
    for (let i = 0; i < 7; i++) {
      store.terminar();
    }

    let hechas = store.hechas();
    expect(hechas.length).toBe(6); // máximo 6 en el historial

    // Avanzar el reloj artificialmente más de 30 min
    ;(store as any).reloj = () => Date.now() + 30 * 60 * 1000 + 1000;

    hechas = store.hechas();
    expect(hechas.length).toBe(0); // todas expiradas por TTL
  });

  it("dos almacenes nuevos generan ids distintos para la primera tarea", () => {
    const store1 = hacerStore();
    const store2 = hacerStore();

    const id1 = store1.agregar("Tarea compartida");
    const id2 = store2.agregar("Tarea compartida");

    // Los IDs tienen sufijo aleatorio por instancia + contador
    expect(id1).not.toBe(id2);
    // Ambos deberían tener el formato FF-TAR-XXXX-0001
    expect(id1).toMatch(/^FF-TAR-[0-9A-F]{4}-0001$/);
    expect(id2).toMatch(/^FF-TAR-[0-9A-F]{4}-0001$/);
  });

  it("agregar y terminar mantienen el historial correcto", () => {
    const store = hacerStore();

    const id1 = store.agregar("Primera");
    const id2 = store.agregar("Segunda");

    expect(store.activa()?.args?.texto).toBe("Primera");

    store.terminar();

    expect(store.activa()?.args?.texto).toBe("Segunda");

    store.terminar();

    // Ya no hay más tareas; activa debería ser null
    expect(store.activa()).toBeNull();

    // El histórico debería tener 2 entradas (terminamos 2 tareas)
    const hechas = store.hechas();
    expect(hechas.length).toBe(2);
  });
});