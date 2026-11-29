import { describe, it, expect, vi } from "vitest";

// La lógica pura no necesita WebGL: se apagan los cascarones 3D para poder
// importar el módulo en el entorno `node` de vitest.
vi.mock("@react-three/fiber", () => ({
  useFrame: () => undefined,
  useThree: (sel: (s: { camera: unknown }) => unknown) => sel({ camera: {} }),
}));
vi.mock("@/components/xr/shell/panel-cristal", () => ({
  PanelCristal: () => null,
  Texto3D: () => null,
}));
vi.mock("@/components/xr/shell/menu-mano", () => ({ MenuMano: () => null }));
vi.mock("../nodos-instanciados", () => ({ NodosInstanciados: () => null }));
vi.mock("../aristas-ramas", () => ({
  AristasRamas: () => null,
  construirSegmentos: () => ({ posiciones: new Float32Array(0), colores: new Float32Array(0), n: 0 }),
}));

import { anadirNodo, crearGrafo, type Nodo } from "@/lib/ramas4d/modelo";
import { alternarSeleccion, cuerposXR, detalleNodo } from "../xr-ramas";

function nodo(id: string, capas: string[], peso = 1, tipo: Nodo["tipo"] = "planeta"): Nodo {
  return {
    id,
    tipo,
    titulo: `Nodo ${id}`,
    formato: "texto",
    ref: `/multiverso/${id}`,
    alcance: "publico",
    dueno: "yo",
    capas,
    t_creado: 1000,
    t_actividad: 2000,
    peso,
    etiquetas: [],
  };
}

function universo() {
  const g = crearGrafo();
  anadirNodo(g, nodo("a", ["capa-uno"], 1));
  anadirNodo(g, nodo("b", ["capa-dos"], 0.9));
  anadirNodo(g, nodo("c", ["capa-uno"], 0.1));
  return g;
}

const POSICIONES = new Float32Array([0, 0, 0, 1, 0, 0, 2, 0, 0]);

describe("cuerposXR", () => {
  it("solo pinta las capas encendidas y conserva el orden del grafo", () => {
    const cuerpos = cuerposXR({ grafo: universo(), posiciones: POSICIONES, capasVisibles: ["capa-uno"], tope: 10 });
    expect(cuerpos.map((c) => c.id)).toEqual(["a", "c"]);
  });

  it("respeta el tope por peso y nunca pierde el nodo seleccionado", () => {
    const sinForzar = cuerposXR({ grafo: universo(), posiciones: POSICIONES, tope: 1 });
    expect(sinForzar.map((c) => c.id)).toEqual(["a"]);
    const forzado = cuerposXR({ grafo: universo(), posiciones: POSICIONES, tope: 1, seleccionado: "c" });
    expect(forzado.map((c) => c.id)).toEqual(["c"]);
  });

  it("sin posiciones no inventa cuerpos", () => {
    expect(cuerposXR({ grafo: universo(), posiciones: null })).toEqual([]);
  });

  it("un tope de cero no pinta nada", () => {
    expect(cuerposXR({ grafo: universo(), posiciones: POSICIONES, tope: 0 })).toEqual([]);
  });
});

describe("detalleNodo", () => {
  it("devuelve solo referencia y facetas, nunca contenido privado", () => {
    const detalle = detalleNodo(nodo("a", ["capa-uno"], 1, "memoria"));
    expect(detalle).not.toBeNull();
    expect(detalle?.titulo).toBe("Nodo a");
    expect(detalle?.linea).toBe("memoria · texto · publico");
    expect(detalle?.ref).toBe("/multiverso/a");
    expect(detalle).not.toHaveProperty("contenido");
    expect(detalle).not.toHaveProperty("cuerpo");
  });

  it("sin nodo no hay panel", () => {
    expect(detalleNodo(null)).toBeNull();
    expect(detalleNodo(undefined)).toBeNull();
  });
});

describe("alternarSeleccion", () => {
  it("selecciona, cambia y vuelve a soltar al repetir el mismo cuerpo", () => {
    expect(alternarSeleccion(null, "a")).toBe("a");
    expect(alternarSeleccion("a", "b")).toBe("b");
    expect(alternarSeleccion("b", "b")).toBeNull();
    expect(alternarSeleccion("a", null)).toBeNull();
  });
});
