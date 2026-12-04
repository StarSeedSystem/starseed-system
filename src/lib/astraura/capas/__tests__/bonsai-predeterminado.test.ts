import { describe, it, expect } from "vitest";
import {
  modeloBonsaiPredeterminado,
  tipoPredeterminado,
  requiereInstalacion,
  tipoNodoParaRam,
} from "../bonsai-predeterminado";

describe("modeloBonsaiPredeterminado", () => {
  it("retorna 27B para servidor con ≥10 GB libres", () => {
    expect(modeloBonsaiPredeterminado(10240)).toBe("ternary-bonsai2.5-27b");
    expect(modeloBonsaiPredeterminado(12000)).toBe("ternary-bonsai2.5-27b");
    expect(modeloBonsaiPredeterminado(20000)).toBe("ternary-bonsai2.5-27b");
  });

  it("retorna 9B para computadora con ≥4 GB libres", () => {
    expect(modeloBonsaiPredeterminado(4096)).toBe("ternary-bonsai2-9b");
    expect(modeloBonsaiPredeterminado(5000)).toBe("ternary-bonsai2-9b");
    expect(modeloBonsaiPredeterminado(8192)).toBe("ternary-bonsai2-9b");
    expect(modeloBonsaiPredeterminado(10239)).toBe("ternary-bonsai2-9b");
  });

  it("retorna 4B cuando no hay suficiente RAM para 9B pero sí para 4B", () => {
    expect(modeloBonsaiPredeterminado(4000)).toBe("ternary-bonsai2-4b");
    expect(modeloBonsaiPredeterminado(3072)).toBe("ternary-bonsai2-4b");
  });

  it("retorna 2B para Maggabox con 2-3 GB libres", () => {
    expect(modeloBonsaiPredeterminado(2048)).toBe("ternary-bonsai2-2b");
    expect(modeloBonsaiPredeterminado(1536)).toBe("ternary-bonsai2-2b");
    expect(modeloBonsaiPredeterminado(1024)).toBe("ternary-bonsai2-2b");
  });

  it("retorna 2B como fallback mínimo para dispositivos con muy poca RAM", () => {
    expect(modeloBonsaiPredeterminado(512)).toBe("ternary-bonsai2-2b");
    expect(modeloBonsaiPredeterminado(0)).toBe("ternary-bonsai2-2b");
    expect(modeloBonsaiPredeterminado(-1)).toBe("ternary-bonsai2-2b");
  });

  it("retorna 1.7B ONNX para web/PWA", () => {
    expect(modeloBonsaiPredeterminado(512, "web")).toBe("ternary-bonsai-1.7b-onnx");
    expect(modeloBonsaiPredeterminado(1024, "pwa")).toBe("ternary-bonsai-1.7b-onnx");
  });
});

describe("tipoPredeterminado", () => {
  it("indica si debe instalarse por defecto según hardware", () => {
    expect(tipoPredeterminado(10240)).toBe("instalado");
    expect(tipoPredeterminado(8192)).toBe("instalado");
    expect(tipoPredeterminado(4096)).toBe("instalado");
    expect(tipoPredeterminado(2048)).toBe("instalado");
    expect(tipoPredeterminado(512, "web")).toBe("instalado");
  });

  it("indica cuando es sugerido (requiere aprobacion)", () => {
    expect(tipoPredeterminado(15360)).toBe("sugerido");
    expect(tipoPredeterminado(12000)).toBe("sugerido");
  });

  it("indica cuando es para red/malla (27B)", () => {
    const resultado = tipoPredeterminado(8192);
    expect(["instalado", "sugerido"]).toContain(resultado);
  });
});

describe("requiereInstalacion", () => {
  it("determina si hay suficiente espacio para el tipo indicado", () => {
    expect(requiereInstalacion("ternary-bonsai2.5-27b", 10240)).toBe(true);
    expect(requiereInstalacion("ternary-bonsai2.5-27b", 8191)).toBe(false);
    expect(requiereInstalacion("ternary-bonsai2-9b", 4096)).toBe(true);
    expect(requiereInstalacion("ternary-bonsai2-9b", 4095)).toBe(false);
    expect(requiereInstalacion("ternary-bonsai2-4b", 2560)).toBe(true);
    expect(requiereInstalacion("ternary-bonsai2-4b", 2559)).toBe(false);
    expect(requiereInstalacion("ternary-bonsai2-2b", 2048)).toBe(true);
    expect(requiereInstalacion("ternary-bonsai2-2b", 2047)).toBe(false);
    expect(requiereInstalacion("ternary-bonsai-1.7b-onnx", 4096)).toBe(true);
    expect(requiereInstalacion("ternary-bonsai-1.7b-onnx", 256)).toBe(false);
  });
});

describe("tipoNodoParaRam", () => {
  it("clasifica el nodo por RAM disponible", () => {
    expect(tipoNodoParaRam(12000)).toBe("servidor");
    expect(tipoNodoParaRam(8000)).toBe("computadora");
    expect(tipoNodoParaRam(4096)).toBe("computadora");
    expect(tipoNodoParaRam(3071)).toBe("maggabox");
    expect(tipoNodoParaRam(512)).toBe("maggabox");
  });

  it("maneja valores en los límites", () => {
    expect(tipoNodoParaRam(10240)).toBe("servidor");
    expect(tipoNodoParaRam(10239)).toBe("computadora");
    expect(tipoNodoParaRam(4096)).toBe("computadora");
    expect(tipoNodoParaRam(4095)).toBe("computadora");
    expect(tipoNodoParaRam(3072)).toBe("maggabox");
    expect(tipoNodoParaRam(3071)).toBe("maggabox");
    expect(tipoNodoParaRam(2048)).toBe("maggabox");
  });
});