import { describe, it, expect } from "vitest";
import { planEjecucionPieza } from "../ejecucion";
import type { Edificio, PiezaEjecutable, Piso } from "../tipos";

describe("planEjecucionPieza", () => {
  const mockPiso: Piso = {
    id: "piso-1",
    edificioId: "edif-1",
    nombre: "Laboratorio",
    funcion: "desarrollo",
    descripcion: "",
    carpetas: [],
    archivos: [],
    piezas: [
      {
        id: "pieza-1",
        pisoId: "piso-1",
        nombre: "Hola",
        tipo: "bot",
        comando: "echo hola",
        permiso: "privado",
        creadoEn: 0,
      },
      {
        id: "pieza-rm",
        pisoId: "piso-1",
        nombre: "Borrar",
        tipo: "comando",
        comando: "rm -rf /",
        permiso: "privado",
        creadoEn: 0,
      },
    ],
    permisos: { ver: "privado", editar: "privado", ejecutar: "privado" },
    asignacion: { nodosIds: [], neuronasIds: [], capaTransmision: "procesos" },
    vista: "2d",
    creadoEn: 0,
    actualizadoEn: 0,
  };

  const mockEdificio: Edificio = {
    id: "edif-1",
    nombre: "Edificio",
    descripcion: "",
    dueno: "user-1",
    ambito: "metagenesis",
    pisos: [mockPiso],
    vinculos: [],
    creadoEn: 0,
    actualizadoEn: 0,
  };

  it("debe rechazar si la pieza no existe", () => {
    const res = planEjecucionPieza(mockEdificio, "invalido", { usuarioId: "user-1" });
    expect(res.ok).toBe(false);
    expect((res as any).motivo).toBe("Esa pieza no existe.");
  });

  it("debe permitir al dueño ejecutar pieza", () => {
    const res = planEjecucionPieza(mockEdificio, "pieza-1", { usuarioId: "user-1" });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.orden.piezaId).toBe("pieza-1");
    }
  });

  it("debe rechazar si no tiene permiso", () => {
    const res = planEjecucionPieza(mockEdificio, "pieza-1", { usuarioId: "user-2" });
    expect(res.ok).toBe(false);
    expect((res as any).motivo).toBe("No tienes permiso para ejecutar esto.");
  });

  it("debe exigir confirmación para comandos peligrosos", () => {
    const res = planEjecucionPieza(mockEdificio, "pieza-rm", { usuarioId: "user-1" });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.pideConfirmar).toBe(true);
    }
  });
});
