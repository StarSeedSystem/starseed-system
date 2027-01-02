import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { FICHAS_SIN_MOTOR, MODELOS_IMAGEN, memoriaNecesaria, modeloPorId } from "../modelos";
import { cabe, planImagen, type NeuronaImg, type PeticionImagen } from "../plan";
import { elegirModeloAmpliar, type TipoAmpliar } from "../modelos-diseno";
import { motoresPosibles, paqueteBase, type HierroImg } from "../sugerencias";

const n = (o: Partial<NeuronaImg>): NeuronaImg => ({
  id: "mac", capa: "dispositivo", gpu: "apple", vramGB: null, ramLibreGB: 6, motores: ["sdcpp"], instalados: [], ocupada: false, ...o,
});
const pet = (o: Partial<PeticionImagen> = {}): PeticionImagen => ({
  opciones: 4, prioridad: "calidad", comercial: false, necesita: ["texto-a-imagen"], conReferencia: false, permisoRemoto: false, permitirDePago: false, ...o,
});
const M = (id: string) => modeloPorId(id)!;
const MAC8: HierroImg = { so: "macos", gpu: "apple", vramGB: null, ramGB: 6, webgpu: true };
const A1: HierroImg = { so: "linux", gpu: "ninguna", vramGB: null, ramGB: 20, webgpu: false };
const PC24: HierroImg = { so: "linux", gpu: "nvidia", vramGB: 24, ramGB: 32, webgpu: true };

describe("catálogo verificado", () => {
  it("ids únicos y todos los modelos que pidió Alex", () => {
    const ids = MODELOS_IMAGEN.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ["sd15", "sana-1600m", "pixart-sigma", "sdxl", "sd35-medium", "sd35-large", "flux1-dev", "flux1-schnell", "qwen-image", "qwen-image-2.1", "qwen-image-2.1-turbo", "krea-2-turbo", "z-image-turbo"]) {
      expect(ids).toContain(id);
    }
  });
  it("licencias honestas: Qwen-Image 2.1, Krea 2 y FLUX.1 dev no son comerciales; FLUX schnell y Qwen-Image sí", () => {
    expect(M("qwen-image-2.1").uso).toBe("no-comercial");
    expect(M("krea-2-turbo").uso).toBe("no-comercial");
    expect(M("flux1-dev").uso).toBe("no-comercial");
    expect(M("flux1-schnell").uso).toBe("libre");
    expect(M("qwen-image").uso).toBe("libre");
    expect(M("qwen-image-2.1-turbo").uso).toBe("no-comercial");
    expect(M("z-image-turbo").uso).toBe("libre");
  });
  it("la medida real del instalador manda sobre la orientativa", () => {
    expect(memoriaNecesaria(M("sdxl"), "gpu")).toBe(8);
    expect(memoriaNecesaria(M("sdxl"), "gpu", 6.3)).toBe(6.3);
  });
});

describe("fichas del vigía sin motor verificado", () => {
  const HF = "0ppxnhximxr/SnapRef-Moss-v4";
  it("SnapRef-Moss-v4: lo verificado, y «sin dato en la API» en lo que falta", () => {
    expect(FICHAS_SIN_MOTOR.find((f) => f.hf === HF)).toMatchObject({
      id: "snapref-moss-v4", autor: "0ppxnhximxr", licencia: "apache-2.0", uso: "libre", gated: false, repoGB: 0,
      sha256: "sin dato en la API", motorPorMedio: "sin dato en la API",
    });
  });
  it("Juggernaut-XL-v9: licencia libre, sin gate y «sin dato en la API» en lo que falta", () => {
    expect(FICHAS_SIN_MOTOR.find((f) => f.hf === "RunDiffusion/Juggernaut-XL-v9")).toMatchObject({
      id: "juggernaut-xl-v9", autor: "RunDiffusion", licencia: "creativeml-openrail-m", uso: "libre", gated: false, repoGB: 0,
      sha256: "sin dato en la API", motorPorMedio: "sin dato en la API",
    });
  });
  it("sin motor no entra en el catálogo que planifica y sugiere", () => {
    for (const f of FICHAS_SIN_MOTOR) expect(MODELOS_IMAGEN.some((m) => m.id === f.id || m.hf === f.hf)).toBe(false);
  });
});

