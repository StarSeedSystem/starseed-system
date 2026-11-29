import { describe, it, expect, vi } from "vitest";

vi.mock("@react-three/fiber", () => ({ Canvas: () => null, useFrame: () => undefined, useThree: () => ({}) }));
vi.mock("@react-three/xr", () => ({ XR: () => null, XROrigin: () => null, useXRInputSourceState: () => null }));
vi.mock("@react-three/drei", () => ({ OrbitControls: () => null }));
vi.mock("@/components/xr/shell/almacen-xr", () => ({ obtenerAlmacenXR: async () => ({}) }));
vi.mock("@/components/xr/shell/panel-cristal", () => ({
  PanelCristal: () => null,
  Texto3D: () => null,
  NivelCalidadContext: { Provider: ({ children }: { children?: unknown }) => children },
}));
vi.mock("@/components/xr/shell/menu-mano", () => ({ MenuMano: () => null }));
vi.mock("@/components/xr/shell/comodidad", () => ({ Comodidad: () => null }));
vi.mock("@/components/xr/shell/use-prefs-xr", () => ({ usePrefsXR: () => ({ confort: { movimientoReducido: false } }) }));
vi.mock("../nodos-instanciados", () => ({ NodosInstanciados: () => null }));
vi.mock("../aristas-ramas", () => ({
  AristasRamas: () => null,
  construirSegmentos: () => ({ posiciones: new Float32Array(), colores: new Float32Array(), n: 0 }),
}));
vi.mock("../senales-particulas", () => ({ SenalesParticulas: () => null }));

import { anadirNodo, crearGrafo, type Nodo } from "@/lib/ramas4d/modelo";
import { cuerposXR, detalleDeNodo, instruccionSeleccion, tierDeNivel } from "../xr-ramas";

function nodo(id: string, extra: Partial<Nodo> = {}): Nodo {
  return {
    id,
    tipo: "cerebro",
    titulo: id,
    formato: "video",
    ref: `/x/${id}`,
    alcance: "grupo",
    dueno: "yo",
    capas: [],
    t_creado: 1,
    t_actividad: 1,
    peso: 1,
    etiquetas: [],
    ...extra,
  };
}

describe("xr-ramas · cuerpos visibles", () => {
  it("filtra por capas, respeta el tope y nunca pierde el seleccionado", () => {
    const g = crearGrafo();
    anadirNodo(g, nodo("a", { capas: ["educ"], peso: 0.1 }));
    anadirNodo(g, nodo("b", { capas: ["social"], peso: 0.9 }));
    const pos = new Float32Array([1, 0, 0, 2, 0, 0]);
    expect(cuerposXR(g, pos, [], 10, null).map((c) => c.id)).toEqual(["a", "b"]);
    expect(cuerposXR(g, pos, ["educ"], 10, null).map((c) => c.id)).toEqual(["a"]);
    expect(cuerposXR(g, pos, [], 1, "a").map((c) => c.id)).toEqual(["a"]);
    expect(cuerposXR(g, null, [], 10, null)).toEqual([]);
  });
});

describe("xr-ramas · privacidad del panel", () => {
  it("devuelve solo referencia y facetas, nunca contenido", () => {
    expect(detalleDeNodo(null)).toBeNull();
    const d = detalleDeNodo(nodo("a", { ref: "/cerebro/a", tipo: "memoria", formato: "texto", alcance: "privado" }));
    expect(d).toEqual({ titulo: "a", tipo: "memoria", formato: "texto", alcance: "privado", ref: "/cerebro/a" });
    expect(Object.keys(d ?? {})).not.toContain("contenido");
  });
});

describe("xr-ramas · instrucciones honestas", () => {
  it("nombra solo lo que el aparato permite de verdad", () => {
    expect(instruccionSeleccion(["manos", "mandos"])).toContain("manos o los mandos");
    expect(instruccionSeleccion(["manos"])).toContain("con las manos");
    expect(instruccionSeleccion(["mandos"])).toContain("con el mando");
    expect(instruccionSeleccion(["tactil"])).toContain("Selecciona un cuerpo");
  });
});

describe("xr-ramas · topes por nivel", () => {
  it("traduce la calidad del cristal al tier de la escena", () => {
    expect(tierDeNivel("maxima")).toBe("high");
    expect(tierDeNivel("alta")).toBe("high");
    expect(tierDeNivel("media")).toBe("mid");
    expect(tierDeNivel("baja")).toBe("low");
    expect(tierDeNivel("minima")).toBe("low");
  });
});
