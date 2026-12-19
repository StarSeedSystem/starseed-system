/**
 * Pruebas unitarias puras para el modelo de Proyectos (§4.5)
 */

import { describe, it, expect } from "vitest";
import {
  crearProyecto,
  tienePermisoProyecto,
  sincronizarProyectoOpenProject,
} from "../proyectos";
import type { ProyectoOpenProject, PaqueteOpenProject } from "../../proyectos/openproject";

describe("Modelo de Proyectos", () => {
  it("crea un proyecto privado con permisos de administrador para el dueño", () => {
    const proyecto = crearProyecto({
      id: "p-1",
      titulo: "Proyecto Piloto",
      dueno: { id: "u-1", tipo: "perfil", nombre: "Ana" },
      inicio: "2026-01-01",
      fin: "2026-12-31",
    });

    expect(proyecto.id).toBe("p-1");
    expect(proyecto.visibilidad).toBe("privado");
    expect(tienePermisoProyecto(proyecto, "u-1", "administrar")).toBe(true);
    expect(tienePermisoProyecto(proyecto, "u-2", "ver")).toBe(false);
  });

  it("permite ver un proyecto público a cualquier usuario", () => {
    const proyecto = crearProyecto({
      id: "p-2",
      titulo: "Proyecto Abierto",
      visibilidad: "publico",
      dueno: { id: "u-1", tipo: "perfil", nombre: "Ana" },
      inicio: "2026-01-01",
      fin: "2026-12-31",
    });

    expect(tienePermisoProyecto(proyecto, "u-99", "ver")).toBe(true);
    expect(tienePermisoProyecto(proyecto, "u-99", "editar")).toBe(false);
  });

  it("sincroniza datos y paquetes de OpenProject correctamente", () => {
    const proyecto = crearProyecto({
      id: "p-3",
      titulo: "Base",
      dueno: { id: "u-1", tipo: "perfil", nombre: "Ana" },
      inicio: "2026-01-01",
      fin: "2026-06-30",
    });

    const opProject: ProyectoOpenProject = {
      id: "10",
      identificador: "op-test",
      nombre: "Proyecto OpenProject Sincronizado",
      activo: true,
      publico: true,
      descripcion: "Descripción desde OP",
      padre: null,
    };

    const paquetes: PaqueteOpenProject[] = [
      {
        id: "100",
        asunto: "Hito importante",
        tipo: "Milestone",
        estado: "Closed",
        prioridad: "High",
        asignado: "Ana",
        proyectoId: "10",
        proyecto: "OP",
        inicio: "2026-02-01",
        fin: "2026-02-15",
        porcentaje: 100,
        actualizado: "2026-02-15",
      },
    ];

    const sincronizado = sincronizarProyectoOpenProject(proyecto, opProject, paquetes);

    expect(sincronizado.titulo).toBe("Proyecto OpenProject Sincronizado");
    expect(sincronizado.visibilidad).toBe("publico");
    expect(sincronizado.openProjectId).toBe("10");
    expect(sincronizado.fechas.hitos).toHaveLength(1);
    expect(sincronizado.fechas.hitos[0].titulo).toBe("Hito importante");
    expect(sincronizado.fechas.hitos[0].completado).toBe(true);
  });
});
