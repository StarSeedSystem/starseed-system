import { describe, it, expect } from "vitest";
import {
  asignarLayer,
  crearItem,
  desagendar,
  validarOrigen,
  type Origen,
  type AgendarItem,
} from "../agendar";

describe("asignarLayer", () => {
  it("mapea 'proyectos' a 'politica'", () => expect(asignarLayer("proyectos")).toBe("politica"));
  it("mapea 'eventos' a 'cultura'", () => expect(asignarLayer("eventos")).toBe("cultura"));
  it("mapea 'asambleas' a 'politica'", () => expect(asignarLayer("asambleas")).toBe("politica"));
  it("mapea 'votaciones' a 'politica'", () => expect(asignarLayer("votaciones")).toBe("politica"));
  it("mapea 'recordatorios' a 'recordatorios'", () => expect(asignarLayer("recordatorios")).toBe("recordatorios"));
  it("mapea 'widgets' a 'externa'", () => expect(asignarLayer("widgets")).toBe("externa"));
  it("mapea 'astraura' a 'externa'", () => expect(asignarLayer("astraura")).toBe("externa"));
  it("devuelve 'personal' para origen desconocido", () => expect(asignarLayer("desconocido" as Origen)).toBe("personal"));
});

describe("crearItem", () => {
  const itemBase: AgendarItem = { title: "Test Event", date: "2024-01-15" };

  it("crea item con origen 'proyectos' y capa politica", () => {
    const r = crearItem(itemBase, "proyectos");
    expect(r.item.layer).toBe("politica");
    expect(r.assignedLayer).toBe("politica");
  });
  it("crea item con origen 'eventos' y capa cultura", () => {
    const r = crearItem(itemBase, "eventos");
    expect(r.item.layer).toBe("cultura");
    expect(r.assignedLayer).toBe("cultura");
  });
  it("crea item con origen 'recordatorios' y capa recordatorios", () => {
    const r = crearItem(itemBase, "recordatorios");
    expect(r.item.layer).toBe("recordatorios");
  });
  it("crea item con origen 'widgets' y capa externa", () => {
    const r = crearItem(itemBase, "widgets");
    expect(r.item.layer).toBe("externa");
  });
  it("crea item con origen 'astraura' y capa externa", () => {
    const r = crearItem(itemBase, "astraura");
    expect(r.item.layer).toBe("externa");
  });
  it("usa capa personal por defecto para origen no mapeado", () => {
    const r = crearItem(itemBase, "otro" as Origen);
    expect(r.item.layer).toBe("personal");
  });
  it("respeta capa explícita sobre la del origen", () => {
    const r = crearItem({ ...itemBase, layer: "educacion" } as AgendarItem, "eventos");
    expect(r.item.layer).toBe("educacion");
    expect(r.assignedLayer).toBe("cultura");
  });
});

describe("validarOrigen", () => {
  it("valida origen valido 'proyectos'", () => expect(validarOrigen("proyectos")).toBe("proyectos"));
  it("valida origen valido 'eventos'", () => expect(validarOrigen("eventos")).toBe("eventos"));
  it("valida origen valido 'asambleas'", () => expect(validarOrigen("asambleas")).toBe("asambleas"));
  it("valida origen valido 'votaciones'", () => expect(validarOrigen("votaciones")).toBe("votaciones"));
  it("valida origen valido 'recordatorios'", () => expect(validarOrigen("recordatorios")).toBe("recordatorios"));
  it("valida origen valido 'widgets'", () => expect(validarOrigen("widgets")).toBe("widgets"));
  it("valida origen valido 'astraura'", () => expect(validarOrigen("astraura")).toBe("astraura"));
  it("default a 'proyectos' para origen invalido", () => expect(validarOrigen("invalido")).toBe("proyectos"));
  it("normaliza mayusculas a minusculas", () => {
    expect(validarOrigen("PROYECTOS")).toBe("proyectos");
    expect(validarOrigen("Eventos")).toBe("eventos");
  });
});

describe("desagendar", () => {
  it("procesa ID de item para remover", () => {
    const r = desagendar(`cal-${Date.now()}-test`);
    expect(r.id).toMatch(/^cal-/);
    expect(r.accion).toBe("remover");
  });
  it("procesa ID vacio", () => {
    const r = desagendar("");
    expect(r.id).toBe("");
    expect(r.accion).toBe("remover");
  });
});