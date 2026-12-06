import { describe, expect, it } from "vitest";
import { elegirModelo } from "./reglas-enrutamiento";

describe("elegirModelo", () => {
  describe("asignaciones por tipo de tarea", () => {
    it("asigna gemini-flash-lite para tarea de chat vivo", () => {
      const resultado = elegirModelo("chat", 4096);
      expect(resultado.modelo).toBe("gemini-flash-lite");
      expect(resultado.fuente).toBe("gemini");
    });

    it("asigna minimax-m3.1-flash para escritura", () => {
      const resultado = elegirModelo("escritura", 16384);
      expect(resultado.modelo).toBe("minimax-m3.1-flash");
      expect(resultado.fuente).toBe("nim");
    });

    it("asigna gemini-4-neo para producción", () => {
      const resultado = elegirModelo("produccion", 8192);
      expect(resultado.modelo).toBe("gemini-4-neo");
      expect(resultado.fuente).toBe("gemini");
    });

    it("asigna gemini-3.8-flash-bajo para pruebas", () => {
      const resultado = elegirModelo("prueba", 2048);
      expect(resultado.modelo).toBe("gemini-3.8-flash-bajo");
      expect(resultado.fuente).toBe("gemini");
    });
  });

  describe("fallback por memoria (contexto reducido)", () => {
    it("usa gemini-flash-lite cuando la memoria RAM es muy reducida (< 256 MB)", () => {
      const resultado = elegirModelo("produccion", 128);
      expect(resultado.modelo).toBe("gemini-flash-lite");
      expect(resultado.fuente).toBe("gemini");
      expect(resultado.razon).toBe("Fallback por memoria reducida");
    });

    it("usa gemini-flash-lite cuando el contexto es nulo (0 MB)", () => {
      const resultado = elegirModelo("escritura", 0);
      expect(resultado.modelo).toBe("gemini-flash-lite");
      expect(resultado.fuente).toBe("gemini");
    });

    it("usa gemini-flash-lite como fallback seguro para pruebas con memoria crítica", () => {
      const resultado = elegirModelo("prueba", 128);
      expect(resultado.modelo).toBe("gemini-flash-lite");
      expect(resultado.fuente).toBe("gemini");
      expect(resultado.razon).toBe("Fallback por memoria reducida");
    });
  });

  describe("límites de contexto", () => {
    it("usa modelo adecuado para el contexto disponible", () => {
      const resultado = elegirModelo("produccion", 8192);
      expect(resultado.modelo).toBe("gemini-4-neo");
    });

    it("usa modelo con mayor contexto cuando la tarea lo necesita", () => {
      const resultado = elegirModelo("produccion", 1000000);
      expect(resultado.modelo).toBe("gemini-4-neo");
    });

    it("usa gemini-4-neo para contexto grande en producción", () => {
      const resultado = elegirModelo("produccion", 16384);
      expect(resultado.modelo).toBe("gemini-4-neo");
      expect(resultado.fuente).toBe("gemini");
    });
  });

  describe("validación de parámetros", () => {
    it("lanza error para tipo de tarea inválido", () => {
      expect(() => elegirModelo("invalido" as any, 1024)).toThrow();
    });

    it("lanza error para memoria negativa", () => {
      expect(() => elegirModelo("chat", -100)).toThrow();
    });
  });
});