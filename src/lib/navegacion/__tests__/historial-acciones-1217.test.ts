import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  crearHistorialAcciones,
  type Accion,
  type AccionEntrada,
  type EntradaHistorial,
  type HistorialAcciones,
} from "../historial-acciones";

describe("Historial de acciones universal", () => {
  let historial: HistorialAcciones;

  beforeEach(() => {
    historial = crearHistorialAcciones({ tope: 10 });
  });

  describe("registrar", () => {
    it("registra una navegación de ruta", () => {
      historial.registrar({
        tipo: "ruta",
        etiqueta: "Inicio",
        datos: { ruta: "/" },
      });

      const entradas = historial.obtenerTodo();
      expect(entradas).toHaveLength(1);
      expect(entradas[0].tipo).toBe("ruta");
      expect(entradas[0].etiqueta).toBe("Inicio");
    });

    it("registra una ventana abierta", () => {
      historial.registrar({
        tipo: "ventana",
        etiqueta: "Chat",
        datos: { ventanaId: "chat-1", accion: "abrir" },
      });

      const entradas = historial.obtenerTodo();
      expect(entradas).toHaveLength(1);
      expect(entradas[0].tipo).toBe("ventana");
      expect(entradas[0].datos.accion).toBe("abrir");
    });

    it("registra una sección", () => {
      historial.registrar({
        tipo: "seccion",
        etiqueta: "Perfil",
        datos: { seccionId: "perfil" },
      });

      const entradas = historial.obtenerTodo();
      expect(entradas).toHaveLength(1);
      expect(entradas[0].tipo).toBe("seccion");
    });

    it("registra una acción reversible con deshacer y rehacer", () => {
      let deshecho = false;
      let rehecho = false;

      historial.registrar({
        tipo: "accion",
        etiqueta: "Eliminar elemento",
        datos: { elementoId: "elem-1" },
        deshacer: () => {
          deshecho = true;
        },
        rehacer: () => {
          rehecho = true;
        },
      } as AccionEntrada);

      const entradas = historial.obtenerTodo();
      expect(entradas).toHaveLength(1);
      expect(entradas[0].tipo).toBe("accion");
      const accionReversible = entradas[0] as Accion & { deshacer: () => void; rehacer?: () => void };
      expect(typeof accionReversible.deshacer).toBe("function");
      expect(typeof accionReversible.rehacer).toBe("function");
    });

    it("no duplica entradas seguidas iguales", () => {
      historial.registrar({ tipo: "ruta", etiqueta: "Inicio", datos: { ruta: "/" } });
      historial.registrar({ tipo: "ruta", etiqueta: "Inicio", datos: { ruta: "/" } });
      historial.registrar({ tipo: "ruta", etiqueta: "Inicio", datos: { ruta: "/" } });

      const entradas = historial.obtenerTodo();
      expect(entradas).toHaveLength(1);
    });

    it("respeta el tope de tamaño eliminando las más antiguas", () => {
      for (let i = 0; i < 15; i++) {
        historial.registrar({ tipo: "ruta", etiqueta: `Página ${i}`, datos: { ruta: `/${i}` } });
      }

      const entradas = historial.obtenerTodo();
      expect(entradas).toHaveLength(10);
      expect(entradas[0].etiqueta).toBe("Página 5");
      expect(entradas[9].etiqueta).toBe("Página 14");
    });
  });

  describe("atras", () => {
    it("vuelve al estado anterior y lo devuelve", () => {
      historial.registrar({ tipo: "ruta", etiqueta: "Inicio", datos: { ruta: "/" } });
      historial.registrar({ tipo: "ruta", etiqueta: "Perfil", datos: { ruta: "/perfil" } });

      const anterior = historial.atras();

      expect(anterior).not.toBeNull();
      expect(anterior?.etiqueta).toBe("Inicio");
      expect(historial.obtenerTodo()).toHaveLength(1);
      expect(historial.obtenerTodo()[0].etiqueta).toBe("Perfil");
    });

    it("devuelve null si no hay estado anterior", () => {
      historial.registrar({ tipo: "ruta", etiqueta: "Inicio", datos: { ruta: "/" } });

      const anterior = historial.atras();

      expect(anterior).toBeNull();
      expect(historial.obtenerTodo()).toHaveLength(1);
    });

    it("funciona con ventanas", () => {
      historial.registrar({
        tipo: "ventana",
        etiqueta: "Chat",
        datos: { ventanaId: "chat-1", accion: "abrir" },
      });
      historial.registrar({
        tipo: "ventana",
        etiqueta: "Ajustes",
        datos: { ventanaId: "ajustes-1", accion: "abrir" },
      });

      const anterior = historial.atras();

      expect(anterior).not.toBeNull();
      expect(anterior?.tipo).toBe("ventana");
      expect(anterior?.etiqueta).toBe("Chat");
    });
  });

  describe("deshacer y rehacer", () => {
    it("deshace la última acción reversible", () => {
      let deshecho = false;

      historial.registrar({
        tipo: "accion",
        etiqueta: "Eliminar",
        datos: { id: "1" },
        deshacer: () => {
          deshecho = true;
        },
      } as AccionEntrada);

      historial.deshacer();

      expect(deshecho).toBe(true);
    });

    it("rehace la última acción deshecha", () => {
      let deshecho = false;
      let rehecho = false;

      historial.registrar({
        tipo: "accion",
        etiqueta: "Eliminar",
        datos: { id: "1" },
        deshacer: () => {
          deshecho = true;
        },
        rehacer: () => {
          rehecho = true;
        },
      } as AccionEntrada);

      historial.deshacer();
      expect(deshecho).toBe(true);
      expect(rehecho).toBe(false);

      historial.rehacer();
      expect(rehecho).toBe(true);
    });

    it("deshacer no hace nada si no hay acción reversible", () => {
      historial.registrar({ tipo: "ruta", etiqueta: "Inicio", datos: { ruta: "/" } });

      expect(() => historial.deshacer()).not.toThrow();
    });

    it("rehacer no hace nada si no hay acción para rehacer", () => {
      expect(() => historial.rehacer()).not.toThrow();
    });

    it("nueva rama tras deshacer borra el rehacer", () => {
      let deshecho = false;
      let rehecho = false;
      let nuevaAccion = false;

      historial.registrar({
        tipo: "accion",
        etiqueta: "Eliminar",
        datos: { id: "1" },
        deshacer: () => {
          deshecho = true;
        },
        rehacer: () => {
          rehecho = true;
        },
      } as AccionEntrada);

      historial.deshacer();
      expect(deshecho).toBe(true);

      historial.registrar({
        tipo: "accion",
        etiqueta: "Crear",
        datos: { id: "2" },
        deshacer: () => {
          nuevaAccion = true;
        },
      } as AccionEntrada);

      historial.rehacer();
      expect(rehecho).toBe(false);
      expect(nuevaAccion).toBe(false);
    });
  });

  describe("obtenerActual", () => {
    it("devuelve la entrada actual (la más reciente)", () => {
      historial.registrar({ tipo: "ruta", etiqueta: "Inicio", datos: { ruta: "/" } });
      historial.registrar({ tipo: "ruta", etiqueta: "Perfil", datos: { ruta: "/perfil" } });

      const actual = historial.obtenerActual();

      expect(actual).not.toBeNull();
      expect(actual?.etiqueta).toBe("Perfil");
    });

    it("devuelve null si el historial está vacío", () => {
      const actual = historial.obtenerActual();
      expect(actual).toBeNull();
    });
  });

  describe("limpiar", () => {
    it("vacía el historial", () => {
      historial.registrar({ tipo: "ruta", etiqueta: "Inicio", datos: { ruta: "/" } });
      historial.limpiar();

      expect(historial.obtenerTodo()).toHaveLength(0);
      expect(historial.obtenerActual()).toBeNull();
    });
  });
});
