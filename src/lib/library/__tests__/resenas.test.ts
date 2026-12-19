import { describe, it, expect } from "vitest";
import { calcularMedia, resenasDe, Resena } from "../resenas";

describe("reseñas", () => {
  const mockResenas: Resena[] = [
    { paqueteId: "p1", version: "1.0.0", estrellas: 5, texto: "genial", autor: "a1", fecha: 1000 },
    { paqueteId: "p1", version: "1.0.0", estrellas: 3, texto: "ok", autor: "a2", fecha: 1001 },
    { paqueteId: "p1", version: "1.1.0", estrellas: 4, texto: "bien", autor: "a3", fecha: 1002 },
    { paqueteId: "p2", version: "1.0.0", estrellas: 2, texto: "malo", autor: "a4", fecha: 1003 },
  ];

  it("calcula media correctamente", () => {
    expect(calcularMedia([])).toBeNull();
    expect(calcularMedia(mockResenas.slice(0, 2))).toBe(4);
    expect(calcularMedia([mockResenas[0]])).toBe(5);
  });

  it("filtra por paquete", () => {
    const res = resenasDe(mockResenas, "p1");
    expect(res).toHaveLength(3);
    expect(res.every((r) => r.paqueteId === "p1")).toBe(true);
  });

  it("filtra por paquete y version", () => {
    const res = resenasDe(mockResenas, "p1", "1.0.0");
    expect(res).toHaveLength(2);
    expect(res.every((r) => r.version === "1.0.0")).toBe(true);
  });
});
