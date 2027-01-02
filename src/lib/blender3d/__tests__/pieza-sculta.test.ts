import { afterEach, describe, expect, it, vi } from "vitest";
import { MotorParado, abrirMotorSculta, crearPieza, extraerCodigo, type DepsPieza, type PiezaHecha } from "../pieza-sculta";
import { listActionNames } from "@/lib/aurora/actions";
import { catalogoDeclarado } from "@/lib/agentes/taller";
import { aPaqueteBiblioteca, herramientaPorId } from "@/lib/protomolecula/catalogo-herramientas";

const CODIGO = 'units("mm")\np = box(80,40,8) | cut(cyl(10,20))';
const PIEZA: PiezaHecha = {
  partes: { p: { watertight: true, volume: 23000, size: [80, 40, 8] } }, avisos: [],
  archivos: { glb: new Uint8Array([1]), stl: new Uint8Array([2]) },
};
function montar(construir: (codigo: string, formatos: string[]) => Promise<PiezaHecha>, texto: string | null = "```\n" + CODIGO + "\n```") {
  const cerrar = vi.fn(), entregar = vi.fn(async (_: File[]) => undefined), pedirCodigo = vi.fn(async (_s: string, _p: string) => texto);
  const abrirMotor = vi.fn(async () => ({ guia: "GUIA", construir, cerrar }));
  return { cerrar, entregar, pedirCodigo, abrirMotor, deps: { abrirMotor, pedirCodigo, entregar } satisfies DepsPieza };
}
afterEach(() => vi.unstubAllGlobals());

describe("crearPieza", () => {
  const ctx = { onStatus: vi.fn() };

  it("entrega el modelo para verlo primero y el formato pedido, con sus medidas", async () => {
    const construir = vi.fn(async () => PIEZA);
    const m = montar(construir);
    const r = await crearPieza({ descripcion: "Una placa con agujero", formato: "STL" }, ctx, m.deps);
    expect(r.ok).toBe(true);
    expect(r.message).toContain("80 × 40 × 8 mm, 23 cm³");
    expect(construir).toHaveBeenCalledWith(CODIGO, ["glb", "stl"]);
    expect(m.entregar.mock.calls[0][0].map((f) => f.name)).toEqual(["una-placa-con-agujero.glb", "una-placa-con-agujero.stl"]);
    expect(m.pedirCodigo.mock.calls[0][0]).toContain("GUIA");
    expect(m.cerrar).toHaveBeenCalled();
  });

  it("si el motor rechaza el código, el modelo lo corrige con el motivo", async () => {
    let n = 0;
    const m = montar(async () => { if (!n++) throw new Error("line 2: expected ')'"); return PIEZA; });
    expect((await crearPieza({ descripcion: "placa" }, ctx, m.deps)).ok).toBe(true);
    expect(m.pedirCodigo.mock.calls[1][1]).toContain("expected ')'");
  });

  it("no entrega nunca una pieza abierta y se rinde a los tres intentos", async () => {
    const m = montar(async () => ({ ...PIEZA, partes: { p: { watertight: false, volume: 0, size: [1, 1, 1] } } }));
    expect((await crearPieza({ descripcion: "placa" }, ctx, m.deps)).ok).toBe(false);
    expect(m.pedirCodigo).toHaveBeenCalledTimes(3);
    expect(m.entregar).not.toHaveBeenCalled();
  });

  it("si el motor se para no reintenta", async () => {
    const m = montar(async () => { throw new MotorParado("La detuve."); });
    expect(await crearPieza({ descripcion: "placa" }, ctx, m.deps)).toEqual({ ok: false, message: "La detuve." });
    expect(m.pedirCodigo).toHaveBeenCalledTimes(1);
  });

  it("si no se puede abrir el resultado lo dice, sin culpar al código ni gastar otro intento", async () => {
    const m = montar(async () => PIEZA);
    m.entregar.mockRejectedValue(new Error("sin sitio"));
    const r = await crearPieza({ descripcion: "placa" }, ctx, m.deps);
    expect(r).toMatchObject({ ok: false, message: expect.stringContaining("no pude abrirla") });
    expect(m.pedirCodigo).toHaveBeenCalledTimes(1);
    expect(m.cerrar).toHaveBeenCalled();
  });

  it("sin descripción o con un formato que no sabe escribir no descarga nada", async () => {
    const m = montar(async () => PIEZA);
    expect((await crearPieza({}, ctx, m.deps)).ok).toBe(false);
    expect((await crearPieza({ descripcion: "placa", formato: "fbx" }, ctx, m.deps)).message).toContain("fbx");
    expect(m.abrirMotor).not.toHaveBeenCalled();
  });
});

describe("motor y accesos", () => {
  it("donde no cabe lo explica y no descarga", async () => {
    const red = vi.fn(); vi.stubGlobal("fetch", red); vi.stubGlobal("Worker", undefined);
    await expect(abrirMotorSculta()).rejects.toThrow("otro de tus aparatos");
    expect(red).not.toHaveBeenCalled();
  });
  it("toda descarga lleva versión fija y huella, y sin red lo dice con su tamaño", async () => {
    const red = vi.fn(async (_u: string, _i: RequestInit) => { throw new TypeError("red"); });
    vi.stubGlobal("fetch", red); vi.stubGlobal("Worker", class {});
    await expect(abrirMotorSculta()).rejects.toThrow("3,1 MB");
    for (const [u, i] of red.mock.calls) { expect(u).toContain("sculta-3d@0.6.0/"); expect(i.integrity).toMatch(/^sha384-/); }
  });
  it("si el motor no carga, cierra su Worker", async () => {
    const terminate = vi.fn();
    vi.stubGlobal("fetch", async () => new Response(new Uint8Array([1])));
    vi.stubGlobal("Worker", class {
      onmessage: ((e: { data: unknown }) => void) | null = null;
      terminate = terminate;
      postMessage() { queueMicrotask(() => this.onmessage?.({ data: { ok: false, motivo: "wasm no válido" } })); }
    });
    await expect(abrirMotorSculta()).rejects.toThrow("wasm no válido");
    expect(terminate).toHaveBeenCalledTimes(1);
  });
  it("lee el código con o sin bloque", () => {
    expect(extraerCodigo("Aquí va:\n```sculta\n" + CODIGO + "\n```\nListo")).toBe(CODIGO);
    expect(extraerCodigo(CODIGO)).toBe(CODIGO);
  });
  it("se ofrece en Astraura, en el Taller y en la Biblioteca", () => {
    expect(listActionNames()).toContain("pieza_3d");
    expect(catalogoDeclarado().map((r) => r.id)).toContain("os:sculta-mcp");
    expect(aPaqueteBiblioteca(herramientaPorId("sculta")!).comingSoon).toBe(false);
  });
});
