/**
 * (CPD1202 · capacidad-1002) Pruebas del monitor de memoria para elegir la versión
 * de Bonsai (`src/ai/bonsai-memory-guard.ts`) y de las utilidades de memoria
 * (`src/lib/memory-utils.ts`). Todo puro: sin red, sin disco, sin procesos.
 */
import { describe, expect, it } from "vitest";
import {
  explicarBonsai,
  getRecommendedBonsaiModel,
  rangoBonsaiPara,
} from "@/ai/bonsai-memory-guard";
import {
  bytesAMb,
  describirMemoria,
  esMemoriaValida,
  mbAGb,
  mbABytes,
  normalizarMemoriaMB,
  presionMemoria,
} from "@/lib/memory-utils";

describe("getRecommendedBonsaiModel", () => {
  it("con menos de 500 MB libres ⇒ Bonsai 1.7B en ONNX (el más ligero)", () => {
    expect(getRecommendedBonsaiModel(499)).toBe("ternary-bonsai-1.7b-onnx");
    expect(getRecommendedBonsaiModel(0)).toBe("ternary-bonsai-1.7b-onnx");
    expect(getRecommendedBonsaiModel(320)).toBe("ternary-bonsai-1.7b-onnx");
  });

  it("de 500 a 1500 MB libres ⇒ Bonsai 2B", () => {
    expect(getRecommendedBonsaiModel(500)).toBe("ternary-bonsai2-2b");
    expect(getRecommendedBonsaiModel(1000)).toBe("ternary-bonsai2-2b");
    expect(getRecommendedBonsaiModel(1499)).toBe("ternary-bonsai2-2b");
  });

  it("de 1500 a 4000 MB libres ⇒ Bonsai 4B", () => {
    expect(getRecommendedBonsaiModel(1500)).toBe("ternary-bonsai2-4b");
    expect(getRecommendedBonsaiModel(2500)).toBe("ternary-bonsai2-4b");
    expect(getRecommendedBonsaiModel(3999)).toBe("ternary-bonsai2-4b");
  });

  it("de 4000 a 10000 MB libres ⇒ Bonsai 9B", () => {
    expect(getRecommendedBonsaiModel(4000)).toBe("ternary-bonsai2-9b");
    expect(getRecommendedBonsaiModel(8000)).toBe("ternary-bonsai2-9b");
    expect(getRecommendedBonsaiModel(10000)).toBe("ternary-bonsai2-9b");
  });

  it("por encima de 10000 MB libres ⇒ Bonsai 27B", () => {
    expect(getRecommendedBonsaiModel(10001)).toBe("ternary-bonsai2.5-27b");
    expect(getRecommendedBonsaiModel(16384)).toBe("ternary-bonsai2.5-27b");
  });

  it("una medida sucia (negativa, NaN o infinita) ⇒ el modelo más ligero, sin lanzar", () => {
    expect(getRecommendedBonsaiModel(-500)).toBe("ternary-bonsai-1.7b-onnx");
    expect(getRecommendedBonsaiModel(Number.NaN)).toBe("ternary-bonsai-1.7b-onnx");
    expect(getRecommendedBonsaiModel(Number.POSITIVE_INFINITY)).toBe("ternary-bonsai-1.7b-onnx");
  });
});

describe("rangoBonsaiPara y explicarBonsai", () => {
  it("el rango trae el nombre legible y el runtime que toca", () => {
    const ligero = rangoBonsaiPara(200);
    expect(ligero.nombre).toContain("1.7B");
    expect(ligero.runtime).toBe("webgpu-onnx");
    const medio = rangoBonsaiPara(5000);
    expect(medio.nombre).toContain("9B");
    expect(medio.runtime).toBe("llama-cpp");
  });

  it("la explicación dice la RAM medida y el modelo que cabe, en español", () => {
    const texto = explicarBonsai(2048);
    expect(texto).toContain("2 GB");
    expect(texto).toContain("4B");
    expect(texto).toContain("presión");
  });
});

describe("utilidades de memoria (src/lib/memory-utils.ts)", () => {
  it("normalizarMemoriaMB sanea lo sucio y deja intacto lo bueno", () => {
    expect(normalizarMemoriaMB(2048)).toBe(2048);
    expect(normalizarMemoriaMB(0)).toBe(0);
    expect(normalizarMemoriaMB(-10)).toBe(0);
    expect(normalizarMemoriaMB(Number.NaN)).toBe(0);
    expect(normalizarMemoriaMB(null)).toBe(0);
    expect(normalizarMemoriaMB(undefined)).toBe(0);
  });

  it("esMemoriaValida solo acepta números finitos no negativos", () => {
    expect(esMemoriaValida(0)).toBe(true);
    expect(esMemoriaValida(12.5)).toBe(true);
    expect(esMemoriaValida(-1)).toBe(false);
    expect(esMemoriaValida(Number.NaN)).toBe(false);
    expect(esMemoriaValida("512")).toBe(false);
    expect(esMemoriaValida(null)).toBe(false);
  });

  it("convierte bytes, MB y GB sin perder la medida", () => {
    expect(bytesAMb(1024 * 1024 * 3)).toBe(3);
    expect(bytesAMb(Number.NaN)).toBe(0);
    expect(mbABytes(2)).toBe(2097152);
    expect(mbAGb(2048)).toBe(2);
    expect(mbAGb(2500)).toBe(2.4);
  });

  it("presionMemoria usa la proporción con total conocido y absolutos sin él", () => {
    expect(presionMemoria(1000, 8000)).toBe("baja");
    expect(presionMemoria(2400, 8000)).toBe("media");
    expect(presionMemoria(6400, 8000)).toBe("alta");
    expect(presionMemoria(500)).toBe("baja");
    expect(presionMemoria(2000)).toBe("media");
    expect(presionMemoria(12000)).toBe("alta");
  });

  it("describirMemoria habla en español con coma decimal", () => {
    expect(describirMemoria(512)).toBe("512 MB");
    expect(describirMemoria(2048)).toBe("2 GB");
    expect(describirMemoria(2560)).toBe("2,5 GB");
    expect(describirMemoria(Number.NaN)).toBe("0 MB");
  });
});
