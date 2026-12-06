import { describe, it, expect } from "vitest";
import { pruebaConmutacionCapacidad } from "@/lib/sistemas/conmutacion-capacidad";

describe("pruebaConmutacionCapacidad", () => {
  it("devuelve un objeto con los campos esperados", () => {
    const resultado = pruebaConmutacionCapacidad();
    expect(resultado).toHaveProperty("nodos_saturados");
    expect(resultado).toHaveProperty("nodos_alternativos");
    expect(resultado).toHaveProperty("tiempo_conmutacion_ms");
    expect(resultado).toHaveProperty("mensajes_perdidos");
    expect(resultado).toHaveProperty("mensajes_duplicados");
    expect(resultado).toHaveProperty("capacidad_utilizada_final");
  });

  it("mensajes_perdidos es 0", () => {
    const resultado = pruebaConmutacionCapacidad();
    expect(resultado.mensajes_perdidos).toBe(0);
  });

  it("nodos_saturados incluye un nodo al 95% de capacidad", () => {
    const resultado = pruebaConmutacionCapacidad();
    expect(resultado.nodos_saturados).toHaveLength(1);
    const nodo = resultado.nodos_saturados[0];
    expect(nodo).toHaveProperty("id");
    expect(nodo.capacidad_utilizada).toBeCloseTo(95, 1);
  });

  it("nodos_alternativos tienen capacidad disponible > 20%", () => {
    const resultado = pruebaConmutacionCapacidad();
    for (const nodo of resultado.nodos_alternativos) {
      expect(nodo.capacidad_disponible).toBeGreaterThan(20);
    }
  });
});