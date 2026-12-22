import { afterEach, describe, it, expect, vi } from "vitest";
import { moleculaDesdeImagen, abrirEnProtomolecula } from "../editor";
import { PROTO_ORB_ABRIR_EVENT } from "../orbe-bus";
import { ATOMOS_PROPIOS, VISTAS_COMPONENTE } from "../atomos";
import { ID_EDITOR_IMAGENES, estiloDeImagen } from "../atomos/editor-imagenes";
import { borradorPublicacion, rutaBorrador } from "@/lib/publicacion/borrador";

describe("moleculaDesdeImagen", () => {
  it("debería crear una molécula válida para una url https", () => {
    const url = "https://example.com/image.png";
    const ahora = 1000;
    const m = moleculaDesdeImagen(url, ahora);
    expect(m.id).toContain("img-");
    expect(m.capas[0].referencia?.id).toBe(url);
    expect(m.creadaEn).toBe(ahora);
  });

  it("debería lanzar error para urls invalidas", () => {
    expect(() => moleculaDesdeImagen("javascript:alert(1)", 1000)).toThrow();
  });
});

describe("abrirEnProtomolecula", () => {
  it("debería disparar el evento al abrir", async () => {
    const url = "https://example.com/image.png";
    const dispatchEvent = vi.fn();
    (global as any).window = { dispatchEvent };
    await abrirEnProtomolecula.abrirProtomoleculaEditor(url);
    expect(dispatchEvent).toHaveBeenCalledWith(
      expect.objectContaining({ type: PROTO_ORB_ABRIR_EVENT })
    );
    delete (global as any).window;
  });
});

describe("abrirEnProtomolecula · resultado honesto (IMG1011C)", () => {
  const url = "https://example.com/image.png";
  const montar = (atendida: boolean, open: unknown, setItem?: () => void) => {
    const datos = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => datos.get(k) ?? null, setItem: setItem ?? ((k: string, v: string) => void datos.set(k, v)), removeItem: (k: string) => void datos.delete(k) });
    vi.stubGlobal("window", { dispatchEvent: () => !atendida, open: vi.fn(() => open) });
    return datos;
  };
  afterEach(() => vi.unstubAllGlobals());

  it("orbe apagada: abre la página de la molécula; pestaña bloqueada: lo dice", async () => {
    montar(false, {});
    expect(await abrirEnProtomolecula.abrirProtomoleculaEditor(url)).toEqual({ ok: true });
    expect((window.open as any).mock.calls[0][0]).toBe(`/protomolecula?molecula=${encodeURIComponent(moleculaDesdeImagen(url, 1).id)}`);
    montar(false, null);
    expect(await abrirEnProtomolecula.abrirProtomoleculaEditor(url)).toMatchObject({ ok: false });
  });

  it("orbe encendida: no abre pestaña y conserva los ajustes de una imagen ya abierta", async () => {
    const datos = montar(true, {});
    await abrirEnProtomolecula.abrirProtomoleculaEditor(url);
    const clave = [...datos.keys()].find((k) => k.endsWith(moleculaDesdeImagen(url, 1).id))!;
    const editada = JSON.stringify({ ...JSON.parse(datos.get(clave)!), valores: { "x::brillo": 150 } });
    datos.set(clave, editada);
    expect(await abrirEnProtomolecula.abrirProtomoleculaEditor(url)).toEqual({ ok: true });
    expect(datos.get(clave)).toBe(editada);
    expect(window.open).not.toHaveBeenCalled();
  });

  it("si no cabe en el almacén o la URL no vale, falla con motivo", async () => {
    montar(true, {}, () => { throw new Error("lleno"); });
    expect(await abrirEnProtomolecula.abrirProtomoleculaEditor(url)).toMatchObject({ ok: false });
    expect(await abrirEnProtomolecula.abrirProtomoleculaEditor("javascript:alert(1)")).toMatchObject({ ok: false });
  });

  it("el átomo existe, tiene vista y acota sus valores", () => {
    expect(ATOMOS_PROPIOS.map((a) => a.herramientaId)).toContain(ID_EDITOR_IMAGENES);
    expect(VISTAS_COMPONENTE[ID_EDITOR_IMAGENES]).toBeTypeOf("function");
    expect(estiloDeImagen({ brillo: 900, contraste: "x", giro: 90 })).toEqual({ filter: "brightness(200%) contrast(100%) saturate(100%)", transform: "rotate(90deg)" });
  });
});

describe("borrador de publicación", () => {
  it("/publish recupera la URL intacta tras descodificar dos veces, y una imagen local se rechaza", async () => {
    const imagen = { url: "https://p.test/un%20%22faro%22?seed=1", titulo: "Imagen: faro", atribucion: "Web gratis" };
    const crudo = new URL(rutaBorrador(imagen), "https://os.test").searchParams.get("attach")!;
    expect(JSON.parse(decodeURIComponent(crudo)).url).toBe(imagen.url);
    expect(await borradorPublicacion({ ...imagen, url: "data:image/png;base64,x" })).toMatchObject({ ok: false });
  });
});
