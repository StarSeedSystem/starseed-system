import { describe, it, expect } from "vitest";
import { asignar, resumirAsignacion, pisosSinAsignar, CAPAS } from "../asignacion";
import { Piso, Edificio } from "../tipos";

describe("CAPAS - configuración de capas de transmisión", () => {
  it("debe tener 6 capas definidas", () => {
    expect(CAPAS).toHaveLength(6);
  });

  it("debe tener las capas correctas", () => {
    expect(CAPAS.map((c) => c.id)).toEqual(["organos", "neuronas", "nodos", "agentes", "procesos", "senales"]);
  });
});

describe("asignar", () => {
  it("debe rechazar nodos inexistentes", () => {
    const piso: Piso = {} as Piso;
    const disponibles = { nodosIds: [], neuronasIds: [] };
    const result = asignar(piso, { nodosIds: ["nodo1"] }, disponibles);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.motivo).toBe("El nodo nodo1 no existe.");
  });

  it("debe rechazar neuronas inexistentes", () => {
    const piso: Piso = {} as Piso;
    const disponibles = { nodosIds: [], neuronasIds: ["neurona1"] };
    const result = asignar(piso, { neuronasIds: ["neurona2"] }, disponibles);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.motivo).toBe("La neurona neurona2 no existe.");
  });

  it("debe rechazar capa transmisión desconocida", () => {
    const piso: Piso = {} as Piso;
    const disponibles = { nodosIds: [], neuronasIds: [] };
    const result = asignar(piso, { capaTransmision: "invalida" as any }, disponibles);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.motivo).toBe("Capa de transmisión desconocida.");
  });

  it("debe rechazar listas con mas de 50 ids", () => {
    const piso: Piso = {} as Piso;
    const muchosNodos = Array.from({ length: 51 }, (_, i) => `nodo${i}`);
    const disponibles = { nodosIds: muchosNodos, neuronasIds: [] };
    const result = asignar(piso, { nodosIds: muchosNodos }, disponibles);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.motivo).toBe("Máximo 50 IDs permitidos por lista.");
  });

  it("debe limpiar espacios y duplicados y devolver parche valido sin mutar piso original", () => {
    const pisoOriginal: Piso = {
      id: "p1",
      edificioId: "e1",
      nombre: "Piso 1",
      funcion: "libre",
      descripcion: "",
      carpetas: [],
      archivos: [],
      piezas: [],
      permisos: { ver: "publico", editar: "privado", ejecutar: "privado" },
      asignacion: { nodosIds: [], neuronasIds: [], capaTransmision: "nodos" },
      vista: "2d",
      creadoEn: 0,
      actualizadoEn: 0,
    };
    const disponibles = { nodosIds: [" nodoA ", "nodoB"], neuronasIds: ["neurona1"] };
    const result = asignar(
      pisoOriginal,
      { nodosIds: [" nodoA ", " nodoA ", "nodoB"], neuronasIds: ["neurona1"], capaTransmision: "organos" },
      disponibles
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.parche).toEqual({
        nodosIds: ["nodoA", "nodoB"],
        neuronasIds: ["neurona1"],
        capaTransmision: "organos",
      });
    }
    expect(pisoOriginal.asignacion.nodosIds).toEqual([]);
  });
});

describe("resumirAsignacion", () => {
  it("debe retornar 'Sin asignar' si no tiene nada", () => {
    const piso: Piso = {
      asignacion: { nodosIds: [], neuronasIds: [], capaTransmision: null as any },
    } as Piso;
    expect(resumirAsignacion(piso)).toBe("Sin asignar");
  });

  it("debe resumir singular y plural correctamente", () => {
    const piso1: Piso = {
      asignacion: { nodosIds: ["n1"], neuronasIds: [], capaTransmision: "nodos" },
    } as Piso;
    expect(resumirAsignacion(piso1)).toBe("1 nodo · capa nodos");

    const piso2: Piso = {
      asignacion: { nodosIds: ["n1", "n2"], neuronasIds: ["nr1"], capaTransmision: "neuronas" },
    } as Piso;
    expect(resumirAsignacion(piso2)).toBe("2 nodos, 1 neurona · capa neuronas");
  });
});

describe("pisosSinAsignar", () => {
  it("debe retornar ids de pisos sin nodos, neuronas ni capa", () => {
    const edificio: Edificio = {
      pisos: [
        { id: "p1", asignacion: { nodosIds: [], neuronasIds: [], capaTransmision: null as any } },
        { id: "p2", asignacion: { nodosIds: ["n1"], neuronasIds: [], capaTransmision: "nodos" } },
        { id: "p3", asignacion: { nodosIds: [], neuronasIds: [], capaTransmision: null as any } },
      ],
    } as Edificio;
    expect(pisosSinAsignar(edificio)).toEqual(["p1", "p3"]);
  });
});