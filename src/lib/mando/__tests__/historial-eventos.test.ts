import { describe, it, expect } from "vitest";
import { resumirHistorial } from "../historial-eventos";

describe("resumirHistorial", () => {
  it("debe retornar valores por defecto ante entrada nula o corrupta", () => {
    const ahora = Date.now();
    const resultado = resumirHistorial(null, ahora);
    expect(resultado.partes).toBe(0);
    expect(resultado.eventos).toBe(0);
    expect(resultado.bytes).toBe(0);
    expect(resultado.texto).toBe("Aún no hay historial guardado.");
  });

  it("debe sumar correctamente los datos de las partes", () => {
    const indice = {
      partes: [
        { bytes: 1024, conservadas: 10, desde: "2026-12-01", hasta: "2026-12-02" },
        { bytes: 2048, conservadas: 20, desde: "2026-12-03", hasta: "2026-12-04" },
      ]
    };
    const ahora = new Date("2026-12-05T12:00:00Z").getTime();
    const resultado = resumirHistorial(indice, ahora);
    expect(resultado.partes).toBe(2);
    expect(resultado.eventos).toBe(30);
    expect(resultado.bytes).toBe(3072);
    expect(resultado.desde).toBe("2026-12-01");
    expect(resultado.hasta).toBe("2026-12-04");
  });

  it("debe avisar si hay muchas partes", () => {
    const partes = Array(401).fill({ bytes: 100, conservadas: 1 });
    const resultado = resumirHistorial({ partes }, Date.now());
    expect(resultado.avisos).toContain("Hay muchas partes; conviene podar las antiguas, con tu permiso.");
  });

  it("debe avisar si la última pasada fue hace más de 2 días", () => {
    const ahora = new Date("2026-12-10T12:00:00Z").getTime();
    const indice = {
      partes: [
        { creada: "2026-12-07T10:00:00Z", conservadas: 1, bytes: 100 }
      ]
    };
    const resultado = resumirHistorial(indice, ahora);
    expect(resultado.avisos).toContain("La última pasada del historial fue hace más de 2 días.");
  });

  it("debe formatear los bytes correctamente", () => {
    const resultado = resumirHistorial({ partes: [{ bytes: 2.4 * 1024 * 1024, conservadas: 10 }] }, Date.now());
    expect(resultado.texto).toContain("2,4 MB");
  });

  it("debe ser tolerante a partes sin campos opcionales", () => {
    const indice = {
      partes: [
        { bytes: "100", conservadas: "10" } // números como texto
      ]
    };
    const resultado = resumirHistorial(indice, Date.now());
    expect(resultado.eventos).toBe(10);
    expect(resultado.bytes).toBe(100);
  });
});
