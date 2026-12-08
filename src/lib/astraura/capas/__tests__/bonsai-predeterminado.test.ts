import { describe, it, expect } from "vitest";
import { elegirBonsai, MODELOS_BONSAI } from "../../reparto-bonsai";

describe("bonsai-predeterminado", () => {
  it("contiene los modelos esperados en el catálogo incluyendo 2.5 27B", () => {
    const ids = MODELOS_BONSAI.map((m) => m.id);
    expect(ids).toContain("ternary-bonsai2-5-27b-q2_0");
    expect(ids).toContain("bonsai2-9b-q2_0");
    expect(ids).toContain("bonsai2-4b-q2_0");
    expect(ids).toContain("bonsai2-2b-q2_0");
    expect(ids).toContain("bonsai1-7b-onnx");
  });

  it("asigna Bonsai 2.5 27B como sugerencia en servidor con RAM >= 10GB", () => {
    const res = elegirBonsai({ tipo: "servidor", ramLibreGB: 12 });
    expect(res.predeterminado.id).toBe("bonsai2-9b-q2_0");
    expect(res.sugerencia?.id).toBe("ternary-bonsai2-5-27b-q2_0");
  });

  it("asigna modelos correctos por aparato y RAM libre", () => {
    const pc = elegirBonsai({ tipo: "computadora", ramLibreGB: 8 });
    expect(pc.predeterminado.id).toBe("bonsai2-4b-q2_0");

    const tel = elegirBonsai({ tipo: "telefono", ramLibreGB: 3 });
    expect(tel.predeterminado.id).toBe("bonsai2-2b-q2_0");

    const web = elegirBonsai({ tipo: "web", ramLibreGB: 4 });
    expect(web.predeterminado.id).toBe("bonsai1-7b-onnx");
  });
});
