import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  crearHistorialAcciones,
  registrarAccion,
  atras,
  deshacer,
  rehacer,
  obtenerEstado,
  type AccionReversible,
  type EntradaHistorial,
  type HistorialAcciones,
} from "../historial-acciones";

describe("historial-acciones: diario puro de acciones del OS", () => {
  let historial: HistorialAcciones;

  beforeEach(() => {
    historial = crearHistorialAcciones({ tope: 50 });
  });

  describe("registrarAccion", () => {
    it("registra una acción simple de navegación", () => {
      registrarAccion(historial, {
        tipo: "navegacion",
        etiqueta: "Ir a Inicio",
        ruta: "/inicio",
      });

      const estado = obtenerEstado(historial);
      expect(estado.entradas).toHaveLength(1);
      expect(estado.entradas[0].etiqueta).toBe("Ir a Inicio");
      expect(estado.entradas[0].tipo).toBe("navegacion");
      expect(estado.entradas[0].ruta).toBe("/inicio");
    });

    it("registra una acción reversible con deshacer y rehacer", () => {
      const accion: AccionReversible = {
        tipo: "accion",
        etiqueta: "Eliminar elemento",
        deshacer: () => "deshecho",
        rehacer: () => "rehecho",
      };

      registrarAccion(historial, accion);

      const estado = obtenerEstado(historial);
      expect(estado.entradas).toHaveLength(1);
      expect(estado.entradas[0].deshacer).toBeDefined();
      expect(estado.entradas[0].rehacer).toBeDefined();
    });

    it("no duplica entradas seguidas iguales", () => {
      const accion = {
        tipo: "navegacion" as const,
        etiqueta: "Ir a Perfil",
        ruta: "/perfil",
      };

      registrarAccion(historial, accion);
      registrarAccion(historial, accion);

      const estado = obtenerEstado(historial);
      expect(estado.entradas).toHaveLength(1);
    });

    it("permite entradas iguales si no son consecutivas", () => {
      const accion1 = { tipo: "navegacion" as const, etiqueta: "A", ruta: "/a" };
      const accion2 = { tipo: "navegacion" as const, etiqueta: "B", ruta: "/b" };

      registrarAccion(historial, accion1);
      registrarAccion(historial, accion2);
      registrarAccion(historial, accion1);

      const estado = obtenerEstado(historial);
      expect(estado.entradas).toHaveLength(3);
    });

    it("respeta el tope eliminando las más antiguas", () => {
      const pequeño = crearHistorialAcciones({ tope: 3 });

      registrarAccion(pequeño, { tipo: "navegacion", etiqueta: "1", ruta: "/1" });
      registrarAccion(pequeño, { tipo: "navegacion", etiqueta: "2", ruta: "/2" });
      registrarAccion(pequeño, { tipo: "navegacion", etiqueta: "3", ruta: "/3" });
      registrarAccion(pequeño, { tipo: "navegacion", etiqueta: "4", ruta: "/4" });

      const estado = obtenerEstado(pequeño);
      expect(estado.entradas).toHaveLength(3);
      expect(estado.entradas[0].etiqueta).toBe("2");
      expect(estado.entradas[2].etiqueta).toBe("4");
    });
  });

  describe("atras", () => {
    it("vuelve al estado anterior y lo devuelve", () => {
      registrarAccion(historial, { tipo: "navegacion", etiqueta: "A", ruta: "/a" });
      registrarAccion(historial, { tipo: "navegacion", etiqueta: "B", ruta: "/b" });
      registrarAccion(historial, { tipo: "navegacion", etiqueta: "C", ruta: "/c" });

      const anterior = atras(historial);

      expect(anterior).not.toBeNull();
      expect(anterior?.etiqueta).toBe("B");

      const estado = obtenerEstado(historial);
      expect(estado.entradas).toHaveLength(2);
      expect(estado.entradas[1].etiqueta).toBe("B");
    });

    it("devuelve null si solo hay una entrada", () => {
      registrarAccion(historial, { tipo: "navegacion", etiqueta: "A", ruta: "/a" });

      const anterior = atras(historial);

      expect(anterior).toBeNull();
      expect(obtenerEstado(historial).entradas).toHaveLength(1);
    });

    it("devuelve null si el historial está vacío", () => {
      const anterior = atras(historial);
      expect(anterior).toBeNull();
    });
  });

  describe("deshacer y rehacer", () => {
    it("deshace la última acción reversible", () => {
      const deshacerFn = vi.fn(() => "deshecho");
      const rehacerFn = vi.fn(() => "rehecho");

      registrarAccion(historial, {
        tipo: "accion",
        etiqueta: "Borrar",
        deshacer: deshacerFn,
        rehacer: rehacerFn,
      });

      const resultado = deshacer(historial);

      expect(resultado).toBe("deshecho");
      expect(deshacerFn).toHaveBeenCalledOnce();
      expect(rehacerFn).not.toHaveBeenCalled();
    });

    it("rehace la última acción deshecha", () => {
      const deshacerFn = vi.fn(() => "deshecho");
      const rehacerFn = vi.fn(() => "rehecho");

      registrarAccion(historial, {
        tipo: "accion",
        etiqueta: "Borrar",
        deshacer: deshacerFn,
        rehacer: rehacerFn,
      });

      deshacer(historial);
      const resultado = rehacer(historial);

      expect(resultado).toBe("rehecho");
      expect(rehacerFn).toHaveBeenCalledOnce();
    });

    it("deshacer devuelve null si no hay acción reversible", () => {
      registrarAccion(historial, { tipo: "navegacion", etiqueta: "A", ruta: "/a" });

      const resultado = deshacer(historial);

      expect(resultado).toBeNull();
    });

    it("rehacer devuelve null si no hay nada que rehacer", () => {
      const resultado = rehacer(historial);
      expect(resultado).toBeNull();
    });

    it("nueva rama tras deshacer borra el rehacer", () => {
      const deshacerFn = vi.fn(() => "deshecho");
      const rehacerFn = vi.fn(() => "rehecho");

      registrarAccion(historial, {
        tipo: "accion",
        etiqueta: "Borrar",
        deshacer: deshacerFn,
        rehacer: rehacerFn,
      });

      deshacer(historial);

      // Nueva acción después de deshacer
      registrarAccion(historial, {
        tipo: "accion",
        etiqueta: "Crear",
        deshacer: () => "deshecho2",
        rehacer: () => "rehecho2",
      });

      // El rehacer anterior ya no debe estar disponible
      const resultado = rehacer(historial);
      expect(resultado).toBeNull();
      expect(rehacerFn).not.toHaveBeenCalled();
    });

    it("múltiples deshacer/rehacer en secuencia", () => {
      const acciones = [
        { deshacer: vi.fn(() => "d1"), rehacer: vi.fn(() => "r1") },
        { deshacer: vi.fn(() => "d2"), rehacer: vi.fn(() => "r2") },
        { deshacer: vi.fn(() => "d3"), rehacer: vi.fn(() => "r3") },
      ];

      for (const a of acciones) {
        registrarAccion(historial, { tipo: "accion", etiqueta: "X", deshacer: a.deshacer, rehacer: a.rehacer });
      }

      expect(deshacer(historial)).toBe("d3");
      expect(deshacer(historial)).toBe("d2");
      expect(rehacer(historial)).toBe("r2");
      expect(rehacer(historial)).toBe("r3");
    });
  });

  describe("obtenerEstado", () => {
    it("devuelve una copia del estado actual", () => {
      registrarAccion(historial, { tipo: "navegacion", etiqueta: "A", ruta: "/a" });

      const estado1 = obtenerEstado(historial);
      const estado2 = obtenerEstado(historial);

      expect(estado1).not.toBe(estado2);
      expect(estado1.entradas).toEqual(estado2.entradas);
    });

    it("incluye la posición actual en el historial", () => {
      registrarAccion(historial, { tipo: "navegacion", etiqueta: "A", ruta: "/a" });
      registrarAccion(historial, { tipo: "navegacion", etiqueta: "B", ruta: "/b" });

      const estado = obtenerEstado(historial);
      expect(estado.posicionActual).toBe(1); // índice de la última entrada
    });
  });

  describe("ventanas", () => {
    it("registra apertura y cierre de ventana", () => {
      registrarAccion(historial, {
        tipo: "ventana",
        etiqueta: "Abrir chat",
        ventanaId: "chat-1",
        accionVentana: "abrir",
      });

      registrarAccion(historial, {
        tipo: "ventana",
        etiqueta: "Cerrar chat",
        ventanaId: "chat-1",
        accionVentana: "cerrar",
      });

      const estado = obtenerEstado(historial);
      expect(estado.entradas).toHaveLength(2);
      expect(estado.entradas[0].accionVentana).toBe("abrir");
      expect(estado.entradas[1].accionVentana).toBe("cerrar");
    });

    it("atras cierra la última ventana abierta", () => {
      registrarAccion(historial, {
        tipo: "ventana",
        etiqueta: "Abrir modal",
        ventanaId: "modal-1",
        accionVentana: "abrir",
      });

      const anterior = atras(historial);

      expect(anterior).not.toBeNull();
      expect(anterior?.accionVentana).toBe("abrir");
      expect(obtenerEstado(historial).entradas).toHaveLength(0);
    });
  });

  describe("secciones", () => {
    it("registra cambio de sección", () => {
      registrarAccion(historial, {
        tipo: "seccion",
        etiqueta: "Ir a ajustes",
        seccion: "ajustes",
      });

      const estado = obtenerEstado(historial);
      expect(estado.entradas[0].tipo).toBe("seccion");
      expect(estado.entradas[0].seccion).toBe("ajustes");
    });
  });
});