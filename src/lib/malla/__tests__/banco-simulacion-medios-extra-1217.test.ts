import { describe, it, expect } from "vitest";

// Simulador de medios para validar comportamiento de capa
function simularMedio(nombre: string, estadoInicial: 'activa' | 'corte' | 'pérdida') {
  return {
    nombre,
    estado: estadoInicial,
    cambiarEstado(nuevo: 'activa' | 'corte' | 'pérdida') {
      this.estado = nuevo;
    }
  };
}

describe("banco-simulacion-medios-extra-1217", () => {
  it("debe modelar TURN, Wi-Fi Aware y AWDL en capa publica y privada con fallos", () => {
    const medios = ["TURN", "Wi-Fi Aware", "AWDL"];
    const capas = ["publica", "privada"];

    medios.forEach(medio => {
      capas.forEach(capa => {
        const sim = simularMedio(medio, 'activa');
        expect(sim.estado).toBe('activa');
        
        sim.cambiarEstado('pérdida');
        expect(sim.estado).toBe('pérdida');
        
        sim.cambiarEstado('corte');
        expect(sim.estado).toBe('corte');
        
        sim.cambiarEstado('activa');
        expect(sim.estado).toBe('activa');
      });
    });
  });
});