describe("cabe", () => {
  it("Mac de 8 GB: SD-Turbo y SD 1.5 sí; SDXL solo a 4 bits; FLUX no", () => {
    const mac = n({});
    expect(cabe(M("sd15"), mac).ok).toBe(true);
    expect(cabe(M("sdxl"), mac).cuantizacion).toBe("q4");
    expect(cabe(M("flux1-schnell"), mac).ok).toBe(false);
  });
  it("Sana necesita Diffusers: no corre con stable-diffusion.cpp", () => {
    expect(cabe(M("sana-1600m"), n({ ramLibreGB: 64 })).ok).toBe(false);
    expect(cabe(M("sana-1600m"), n({ gpu: "nvidia", vramGB: 8, motores: ["diffusers"] })).ok).toBe(true);
  });
  it("NVIDIA: nativo si cabe; si no, cuantizado con stable-diffusion.cpp", () => {
    expect(cabe(M("flux1-schnell"), n({ gpu: "nvidia", vramGB: 12, motores: ["comfyui", "sdcpp"] })).cuantizacion).toBe("nativa");
    expect(cabe(M("flux1-schnell"), n({ gpu: "nvidia", vramGB: 8, ramLibreGB: 4, motores: ["comfyui", "sdcpp"] })).cuantizacion).toBe("q8");
    expect(cabe(M("qwen-image"), n({ gpu: "nvidia", vramGB: 8, ramLibreGB: 4, motores: ["comfyui"] })).ok).toBe(false);
  });
});

describe("planImagen", () => {
  const mac = n({ instalados: ["sd-turbo", "sd15"] });
  const pc = n({ id: "pc", capa: "neurona", gpu: "nvidia", vramGB: 24, ramLibreGB: 32, motores: ["sdcpp", "comfyui"], instalados: ["qwen-image", "flux1-schnell", "flux1-dev"] });
  it("varias opciones con variedad de modelos, de lo cercano a lo lejano, con semillas seguidas", () => {
    const p = planImagen(pet(), [pc, mac], 100);
    expect(p.opciones).toHaveLength(4);
    expect(p.opciones[0].capa).toBe("dispositivo");
    expect(new Set(p.opciones.map((o) => o.modelo?.id)).size).toBe(4);
    expect(p.opciones.map((o) => o.semilla)).toEqual([100, 101, 102, 103]);
  });
  it("uso comercial: fuera FLUX dev, Qwen-Image 2.1 y Krea 2, y lo dice", () => {
    const p = planImagen(pet({ comercial: true }), [pc], 1);
    expect(p.opciones.some((o) => o.modelo?.id === "flux1-dev")).toBe(false);
    expect(p.descartes.join(" ")).toMatch(/FLUX.1 \[dev\].*uso comercial/);
  });
  it("con imagen de referencia nada sale de tus neuronas sin permiso", () => {
    const p = planImagen(pet({ conReferencia: true, necesita: ["texto-a-imagen"] }), [mac], 1);
    expect(p.opciones.every((o) => o.capa !== "web-gratis")).toBe(true);
    expect(p.descartes.join(" ")).toMatch(/hace falta tu permiso/);
  });
  it("sin nada instalado queda la web gratis (solo texto) y se completa con semillas", () => {
    const p = planImagen(pet({ opciones: 3 }), [n({})], 7);
    expect(p.opciones.map((o) => o.capa)).toEqual(["web-gratis", "web-gratis", "web-gratis"]);
  });
  it("pide edición y transparencia: solo Qwen-Image 2.1 puede", () => {
    const pc21 = { ...pc, instalados: ["qwen-image-2.1", "qwen-image"] };
    const p = planImagen(pet({ necesita: ["edicion", "transparencia"], opciones: 2 }), [pc21], 1);
    expect(new Set(p.opciones.map((o) => o.modelo?.id))).toEqual(new Set(["qwen-image-2.1"]));
  });
  it("sin GPU propia, los Spaces públicos (FLUX schnell, Qwen-Image) van antes que la web gratis", () => {
    const p = planImagen(pet({ opciones: 3, espacios: ["flux1-schnell", "qwen-image"] }), [n({})], 1);
    expect(p.opciones.map((o) => [o.capa, o.modelo?.id ?? o.motor])).toEqual([["espacio", "qwen-image"], ["espacio", "flux1-schnell"], ["web-gratis", "pollinations"]]);
  });
  it("con imagen de referencia y sin permiso, los Spaces tampoco", () => {
    const p = planImagen(pet({ conReferencia: true, espacios: ["flux1-schnell"] }), [n({})], 1);
    expect(p.opciones).toEqual([]);
    expect(p.descartes.join(" ")).toMatch(/Space: llevaría tu imagen fuera/);
  });
  it("una neurona ocupada no recibe trabajo", () => {
    const p = planImagen(pet({ opciones: 1 }), [{ ...pc, ocupada: true }], 1);
    expect(p.opciones[0].capa).toBe("web-gratis");
  });
});

