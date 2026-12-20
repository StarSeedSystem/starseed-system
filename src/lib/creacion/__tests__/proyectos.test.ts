import { describe, it, expect } from "vitest";
import { tienePermiso, type Proyecto, type Participante } from "../proyectos";

describe("tienePermiso", () => {
  const proyecto: Proyecto = {
    id: "p1",
    duenoId: "u1",
    nombre: "Test",
    visibilidad: "privado",
    esCompartido: false,
    tipo: "general",
    fechaCreacion: "2026-12-20",
  };

  it("el dueño tiene todos los permisos", () => {
    expect(tienePermiso(proyecto, "u1", [], "administrar")).toBe(true);
  });

  it("un usuario sin acceso no puede ver un proyecto privado", () => {
    expect(tienePermiso(proyecto, "u2", [], "ver")).toBe(false);
  });

  it("un usuario puede ver un proyecto público", () => {
    const proyectoPublico = { ...proyecto, visibilidad: "público" as const };
    expect(tienePermiso(proyectoPublico, "u2", [], "ver")).toBe(true);
  });

  it("un participante con rol de edición puede editar", () => {
    const participantes: Participante[] = [{ userId: "u2", rol: "editar" }];
    expect(tienePermiso(proyecto, "u2", participantes, "editar")).toBe(true);
  });

  it("un participante con rol de edición no puede administrar", () => {
    const participantes: Participante[] = [{ userId: "u2", rol: "editar" }];
    expect(tienePermiso(proyecto, "u2", participantes, "administrar")).toBe(false);
  });
});
