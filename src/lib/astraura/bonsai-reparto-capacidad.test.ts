import { describe, it, expect } from "vitest";
import {
  tipoAparatoValido,
  CATALOGO_BONSAI,
  elegirBonsai,
  sugerirActualizacion,
  type TipoAparato,
  type ModeloBonsai,
} from "./bonsai-reparto-capacidad";

describe("TipoAparato", () => {
  it("acepta los cinco tipos válidos", () => {
    expect(tipoAparatoValido("servidor")).toBe(true);
    expect(tipoAparatoValido("computadora")).toBe(true);
    expect(tipoAparatoValido("telefono")).toBe(true);
    expect(tipoAparatoValido("tableta")).toBe(true);
    expect(tipoAparatoValido("web")).toBe(true);
  });

  it("rechaza tipos inválidos", () => {
    expect(tipoAparatoValido("laptop")).toBe(false);
    expect(tipoAparatoValido("movil")).toBe(false);
    expect(tipoAparatoValido("")).toBe(false);
  });
});

describe("CATALOGO_BONSAI", () => {
  it("contiene al menos los 5 modelos requeridos", () => {
    const ids = CATALOGO_BONSAI.map((m) => m.id);
    expect(ids).toContain("bonsai-2.5-27b-q2");
    expect(ids).toContain("bonsai-2-9b-q2");
    expect(ids).toContain("bonsai-2-4b-q2");
    expect(ids).toContain("bonsai-2-2b-q2");
    expect(ids).toContain("bonsai-1.7b-onnx");
  });

  it("el 27B solo corre en servidor", () => {
    const m27 = CATALOGO_BONSAI.find((m) => m.id === "bonsai-2.5-27b-q2")!;
    expect(m27.aparatos).toEqual(["servidor"]);
    expect(m27.tamanoGB).toBe(7.67);
    expect(m27.minimoLibreGB).toBe(10);
  });

  it("el 9B corre en servidor y computadora", () => {
    const m9 = CATALOGO_BONSAI.find((m) => m.id === "bonsai-2-9b-q2")!;
    expect(m9.aparatos).toEqual(["servidor", "computadora"]);
    expect(m9.tamanoGB).toBe(2.56);
    expect(m9.minimoLibreGB).toBe(4);
  });

  it("el 4B corre en computadora", () => {
    const m4 = CATALOGO_BONSAI.find((m) => m.id === "bonsai-2-4b-q2")!;
    expect(m4.aparatos).toEqual(["computadora"]);
    expect(m4.tamanoGB).toBe(1.21);
    expect(m4.minimoLibreGB).toBe(2);
  });

  it("el 2B corre en servidor, computadora, teléfono y tableta", () => {
    const m2 = CATALOGO_BONSAI.find((m) => m.id === "bonsai-2-2b-q2")!;
    expect(m2.aparatos).toEqual(["servidor", "computadora", "telefono", "tableta"]);
    expect(m2.tamanoGB).toBe(0.55);
    expect(m2.minimoLibreGB).toBe(0.8);
  });

  it("el 1.7B ONNX solo corre en web", () => {
    const monnx = CATALOGO_BONSAI.find((m) => m.id === "bonsai-1.7b-onnx")!;
    expect(monnx.aparatos).toEqual(["web"]);
    expect(monnx.tamanoGB).toBe(0.5);
    expect(monnx.minimoLibreGB).toBe(0);
  });
});

