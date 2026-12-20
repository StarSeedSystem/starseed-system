
import { describe, it, expect } from "vitest";
import { normalizarConexion, conectarRecurso } from "../proyectos-conexiones";

describe("proyectos-conexiones", () => {
  it("normaliza una conexión básica correctamente", () => {
    const raw = {
      proyectoId: "p1",
      brainIds: ["b1"],
    };
    const result = normalizarConexion(raw);
    expect(result.proyectoId).toBe("p1");
    expect(result.brainIds).toEqual(["b1"]);
    expect(result.nodoIds).toEqual([]);
  });

  it("conecta un recurso al proyecto", () => {
    const conexion = normalizarConexion({ proyectoId: "p1" });
    const conectada = conectarRecurso(conexion, "brain", "b1");
    expect(conectada.brainIds).toContain("b1");
  });
});