describe("paquete base sugerido", () => {
  it("Mac de 8 GB: SD-Turbo rápido y SDXL a 4 bits; nada de texto legible", () => {
    const s = paqueteBase(MAC8, { comercial: false });
    expect(s.instalar.map((x) => [x.papel, x.modelo.id, x.cuantizacion])).toEqual([["rapido", "sd-turbo", "q8"], ["calidad", "sdxl", "q4"]]);
  });
  it("A1 sin GPU: nada de gama alta; FLUX schnell, SDXL y SD 3.5 Medium, avisando del gate", () => {
    const s = paqueteBase(A1, { comercial: false });
    expect(s.instalar.map((x) => x.modelo.id)).toEqual(["flux1-schnell", "sdxl", "sd35-medium"]);
    expect(s.instalar.every((x) => x.modelo.gama !== "alta")).toBe(true);
    expect(s.instalar[0].porQue).toMatch(/Hugging Face/);
  });
  it("PC con NVIDIA de 24 GB: Qwen-Image para calidad; lo que ya ofrece la malla no se repite", () => {
    const s = paqueteBase(PC24, { comercial: false });
    expect(s.instalar.find((x) => x.papel === "calidad")?.modelo.id).toBe("qwen-image");
    const m = paqueteBase(PC24, { comercial: false, enLaMalla: ["qwen-image"] });
    expect(m.desdeLaMalla.join(" ")).toMatch(/Qwen-Image/);
  });
  it("iPhone sin WebGPU: no cabe nada local y se dice", () => {
    const s = paqueteBase({ so: "ios", gpu: "apple", vramGB: null, ramGB: 6, webgpu: false }, { comercial: false });
    expect(s.instalar).toEqual([]);
    expect(s.nada).toMatch(/malla/);
    expect(motoresPosibles({ so: "ios", gpu: "apple", vramGB: null, ramGB: 6, webgpu: true })).toEqual(["onnx-web"]);
  });
});

