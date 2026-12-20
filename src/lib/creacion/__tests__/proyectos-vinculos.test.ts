
import { describe, it, expect } from "vitest";
import { Proyecto } from "../proyectos";
import { conectarProyectoARecurso } from "../proyectos";

describe("proyectos-vinculos", () => {
  it("conecta un cerebro a un proyecto", () => {
    const proyecto: Proyecto = {
      id: "p1",
      duenoId: "u1",
      nombre: "Proyecto test",
      visibilidad: "privado",
      esCompartido: false,
      tipo: "test",
      fechaCreacion: "123456789",
    };

    const actualizado = conectarProyectoARecurso(proyecto, "brain", "b1");
    expect(actualizado.conexion?.brainIds).toContain("b1");
  });
});
