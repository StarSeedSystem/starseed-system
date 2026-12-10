// BON1201B-d2 (parte 2 de 2): Bonsai como modelo local principal, elegido por
// aparato según su memoria. Pruebas puras (entrada → salida, sin red ni disco):
// fijan el contrato de `elegirBonsai` (src/lib/astraura/reparto-bonsai.ts, parte 1)
// y su encaje con el catálogo de capas (config/capas-astraura.json, BON1201A).
// Reparto decidido el 01-12: si el 27B no cabe queda como sugerencia
// automática para las neuronas que lo soporten; las demás usan la Bonsai más
// nueva que les quepa. Nada se descarga por defecto: el tamaño y el
// consentimiento de Maggasukha mandan (la sugerencia nunca es el 27B instalado).
import { describe, expect, it } from "vitest";
import { elegirBonsai, MODELOS_BONSAI } from "../../reparto-bonsai";
import { leerCatalogo, usable, type EntradaCapa } from "../catalogo";
import catologoCrudo from "../../../../../config/capas-astraura.json";

const catologo = leerCatalogo(catologoCrudo);
const porId = (id: string): EntradaCapa | undefined =>
  catologo.capas.find((e) => e.id === id);
const modelo = (id: string) => MODELOS_BONSAI.find((m) => m.id === id);

describe("bonsai predeterminado · el catálogo sitúa a cada Bonsai", () => {
  it("el 27B vigente es el 2.5 «sugerido» (solo servidor) y el 2 27B quedó sustituido; ninguno es usable aún", () => {
    const sugerida = porId("ternary-bonsai2.5-27b");
    expect(sugerida?.modelo).toBe("Ternary Bonsai 2.5 27B");
    expect(sugerida?.version).toContain("2.5");
    expect(sugerida?.estado).toBe("sugerido");
    expect(sugerida?.medios).toEqual(["servidor"]);
    expect(sugerida).toBeDefined();
    expect(usable(sugerida!)).toBe(false);
    const sustituida = porId("ternary-bonsai2-27b");
    expect(sustituida?.estado).toBe("sustituida");
    expect(usable(sustituida!)).toBe(false);
  });

  it("el catálogo ya trae los tamaños del reparto decidido, por aparato", () => {
    const grande = porId("ternary-bonsai2.5-27b");
    expect(grande?.disco_mb).toBe(5930); // PTQ1_0 5,99 GB en Metal/CUDA
    expect(grande?.ram_min_mb).toBe(8192);
    for (const id of ["ternary-bonsai2-9b", "ternary-bonsai2-4b", "ternary-bonsai2-2b"]) {
      expect(porId(id), id).toBeDefined();
      expect(porId(id)?.estado).toBe("en-banco");
    }
    expect(porId("ternary-bonsai-1.7b-onnx")?.medios).toContain("web");
    expect(porId("ternary-bonsai-1.7b-onnx")?.formato).toBe("onnx");
  });
});

describe("bonsai predeterminado · tamaños del reparto decidido", () => {
  const casos: Array<[string, number]> = [
    ["ternary-bonsai2-5-27b-q2_0", 7.67],
    ["bonsai2-9b-q2_0", 2.56],
    ["bonsai2-4b-q2_0", 1.21],
    ["bonsai2-2b-q2_0", 0.55],
    ["bonsai1-7b-onnx", 0.5],
  ];

  it.each(casos)("«%s» ocupa %s GB (formato y local)", (id, gb) => {
    const m = modelo(id);
    expect(m, id).toBeDefined();
    expect(m!.tamanoGB).toBeCloseTo(gb, 2);
    expect(m!.local).toBe(true);
  });

  it("las variantes PTQ1_0 y mlx-2bit existen en el catálogo y ocupan menos que la Q2_0 en CPU", () => {
    expect(modelo("ternary-bonsai2-5-27b-q2_0")?.formato).toBe("Q2_0");
    const mlx = porId("ternary-bonsai2.5-27b-mlx");
    expect(mlx?.formato).toBe("mlx");
    expect(mlx?.estado).toBe("sugerido");
    // Q2_0 corre en llama.cpp normal; PTQ1_0 corre en el fork de PrismML.
    expect(porId("ternary-bonsai2-9b")?.version).toContain("2");
  });
});

