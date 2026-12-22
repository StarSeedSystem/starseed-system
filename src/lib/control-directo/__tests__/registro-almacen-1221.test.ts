/**
 * Almacén local cifrado del registro (FRE1221B).
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar).
 */
import { describe, expect, it } from "vitest";
import { AlmacenRegistro, type BackendRegistro, type OpcionesAlmacen } from "../registro-almacen";

const DIA = 86_400_000;
const T0 = Date.UTC(2026, 11, 20);

function memoria() {
  const mapa = new Map<string, unknown>();
  const backend: BackendRegistro = {
    leer: async (k) => mapa.get(k),
    crear: async (k, v) => {
      if (mapa.has(k)) throw new Error("ya existe");
      mapa.set(k, v);
    },
    escribir: async (k, v) => void mapa.set(k, v),
    borrar: async (k) => void mapa.delete(k),
    claves: async () => [...mapa.keys()],
  };
  return { mapa, backend };
}

const sesion = (id: string, t: number) => [
  JSON.stringify({ ev: "session", t, sesion: id }),
  JSON.stringify({ ev: "run_done", t: t + 5000, sesion: id, final: "done", tokens: null, costeUsd: null }),
];

function nuevo(extra: Partial<OpcionesAlmacen> = {}) {
  const m = memoria();
  const opciones: OpcionesAlmacen = { backend: m.backend, historial: { guardar: true, dias: 14 }, ahora: () => T0, ...extra };
  return { ...m, opciones, almacen: new AlmacenRegistro(opciones) };
}

const texto = (v: unknown) => new TextDecoder().decode((v as { datos: ArrayBuffer }).datos);

describe("AlmacenRegistro", () => {
  it("guarda y lee las mismas líneas, sin texto en claro y con clave no exportable", async () => {
    const { almacen, mapa } = nuevo();
    expect(await almacen.guardar(sesion("a", T0))).toEqual({ ok: true });
    expect((await almacen.leer("a"))?.lineas).toEqual(sesion("a", T0));
    expect(texto(mapa.get("sesion:a"))).not.toContain("run_done");
    expect((mapa.get("clave") as CryptoKey).extractable).toBe(false);
    expect(await almacen.listar()).toMatchObject([{ id: "a", fecha: T0, estado: "done", duracionMs: 5000 }]);
  });

  it("separa las sesiones que vienen en el mismo registro", async () => {
    const { almacen } = nuevo();
    await almacen.guardar([...sesion("a", T0 - DIA), ...sesion("b", T0)]);
    expect((await almacen.listar()).map((s) => s.id)).toEqual(["b", "a"]);
    expect((await almacen.leer("a"))?.lineas).toEqual(sesion("a", T0 - DIA));
  });

  it("caduca las sesiones más viejas que `dias`", async () => {
    let ahora = T0;
    const { almacen, mapa } = nuevo({ historial: { guardar: true, dias: 1 }, ahora: () => ahora });
    await almacen.guardar(sesion("vieja", T0));
    ahora = T0 + 2 * DIA;
    expect(await almacen.listar()).toEqual([]);
    expect(mapa.has("sesion:vieja")).toBe(false);
  });

  it("al pasar el tope borra la más antigua", async () => {
    const { almacen } = nuevo({ tope: 2 });
    for (const [i, id] of ["a", "b", "c"].entries()) await almacen.guardar(sesion(id, T0 + i));
    expect((await almacen.listar()).map((s) => s.id)).toEqual(["c", "b"]);
  });

  it("borra una sesión y borra todo, incluida la clave", async () => {
    const { almacen, mapa } = nuevo();
    await almacen.guardar([...sesion("a", T0), ...sesion("b", T0 + 1)]);
    await almacen.borrar("a");
    expect((await almacen.listar()).map((s) => s.id)).toEqual(["b"]);
    await almacen.borrarTodo();
    expect(await almacen.listar()).toEqual([]);
    expect(mapa.size).toBe(0);
  });

  it("dos almacenes a la vez comparten una sola clave", async () => {
    const { almacen, opciones } = nuevo();
    const otro = new AlmacenRegistro(opciones);
    await Promise.all([almacen.guardar(sesion("a", T0)), otro.guardar(sesion("b", T0 + 1))]);
    expect((await almacen.listar()).map((s) => s.id)).toEqual(["b", "a"]);
  });

  it("sin WebCrypto no guarda nada y lo dice", async () => {
    const { almacen, mapa } = nuevo({ subtle: null });
    expect(await almacen.guardar(sesion("a", T0))).toEqual({ ok: false, motivo: expect.stringContaining("WebCrypto") });
    expect(mapa.size).toBe(0);
  });

  it("no guarda con el historial apagado, y un fallo del disco no lanza", async () => {
    const apagado = nuevo({ historial: { guardar: false, dias: 14 } });
    expect((await apagado.almacen.guardar(sesion("a", T0))).ok).toBe(false);
    expect(apagado.mapa.size).toBe(0);
    const { backend } = memoria();
    const roto = nuevo({ backend: { ...backend, escribir: async () => Promise.reject(new Error("lleno")) } });
    expect((await roto.almacen.guardar(sesion("a", T0))).ok).toBe(false);
  });
});
