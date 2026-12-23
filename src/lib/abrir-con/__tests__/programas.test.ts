/** ABR1223 ↔ CMP1223A · la ventana ofrece los programas de otros sistemas y les entrega bien el archivo. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  sistema: "macos",
  abrir: vi.fn(async (_f: unknown, _a: unknown) => ({ ok: true })),
  neuronas: vi.fn(async (): Promise<unknown[]> => []),
}));
vi.mock("@/lib/compat", async (original) => ({
  ...(await original<typeof import("@/lib/compat")>()),
  sistemaDelAparato: () => m.sistema,
  abrirConForma: m.abrir,
}));
vi.mock("@/lib/neurons/neurons", () => ({ listNeurons: m.neuronas }));

import { abrirConForma, formasPara, saleDelAparato } from "../formas";

const forma = (motor: string) => ({ motor, titulo: motor, estado: "listo" as const, motivo: "" });
beforeEach(() => vi.clearAllMocks());

describe("programas de otros sistemas en «Abrir con»", () => {
  it("sin registrar nada, un guion ofrece el Linux integrado y un documento no ofrece programas", async () => {
    const f = await formasPara({ nombre: "hola.sh" });
    expect(f[0]).toMatchObject({ motor: "linux-integrado", estado: "listo" });
    expect(saleDelAparato(f[0])).toBe(false);
    expect(await formasPara({ nombre: "carta.docx" })).toEqual([]);
    expect(m.neuronas).toHaveBeenCalledTimes(1);
  });
  it("lo instalable trae su página oficial", async () => {
    expect((await formasPara({ nombre: "a.exe" }))[0]).toMatchObject({ motor: "wine", estado: "instalable", enlace: expect.stringMatching(/^https:/) });
  });
  it("ofrece otra neurona encendida con ese sistema, y cuenta como salir del aparato", async () => {
    const n = (id: string, platform: string, online: boolean, isThisDevice = false) => ({ id, name: id, online, isThisDevice, capabilities: { platform } });
    m.neuronas.mockResolvedValue([n("apagada", "Windows", false), n("esta", "Windows", true, true), n("Taller", "Windows", true)]);
    const f = (await formasPara({ nombre: "a.exe" })).find((x) => x.motor === "otra-neurona")!;
    expect(f.lugar).toEqual({ tipo: "neurona", id: "Taller", nombre: "Taller" });
    expect(saleDelAparato(f)).toBe(true);
  });
  it("si las neuronas fallan, lo de este aparato sale igual", async () => {
    m.neuronas.mockRejectedValue(new Error("sin red"));
    expect((await formasPara({ nombre: "a.exe" })).length).toBeGreaterThan(0);
  });
  it("el Linux integrado recibe los bytes; un sistema entero va por su ruta y no se lee", async () => {
    const blob = new Blob(["x"]);
    const leer = vi.fn(async () => blob);
    await abrirConForma(forma("linux-integrado"), { nombre: "a.sh", ruta: "/d/a.sh", leer });
    expect(m.abrir.mock.calls[0][1]).toEqual({ nombre: "a.sh", ruta: undefined, blob });
    await abrirConForma(forma("qemu"), { nombre: "s.iso", ruta: "/d/s.iso", leer });
    expect(m.abrir.mock.calls[1][1]).toEqual({ nombre: "s.iso", ruta: "/d/s.iso", blob: undefined });
    expect(leer).toHaveBeenCalledTimes(1);
  });
});