describe("elegirBonsai", () => {
  it("A1 con 5.8 GB → 9B local y 27B remoto", () => {
    const r = elegirBonsai({ tipo: "computadora", libreGB: 5.8 });
    expect(r.local?.id).toBe("bonsai-2-9b-q2");
    expect(r.remoto?.id).toBe("bonsai-2.5-27b-q2");
    expect(r.motivo).toContain("9B");
  });

  it("servidor con 18 GB → 27B local y remoto null", () => {
    const r = elegirBonsai({ tipo: "servidor", libreGB: 18 });
    expect(r.local?.id).toBe("bonsai-2.5-27b-q2");
    expect(r.remoto).toBeNull();
    expect(r.motivo).toContain("27B");
  });

  it("Mac con 1.5 GB libres → 2B", () => {
    const r = elegirBonsai({ tipo: "computadora", libreGB: 1.5 });
    expect(r.local?.id).toBe("bonsai-2-2b-q2");
    expect(r.remoto?.id).toBe("bonsai-2.5-27b-q2");
  });

  it("teléfono con 4 GB → 2B (nunca 9B)", () => {
    const r = elegirBonsai({ tipo: "telefono", libreGB: 4 });
    expect(r.local?.id).toBe("bonsai-2-2b-q2");
    expect(r.local?.id).not.toBe("bonsai-2-9b-q2");
    expect(r.remoto?.id).toBe("bonsai-2.5-27b-q2");
  });

  it("web → 1.7B ONNX", () => {
    const r = elegirBonsai({ tipo: "web", libreGB: 1 });
    expect(r.local?.id).toBe("bonsai-1.7b-onnx");
    expect(r.remoto).toBeNull();
  });

  it("libreGB NaN → el modelo más pequeño compatible o null", () => {
    const r = elegirBonsai({ tipo: "computadora", libreGB: NaN });
    expect(r.local?.id).toBe("bonsai-2-2b-q2");
  });

  it("libreGB negativo → el modelo más pequeño compatible o null", () => {
    const r = elegirBonsai({ tipo: "computadora", libreGB: -5 });
    expect(r.local?.id).toBe("bonsai-2-2b-q2");
  });

  it("servidor con 3 GB → null local (no cabe 27B ni 9B), 27B remoto", () => {
    const r = elegirBonsai({ tipo: "servidor", libreGB: 3 });
    expect(r.local).toBeNull();
    expect(r.remoto?.id).toBe("bonsai-2.5-27b-q2");
  });

  it("telefono con 0.5 GB → null (no cabe 2B)", () => {
    const r = elegirBonsai({ tipo: "telefono", libreGB: 0.5 });
    expect(r.local).toBeNull();
    expect(r.remoto?.id).toBe("bonsai-2.5-27b-q2");
  });
});

describe("sugerirActualizacion", () => {
  it("devuelve null cuando ya tiene el adecuado", () => {
    expect(sugerirActualizacion("bonsai-2-9b-q2", { tipo: "computadora", libreGB: 5.8 })).toBeNull();
    expect(sugerirActualizacion("bonsai-2.5-27b-q2", { tipo: "servidor", libreGB: 18 })).toBeNull();
    expect(sugerirActualizacion("bonsai-2-2b-q2", { tipo: "telefono", libreGB: 4 })).toBeNull();
    expect(sugerirActualizacion("bonsai-1.7b-onnx", { tipo: "web", libreGB: 1 })).toBeNull();
  });

  it("devuelve el id del modelo elegido si es distinto", () => {
    expect(sugerirActualizacion("bonsai-2-4b-q2", { tipo: "computadora", libreGB: 5.8 })).toBe("bonsai-2-9b-q2");
    expect(sugerirActualizacion("bonsai-2-2b-q2", { tipo: "computadora", libreGB: 5.8 })).toBe("bonsai-2-9b-q2");
    expect(sugerirActualizacion("bonsai-2-9b-q2", { tipo: "servidor", libreGB: 18 })).toBe("bonsai-2.5-27b-q2");
  });

  it("maneja NaN y negativos como 0", () => {
    expect(sugerirActualizacion("bonsai-2-9b-q2", { tipo: "computadora", libreGB: NaN })).toBe("bonsai-2-2b-q2");
    expect(sugerirActualizacion("bonsai-2-9b-q2", { tipo: "computadora", libreGB: -1 })).toBe("bonsai-2-2b-q2");
  });
});