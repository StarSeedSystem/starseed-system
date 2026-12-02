import { describe, it, expect } from "vitest";
import { leerCatalogo, usable } from "../catalogo";
import catalogoCrudo from "../../../../../config/capas-astraura.json";

// Las 9 capas de Colibri entraron desde config/capas-colibri-1027.json (CLB1027B):
// todas «por-verificar», ninguna usable hasta que el instalador mida su SHA-256.
const IDS_COLIBRI = [
  "colibri-laya",
  "colibri-gliner-decide",
  "colibri-clef",
  "colibri-olmoe-7b",
  "colibri-qwen3-coder-30b",
  "colibri-qwen36-35b",
  "colibri-deepseek-v4-flash-reap",
  "colibri-qwen38-flash-next",
  "colibri-glm-5.2",
];

describe("catálogo JSON con las 9 capas de Colibri", () => {
  const catalogo = leerCatalogo(catalogoCrudo);
  const colibri = catalogo.capas.filter((e) => e.id.startsWith("colibri-"));

  it("leerCatalogo lee las 9 y todas pasan el esquema de EntradaCapa", () => {
    expect(colibri).toHaveLength(9);
    expect(colibri.map((e) => e.id)).toEqual(IDS_COLIBRI);
    // 22 y no 24: las 2 entradas «oído» de antes ya quedaban fuera del esquema.
    // (2026-10-29, PUB1029D) 23: LNN1028H añadió a propósito `ollama-qwen3-embedding-0.6b` (LEANN).
    // (2026-10-30, CPZ1025J) 26: entraron al banco Ternary Bonsai 2 de 2B, 4B y 9B.
    // (2026-12-02, SUP1202A) 28: BON1201A pasó `ternary-bonsai2-27b` a «sustituida» y añadió dos
    // Ternary Bonsai 2.5 27B «sugerido»; con estados que el esquema no conocía, se perdían en silencio.
    // El catálogo crece solo: se exige la base y que fuera del esquema sigan quedando solo 2 (las «oído»).
    expect(catalogo.capas.length).toBeGreaterThanOrEqual(28);
    expect(catalogoCrudo.capas.length - catalogo.capas.length).toBe(2);
    expect(catalogo.capas.map((e) => e.id)).toEqual(
      expect.arrayContaining(["ternary-bonsai2-27b", "ternary-bonsai2.5-27b", "ternary-bonsai2.5-27b-mlx"]),
    );
  });

  it("ninguna capa de Colibri es usable todavía", () => {
    for (const entrada of colibri) {
      expect(entrada.estado).toBe("por-verificar");
      expect(entrada.sha256).toBe("por-verificar");
      expect(usable(entrada)).toBe(false);
    }
  });

  it("todas son runtime colibri y formato safetensors con versión v2.0.0", () => {
    for (const entrada of colibri) {
      expect(entrada.runtime).toBe("colibri");
      expect(entrada.formato).toBe("safetensors");
      expect(entrada.version).toBe("colibri v2.0.0");
    }
  });

  it("las MoE profundas llevan streaming_disco y todas tienen ram_ok_mb", () => {
    const conStreaming = colibri.filter((e) => e.streaming_disco);
    expect(conStreaming.map((e) => e.id).sort()).toEqual([
      "colibri-deepseek-v4-flash-reap",
      "colibri-glm-5.2",
      "colibri-qwen38-flash-next",
    ]);
    expect(colibri.every((e) => typeof e.ram_ok_mb === "number")).toBe(true);
  });
});