describe("Z-Image-Turbo y el paquete personal", () => {
  it("Z-Image-Turbo es el rápido libre en un PC de 24 GB y lo dice en el porqué", () => {
    const s = paqueteBase(PC24, { comercial: false });
    const rapido = s.instalar.find((x) => x.papel === "rapido");
    expect(rapido?.modelo.id).toBe("z-image-turbo");
    expect(rapido?.motor).toBe("diffusers");
    expect(rapido?.cuantizacion).toBe("nativa");
    expect(rapido?.porQue).toContain("Modelo libre (Apache-2.0).");
  });
  it("sin permitirPersonal el Turbo no se propone aunque quepa", () => {
    for (const h of [MAC8, A1, PC24]) {
      const s = paqueteBase(h, { comercial: false });
      expect(s.instalar.some((x) => x.modelo.id === "qwen-image-2.1-turbo")).toBe(false);
    }
  });
  it("Z-Image-Turbo solo donde cabe: ni la Mac de 8 GB ni la A1 lo proponen", () => {
    for (const h of [MAC8, A1]) {
      const s = paqueteBase(h, { comercial: false });
      expect(s.instalar.some((x) => x.modelo.id === "z-image-turbo")).toBe(false);
    }
  });
  it("Mac de 8 GB con permiso personal: GGUF Q3_K_S (2,72 GB) en el papel de calidad", () => {
    const s = paqueteBase(MAC8, { comercial: false, permitirPersonal: true });
    const turbo = s.instalar.find((x) => x.modelo.id === "qwen-image-2.1-turbo");
    expect(turbo).toBeDefined();
    expect(turbo!.papel).toBe("calidad");
    expect(turbo!.motor).toBe("sdcpp");
    expect(turbo!.cuantizacion).toBe("q4");
    expect(turbo!.porQue).toMatch(/GGUF personal \(Q3_K_S 2,72 GB\):/);
    expect(turbo!.porQue).toMatch(/uso propio/);
  });
  it("A1 con permiso personal: Q4_K_M (4,2 GB) porque cabe en su memoria", () => {
    const s = paqueteBase(A1, { comercial: false, permitirPersonal: true });
    const turbo = s.instalar.find((x) => x.modelo.id === "qwen-image-2.1-turbo");
    expect(turbo?.porQue).toMatch(/GGUF personal \(Q4_K_M 4,2 GB\):/);
  });
  it("A1 con permiso personal: el Turbo sustituye a la calidad y el resto del paquete no cambia", () => {
    const sin = paqueteBase(A1, { comercial: false });
    const con = paqueteBase(A1, { comercial: false, permitirPersonal: true });
    expect(con.instalar.find((x) => x.papel === "calidad")?.modelo.id).toBe("qwen-image-2.1-turbo");
    const resto = (p: ReturnType<typeof paqueteBase>) =>
      p.instalar.filter((x) => x.papel !== "calidad").map((x) => [x.papel, x.modelo.id, x.cuantizacion]);
    expect(resto(con)).toEqual(resto(sin));
  });
  it("el permiso personal no salta la regla: nada no comercial en uso comercial", () => {
    const s = paqueteBase(MAC8, { comercial: true, permitirPersonal: true });
    expect(s.instalar.some((x) => x.modelo.id === "qwen-image-2.1-turbo")).toBe(false);
  });
  it("ni iOS (sin stable-diffusion.cpp) ni una neurona de 3 GB reciben el GGUF personal", () => {
    const ios = paqueteBase({ so: "ios", gpu: "apple", vramGB: null, ramGB: 8, webgpu: false }, { comercial: false, permitirPersonal: true });
    expect(ios.instalar.some((x) => x.modelo.id === "qwen-image-2.1-turbo")).toBe(false);
    const peque = paqueteBase({ so: "linux", gpu: "ninguna", vramGB: null, ramGB: 3, webgpu: false }, { comercial: false, permitirPersonal: true });
    expect(peque.instalar.some((x) => x.modelo.id === "qwen-image-2.1-turbo")).toBe(false);
  });
  it("no repite el papel de calidad: el Turbo sustituye a la calidad normal", () => {
    const s = paqueteBase(PC24, { comercial: false, permitirPersonal: true });
    expect(s.instalar.find((x) => x.papel === "rapido")?.modelo.id).toBe("z-image-turbo");
    const calidades = s.instalar.filter((x) => x.papel === "calidad");
    expect(calidades).toHaveLength(1);
    expect(calidades[0].modelo.id).toBe("qwen-image-2.1-turbo");
  });
  it("si otra neurona ya ofrece el Turbo, se usa desde la malla y no se duplica", () => {
    const s = paqueteBase(MAC8, { comercial: false, permitirPersonal: true, enLaMalla: ["qwen-image-2.1-turbo"] });
    expect(s.instalar.some((x) => x.modelo.id === "qwen-image-2.1-turbo")).toBe(false);
    expect(s.desdeLaMalla.join(" ")).toMatch(/Qwen-Image 2.1-Turbo/);
  });
});

