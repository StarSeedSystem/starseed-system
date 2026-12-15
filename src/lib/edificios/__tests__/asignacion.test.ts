import { describe, it, expect } from "vitest";
import {
  asignar,
  CAPAS,
  resumirAsignacion,
  pisosSinAsignar,
} from "../asignacion";
import { Piso } from "../tipos";

describe("CAPAS", () => {
  it("debe tener 6 capas definidas", () => {
    expect(CAPAS).toHaveLength(6);
  });

  it("debe incluir las 6 capas por defecto", () => {
    const ids = CAPAS.map((c) => c.id);
    expect(ids).toContain("organos");
    expect(ids).toContain("neuronas");
    expect(ids).toContain("nodos");
    expect(ids).toContain("agentes");
    expect(ids).toContain("procesos");
    expect(ids).toContain("senales");
  });
});

describe("asignar", () => {
  const pisoMock: Piso = {
    id: "p1",
    edificioId: "e1",
    nombre: "Piso 1",
    funcion: "libre",
    descripcion: "",
    carpetas: [],
    archivos: [],
    piezas: [],
    permisos: { ver: "privado", editar: "privado", ejecutar: "privado" },
    asignacion: { nodosIds: [], neuronasIds: [], capaTransmision: "nodos" },
    vista: "2d",
    creadoEn: 0,
    actualizadoEn: 0,
  };

  it("debería fallar si se asigna un nodo que no existe", () => {
    const disponibles = { nodosIds: ["n1"], neuronasIds: [] };
    const resultado = asignar(pisoMock, { nodosIds: ["n2"] }, disponibles);
    expect(resultado.ok).toBe(false);
    if (resultado.ok === false) {
      expect(resultado.motivo).toBe("El nodo n2 no existe.");
    }
  });

  it("debería asignar nodos válidos y limpiar duplicados", () => {
    const disponibles = { nodosIds: ["n1", "n2"], neuronasIds: [] };
    const resultado = asignar(pisoMock, { nodosIds: ["n1", "n2", "n1"] }, disponibles);
    expect(resultado.ok).toBe(true);
    if (resultado.ok === true) {
      expect(resultado.parche.nodosIds).toEqual(["n1", "n2"]);
    }
  });

  it("debería fallar si se asigna una neurona que no existe", () => {
    const disponibles = { nodosIds: [], neuronasIds: ["neu1"] };
    const resultado = asignar(pisoMock, { neuronasIds: ["neu2"] }, disponibles);
    expect(resultado.ok).toBe(false);
    if (resultado.ok === false) {
      expect(resultado.motivo).toBe("La neurona neu2 no existe.");
    }
  });

  it("debería fallar si se asigna una capa desconocida", () => {
    const disponibles = { nodosIds: [], neuronasIds: [] };
    const resultado = asignar(pisoMock, { capaTransmision: "desconocida" as never }, disponibles);
    expect(resultado.ok).toBe(false);
    if (resultado.ok === false) {
      expect(resultado.motivo).toBe("Capa desconocida.");
    }
  });

  it("debería aceptar capaTransmision null para removerla", () => {
    const disponibles = { nodosIds: [], neuronasIds: [] };
    const resultado = asignar(pisoMock, { capaTransmision: null }, disponibles);
    expect(resultado.ok).toBe(true);
    if (resultado.ok) {
      expect(resultado.parche.capaTransmision).toBeUndefined();
    }
  });
});

describe("resumirAsignacion", () => {
  it("retorna 'Sin asignar' cuando no hay nada asignado", () => {
    const pisoMock: Piso = {
      id: "p1",
      edificioId: "e1",
      nombre: "Piso 1",
      funcion: "libre",
      descripcion: "",
      carpetas: [],
      archivos: [],
      piezas: [],
      permisos: { ver: "privado", editar: "privado", ejecutar: "privado" },
      asignacion: { nodosIds: [], neuronasIds: [], capaTransmision: undefined as never },
      vista: "2d",
      creadoEn: 0,
      actualizadoEn: 0,
    };
    expect(resumirAsignacion(pisoMock)).toBe("Sin asignar");
  });

  it("retorna resumen con un nodo y capa nodos", () => {
    const pisoMock: Piso = {
      id: "p1",
      edificioId: "e1",
      nombre: "Piso 1",
      funcion: "libre",
      descripcion: "",
      carpetas: [],
      archivos: [],
      piezas: [],
      permisos: { ver: "privado", editar: "privado", ejecutar: "privado" },
      asignacion: { nodosIds: ["n1"], neuronasIds: [], capaTransmision: "nodos" },
      vista: "2d",
      creadoEn: 0,
      actualizadoEn: 0,
    };
    expect(resumirAsignacion(pisoMock)).toBe("1 nodo · capa nodos");
  });

  it("retorna resumen con varios nodos y neuronas", () => {
    const pisoMock: Piso = {
      id: "p1",
      edificioId: "e1",
      nombre: "Piso 1",
      funcion: "libre",
      descripcion: "",
      carpetas: [],
      archivos: [],
      piezas: [],
      permisos: { ver: "privado", editar: "privado", ejecutar: "privado" },
      asignacion: { nodosIds: ["n1", "n2"], neuronasIds: ["neu1"], capaTransmision: "agentes" },
      vista: "2d",
      creadoEn: 0,
      actualizadoEn: 0,
    };
    expect(resumirAsignacion(pisoMock)).toBe("2 nodos, 1 neurona · capa agentes");
  });
});

describe("pisosSinAsignar", () => {
  it("retorna ids de pisos sin nada asignado", () => {
    const pisos: Piso[] = [
      {
        id: "p1",
        edificioId: "e1",
        nombre: "Piso 1",
        funcion: "libre",
        descripcion: "",
        carpetas: [],
        archivos: [],
        piezas: [],
        permisos: { ver: "privado", editar: "privado", ejecutar: "privado" },
        asignacion: { nodosIds: [], neuronasIds: [], capaTransmision: undefined as never },
        vista: "2d",
        creadoEn: 0,
        actualizadoEn: 0,
      },
      {
        id: "p2",
        edificioId: "e1",
        nombre: "Piso 2",
        funcion: "libre",
        descripcion: "",
        carpetas: [],
        archivos: [],
        piezas: [],
        permisos: { ver: "privado", editar: "privado", ejecutar: "privado" },
        asignacion: { nodosIds: ["n1"], neuronasIds: [], capaTransmision: "nodos" },
        vista: "2d",
        creadoEn: 0,
        actualizadoEn: 0,
      },
    ];
    expect(pisosSinAsignar({ pisos })).toEqual(["p1"]);
  });
});
