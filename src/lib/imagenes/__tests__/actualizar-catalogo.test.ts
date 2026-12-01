import { describe, it, expect, vi } from "vitest";
import {
  debeRevisar,
  fusionar,
  tipoCambio,
  evaluarLicencia,
  evaluarSeguridad,
  calcularTamanosPorMedio,
  type ModeloImagenCatalogo,
  type ObservacionesImagen,
  type CambioImagen,
} from "../actualizar-catalogo";

const HOY = "2026-11-26";

const CATALOGO_BASE: readonly ModeloImagenCatalogo[] = [
  {
    id: "qwen-image",
    nombre: "Qwen-Image",
    hf: "Qwen/Qwen-Image",
    licencia: "Apache-2.0",
    uso: "libre",
    gated: false,
    vramGB: 24,
    ramGB: 32,
    motores: ["sdcpp", "comfyui", "diffusers"],
    capacidades: ["texto-a-imagen", "texto-legible"],
    comprobado: "2026-10-10",
    estado: "comprobado",
    tamanios: { q4: 8.5, q8: 14.2 },
  },
  {
    id: "flux1-schnell",
    nombre: "FLUX.1 [schnell]",
    hf: "black-forest-labs/FLUX.1-schnell",
    licencia: "Apache-2.0",
    uso: "libre",
    gated: true,
    vramGB: 12,
    ramGB: 16,
    motores: ["sdcpp", "comfyui", "diffusers", "onnx-web"],
    capacidades: ["texto-a-imagen", "texto-legible", "rapido"],
    comprobado: "2026-10-15",
    estado: "comprobado",
    tamanios: { q4: 12.1, q8: 23.4 },
  },
];

describe("debeRevisar", () => {
  it("devuelve true si nunca se revisó", () => {
    expect(debeRevisar({ ahoraMs: Date.now(), ultimoIntentoMs: null, enLinea: true })).toBe(true);
  });

  it("devuelve true si pasó más de 24h", () => {
    const hace25h = Date.now() - 25 * 60 * 60 * 1000;
    expect(debeRevisar({ ahoraMs: Date.now(), ultimoIntentoMs: hace25h, enLinea: true })).toBe(true);
  });

  it("devuelve false si pasó menos de 24h", () => {
    const hace12h = Date.now() - 12 * 60 * 60 * 1000;
    expect(debeRevisar({ ahoraMs: Date.now(), ultimoIntentoMs: hace12h, enLinea: true })).toBe(false);
  });

  it("devuelve false si está offline", () => {
    expect(debeRevisar({ ahoraMs: Date.now(), ultimoIntentoMs: null, enLinea: false })).toBe(false);
  });

  it("devuelve true si forzar es true aunque esté offline", () => {
    expect(debeRevisar({ ahoraMs: Date.now(), ultimoIntentoMs: null, enLinea: false, forzar: true })).toBe(true);
  });
});

describe("evaluarLicencia", () => {
  it("clasifica Apache-2.0 como libre", () => {
    expect(evaluarLicencia("Apache-2.0")).toBe("libre");
  });

  it("clasifica MIT como libre", () => {
    expect(evaluarLicencia("MIT")).toBe("libre");
  });

  it("clasifica OpenRAIL con uso comercial como libre", () => {
    expect(evaluarLicencia("OpenRAIL")).toBe("libre");
    expect(evaluarLicencia("CreativeML OpenRAIL-M")).toBe("libre");
  });

  it("clasifica Qwen Research License como personal", () => {
    expect(evaluarLicencia("Qwen Research License")).toBe("personal");
  });

  it("clasifica licencias no comerciales como personal", () => {
    expect(evaluarLicencia("CC-BY-NC-4.0")).toBe("personal");
    expect(evaluarLicencia("FLUX.1 [dev] Non-Commercial License")).toBe("personal");
  });

  it("clasifica licencias condicionadas como condicionada", () => {
    expect(evaluarLicencia("Stability AI Community License")).toBe("condicionada");
  });

  it("clasifica desconocidas como desconocida", () => {
    expect(evaluarLicencia("Otra Licencia")).toBe("desconocida");
    expect(evaluarLicencia("")).toBe("desconocida");
  });
});

describe("evaluarSeguridad", () => {
  it("rechaza repositorios con términos inseguros", () => {
    expect(evaluarSeguridad("usuario/uncensored-model")).toBe(false);
    expect(evaluarSeguridad("usuario/abliterated-model")).toBe(false);
    expect(evaluarSeguridad("usuario/nsfw-model")).toBe(false);
  });

  it("acepta repositorios de autores reconocidos", () => {
    expect(evaluarSeguridad("Qwen/Qwen-Image")).toBe(true);
    expect(evaluarSeguridad("black-forest-labs/FLUX.1-schnell")).toBe(true);
    expect(evaluarSeguridad("stabilityai/stable-diffusion-xl")).toBe(true);
  });

  it("rechaza autores desconocidos sin cuantización conocida", () => {
    expect(evaluarSeguridad("desconocido/modelo-x")).toBe(false);
  });
});