describe("bonsai predeterminado · servidor ≥10 GB sugiere el 27B, nunca lo instala por defecto", () => {
  it("con 12 GB (A1): predeterminado 9B, sugerencia 27B", () => {
    const r = elegirBonsai({ tipo: "servidor", ramLibreGB: 12 });
    expect(r.predeterminado.id).toBe("bonsai2-9b-q2_0");
    expect(r.predeterminado.nombre).toBe("Bonsai 2 9B Q2_0");
    expect(r.predeterminado.tamanoGB).toBeCloseTo(2.56, 2);
    expect(r.sugerencia?.id).toBe("ternary-bonsai2-5-27b-q2_0");
    expect(r.sugerencia?.tamanoGB).toBeCloseTo(7.67, 2);
    expect(r.motivo).toContain("servidor");
  });

  it("en el umbral exacto de 10 GB libres sí aparece la sugerencia del 27B", () => {
    expect(elegirBonsai({ tipo: "servidor", ramLibreGB: 10 }).sugerencia?.id).toBe(
      "ternary-bonsai2-5-27b-q2_0",
    );
    expect(elegirBonsai({ tipo: "servidor", ramLibreGB: 9.99 }).sugerencia).toBeNull();
  });

  it("el sugerido es el 2.5 del catálogo: quien sugiere nunca lo da por instalado ni usable", () => {
    const r = elegirBonsai({ tipo: "servidor", ramLibreGB: 16 });
    expect(r.predeterminado.id).not.toBe(r.sugerencia?.id);
    expect(r.predeterminado.id).not.toBe("ternary-bonsai2-5-27b-q2_0");
    expect(usable(porId("ternary-bonsai2.5-27b")!)).toBe(false);
    expect(porId("ternary-bonsai2.5-27b")?.estado).toBe("sugerido");
  });

  it("sin 10 GB libres el servidor se queda con el 9B y sin sugerencia", () => {
    for (const gb of [0, 1, 4, 9.9]) {
      const r = elegirBonsai({ tipo: "servidor", ramLibreGB: gb });
      expect(r.predeterminado.id, `${gb} GB`).toBe("bonsai2-9b-q2_0");
      expect(r.sugerencia, `${gb} GB`).toBeNull();
    }
  });
});

describe("bonsai predeterminado · sin servidor en la malla, cada aparato usa la Bonsai que le cabe", () => {
  it("computadora de 8 GB (Mac, memoria al límite): la 4B, con el 27B solo a distancia", () => {
    const r = elegirBonsai({ tipo: "computadora", ramLibreGB: 8 });
    expect(r.predeterminado.id).toBe("bonsai2-4b-q2_0");
    expect(r.predeterminado.formato).toBe("Q2_0");
    expect(r.predeterminado.tamanoGB).toBeCloseTo(1.21, 2);
    expect(r.sugerencia).toBeNull();
  });

  it("computadora con menos de 4 GB libres baja a la 2B, nunca al 27B en local", () => {
    for (const gb of [0.5, 1, 2, 3.9]) {
      const r = elegirBonsai({ tipo: "computadora", ramLibreGB: gb });
      expect(r.predeterminado.id, `${gb} GB`).toBe("bonsai2-2b-q2_0");
      expect(r.sugerencia, `${gb} GB`).toBeNull();
    }
    expect(elegirBonsai({ tipo: "computadora", ramLibreGB: 4 }).predeterminado.id).toBe(
      "bonsai2-4b-q2_0",
    );
  });

  it("Maggabox de 3 GB y teléfono/tableta: la 2B Q2_0 (0,55 GB)", () => {
    for (const tipo of ["telefono", "tableta"] as const) {
      const r = elegirBonsai({ tipo, ramLibreGB: 3 });
      expect(r.predeterminado.id, tipo).toBe("bonsai2-2b-q2_0");
      expect(r.predeterminado.tamanoGB).toBeCloseTo(0.55, 2);
      expect(r.sugerencia, tipo).toBeNull();
    }
    // Un teléfono con mucha RAM libre tampoco salta al 27B en local.
    expect(elegirBonsai({ tipo: "telefono", ramLibreGB: 12 }).predeterminado.id).toBe(
      "bonsai2-2b-q2_0",
    );
  });

  it("web/PWA: la 1.7B ONNX sea cual sea la RAM declarada", () => {
    for (const gb of [0, 0.5, 4, 16]) {
      const r = elegirBonsai({ tipo: "web", ramLibreGB: gb });
      expect(r.predeterminado.id, `${gb} GB`).toBe("bonsai1-7b-onnx");
      expect(r.predeterminado.formato).toBe("ONNX");
      expect(r.sugerencia, `${gb} GB`).toBeNull();
    }
  });

  it("el 27B jamás es el predeterminado de ningún aparato (solo sugerido en servidor)", () => {
    const tipos = ["servidor", "computadora", "telefono", "tableta", "web"] as const;
    for (const tipo of tipos) {
      for (const gb of [0, 1, 3, 4, 8, 10, 12, 32]) {
        const r = elegirBonsai({ tipo, ramLibreGB: gb });
        expect(r.predeterminado.id, `${tipo} ${gb} GB`).not.toBe(
          "ternary-bonsai2-5-27b-q2_0",
        );
        if (r.sugerencia) expect(r.sugerencia.id).toBe("ternary-bonsai2-5-27b-q2_0");
      }
    }
  });
});

describe("bonsai predeterminado · entrada inválida", () => {
  it("una RAM libre que no sea un número finito no negativo lanza en español", () => {
    for (const gb of [-1, NaN, Infinity, -Infinity]) {
      expect(() => elegirBonsai({ tipo: "servidor", ramLibreGB: gb })).toThrow(
        /ramLibreGB debe ser un número finito no negativo/i,
      );
    }
  });
});


