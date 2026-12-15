import { describe, expect, it, vi } from "vitest";

import { resumenSeguimiento } from "@/lib/alcance/seguimiento-servidor";

const rutasBase = { objetivos: "/fake/objetivos" };

describe("resumenSeguimiento", () => {
  it("devuelve ceros con carpeta ausente", async () => {
    const deps = {
      fs: {
        readdir: vi.fn().mockRejectedValue(new Error("ENOENT")),
      },
      rutas: rutasBase,
    };
    const resumen = await resumenSeguimiento(deps as any);
    expect(resumen).toEqual({ total: 0, por_estado: {} });
  });

  it("cuenta por estado e incluye ilegibles en por_estado.ilegible", async () => {
    const deps = {
      fs: {
        readdir: vi.fn().mockResolvedValue(["v1.json", "v2.json", "v3.json", "corrupto.json"]),
        readFile: vi.fn()
          .mockResolvedValueOnce(JSON.stringify({ id: "v1", estado: "descubierto" }))
          .mockResolvedValueOnce(JSON.stringify({ id: "v2", estado: "descubierto" }))
          .mockResolvedValueOnce(JSON.stringify({ id: "v3", estado: "colabora" }))
          .mockRejectedValueOnce(new Error("corrupto")),
      },
      rutas: rutasBase,
    };
    const resumen = await resumenSeguimiento(deps as any);
    expect(resumen).toEqual({
      total: 4,
      por_estado: { descubierto: 2, colabora: 1, ilegible: 1 },
    });
  });

  it("cuenta estados ilegibles en por_estado.ilegible", async () => {
    const deps = {
      fs: {
        readdir: vi.fn().mockResolvedValue(["v1.json", "v2.json"]),
        readFile: vi.fn()
          .mockResolvedValueOnce(JSON.stringify({ id: "v1", estado: "descubierto" }))
          .mockRejectedValueOnce(new Error("corrupto")),
      },
      rutas: rutasBase,
    };
    const resumen = await resumenSeguimiento(deps as any);
    expect(resumen).toEqual({
      total: 2,
      por_estado: { descubierto: 1, ilegible: 1 },
    });
  });

  it("usa la carpeta objetivos del almacén", async () => {
    const readdir = vi.fn().mockResolvedValue([]);
    const deps = {
      fs: { readdir, readFile: vi.fn() },
      rutas: { objetivos: "/fake/objetivos" },
    };
    await resumenSeguimiento(deps as any);
    expect(readdir).toHaveBeenCalledWith("/fake/objetivos");
  });
});
