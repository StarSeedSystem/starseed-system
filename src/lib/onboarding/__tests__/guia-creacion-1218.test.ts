import { describe, it, expect } from "vitest";
import { PASOS_GUIA } from "../guia-completa";

describe("guia-completa", () => {
  it("contiene pasos para Centro de Creación, Diseños, Proyectos y Calendario", () => {
    const ids = PASOS_GUIA.map((p) => p.id);
    expect(ids).toContain("centro-creacion");
    expect(ids).toContain("disenos");
    expect(ids).toContain("proyectos");
    expect(ids).toContain("calendario");
  });
});
