import { describe, expect, it, vi } from "vitest";
import { MODELOS_IMAGEN } from "@/lib/imagenes/modelos";
import { WAN22_5B, elegirAparatoVideo, type AparatoVideo } from "@/lib/imagenes/modelos-video";
import { rutaDe } from "@/lib/creacion/registro";
import { generarVideoWan, grafoWan } from "../video-wan";

const GB = 1024 ** 3;
const aparato = (x: Partial<AparatoVideo>): AparatoVideo => ({ url: "http://a:8188", nombre: "A", tipo: "cuda", vramGB: 24, faltan: [], ...x });
const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status });

/** ComfyUI de mentira: memoria, archivos instalados y lo que contesta el historial. */
function comfy(o: { vram?: number; tiene?: boolean; historial?: unknown } = {}) {
  return async (ruta: string): Promise<Response> => {
    if (ruta === "/system_stats") return json({ devices: [{ name: "RTX", type: "cuda", vram_total: (o.vram ?? 24) * GB, vram_free: GB }] });
    const nodo = /^\/object_info\/(\w+)/.exec(ruta)?.[1];
    const a = { UNETLoader: ["unet_name", 0], CLIPLoader: ["clip_name", 1], VAELoader: ["vae_name", 2] }[nodo ?? ""] as [string, number] | undefined;
    if (nodo && a) return json({ [nodo]: { input: { required: { [a[0]]: [o.tiene === false ? [] : [WAN22_5B.archivos[a[1]].nombre]] } } } });
    if (ruta === "/upload/image") return json({ name: "foto.png", subfolder: "", type: "input" });
    if (ruta === "/prompt") return json({ prompt_id: "v1" });
    if (ruta === "/history/v1") return json(o.historial ?? { v1: { status: { status_str: "success" }, outputs: { "11": { images: [{ filename: "starseed_1.mp4", subfolder: "video", type: "output" }], animated: [true] } } } });
    return json({}, 404);
  };
}
function red(hosts: Record<string, ReturnType<typeof comfy>>) {
  return vi.fn(async (url: RequestInfo | URL, _init?: RequestInit) => {
    const u = new URL(String(url));
    const h = hosts[u.host];
    if (!h) throw new TypeError("sin conexión");
    return h(u.pathname);
  });
}
const rapido = { reloj: { ahora: () => 0, esperar: async () => {} } };
const cuerpoPrompt = (f: ReturnType<typeof red>) => JSON.parse(String(f.mock.calls.find((c) => String(c[0]).endsWith("/prompt"))![1]!.body)).prompt;

describe("elegirAparatoVideo", () => {
  it("con 24 GB (23,6 declarados) hace 720p; con 8 GB, en pequeño; en vertical gira los lados", () => {
    expect(elegirAparatoVideo([aparato({ vramGB: 23.6 })])).toMatchObject({ ok: true, tamano: { ancho: 1280, alto: 704 } });
    expect(elegirAparatoVideo([aparato({ vramGB: 7.99 })])).toMatchObject({ ok: true, tamano: { ancho: 832, alto: 480 } });
    expect(elegirAparatoVideo([aparato({})], true)).toMatchObject({ tamano: { ancho: 704, alto: 1280 } });
  });
  it("prefiere otro aparato propio si es el que puede con 720p o el que tiene el modelo", () => {
    const lejos = aparato({ nombre: "Lejos" });
    expect(elegirAparatoVideo([aparato({ vramGB: 8 }), lejos])).toMatchObject({ aparato: { nombre: "Lejos" } });
    expect(elegirAparatoVideo([aparato({ faltan: WAN22_5B.archivos }), lejos])).toMatchObject({ aparato: { nombre: "Lejos" } });
  });
  it("explica por qué no se puede: nadie contesta, no cabe o falta el modelo con su tamaño", () => {
    expect(elegirAparatoVideo([])).toMatchObject({ ok: false, motivo: expect.stringContaining("No contesta ninguno") });
    for (const a of [aparato({ tipo: "cpu", vramGB: 64 }), aparato({ vramGB: 4 }), aparato({ tipo: "mps", vramGB: 8 }), aparato({ vramGB: null })])
      expect(elegirAparatoVideo([a])).toMatchObject({ ok: false, motivo: expect.stringContaining("no cabe") });
    expect(elegirAparatoVideo([aparato({ faltan: WAN22_5B.archivos })])).toMatchObject({ ok: false, motivo: expect.stringContaining("16,9 GB"), descargar: WAN22_5B.archivos });
  });
});