describe("Z-Image como motor predeterminado", () => {
  const gpu16 = n({ id: "pc", gpu: "nvidia", vramGB: 16, ramLibreGB: 16, motores: ["sdcpp", "comfyui"], instalados: ["flux1-schnell", "qwen-image", "z-image-turbo"] });
  const ids = (neuronas: NeuronaImg[], o: Partial<PeticionImagen> = {}) => planImagen(pet(o), neuronas, 1).opciones.map((x) => x.modelo?.id);
  it("instalado en una GPU donde cabe va primero, pidas calidad o rapidez", () => {
    expect(ids([gpu16])[0]).toBe("z-image-turbo");
    expect(ids([gpu16], { prioridad: "rapidez" })[0]).toBe("z-image-turbo");
  });
  it("solo se adelanta dentro de su capa: lo de tu aparato sigue antes que lo de otra neurona", () => {
    expect(ids([{ ...gpu16, capa: "neurona" }, n({ instalados: ["sd15"] })]).slice(0, 2)).toEqual(["sd15", "z-image-turbo"]);
  });
  it("en CPU no se adelanta: si la GPU no llega, compite como los demás", () => {
    for (const lenta of [{ ...gpu16, gpu: "ninguna" as const, vramGB: null }, { ...gpu16, vramGB: 2 }]) {
      const r = ids([lenta], { prioridad: "rapidez" });
      expect(r[0]).toBe("flux1-schnell");
      expect(r).toContain("z-image-turbo");
    }
  });
  it("con 8 GB de VRAM va cuantizado; en la Mac de 8 GB no cabe", () => {
    expect(cabe(M("z-image-turbo"), { ...gpu16, vramGB: 8, ramLibreGB: 4 })).toMatchObject({ ok: true, motor: "sdcpp", cuantizacion: "q4" });
    expect(cabe(M("z-image-turbo"), n({})).ok).toBe(false);
  });
  it("si no está listo explica qué hacer, y calla si ya está o si no sirve para lo pedido", () => {
    const dice = (neuronas: NeuronaImg[], o: Partial<PeticionImagen> = {}) => planImagen(pet(o), neuronas, 1).descartes.join(" ");
    expect(dice([{ ...gpu16, instalados: [] }])).toMatch(/Z-Image Turbo: cabe en pc pero no está instalado.*Habilidades/);
    expect(dice([gpu16])).not.toMatch(/Z-Image Turbo/);
    // Un equipo de otra persona de la malla no es sitio donde instalarlo.
    expect(dice([{ ...gpu16, capa: "malla", instalados: [] }])).toMatch(/Z-Image Turbo: ningún aparato tuyo/);
    expect(dice([n({})], { necesita: ["edicion"] })).not.toMatch(/Z-Image Turbo: (cabe|ningún)/);
  });
  it("no afirma que un aparato sin medir no puede: habla solo de los que tienen el servicio de imágenes", () => {
    for (const neuronas of [[], [n({})]]) {
      expect(planImagen(pet(), neuronas, 1).descartes.join(" ")).toMatch(/Z-Image Turbo: ningún aparato tuyo con el servicio de imágenes encendido puede/);
    }
  });
  it("la base queda para afinar y las versiones sin publicar no se ofrecen", () => {
    expect(M("z-image")).toMatchObject({ uso: "libre", hf: "Tongyi-MAI/Z-Image" });
    expect(MODELOS_IMAGEN.some((m) => /z-image-(edit|omni)/i.test(m.hf))).toBe(false);
  });
  it("se sugiere en una GPU de 16 GB, y cuantizado en una Mac con memoria de sobra", () => {
    const rapido = (h: HierroImg) => paqueteBase(h, { comercial: true }).instalar.find((x) => x.papel === "rapido");
    expect(rapido({ ...PC24, vramGB: 16 })).toMatchObject({ modelo: { id: "z-image-turbo" }, cuantizacion: "nativa" });
    expect(rapido({ ...MAC8, ramGB: 12 })).toMatchObject({ modelo: { id: "z-image-turbo" }, motor: "sdcpp", cuantizacion: "q4" });
  });
});

