import { describe, it, expect } from "vitest";
import { elegirBonsai, type Neurona } from "@/lib/astraura/reparto-bonsai";

describe("elegirBonsai", () => {
  it("con 10 GB libres o más elige el 27B en local", () => {
    const neurona: Neurona = { tipo: "servidor", ramLibreGB: 12 };
    const eleccion = elegirBonsai(neurona);
    expect(eleccion.modelo).toBe("Ternary Bonsai 2.5 27B");
    expect(eleccion.cuantizacion).toBe("Q2_0");
    expect(eleccion.tamanoGB).toBe(7.67);
    expect(eleccion.local).toBe(true);
    expect(eleccion.sugerencia27B).toBe(true);
  });

  it("un servidor con 3 GB libres o más elige el 9B", () => {
    const eleccion = elegirBonsai({ tipo: "servidor", ramLibreGB: 3 });
    expect(eleccion.modelo).toBe("Ternary Bonsai 2 9B");
    expect(eleccion.cuantizacion).toBe("Q2_0");
    expect(eleccion.tamanoGB).toBe(2.56);
    expect(eleccion.local).toBe(true);
    expect(eleccion.sugerencia27B).toBe(false);
  });

  it("una computadora con 1,5 GB libres o más elige el 4B", () => {
    const eleccion = elegirBonsai({ tipo: "computadora", ramLibreGB: 1.5 });
    expect(eleccion.modelo).toBe("Ternary Bonsai 2 4B");
    expect(eleccion.cuantizacion).toBe("Q2_0");
    expect(eleccion.tamanoGB).toBe(1.21);
    expect(eleccion.local).toBe(true);
    expect(eleccion.sugerencia27B).toBe(false);
  });

  it("un teléfono o una tableta se queda con el 2B", () => {
    const telefono = elegirBonsai({ tipo: "telefono", ramLibreGB: 8 });
    expect(telefono.modelo).toBe("Ternary Bonsai 2 2B");
    expect(telefono.cuantizacion).toBe("Q2_0");
    expect(telefono.tamanoGB).toBe(0.55);
    expect(telefono.local).toBe(true);
    const tableta = elegirBonsai({ tipo: "tableta", ramLibreGB: 4 });
    expect(tableta.modelo).toBe("Ternary Bonsai 2 2B");
    expect(tableta.tamanoGB).toBe(0.55);
  });

  it("un servidor o una computadora con poca RAM caen al 2B", () => {
    const servidor = elegirBonsai({ tipo: "servidor", ramLibreGB: 2 });
    expect(servidor.modelo).toBe("Ternary Bonsai 2 2B");
    expect(servidor.tamanoGB).toBe(0.55);
    const computadora = elegirBonsai({ tipo: "computadora", ramLibreGB: 1 });
    expect(computadora.modelo).toBe("Ternary Bonsai 2 2B");
    expect(computadora.tamanoGB).toBe(0.55);
  });

  it("en la web se usa el 1.7B en ONNX", () => {
    const eleccion = elegirBonsai({ tipo: "web", ramLibreGB: 0.8 });
    expect(eleccion.modelo).toBe("Ternary Bonsai 1.7B");
    expect(eleccion.cuantizacion).toBe("ONNX");
    expect(eleccion.tamanoGB).toBe(0.5);
    expect(eleccion.sugerencia27B).toBe(false);
  });

  it("los límites exactos 10, 3 y 1,5 cambian de modelo", () => {
    expect(elegirBonsai({ tipo: "servidor", ramLibreGB: 10 }).modelo).toBe("Ternary Bonsai 2.5 27B");
    expect(elegirBonsai({ tipo: "servidor", ramLibreGB: 9.99 }).modelo).toBe("Ternary Bonsai 2 9B");
    expect(elegirBonsai({ tipo: "servidor", ramLibreGB: 3 }).modelo).toBe("Ternary Bonsai 2 9B");
    expect(elegirBonsai({ tipo: "servidor", ramLibreGB: 2.99 }).modelo).toBe("Ternary Bonsai 2 2B");
    expect(elegirBonsai({ tipo: "computadora", ramLibreGB: 1.5 }).modelo).toBe("Ternary Bonsai 2 4B");
    expect(elegirBonsai({ tipo: "computadora", ramLibreGB: 1.49 }).modelo).toBe("Ternary Bonsai 2 2B");
  });

  it("con 10 GB libres la web también toma el 27B: las reglas van en orden", () => {
    const eleccion = elegirBonsai({ tipo: "web", ramLibreGB: 10 });
    expect(eleccion.modelo).toBe("Ternary Bonsai 2.5 27B");
    expect(eleccion.sugerencia27B).toBe(true);
  });

  it("si el modelo no cabe se usa a distancia desde el servidor de la malla", () => {
    const eleccion = elegirBonsai({ tipo: "telefono", ramLibreGB: 0.3 });
    expect(eleccion.local).toBe(false);
    expect(eleccion.motivo).toContain("se usa a distancia desde el servidor de la malla");
    expect(elegirBonsai({ tipo: "servidor", ramLibreGB: 3 }).motivo).toContain("Corre en local");
  });

  it("con RAM inválida lanza un error en español", () => {
    expect(() => elegirBonsai({ tipo: "servidor", ramLibreGB: -1 })).toThrow(Error);
    expect(() => elegirBonsai({ tipo: "servidor", ramLibreGB: -1 })).toThrow(/RAM/);
    expect(() => elegirBonsai({ tipo: "servidor", ramLibreGB: Number.NaN })).toThrow(/RAM/);
  });
});