describe("grafoWan", () => {
  it("pide 4n + 1 fotogramas, acota la duración y solo enlaza nodos que existen", () => {
    for (const [segundos, length] of [[1, 25], [5, 121], [99, 121], [NaN, 121]]) {
      const g = grafoWan({ prompt: "mar", segundos, semilla: 1, tamano: { ancho: 832, alto: 480 } });
      expect(g["7"].inputs).toMatchObject({ length, width: 832, height: 480 });
      expect(g["7"].inputs.start_image).toBeUndefined();
      for (const n of Object.values(g)) for (const v of Object.values(n.inputs)) if (Array.isArray(v)) expect(g[v[0]]).toBeDefined();
    }
  });
});

describe("generarVideoWan", () => {
  it("si este aparato no tiene ComfyUI, lo hace en otro y devuelve el vídeo", async () => {
    const f = red({ "pc:8188": comfy() });
    const r = await generarVideoWan({ prompt: "mar", semilla: 7 }, [{ url: "http://127.0.0.1:8188", nombre: "Este" }, { url: "http://pc:8188/", nombre: "Mi PC" }], f, rapido);
    expect(r).toMatchObject({ ok: true, aparato: "Mi PC", url: "http://pc:8188/view?filename=starseed_1.mp4&subfolder=video&type=output" });
    expect(cuerpoPrompt(f)["8"].inputs.seed).toBe(7);
  });
  it("sube la imagen y la anima", async () => {
    const f = red({ "pc:8188": comfy() });
    await generarVideoWan({ prompt: "mar", imagen: new Blob(["x"], { type: "image/png" }) }, [{ url: "http://pc:8188", nombre: "Mi PC" }], f, rapido);
    const g = cuerpoPrompt(f);
    expect(g["12"].inputs.image).toBe("foto.png");
    expect(g["7"].inputs.start_image).toEqual(["12", 0]);
  });
  it("sin el modelo no envía nada y dice qué falta", async () => {
    const f = red({ "pc:8188": comfy({ tiene: false }) });
    const r = await generarVideoWan({ prompt: "mar" }, [{ url: "http://pc:8188", nombre: "Mi PC" }], f, rapido);
    expect(r).toMatchObject({ ok: false, descargar: WAN22_5B.archivos });
    expect(f.mock.calls.some((c) => String(c[0]).endsWith("/prompt"))).toBe(false);
  });
  it("si ComfyUI se queda sin memoria lo dice en el acto, sin esperar al tope", async () => {
    const historial = { v1: { status: { status_str: "error", messages: [["execution_error", { exception_message: "CUDA out of memory\n" }]] }, outputs: {} } };
    const r = await generarVideoWan({ prompt: "mar" }, [{ url: "http://pc:8188", nombre: "Mi PC" }], red({ "pc:8188": comfy({ historial }) }), rapido);
    expect(r).toMatchObject({ ok: false, motivo: expect.stringContaining("CUDA out of memory") });
  });
});

it("se ofrece en el Centro de Creación y no se cuela como modelo de imagen", () => {
  expect(rutaDe("video-ia")).toBe("/habilidades#generar-video");
  expect(MODELOS_IMAGEN.some((m) => m.id === WAN22_5B.id)).toBe(false);
});