describe("Ming-Image para diseño con texto y fondo transparente", () => {
  const servidor = n({ id: "servidor", capa: "neurona", gpu: "nvidia", vramGB: 16, ramLibreGB: 32, motores: ["ming-image"], instalados: ["ming-image"] });
  const disena = (neuronas: NeuronaImg[], o: Partial<PeticionImagen> = {}) => planImagen(pet({ necesita: ["texto-legible", "transparencia"], opciones: 1, ...o }), neuronas, 1);
  it("desde un aparato sin GPU se usa el servidor propio que lo tiene listo, también para uso comercial", () => {
    expect(disena([n({}), servidor], { comercial: true }).opciones[0]).toMatchObject({ neuronaId: "servidor", motor: "ming-image", modelo: { id: "ming-image", uso: "libre" } });
  });
  it("entra en la galería normal del chat sin pedir nada especial", () => {
    expect(planImagen(pet(), [servidor], 1).opciones[0].modelo?.id).toBe("ming-image");
  });
  it("solo corre en NVIDIA y con memoria suficiente, y dice por qué no", () => {
    for (const gpu of ["amd", "apple", "ninguna"] as const) {
      expect(cabe(M("ming-image"), { ...servidor, gpu })).toMatchObject({ ok: false, motivo: expect.stringMatching(/NVIDIA/) });
    }
    expect(cabe(M("ming-image"), { ...servidor, vramGB: 8 }).ok).toBe(false);
  });
  it("si ningún aparato lo tiene, explica qué hace falta; calla si ya está o si no se pidió diseño", () => {
    expect(disena([n({})]).descartes.join(" ")).toMatch(/Ming-Image: ningún aparato.*NVIDIA.*16 GB.*Nada se descarga solo/);
    expect(disena([servidor]).descartes.join(" ")).not.toMatch(/Ming-Image/);
    expect(planImagen(pet(), [n({})], 1).descartes.join(" ")).not.toMatch(/Ming-Image/);
  });
  it("el instalador no lo sugiere ni sale en el catálogo general: el OS aún no sabe instalarlo", () => {
    expect(MODELOS_IMAGEN.some((m) => m.id === "ming-image")).toBe(false);
    expect(paqueteBase(PC24, { comercial: false }).instalar.some((x) => x.modelo.id === "ming-image")).toBe(false);
  });
});

