import { describe, it, expect } from "vitest";
import { mediaPorVersion, mediaTotal, resenasDe, miResena, Resena } from "../resenas";

const mockResenas: Resena[] = [
  { paqueteId: "p1", version: "1.0.0", estrellas: 5, texto: "Genial", autor: "a1", fecha: 1000 },
  { paqueteId: "p1", version: "1.0.0", estrellas: 4, texto: "Bien", autor: "a2", fecha: 1001 },
  { paqueteId: "p1", version: "1.1.0", estrellas: 3, texto: "Ok", autor: "a1", fecha: 1002 },
];

describe("resenas.ts", () => {
  it("mediaPorVersion calcula la media correctamente", () => {
    expect(mediaPorVersion(mockResenas, "p1", "1.0.0")).toBe(4.5);
    expect(mediaPorVersion(mockResenas, "p1", "1.1.0")).toBe(3);
    expect(mediaPorVersion(mockResenas, "p1", "2.0.0")).toBeNull();
  });

  it("mediaTotal calcula la media global", () => {
    expect(mediaTotal(mockResenas, "p1")).toBe(4);
    expect(mediaTotal(mockResenas, "p2")).toBeNull();
  });

  it("resenasDe filtra por paquete y versión", () => {
    expect(resenasDe(mockResenas, "p1", "1.0.0")).toHaveLength(2);
    expect(resenasDe(mockResenas, "p1")).toHaveLength(3);
    expect(resenasDe(mockResenas, "p2")).toHaveLength(0);
  });

  it("miResena encuentra la reseña del autor", () => {
    expect(miResena(mockResenas, "p1", "1.0.0", "a1")?.estrellas).toBe(5);
    expect(miResena(mockResenas, "p1", "1.0.0", "a3")).toBeUndefined();
  });
});
