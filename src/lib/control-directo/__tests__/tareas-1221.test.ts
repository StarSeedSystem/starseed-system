/**
 * Pruebas del almacén de tareas (FF-WS-16, FF-WS-34).
 */

import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  agregarTarea,
  activarTarea,
  descartarTarea,
  terminarTarea,
  tareaActiva,
  tareasCola,
  tareasHechas,
  suscribir,
  __reiniciar,
} from "../tareas";

beforeEach(() => {
  __reiniciar();
  vi.useFakeTimers();
});

describe("Almacén de tareas", () => {
  it("agregarTarea: la primera se pone activa", () => {
    const t = agregarTarea("Primera tarea");
    expect(t.estado).toBe("activa");
    expect(tareaActiva()?.id).toBe(t.id);
    expect(tareasCola()).toHaveLength(0);
  });

  it("agregarTarea: las siguientes van a cola", () => {
    agregarTarea("Primera");
    const t2 = agregarTarea("Segunda");
    const t3 = agregarTarea("Tercera");

    expect(tareaActiva()?.texto).toBe("Primera");
    expect(tareasCola().map((t) => t.texto)).toEqual(["Segunda", "Tercera"]);
    expect(t2.estado).toBe("cola");
    expect(t3.estado).toBe("cola");
  });

  it("activarTarea: mueve una de cola a activa y la activa pasa a cola", () => {
    agregarTarea("Primera");
    const t2 = agregarTarea("Segunda");
    const t3 = agregarTarea("Tercera");

    const activada = activarTarea(t2.id);
    expect(activada).not.toBeNull();
    expect(activada?.estado).toBe("activa");
    expect(tareaActiva()?.id).toBe(t2.id);
    // La primera (id 1) pasa a cola (creada antes), luego t3 (id 3)
    expect(tareasCola().map((t) => t.id)).toEqual([1, t3.id]);
  });

  it("activarTarea: id inexistente o no en cola devuelve null", () => {
    agregarTarea("Primera");
    const t2 = agregarTarea("Segunda");

    expect(activarTarea(999)).toBeNull();
    expect(activarTarea(t2.id)).not.toBeNull(); // t2 está en cola
    // después de activar t2, ya no está en cola
    expect(activarTarea(t2.id)).toBeNull();
  });

  it("descartarTarea: quita una de cola", () => {
    agregarTarea("Primera");
    const t2 = agregarTarea("Segunda");
    const t3 = agregarTarea("Tercera");

    const ok = descartarTarea(t2.id);
    expect(ok).toBe(true);
    expect(tareasCola().map((t) => t.texto)).toEqual(["Tercera"]);
  });

  it("descartarTarea: si descarta la activa, la siguiente de cola pasa a activa", () => {
    agregarTarea("Primera");
    const t2 = agregarTarea("Segunda");
    const t3 = agregarTarea("Tercera");

    const ok = descartarTarea(tareaActiva()!.id);
    expect(ok).toBe(true);
    expect(tareaActiva()?.id).toBe(t2.id);
    expect(tareasCola().map((t) => t.id)).toEqual([t3.id]);
  });

  it("descartarTarea: id inexistente devuelve false", () => {
    agregarTarea("Primera");
    expect(descartarTarea(999)).toBe(false);
  });

  it("terminarTarea: pasa la activa a hechas y activa la siguiente", () => {
    agregarTarea("Primera");
    const t2 = agregarTarea("Segunda");
    const t3 = agregarTarea("Tercera");

    const terminada = terminarTarea(tareaActiva()!.id);
    expect(terminada).not.toBeNull();
    expect(terminada?.estado).toBe("hecha");
    expect(tareaActiva()?.id).toBe(t2.id);
    expect(tareasHechas().map((t) => t.texto)).toEqual(["Primera"]);
    expect(tareasCola().map((t) => t.id)).toEqual([t3.id]);
  });

  it("terminarTarea: solo acepta la tarea activa", () => {
    agregarTarea("Primera");
    const t2 = agregarTarea("Segunda");

    expect(terminarTarea(t2.id)).toBeNull(); // t2 está en cola, no activa
    expect(terminarTarea(tareaActiva()!.id)).not.toBeNull();
  });

  it("suscribir: notifica cambios", () => {
    const fn = vi.fn();
    const desuscribir = suscribir(fn);

    agregarTarea("Una");
    expect(fn).toHaveBeenCalledTimes(1);

    agregarTarea("Dos");
    expect(fn).toHaveBeenCalledTimes(2);

    desuscribir();
    agregarTarea("Tres");
    expect(fn).toHaveBeenCalledTimes(2); // no se llama tras desuscribir
  });

  it("tareasHechas: orden más reciente primero", () => {
    agregarTarea("A");
    agregarTarea("B");
    agregarTarea("C");

    terminarTarea(tareaActiva()!.id); // termina A
    vi.advanceTimersByTime(100);
    terminarTarea(tareaActiva()!.id); // termina B
    vi.advanceTimersByTime(100);
    terminarTarea(tareaActiva()!.id); // termina C

    expect(tareasHechas().map((t) => t.texto)).toEqual(["C", "B", "A"]);
  });
});