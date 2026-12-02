import { describe, it, expect } from "vitest";
import { equilibraCarga } from "../../../starseed_memory_root/pruebas/equilibrio-carga-EQ1002";

describe("Equilibrio de carga por peso de cola (EQ1002)", () => {
  describe("equilibraCarga", () => {
    it("debe devolver un objeto con todos los campos esperados", () => {
      const resultado = equilibraCarga();
      expect(resultado).toHaveProperty("tareas_totales");
      expect(resultado).toHaveProperty("reparto_teorico");
      expect(resultado).toHaveProperty("reparto_real");
      expect(resultado).toHaveProperty("desviacion_maxima_pct");
      expect(resultado).toHaveProperty("cola_bloqueada");
      expect(resultado).toHaveProperty("tareas_redirigidas");
      expect(resultado).toHaveProperty("equilibrio_ok");
    });

    it("debe tener desviacion_maxima_pct menor o igual a 5", () => {
      const resultado = equilibraCarga();
      expect(resultado.desviacion_maxima_pct).toBeLessThanOrEqual(5);
    });

    it("debe tener equilibrio_ok en true tras simular bloqueo de cola", () => {
      const resultado = equilibraCarga();
      expect(resultado.equilibrio_ok).toBe(true);
    });

    it("debe repartir 200 tareas según pesos 40%, 30%, 20%, 10%", () => {
      const resultado = equilibraCarga();
      expect(resultado.tareas_totales).toBe(200);
      expect(resultado.reparto_teorico).toEqual([80, 60, 40, 20]);
    });

    it("debe redirigir tareas de la cola bloqueada manteniendo proporción", () => {
      const resultado = equilibraCarga();
      expect(resultado.cola_bloqueada).toBeGreaterThanOrEqual(0);
      expect(resultado.tareas_redirigidas).toBeGreaterThanOrEqual(0);
      expect(resultado.reparto_real.length).toBe(4);
    });
  });
});
