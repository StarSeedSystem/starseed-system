import { describe, it, expect } from "vitest";
import {
  parsearParametrosCapa,
  construirEnlaceBiblioteca,
  obtenerMimeType,
  esArchivoPrevisualizable,
} from "../capas-produccion";

describe("capas-produccion — funciones puras", () => {
  describe("parsearParametrosCapa", () => {
    it("parsea capa, ruta y archivo correctamente", () => {
      const params = new URLSearchParams("capa=produccion-starseed&ruta=4%20Identidad/Avatares&archivo=aurora.png");
      const resultado = parsearParametrosCapa(params);
      expect(resultado.capa).toBe("produccion-starseed");
      expect(resultado.ruta).toBe("4 Identidad/Avatares");
      expect(resultado.archivo).toBe("aurora.png");
    });

    it("maneja parámetros vacíos", () => {
      const params = new URLSearchParams("");
      const resultado = parsearParametrosCapa(params);
      expect(resultado.capa).toBeNull();
      expect(resultado.ruta).toBe("");
      expect(resultado.archivo).toBeNull();
    });

    it("maneja solo capa", () => {
      const params = new URLSearchParams("capa=produccion-starseed");
      const resultado = parsearParametrosCapa(params);
      expect(resultado.capa).toBe("produccion-starseed");
      expect(resultado.ruta).toBe("");
      expect(resultado.archivo).toBeNull();
    });

    it("limpia barras al inicio y final de ruta", () => {
      const params = new URLSearchParams("ruta=/carpeta/subcarpeta/");
      const resultado = parsearParametrosCapa(params);
      expect(resultado.ruta).toBe("carpeta/subcarpeta");
    });

    it("limpia barra inicial de archivo", () => {
      const params = new URLSearchParams("archivo=/archivo.txt");
      const resultado = parsearParametrosCapa(params);
      expect(resultado.archivo).toBe("archivo.txt");
    });
  });

  describe("construirEnlaceBiblioteca", () => {
    it("construye enlace con capa, ruta y archivo", () => {
      const enlace = construirEnlaceBiblioteca("produccion-starseed", "carpeta/sub", "archivo.md");
      expect(enlace).toBe("/library?tab=personal&capa=produccion-starseed&ruta=carpeta%2Fsub&archivo=archivo.md");
    });

    it("construye enlace solo con capa y ruta", () => {
      const enlace = construirEnlaceBiblioteca("produccion-starseed", "carpeta/sub");
      expect(enlace).toBe("/library?tab=personal&capa=produccion-starseed&ruta=carpeta%2Fsub");
    });

    it("construye enlace solo con capa", () => {
      const enlace = construirEnlaceBiblioteca("produccion-starseed", "");
      expect(enlace).toBe("/library?tab=personal&capa=produccion-starseed");
    });

    it("codifica correctamente caracteres especiales (usa + para espacios)", () => {
      const enlace = construirEnlaceBiblioteca("produccion-starseed", "4 · Identidad y personajes/Avatares de Astraura");
      expect(enlace).toContain("ruta=4+%C2%B7+Identidad+y+personajes%2FAvatares+de+Astraura");
    });
  });

  describe("obtenerMimeType", () => {
    it("devuelve MIME correcto para markdown", () => {
      expect(obtenerMimeType("md")).toBe("text/markdown");
      expect(obtenerMimeType("MD")).toBe("text/markdown");
    });

    it("devuelve MIME correcto para imágenes", () => {
      expect(obtenerMimeType("png")).toBe("image/png");
      expect(obtenerMimeType("jpg")).toBe("image/jpeg");
      expect(obtenerMimeType("jpeg")).toBe("image/jpeg");
      expect(obtenerMimeType("webp")).toBe("image/webp");
      expect(obtenerMimeType("svg")).toBe("image/svg+xml");
      expect(obtenerMimeType("gif")).toBe("image/gif");
    });

    it("devuelve MIME correcto para vídeo", () => {
      expect(obtenerMimeType("mp4")).toBe("video/mp4");
      expect(obtenerMimeType("webm")).toBe("video/webm");
      expect(obtenerMimeType("mov")).toBe("video/quicktime");
    });

    it("devuelve MIME correcto para código", () => {
      expect(obtenerMimeType("js")).toBe("application/javascript");
      expect(obtenerMimeType("ts")).toBe("application/typescript");
      expect(obtenerMimeType("json")).toBe("application/json");
      expect(obtenerMimeType("html")).toBe("text/html");
      expect(obtenerMimeType("css")).toBe("text/css");
    });

    it("devuelve MIME correcto para PDF", () => {
      expect(obtenerMimeType("pdf")).toBe("application/pdf");
    });

    it("devuelve octet-stream para extensiones desconocidas", () => {
      expect(obtenerMimeType("xyz")).toBe("application/octet-stream");
      expect(obtenerMimeType("")).toBe("application/octet-stream");
    });
  });

  describe("esArchivoPrevisualizable", () => {
    it("devuelve true para extensiones de texto y código", () => {
      expect(esArchivoPrevisualizable("md")).toBe(true);
      expect(esArchivoPrevisualizable("txt")).toBe(true);
      expect(esArchivoPrevisualizable("json")).toBe(true);
      expect(esArchivoPrevisualizable("js")).toBe(true);
      expect(esArchivoPrevisualizable("ts")).toBe(true);
      expect(esArchivoPrevisualizable("html")).toBe(true);
      expect(esArchivoPrevisualizable("css")).toBe(true);
    });

    it("devuelve true para extensiones de imagen", () => {
      expect(esArchivoPrevisualizable("png")).toBe(true);
      expect(esArchivoPrevisualizable("jpg")).toBe(true);
      expect(esArchivoPrevisualizable("jpeg")).toBe(true);
      expect(esArchivoPrevisualizable("webp")).toBe(true);
      expect(esArchivoPrevisualizable("svg")).toBe(true);
      expect(esArchivoPrevisualizable("gif")).toBe(true);
    });

    it("devuelve true para extensiones de vídeo", () => {
      expect(esArchivoPrevisualizable("mp4")).toBe(true);
      expect(esArchivoPrevisualizable("webm")).toBe(true);
      expect(esArchivoPrevisualizable("mov")).toBe(true);
    });

    it("devuelve true para PDF", () => {
      expect(esArchivoPrevisualizable("pdf")).toBe(true);
    });

    it("devuelve false para extensiones desconocidas", () => {
      expect(esArchivoPrevisualizable("xyz")).toBe(false);
      expect(esArchivoPrevisualizable("")).toBe(false);
    });

    it("es case-insensitive", () => {
      expect(esArchivoPrevisualizable("MD")).toBe(true);
      expect(esArchivoPrevisualizable("PNG")).toBe(true);
      expect(esArchivoPrevisualizable("Mp4")).toBe(true);
    });
  });
});