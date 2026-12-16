import { describe, expect, it } from "vitest";

import { filasLlamables, type NeuronaLlamable } from "@/lib/llamadas/neuronas-llamables";

function base(sobrescribe: Partial<NeuronaLlamable> = {}): NeuronaLlamable {
  return {
    id: "n1",
    nombre: "Neurona",
    enLinea: true,
    esEsteAparato: false,
    medios: { enlaceLocal: false, bluetooth: false, internet: false },
    ...sobrescribe,
  };
}

describe("filasLlamables", () => {
  it("excluye este aparato", () => {
    const filas = filasLlamables([
      base({ id: "yo", nombre: "Este", esEsteAparato: true, medios: { enlaceLocal: true, bluetooth: true, internet: true } }),
      base({ id: "otra", nombre: "Otra", medios: { enlaceLocal: true, bluetooth: false, internet: false } }),
    ]);

    expect(filas.map((f) => f.id)).toEqual(["otra"]);
  });

  it("bluetooth como único medio da mejorMedio bluetooth y tipos audio y video", () => {
    const [fila] = filasLlamables([base({ medios: { enlaceLocal: false, bluetooth: true, internet: false } })]);

    expect(fila.puedeLlamar).toBe(true);
    expect(fila.mejorMedio).toBe("bluetooth");
    expect(fila.tipos).toEqual(["audio", "video"]);
  });

  it("sin medios no es llamable y da el motivo", () => {
    const [fila] = filasLlamables([base({ enLinea: true, medios: { enlaceLocal: false, bluetooth: false, internet: false } })]);

    expect(fila.puedeLlamar).toBe(false);
    expect(fila.mejorMedio).toBeNull();
    expect(fila.tipos).toEqual([]);
    expect(fila.motivo).toBe("Sin enlace con esa neurona");
  });

  it("desconectada no es llamable y usa ultimaVez cuando existe", () => {
    const filas = filasLlamables([
      base({ id: "a", nombre: "Ana", enLinea: false, ultimaVez: "hace 5 min", medios: { enlaceLocal: true, bluetooth: false, internet: false } }),
      base({ id: "b", nombre: "Beto", enLinea: false, medios: { enlaceLocal: true, bluetooth: false, internet: false } }),
    ]);

    expect(filas[0].puedeLlamar).toBe(false);
    expect(filas[0].motivo).toBe("Desconectada · visto hace 5 min");
    expect(filas[1].motivo).toBe("Desconectada");
  });

  it("ordena llamables primero y luego por nombre con orden estable", () => {
    const filas = filasLlamables([
      base({ id: "z", nombre: "Zoe", enLinea: false, medios: { enlaceLocal: true, bluetooth: false, internet: false } }),
      base({ id: "b", nombre: "Álvaro", enLinea: true, medios: { enlaceLocal: false, bluetooth: false, internet: true } }),
      base({ id: "a", nombre: "ana", enLinea: true, medios: { enlaceLocal: true, bluetooth: true, internet: true } }),
      base({ id: "c", nombre: "Beto", enLinea: true, medios: { enlaceLocal: false, bluetooth: true, internet: false } }),
    ]);

    expect(filas.map((f) => f.nombre)).toEqual(["Álvaro", "ana", "Beto", "Zoe"]);
    expect(filas[1].mejorMedio).toBe("enlace-local");
    expect(filas[2].tipos).toEqual(["audio", "video"]);
  });
});
