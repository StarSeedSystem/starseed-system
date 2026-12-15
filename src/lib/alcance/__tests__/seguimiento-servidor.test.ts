import { describe, it, expect, vi } from "vitest";
import { resumenSeguimiento } from "../seguimiento-servidor";
import * as fs from "node:fs/promises";
import * as os from "node:os";

vi.mock("node:fs/promises");
vi.mock("node:os", () => ({
  homedir: () => "/home/user"
}));

describe("resumenSeguimiento", () => {
  it("devuelve el resumen correcto con vínculos de prueba", async () => {
    const mockFiles = ["a.json", "b.json", "c.json"];
    vi.mocked(fs.readdir).mockResolvedValue(mockFiles as any);
    
    // Mock leerJson (readFile)
    const data = [
      { estado: "descubierto" },
      { estado: "descubierto" },
      { estado: "colabora" }
    ];
    vi.mocked(fs.readFile).mockImplementation((ruta) => {
      const path = ruta.toString();
      if (path.endsWith("a.json")) return Promise.resolve(JSON.stringify(data[0]));
      if (path.endsWith("b.json")) return Promise.resolve(JSON.stringify(data[1]));
      if (path.endsWith("c.json")) return Promise.resolve(JSON.stringify(data[2]));
      return Promise.reject("File not found");
    });

    const resultado = await resumenSeguimiento();
    expect(resultado.total).toBe(3);
    expect(resultado.por_estado).toEqual({
      descubierto: 2,
      colabora: 1
    });
  });

  it("devuelve ceros si la carpeta no existe", async () => {
    vi.mocked(fs.readdir).mockRejectedValue(new Error("ENOENT"));
    const resultado = await resumenSeguimiento();
    expect(resultado.total).toBe(0);
    expect(resultado.por_estado).toEqual({});
  });
});
