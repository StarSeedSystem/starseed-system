// @vitest-environment jsdom
/** El motor predeterminado del OS (Z-Image) llega a una petición normal de UNA imagen. Sin red: fetch y neuronas simulados. */
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ neuronas: [] as unknown[] }));
vi.mock("@/lib/neurons/neurons", () => ({ listNeurons: async () => h.neuronas }));

import { generateImage, MEDIA_PREFS_KEY } from "../media-gen";
import { MODELO_IMAGEN_PREDETERMINADO } from "@/lib/imagenes/modelos";

const LOCAL = "http://pc:9071";
const pc = (imagenes: Record<string, unknown> = {}) => ({
  id: "pc",
  capabilities: {
    gpuVendor: "NVIDIA",
    imagenes: {
      endpoint: LOCAL, modelos: ["sd15", MODELO_IMAGEN_PREDETERMINADO], motores: ["sdcpp", "comfyui"],
      vramGB: 16, ramLibreGB: 16, ...imagenes,
    },
  },
});

const red = vi.fn();
const esLocal = (u: unknown) => String(u).startsWith(LOCAL);
const locales = () => red.mock.calls.filter(([u]) => esLocal(u));
const web = () => new Response("x", { headers: { "content-type": "image/png" } });

beforeEach(() => {
  localStorage.clear();
  h.neuronas = [pc()];
  red.mockReset();
  red.mockImplementation(async (u: unknown) => (esLocal(u) ? new Response(JSON.stringify({ base64: "QUJD" })) : web()));
  vi.stubGlobal("fetch", red);
});

describe("generateImage con el motor predeterminado del OS", () => {
  it("sin motor elegido usa Z-Image en la neurona que lo tiene, con el tamaño y la semilla pedidos", async () => {
    const r = await generateImage({ prompt: "un faro", width: 1280, height: 720, seed: 7 });
    expect(r).toMatchObject({ ok: true, provider: "neuronas", url: "data:image/png;base64,QUJD" });
    expect(JSON.parse(locales()[0][1].body)).toMatchObject({ modelo: MODELO_IMAGEN_PREDETERMINADO, ancho: 1280, alto: 720, semilla: 7 });
    expect(red).toHaveBeenCalledTimes(1);
  });

  it("si nadie lo tiene listo (sin instalar, ocupada o sin GPU que llegue), sigue la web gratis", async () => {
    for (const n of [pc({ modelos: ["sd15"] }), pc({ ocupada: true }), pc({ vramGB: 2 })]) {
      h.neuronas = [n];
      expect((await generateImage({ prompt: "un faro" })).provider).toBe("pollinations");
    }
    expect(locales()).toHaveLength(0);
  });

  it("respeta lo que la persona eligió: en la petición, en la cuenta o en esa neurona", async () => {
    expect((await generateImage({ prompt: "un faro", provider: "pollinations" })).provider).toBe("pollinations");
    localStorage.setItem(MEDIA_PREFS_KEY, JSON.stringify({ defaultImage: "pollinations" }));
    expect((await generateImage({ prompt: "un faro" })).provider).toBe("pollinations");
    localStorage.setItem(MEDIA_PREFS_KEY, JSON.stringify({ perNeuron: { pc: { image: "pollinations" } } }));
    expect((await generateImage({ prompt: "un faro", neuronId: "pc" })).provider).toBe("pollinations");
    expect(locales()).toHaveLength(0);
  });

  it("si la neurona no responde, la imagen sale igual por la web gratis y lo dice", async () => {
    red.mockImplementation(async (u: unknown) => (esLocal(u) ? new Response("no", { status: 500 }) : web()));
    const r = await generateImage({ prompt: "un faro" });
    expect(locales().length).toBeGreaterThan(0);
    expect(r).toMatchObject({ ok: true, provider: "pollinations" });
    expect(r.url).toContain("pollinations.ai");
  });
});
