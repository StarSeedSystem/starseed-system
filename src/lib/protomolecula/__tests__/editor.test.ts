import { describe, it, expect, vi } from "vitest";
import { moleculaDesdeImagen, abrirEnProtomolecula } from "../editor";
import { PROTO_ORB_ABRIR_EVENT } from "../orbe-bus";

describe("moleculaDesdeImagen", () => {
  it("debería crear una molécula válida para una url https", () => {
    const url = "https://example.com/image.png";
    const ahora = 1000;
    const m = moleculaDesdeImagen(url, ahora);
    expect(m.id).toContain("img-");
    expect(m.capas[0].referencia?.id).toBe(url);
    expect(m.creadaEn).toBe(ahora);
  });

  it("debería lanzar error para urls invalidas", () => {
    expect(() => moleculaDesdeImagen("javascript:alert(1)", 1000)).toThrow();
  });
});

describe("abrirEnProtomolecula", () => {
  it("debería disparar el evento al abrir", async () => {
    const url = "https://example.com/image.png";
    const dispatchEvent = vi.fn();
    (global as any).window = { dispatchEvent };
    await abrirEnProtomolecula.abrirProtomoleculaEditor(url);
    expect(dispatchEvent).toHaveBeenCalledWith(
      expect.objectContaining({ type: PROTO_ORB_ABRIR_EVENT })
    );
    delete (global as any).window;
  });
});