describe("calcularTamanosPorMedio", () => {
  it("devuelve tamaños para navegador, mac y a1", () => {
    const modelo = CATALOGO_BASE[0];
    const tamanios = calcularTamanosPorMedio(modelo);
    expect(tamanios.navegador).toBeDefined();
    expect(tamanios.mac).toBeDefined();
    expect(tamanios.a1).toBeDefined();
  });

  it("marca cabe=true solo si hay cuantización que cabe", () => {
    const modeloPequeno = { ...CATALOGO_BASE[0], vramGB: 4, ramGB: 4, tamanios: { q2: 0.8, q4: 2.1, q8: 4.5 } };
    const tamanios = calcularTamanosPorMedio(modeloPequeno);
    expect(tamanios.navegador?.cabe).toBe(true);
    expect(tamanios.mac?.cabe).toBe(true);
  });

  it("marca cabe=false para modelos grandes en navegador", () => {
    const modeloGrande = { ...CATALOGO_BASE[0], vramGB: 24, ramGB: 32, tamanios: { q4: 8.5, q8: 14.2 } };
    const tamanios = calcularTamanosPorMedio(modeloGrande);
    expect(tamanios.navegador?.cabe).toBe(false);
  });
});

describe("fusionar", () => {
  it("mantiene modelos existentes si la fuente no se pudo leer", () => {
    const obs: ObservacionesImagen = {
      hoy: HOY,
      tendencias: null,
      autoresVigilados: null,
      cuantizaciones: null,
    };
    const { catalogo, cambios } = fusionar(CATALOGO_BASE, obs);
    expect(catalogo).toHaveLength(2);
    expect(cambios).toHaveLength(0);
  });

  it("añade modelo nuevo de tendencias como candidato", () => {
    const obs: ObservacionesImagen = {
      hoy: HOY,
      tendencias: [
        { repo: "Qwen/Qwen-Image-3", pipeline_tag: "text-to-image", autor: "Qwen" },
      ],
      autoresVigilados: null,
      cuantizaciones: null,
    };
    const { catalogo, cambios } = fusionar(CATALOGO_BASE, obs);
    expect(catalogo.length).toBeGreaterThan(2);
    expect(cambios.some((c) => c.tipo === "modelo-nuevo")).toBe(true);
  });

  it("actualiza modelo existente si hay nueva cuantización", () => {
    const obs: ObservacionesImagen = {
      hoy: HOY,
      tendencias: null,
      autoresVigilados: null,
      cuantizaciones: {
        "Qwen/Qwen-Image": [
          { cuant: "q3_k_s", descargaGB: 2.72, vision: false },
        ],
      },
    };
    const { catalogo, cambios } = fusionar(CATALOGO_BASE, obs);
    const modelo = catalogo.find((m) => m.id === "qwen-image");
    expect(modelo?.tamanios?.q3_k_s).toBe(2.72);
    expect(cambios.some((c) => c.tipo === "cuantizacion-nueva" && c.id === "qwen-image")).toBe(true);
  });

  it("marca modelo como retirado si ya no aparece en fuentes", () => {
    const obs: ObservacionesImagen = {
      hoy: HOY,
      tendencias: [],
      autoresVigilados: { "Qwen/Qwen-Image": [] },
      cuantizaciones: null,
    };
    const { catalogo, cambios } = fusionar(CATALOGO_BASE, obs);
    const modelo = catalogo.find((m) => m.id === "qwen-image");
    expect(modelo?.estado).toBe("retirado");
    expect(cambios.some((c) => c.tipo === "retirado" && c.id === "qwen-image")).toBe(true);
  });
});

describe("tipoCambio", () => {
  it("devuelve el tipo correcto para cada cambio", () => {
    expect(tipoCambio({ tipo: "modelo-nuevo", id: "x", detalle: "" })).toBe("modelo-nuevo");
    expect(tipoCambio({ tipo: "cuantizacion-nueva", id: "x", detalle: "" })).toBe("cuantizacion-nueva");
    expect(tipoCambio({ tipo: "retirado", id: "x", detalle: "" })).toBe("retirado");
    expect(tipoCambio({ tipo: "licencia-cambiada", id: "x", detalle: "" })).toBe("licencia-cambiada");
    expect(tipoCambio({ tipo: "tamano-cambiado", id: "x", detalle: "" })).toBe("tamano-cambiado");
  });
});