import { describe, it, expect, vi } from "vitest";
import { idDeTarea, registrarEnvio } from "../id-idempotente";

describe("idDeTarea e idempotencia", () => {
  it("genera el mismo id para mismas entradas y distintos para distintas", () => {
    const id1 = idDeTarea("sesion1", "llamada1");
    const id2 = idDeTarea("sesion1", "llamada1");
    const id3 = idDeTarea("sesion1", "llamada2");
    
    expect(id1).toBe(id2);
    expect(id1).not.toBe(id3);
    expect(id1).toHaveLength(32);
  });

  it("maneja correctamente el separador para evitar colisiones", () => {
    // 'a' + '\u0000' + 'bc' vs 'ab' + '\u0000' + 'c'
    const id1 = idDeTarea("a", "bc");
    const id2 = idDeTarea("ab", "c");
    expect(id1).not.toBe(id2);
  });

  it("registrarEnvio es idempotente y llama a crear solo una vez", () => {
    const indice = new Map<string, string>();
    const crear = vi.fn(() => "nuevo-id");
    
    const res1 = registrarEnvio(indice, "s", "c", crear);
    const res2 = registrarEnvio(indice, "s", "c", crear);
    
    expect(res1).toBe("nuevo-id");
    expect(res2).toBe("nuevo-id");
    expect(crear).toHaveBeenCalledTimes(1);
  });

  it("limita el índice a 5000 entradas descartando la más antigua", () => {
    const indice = new Map<string, string>();
    // Llenar hasta el límite
    for (let i = 0; i < 5000; i++) {
      indice.set(`id${i}`, `val${i}`);
    }
    
    const primeraClave = indice.keys().next().value; // "id0"
    
    // Agregar uno más
    registrarEnvio(indice, "s", "c", () => "nuevo");
    
    expect(indice.size).toBe(5000);
    expect(indice.has(primeraClave!)).toBe(false);
  });
});
