// Pruebas del historial universal de acciones (Ola 1217b · DCK1217B).
// Cubre: registrar, atrás, deshacer, rehacer, tope de tamaño, sin duplicados,
// y rama nueva tras deshacer borra el rehacer.
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  HistorialAcciones,
  type EntradaHistorial,
  type AccionReversible,
  crearHistorial,
} from "../historial-acciones";

describe("HistorialAcciones · diario puro de acciones", () => {
  let historial: HistorialAcciones;

  beforeEach(() => {
    historial = crearHistorial({ maxEntradas: 50 });
  });

  describe("registrar", () => {
    it("añade una entrada de cambio de ruta", () => {
      historial.registrar({ tipo: "ruta", etiqueta: "Dashboard", ruta: "/dashboard" });
      const entradas = historial.obtenerTodas();
      expect(entradas).toHaveLength(1);
      expect(entradas[0]).toMatchObject({
        tipo: "ruta",
        etiqueta: "Dashboard",
        ruta: "/dashboard",
      });
      expect(entradas[0].timestamp).toBeDefined();
    });

    it("añade una entrada de ventana abierta", () => {
      historial.registrar({ tipo: "ventana", etiqueta: "Chat", ventanaId: "chat-1", accion: "abrir" });
      const entradas = historial.obtenerTodas();
      expect(entradas[0]).toMatchObject({
        tipo: "ventana",
        etiqueta: "Chat",
        ventanaId: "chat-1",
        accion: "abrir",
      });
    });

    it("añade una entrada de sección", () => {
      historial.registrar({ tipo: "seccion", etiqueta: "Ajustes", seccion: "privacidad" });
      expect(historial.obtenerTodas()[0]).toMatchObject({
        tipo: "seccion",
        etiqueta: "Ajustes",
        seccion: "privacidad",
      });
    });

    it("añade una acción reversible con deshacer y rehacer", () => {
      const deshacer = vi.fn();
      const rehacer = vi.fn();
      historial.registrar({
        tipo: "accion",
        etiqueta: "Eliminar elemento",
        reversible: { deshacer, rehacer },
      });
      const entrada = historial.obtenerTodas()[0];
      expect(entrada.tipo).toBe("accion");
      expect(entrada.reversible).toBeDefined();
      expect(entrada.reversible!.deshacer).toBe(deshacer);
      expect(entrada.reversible!.rehacer).toBe(rehacer);
    });

    it("no duplica entradas seguidas iguales (mismo tipo, etiqueta y datos clave)", () => {
      historial.registrar({ tipo: "ruta", etiqueta: "Dashboard", ruta: "/dashboard" });
      historial.registrar({ tipo: "ruta", etiqueta: "Dashboard", ruta: "/dashboard" });
      historial.registrar({ tipo: "ruta", etiqueta: "Dashboard", ruta: "/dashboard" });
      expect(historial.obtenerTodas()).toHaveLength(1);
    });

    it("permite entradas seguidas con distinta ruta", () => {
      historial.registrar({ tipo: "ruta", etiqueta: "Dashboard", ruta: "/dashboard" });
      historial.registrar({ tipo: "ruta", etiqueta: "Perfil", ruta: "/perfil" });
      expect(historial.obtenerTodas()).toHaveLength(2);
    });

    it("permite entradas seguidas de distinto tipo con misma etiqueta", () => {
      historial.registrar({ tipo: "ruta", etiqueta: "Chat", ruta: "/chat" });
      historial.registrar({ tipo: "ventana", etiqueta: "Chat", ventanaId: "chat-1", accion: "abrir" });
      expect(historial.obtenerTodas()).toHaveLength(2);
    });

    it("respeta el tope de tamaño (elimina las más antiguas)", () => {
      const pequeño = crearHistorial({ maxEntradas: 3 });
      pequeño.registrar({ tipo: "ruta", etiqueta: "A", ruta: "/a" });
      pequeño.registrar({ tipo: "ruta", etiqueta: "B", ruta: "/b" });
      pequeño.registrar({ tipo: "ruta", etiqueta: "C", ruta: "/c" });
      pequeño.registrar({ tipo: "ruta", etiqueta: "D", ruta: "/d" });
      const entradas = pequeño.obtenerTodas();
      expect(entradas).toHaveLength(3);
      expect(entradas.map((e) => e.etiqueta)).toEqual(["B", "C", "D"]);
    });
  });

  describe("atras", () => {
    it("vuelve al estado anterior (ruta anterior)", () => {
      historial.registrar({ tipo: "ruta", etiqueta: "A", ruta: "/a" });
      historial.registrar({ tipo: "ruta", etiqueta: "B", ruta: "/b" });
      historial.registrar({ tipo: "ruta", etiqueta: "C", ruta: "/c" });

      const anterior = historial.atras();
      expect(anterior).toMatchObject({ tipo: "ruta", etiqueta: "B", ruta: "/b" });
      // La entrada actual (C) se elimina del historial lineal
      expect(historial.obtenerTodas().map((e) => e.etiqueta)).toEqual(["A", "B"]);
    });

    it("vuelve a la ventana anterior", () => {
      historial.registrar({ tipo: "ventana", etiqueta: "Chat 1", ventanaId: "chat-1", accion: "abrir" });
      historial.registrar({ tipo: "ventana", etiqueta: "Chat 2", ventanaId: "chat-2", accion: "abrir" });

      const anterior = historial.atras();
      expect(anterior).toMatchObject({ tipo: "ventana", etiqueta: "Chat 1", ventanaId: "chat-1" });
      expect(historial.obtenerTodas()).toHaveLength(1);
    });

    it("devuelve null si no hay estado anterior", () => {
      expect(historial.atras()).toBeNull();
      historial.registrar({ tipo: "ruta", etiqueta: "A", ruta: "/a" });
      expect(historial.atras()).toBeNull(); // Solo una entrada = no hay anterior
    });

    it("no elimina entradas no navegacionales (acciones reversibles) al hacer atrás", () => {
      historial.registrar({ tipo: "ruta", etiqueta: "A", ruta: "/a" });
      const deshacer = vi.fn();
      historial.registrar({ tipo: "accion", etiqueta: "Borrar", reversible: { deshacer, rehacer: vi.fn() } });
      historial.registrar({ tipo: "ruta", etiqueta: "B", ruta: "/b" });

      const anterior = historial.atras();
      expect(anterior).toMatchObject({ tipo: "ruta", etiqueta: "A", ruta: "/a" });
      // La acción reversible queda en el historial
      const entradas = historial.obtenerTodas();
      expect(entradas.some((e) => e.tipo === "accion" && e.etiqueta === "Borrar")).toBe(true);
    });
  });

  describe("deshacer y rehacer", () => {
    it("deshace la última acción reversible", () => {
      const deshacer = vi.fn();
      const rehacer = vi.fn();
      historial.registrar({ tipo: "ruta", etiqueta: "A", ruta: "/a" });
      historial.registrar({ tipo: "accion", etiqueta: "Borrar elemento", reversible: { deshacer, rehacer } });
      historial.registrar({ tipo: "ruta", etiqueta: "B", ruta: "/b" });

      const resultado = historial.deshacer();
      expect(resultado).toBe(true);
      expect(deshacer).toHaveBeenCalledTimes(1);
      expect(rehacer).not.toHaveBeenCalled();
    });

    it("rehace la última acción deshecha", () => {
      const deshacer = vi.fn();
      const rehacer = vi.fn();
      historial.registrar({ tipo: "accion", etiqueta: "Borrar", reversible: { deshacer, rehacer } });

      historial.deshacer();
      const resultado = historial.rehacer();
      expect(resultado).toBe(true);
      expect(rehacer).toHaveBeenCalledTimes(1);
    });

    it("devuelve false si no hay acción reversible para deshacer", () => {
      historial.registrar({ tipo: "ruta", etiqueta: "A", ruta: "/a" });
      expect(historial.deshacer()).toBe(false);
    });

    it("devuelve false si no hay acción deshecha para rehacer", () => {
      expect(historial.rehacer()).toBe(false);
    });

    it("nueva rama tras deshacer borra el rehacer", () => {
      const deshacer = vi.fn();
      const rehacer = vi.fn();
      historial.registrar({ tipo: "accion", etiqueta: "Borrar", reversible: { deshacer, rehacer } });

      historial.deshacer();
      // Nueva acción reversible después de deshacer
      const deshacer2 = vi.fn();
      const rehacer2 = vi.fn();
      historial.registrar({ tipo: "accion", etiqueta: "Crear", reversible: { deshacer: deshacer2, rehacer: rehacer2 } });

      // El rehacer anterior ya no debe poder llamarse
      expect(historial.rehacer()).toBe(false);
      expect(rehacer).not.toHaveBeenCalled();
      // Pero la nueva acción sí se puede deshacer
      expect(historial.deshacer()).toBe(true);
      expect(deshacer2).toHaveBeenCalledTimes(1);
    });

    it("mantiene pila de deshacer separada por cada acción reversible", () => {
      const deshacer1 = vi.fn();
      const rehacer1 = vi.fn();
      const deshacer2 = vi.fn();
      const rehacer2 = vi.fn();

      historial.registrar({ tipo: "accion", etiqueta: "Acción 1", reversible: { deshacer: deshacer1, rehacer: rehacer1 } });
      historial.registrar({ tipo: "accion", etiqueta: "Acción 2", reversible: { deshacer: deshacer2, rehacer: rehacer2 } });

      historial.deshacer(); // Deshace Acción 2
      expect(deshacer2).toHaveBeenCalledTimes(1);
      expect(deshacer1).not.toHaveBeenCalled();

      historial.deshacer(); // Deshace Acción 1
      expect(deshacer1).toHaveBeenCalledTimes(1);
    });
  });

  describe("obtenerTodas y limpiar", () => {
    it("devuelve copia del historial (no referencia interna)", () => {
      historial.registrar({ tipo: "ruta", etiqueta: "A", ruta: "/a" });
      const entradas = historial.obtenerTodas();
      entradas.push({ tipo: "ruta", etiqueta: "FALSO", ruta: "/falso", timestamp: Date.now() } as EntradaHistorial);
      expect(historial.obtenerTodas()).toHaveLength(1);
    });

    it("limpiar vacía el historial", () => {
      historial.registrar({ tipo: "ruta", etiqueta: "A", ruta: "/a" });
      historial.limpiar();
      expect(historial.obtenerTodas()).toHaveLength(0);
    });
  });

  describe("puedeDeshacer y puedeRehacer", () => {
    it("puedeDeshacer es true si hay acción reversible pendiente", () => {
      expect(historial.puedeDeshacer()).toBe(false);
      historial.registrar({ tipo: "accion", etiqueta: "Borrar", reversible: { deshacer: vi.fn(), rehacer: vi.fn() } });
      expect(historial.puedeDeshacer()).toBe(true);
    });

    it("puedeRehacer es true solo tras deshacer", () => {
      expect(historial.puedeRehacer()).toBe(false);
      const deshacer = vi.fn();
      const rehacer = vi.fn();
      historial.registrar({ tipo: "accion", etiqueta: "Borrar", reversible: { deshacer, rehacer } });
      expect(historial.puedeRehacer()).toBe(false);
      historial.deshacer();
      expect(historial.puedeRehacer()).toBe(true);
    });

    it("puedeRehacer vuelve a false tras nueva acción", () => {
      const deshacer = vi.fn();
      const rehacer = vi.fn();
      historial.registrar({ tipo: "accion", etiqueta: "Borrar", reversible: { deshacer, rehacer } });
      historial.deshacer();
      expect(historial.puedeRehacer()).toBe(true);
      historial.registrar({ tipo: "accion", etiqueta: "Crear", reversible: { deshacer: vi.fn(), rehacer: vi.fn() } });
      expect(historial.puedeRehacer()).toBe(false);
    });
  });
});