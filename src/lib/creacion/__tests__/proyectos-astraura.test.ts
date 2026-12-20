import { describe, expect, it } from "vitest";
import { definiciones, ordenDesdeLlamada } from "../proyectos-astraura";

describe("definiciones de Astraura del Centro de Creación", () => {
  it("ofrece las herramientas necesarias para proyectos", () => {
    const defs = definiciones();
    const nombres = defs.map((d) => d.nombre);
    expect(nombres).toContain("creacion_crear");
    expect(nombres).toContain("creacion_invitar");
  });
});

describe("ordenDesdeLlamada", () => {
  it("traduce una llamada de crear proyecto", () => {
    const input = { nombre: "Test", descripcion: "Desc", tipo: "otro", visibilidad: "privada", ownerRef: { kind: "user", id: "u1" } } as any;
    const r = ordenDesdeLlamada("creacion_crear", { input });
    expect(r).toEqual({ ok: true, orden: { tipo: "crear", input } });
  });

  it("rechaza función desconocida", () => {
    const r = ordenDesdeLlamada("creacion_borrar", {});
    expect(r.ok).toBe(false);
  });
});