/**
 * FTA1221A · almacén de tareas del control directo (FF-TAR-01..03, FF-TAR-05, FF-GRA-20).
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar).
 * Casos escritos desde los criterios del encargo: los vectores originales no están traducidos.
 */
import { describe, expect, it } from "vitest";
import { parsearLinea } from "../gramatica";
import { AlmacenTareas, type EventoTareas, type Tarea } from "../tareas";

const textos = (tareas: Tarea[]) => tareas.map((t) => t.texto);

describe("AlmacenTareas", () => {
  it("la primera queda activa, la segunda en cola y terminar activa la siguiente", () => {
    const almacen = new AlmacenTareas();
    almacen.agregar("una");
    almacen.agregar("dos");
    expect(almacen.activa()?.texto).toBe("una");
    expect(textos(almacen.enCola())).toEqual(["dos"]);
    expect(almacen.terminar()).toBe(true);
    expect(almacen.activa()?.texto).toBe("dos");
    expect(textos(almacen.hechas())).toEqual(["una"]);
  });

  it("guarda 6 hechas y las borra a los 30 minutos de terminarlas", () => {
    let ahora = 0;
    const almacen = new AlmacenTareas({ reloj: () => ahora });
    for (let i = 1; i <= 7; i++) almacen.agregar(`t${i}`);
    ahora = 5_000;
    for (let i = 1; i <= 7; i++) almacen.terminar();
    expect(textos(almacen.hechas())).toEqual(["t2", "t3", "t4", "t5", "t6", "t7"]);
    ahora = 5_000 + 30 * 60_000 - 1;
    expect(almacen.hechas()).toHaveLength(6);
    ahora += 1;
    expect(almacen.hechas()).toEqual([]);
  });

  it("dos almacenes nuevos dan ids distintos y la gramática los acepta", () => {
    const a = new AlmacenTareas({ azar: () => 0 }).agregar("x")!;
    const b = new AlmacenTareas({ azar: () => 0.999999 }).agregar("x")!;
    expect(a.id).not.toBe(b.id);
    for (const { id } of [a, b]) {
      expect(parsearLinea(`task done ${id}`)).toMatchObject({ verbo: "task", args: { op: "done", id } });
    }
  });

  it("activar devuelve la activa al frente de la cola", () => {
    const almacen = new AlmacenTareas();
    almacen.agregar("una");
    almacen.agregar("dos");
    const tres = almacen.agregar("tres")!;
    expect(almacen.activar(tres.id)).toBe(true);
    expect(almacen.activa()?.texto).toBe("tres");
    expect(textos(almacen.enCola())).toEqual(["una", "dos"]);
  });

  it("terminar una en cola no cambia la activa; descartar no deja historial", () => {
    const almacen = new AlmacenTareas();
    const una = almacen.agregar("una")!;
    const dos = almacen.agregar("dos")!;
    almacen.agregar("tres");
    expect(almacen.terminar(dos.id)).toBe(true);
    expect(almacen.activa()?.texto).toBe("una");
    expect(almacen.descartar(una.id)).toBe(true);
    expect(almacen.activa()?.texto).toBe("tres");
    expect(textos(almacen.hechas())).toEqual(["dos"]);
  });

  it("rechaza texto vacío, ids desconocidos y tareas ya hechas", () => {
    const almacen = new AlmacenTareas();
    expect(almacen.agregar("   ")).toBeNull();
    expect(almacen.terminar()).toBe(false);
    const una = almacen.agregar("una")!;
    almacen.terminar();
    expect(almacen.terminar(una.id)).toBe(false);
    expect(almacen.activar(una.id)).toBe(false);
    expect(almacen.descartar(1)).toBe(false);
  });

  it("avisa task.updated y guarda por la persistencia inyectada", () => {
    let guardado: Tarea[] = [];
    const persistencia = { cargar: () => guardado, guardar: (t: Tarea[]) => void (guardado = t) };
    const almacen = new AlmacenTareas({ persistencia });
    const eventos: EventoTareas[] = [];
    const baja = almacen.suscribir((e) => eventos.push(e));
    almacen.agregar("una");
    baja();
    almacen.agregar("dos");
    expect(eventos).toHaveLength(1);
    expect(eventos[0]).toMatchObject({ tipo: "task.updated", activa: { texto: "una" } });
    expect(textos(new AlmacenTareas({ persistencia }).enCola())).toEqual(["dos"]);
  });
});
