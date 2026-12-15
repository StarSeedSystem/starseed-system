import { describe, it, expect } from "vitest";
import { vistaBucle } from "../bucle-automejora";

describe("vistaBucle", () => {
  it("should return correct data for 'espera-candidata'", () => {
    const vista = vistaBucle({ fase: "espera-candidata", iteracion: 2 });
    expect(vista.fase).toBe("espera-candidata");
    expect(vista.progreso).toBe(0);
    expect(vista.iteracion).toBe(2);
    expect(vista.titulo).toBe("Buscando cambios");
  });

  it("should return correct data for 'esperando-integracion'", () => {
    const vista = vistaBucle({ fase: "esperando-integracion" });
    expect(vista.fase).toBe("esperando-integracion");
    expect(vista.progreso).toBe(1);
    expect(vista.accionDelDueno).toBe("Revisa y aprueba la versión cuando quieras.");
  });

  it("should handle 'parado' with motive", () => {
    const vista = vistaBucle({ fase: "parado", motivo: "Error crítico", faseAnterior: "probando" });
    expect(vista.fase).toBe("parado");
    expect(vista.parado).toBe(true);
    expect(vista.motivoParo).toBe("Error crítico");
    expect(vista.progreso).toBeGreaterThan(0);
    expect(vista.progreso).toBeLessThan(1);
  });

  it("should return 'desconocida' for invalid input", () => {
    const vista = vistaBucle(null);
    expect(vista.fase).toBe("desconocida");
    expect(vista.titulo).toBe("Sin datos del bucle");
  });

  it("should return 'desconocida' for unknown phase", () => {
    const vista = vistaBucle({ fase: "algo-extraño" });
    expect(vista.fase).toBe("desconocida");
    expect(vista.titulo).toBe("Sin datos del bucle");
  });

  it("should handle negative iteration as 0", () => {
    const vista = vistaBucle({ fase: "verde", iteracion: -5 });
    expect(vista.iteracion).toBe(0);
  });

  it("should handle NaN iteration as 0", () => {
    const vista = vistaBucle({ fase: "verde", iteracion: NaN });
    expect(vista.iteracion).toBe(0);
  });

  it("should handle iteration missing as 0", () => {
    const vista = vistaBucle({ fase: "verde" });
    expect(vista.iteracion).toBe(0);
  });
});
