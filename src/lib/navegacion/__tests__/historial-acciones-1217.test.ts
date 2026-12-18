import { describe, it, expect, beforeEach } from "vitest";
import {
  HistorialAcciones,
  crearHistorialAcciones,
  registrarAccion,
  atras,
  deshacer,
  rehacer,
  obtenerEstadoActual,
  puedeAtras,
  puedeDeshacer,
  puedeRehacer,
} from "../historial-acciones";

describe("HistorialAcciones - diario puro de acciones", () => {
  let historial: HistorialAcciones;

  beforeEach(() => {
    historial = crearHistorialAcciones({ tope: 50 });
  });

  describe("registrarAccion", () => {
    it("registra una acción simple de navegación", () => {
      registrarAccion(historial, {
        tipo: "navegacion",
        etiqueta: "Ir a Inicio",
        estado: { ruta: "/" },
      });

      const estado = obtenerEstadoActual(historial);
      expect(estado).toEqual({ ruta: "/" });
      expect(puedeAtras(historial)).toBe(false); // primera entrada, no hay atrás
    });

    it("registra múltiples acciones y permite ir atrás", () => {
      registrarAccion(historial, { tipo: "navegacion", etiqueta: "Inicio", estado: { ruta: "/" } });
      registrarAccion(historial, { tipo: "navegacion", etiqueta: "Perfil", estado: { ruta: "/perfil" } });
      registrarAccion(historial, { tipo: "navegacion", etiqueta: "Ajustes", estado: { ruta: "/ajustes" } });

      expect(puedeAtras(historial)).toBe(true);

      const estadoAnterior = atras(historial);
      expect(estadoAnterior).toEqual({ ruta: "/perfil" });

      const estadoInicial = atras(historial);
      expect(estadoInicial).toEqual({ ruta: "/" });

      expect(puedeAtras(historial)).toBe(false);
    });

    it("no duplica entradas seguidas iguales", () => {
      registrarAccion(historial, { tipo: "navegacion", etiqueta: "Inicio", estado: { ruta: "/" } });
      registrarAccion(historial, { tipo: "navegacion", etiqueta: "Inicio", estado: { ruta: "/" } });
      registrarAccion(historial, { tipo: "navegacion", etiqueta: "Inicio", estado: { ruta: "/" } });

      // Solo debe haber una entrada
      expect(puedeAtras(historial)).toBe(false);
    });

    it("respeta el tope máximo eliminando las más antiguas", () => {
      const historialPequeño = crearHistorialAcciones({ tope: 3 });

      registrarAccion(historialPequeño, { tipo: "navegacion", etiqueta: "1", estado: { n: 1 } });
      registrarAccion(historialPequeño, { tipo: "navegacion", etiqueta: "2", estado: { n: 2 } });
      registrarAccion(historialPequeño, { tipo: "navegacion", etiqueta: "3", estado: { n: 3 } });
      registrarAccion(historialPequeño, { tipo: "navegacion", etiqueta: "4", estado: { n: 4 } });

      // La primera (1) debería haberse eliminado
      expect(puedeAtras(historialPequeño)).toBe(true);
      const estado = atras(historialPequeño);
      expect(estado).toEqual({ n: 3 });
    });
  });

  describe("acciones reversibles con deshacer/rehacer", () => {
    it("registra una acción reversible y permite deshacerla", () => {
      let valor = 0;
      registrarAccion(historial, {
        tipo: "accion",
        etiqueta: "Incrementar",
        estado: { valor: 1 },
        deshacer: () => { valor = 0; },
        rehacer: () => { valor = 1; },
      });

      expect(puedeDeshacer(historial)).toBe(true);
      expect(puedeRehacer(historial)).toBe(false);

      deshacer(historial);
      expect(valor).toBe(0);
      expect(puedeDeshacer(historial)).toBe(false);
      expect(puedeRehacer(historial)).toBe(true);
    });

    it("rehacer vuelve a aplicar la acción deshecha", () => {
      let valor = 0;
      registrarAccion(historial, {
        tipo: "accion",
        etiqueta: "Incrementar",
        estado: { valor: 1 },
        deshacer: () => { valor = 0; },
        rehacer: () => { valor = 1; },
      });

      deshacer(historial);
      expect(valor).toBe(0);

      rehacer(historial);
      expect(valor).toBe(1);
      expect(puedeDeshacer(historial)).toBe(true);
      expect(puedeRehacer(historial)).toBe(false);
    });

    it("nueva acción tras deshacer borra la pila de rehacer", () => {
      let valor = 0;
      registrarAccion(historial, {
        tipo: "accion",
        etiqueta: "A",
        estado: { valor: 1 },
        deshacer: () => { valor = 0; },
        rehacer: () => { valor = 1; },
      });

      deshacer(historial);
      expect(puedeRehacer(historial)).toBe(true);

      // Nueva acción: debería borrar el rehacer
      registrarAccion(historial, {
        tipo: "accion",
        etiqueta: "B",
        estado: { valor: 2 },
        deshacer: () => { valor = 1; },
        rehacer: () => { valor = 2; },
      });

      expect(puedeRehacer(historial)).toBe(false);
      expect(puedeDeshacer(historial)).toBe(true);
    });

    it("deshacer/rehacer no afectan la navegación (atrás)", () => {
      registrarAccion(historial, { tipo: "navegacion", etiqueta: "Inicio", estado: { ruta: "/" } });
      registrarAccion(historial, { tipo: "navegacion", etiqueta: "Perfil", estado: { ruta: "/perfil" } });

      let valor = 0;
      registrarAccion(historial, {
        tipo: "accion",
        etiqueta: "Editar",
        estado: { valor: 1 },
        deshacer: () => { valor = 0; },
        rehacer: () => { valor = 1; },
      });

      // Atrás debería ir a Perfil, no deshacer la edición
      const estado = atras(historial);
      expect(estado).toEqual({ ruta: "/perfil" });

      // La acción reversible sigue disponible para deshacer
      expect(puedeDeshacer(historial)).toBe(true);
    });
  });

  describe("ventanas y secciones", () => {
    it("registra apertura y cierre de ventana", () => {
      registrarAccion(historial, {
        tipo: "ventana",
        etiqueta: "Abrir chat",
        estado: { ventanaId: "chat-1", abierta: true },
      });

      registrarAccion(historial, {
        tipo: "ventana",
        etiqueta: "Cerrar chat",
        estado: { ventanaId: "chat-1", abierta: false },
      });

      expect(puedeAtras(historial)).toBe(true);
      const estado = atras(historial);
      expect(estado).toEqual({ ventanaId: "chat-1", abierta: true });
    });

    it("registra cambio de sección", () => {
      registrarAccion(historial, {
        tipo: "seccion",
        etiqueta: "Sección Perfil",
        estado: { seccion: "perfil" },
      });

      registrarAccion(historial, {
        tipo: "seccion",
        etiqueta: "Sección Ajustes",
        estado: { seccion: "ajustes" },
      });

      const estado = atras(historial);
      expect(estado).toEqual({ seccion: "perfil" });
    });
  });

  describe("estados de consulta", () => {
    it("obtenerEstadoActual devuelve el último estado", () => {
      registrarAccion(historial, { tipo: "navegacion", etiqueta: "A", estado: { x: 1 } });
      registrarAccion(historial, { tipo: "navegacion", etiqueta: "B", estado: { x: 2 } });

      expect(obtenerEstadoActual(historial)).toEqual({ x: 2 });
    });

    it("puedeAtras, puedeDeshacer, puedeRehacer reflejan el estado correctamente", () => {
      expect(puedeAtras(historial)).toBe(false);
      expect(puedeDeshacer(historial)).toBe(false);
      expect(puedeRehacer(historial)).toBe(false);

      registrarAccion(historial, { tipo: "navegacion", etiqueta: "A", estado: { x: 1 } });
      expect(puedeAtras(historial)).toBe(false); // solo una entrada

      registrarAccion(historial, { tipo: "navegacion", etiqueta: "B", estado: { x: 2 } });
      expect(puedeAtras(historial)).toBe(true);
      expect(puedeDeshacer(historial)).toBe(false);

      registrarAccion(historial, {
        tipo: "accion",
        etiqueta: "C",
        estado: { x: 3 },
        deshacer: () => {},
        rehacer: () => {},
      });
      expect(puedeDeshacer(historial)).toBe(true);
    });
  });
});
