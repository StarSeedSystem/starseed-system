import { describe, it, expect } from "vitest";
import {
  crearHerramientaAstraura,
  HERRAMIENTAS_ASTRAURA_CREACION,
  nivelMinimoParaHerramienta,
} from "../astraura-herramientas";
import { ACCIONES_DESTRUCTIVAS } from "@/lib/creacion/ordenes";

describe("Herramientas Astraura de creación", () => {
  describe("crearHerramientaAstraura", () => {
    it("crea una herramienta de tipo listar", () => {
      const resultado = crearHerramientaAstraura({
        id: "test-listar",
        nombre: "Listar",
        descripcion: "Lista herramientas",
        tipo: "listar",
      });

      expect(resultado.id).toBe("test-listar");
      expect(resultado.nombre).toBe("Listar");
      expect(resultado.tipo).toBe("listar");
      expect(resultado.orden?.tipo).toBe("listar");
    });

    it("crea una herramienta de tipo abrir", () => {
      const resultado = crearHerramientaAstraura({
        id: "test-abrir",
        nombre: "Abrir",
        descripcion: "Abre una herramienta",
        tipo: "abrir",
      });

      expect(resultado.id).toBe("test-abrir");
      expect(resultado.nombre).toBe("Abrir");
      expect(resultado.tipo).toBe("abrir");
      expect(resultado.orden?.tipo).toBe("abrir");
      expect((resultado.orden as { id: string; ventana: boolean }).id).toBe("test-abrir");
      expect((resultado.orden as { id: string; ventana: boolean }).ventana).toBe(true);
    });

    it("crea una herramienta de tipo cerrar", () => {
      const resultado = crearHerramientaAstraura({
        id: "test-cerrar",
        nombre: "Cerrar",
        descripcion: "Cierra una herramienta",
        tipo: "cerrar",
      });

      expect(resultado.id).toBe("test-cerrar");
      expect(resultado.nombre).toBe("Cerrar");
      expect(resultado.tipo).toBe("cerrar");
      expect(resultado.orden?.tipo).toBe("cerrar");
      expect((resultado.orden as { id: string }).id).toBe("test-cerrar");
    });

    it("crea una herramienta de tipo accion", () => {
      const resultado = crearHerramientaAstraura({
        id: "test-accion",
        nombre: "Accion",
        descripcion: "Ejecuta una accion",
        tipo: "accion",
        nombreAcción: "publicar",
        datos: { clave: "valor" },
      });

      expect(resultado.id).toBe("test-accion");
      expect(resultado.nombre).toBe("Accion");
      expect(resultado.tipo).toBe("accion");
      expect(resultado.orden?.tipo).toBe("accion");
      expect((resultado.orden as { nombre: string }).nombre).toBe("publicar");
      expect((resultado.orden as { datos: Record<string, unknown> }).datos).toEqual({ clave: "valor" });
    });

    it("no lanza error para orden valida con nombre válido", () => {
      const fn = () =>
        crearHerramientaAstraura({
          id: "test-accion",
          nombre: "Test",
          descripcion: "Test",
          tipo: "accion",
          nombreAcción: "publicar",
        });

      expect(fn).not.toThrow();
    });
  });

  describe("HERRAMIENTAS_ASTRAURA_CREACION", () => {
    it("exporta un array no vacío de capacidades", () => {
      expect(HERRAMIENTAS_ASTRAURA_CREACION).toHaveLength(4);
    });

    it("cada capacidad tiene id y label", () => {
      for (const herramienta of HERRAMIENTAS_ASTRAURA_CREACION) {
        expect(herramienta).toHaveProperty("id");
        expect(herramienta).toHaveProperty("label");
        expect(typeof herramienta.id).toBe("string");
        expect(typeof herramienta.label).toBe("string");
      }
    });
  });

  describe("nivelMinimoParaHerramienta", () => {
    it("devuelve el nivel mínimo para herramientas existentes", () => {
      const resultado = nivelMinimoParaHerramienta("centro-creacion-listar");
      expect(resultado).toBe("ver");
    });

    it("devuelve undefined para herramientas inexistentes", () => {
      const resultado = nivelMinimoParaHerramienta("herramienta-inexistente");
      expect(resultado).toBeUndefined();
    });
  });

  describe("ACCIONES_DESTRUCTIVAS importadas directamente", () => {
    it("includes las acciones conocidas", () => {
      expect(ACCIONES_DESTRUCTIVAS).toContain("borrar");
      expect(ACCIONES_DESTRUCTIVAS).toContain("publicar");
      expect(ACCIONES_DESTRUCTIVAS).toContain("cerrar-todo");
    });
  });
});