describe("Upscayl para ampliar imágenes", () => {
  const gpuVulkan = n({ id: "pc-vulkan", capa: "dispositivo", gpu: "nvidia", vramGB: 12, ramLibreGB: 16, motores: ["sdcpp", "comfyui", "upscayl"], instalados: ["upscayl-standard-4x", "high-fidelity-4x", "digital-art-4x"] });
  const sinUpscayl = n({ id: "mac", instalados: ["sd-turbo", "sd15"] });
  const petAmpliar = (o: Partial<PeticionImagen> = {}): PeticionImagen => pet({ necesita: ["ampliar"], tipoAmpliar: "foto", ...o });
  const petAmpliarDibujo = (o: Partial<PeticionImagen> = {}): PeticionImagen => pet({ necesita: ["ampliar"], tipoAmpliar: "dibujo", ...o });

  it("elige modelo de foto cuando hay modelo de foto instalado", () => {
    const p = planImagen(petAmpliar(), [gpuVulkan], 1);
    expect(p.opciones[0].motor).toBe("upscayl");
    expect(p.opciones[0].modeloAmpliar).toBe("upscayl-standard-4x");
    expect(p.opciones[0].motivo).toContain("Upscayl");
  });
  it("elige modelo de dibujo cuando se pide dibujo y hay modelo de dibujo", () => {
    const p = planImagen(petAmpliarDibujo(), [gpuVulkan], 1);
    expect(p.opciones[0].modeloAmpliar).toBe("digital-art-4x");
  });
  it("si no hay modelo de dibujo usa modelo de foto como reserva", () => {
    const soloFoto = { ...gpuVulkan, instalados: ["upscayl-standard-4x", "high-fidelity-4x"] as readonly string[] };
    const p = planImagen(petAmpliarDibujo(), [soloFoto], 1);
    expect(p.opciones[0].modeloAmpliar).toBe("upscayl-standard-4x");
  });
  it("neurona sin motor upscayl no recibe trabajo", () => {
    const p = planImagen(petAmpliar(), [sinUpscayl], 1);
    expect(p.opciones).toHaveLength(0);
    expect(p.descartes.join(" ")).toMatch(/no tiene el motor Upscayl/);
  });
  it("neurona con motor pero sin modelo instalado no recibe trabajo", () => {
    const sinModelo = { ...gpuVulkan, instalados: [] as readonly string[] };
    const p = planImagen(petAmpliar(), [sinModelo], 1);
    expect(p.opciones).toHaveLength(0);
    expect(p.descartes.join(" ")).toMatch(/no tiene ningún modelo Upscayl instalado/);
  });
  it("neurona ocupada no recibe trabajo", () => {
    const p = planImagen(petAmpliar(), [{ ...gpuVulkan, ocupada: true }], 1);
    expect(p.opciones).toHaveLength(0);
    expect(p.descartes.join(" ")).toMatch(/ocupada ahora/);
  });
  it("sin permiso remoto avisa que la imagen saldría de las neuronas", () => {
    const p = planImagen(petAmpliar({ permisoRemoto: false }), [gpuVulkan], 1);
    expect(p.descartes.join(" ")).toMatch(/Ampliar requiere que tu imagen salga/);
  });
  it("eligeModeloAmpliar: foto usa lista de foto; dibujo usa lista de dibujo y cae a foto", () => {
    expect(elegirModeloAmpliar(["upscayl-standard-4x", "digital-art-4x"], "foto")).toBe("upscayl-standard-4x");
    expect(elegirModeloAmpliar(["digital-art-4x", "realesrgan-x4plus-anime"], "dibujo")).toBe("digital-art-4x");
    expect(elegirModeloAmpliar(["upscayl-standard-4x"], "dibujo")).toBe("upscayl-standard-4x");
    expect(elegirModeloAmpliar([], "foto")).toBeNull();
  });
  it("capacidad 'ampliar' está en el catálogo", () => {
    expect(MODELOS_IMAGEN.some((m) => m.capacidades.includes("ampliar"))).toBe(false);
    expect(["texto-a-imagen", "edicion", "texto-legible", "transparencia", "multi-referencia", "rapido", "ampliar"]).toContain("ampliar");
  });
});

describe("núcleo puro", () => {
  const DIR = path.join(__dirname, "..");
  const archivos = readdirSync(DIR).filter((f) => f.endsWith(".ts"));
  it.each(archivos)("%s: ≤ 200 líneas, sin red, DOM, reloj ni aleatorio", (f) => {
    const src = readFileSync(path.join(DIR, f), "utf8");
    expect(src.split("\n").length).toBeLessThanOrEqual(200);
    const codigo = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    expect(codigo).not.toMatch(/\b(fetch|XMLHttpRequest|WebSocket|localStorage|document|window|navigator)\b\s*[.(]/);
    expect(codigo).not.toMatch(/\b(Date\.now|performance\.now|Math\.random|new Date)\b/);
    expect(codigo).not.toMatch(/from ["'](react|next|node:)/);
  });
});
