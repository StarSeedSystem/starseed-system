import { describe, it, expect, vi } from "vitest";
import { ColaSubtitulos } from "../subtitulos-vivos";

describe("ColaSubtitulos", () => {
  it("debe traducir fragmentos finales", async () => {
    const traducir = vi.fn().mockResolvedValue("translated");
    const cola = new ColaSubtitulos(traducir);
    cola.alFragmento({ id: 1, texto: "hello", final: true, t: 100 });
    await cola.alTerminar();
    expect(cola.visibles()[0].traducido).toBe("translated");
  });

  it("debe traducir parciales largos tras el timeout", async () => {
    const traducir = vi.fn().mockResolvedValue("traducido");
    const cola = new ColaSubtitulos(traducir, { minCaracteresParcial: 5 });
    cola.alFragmento({ id: 1, texto: "largo", final: false, t: 100 });
    cola.tick(900);
    await cola.alTerminar();
    expect(cola.visibles()[0].estado).toBe("listo");
  });

  it("no debe exceder 2 traducciones simultáneas", async () => {
    let activas = 0;
    let maxActivas = 0;
    const traducir = vi.fn().mockImplementation(async () => {
      activas++;
      maxActivas = Math.max(maxActivas, activas);
      await new Promise((r) => setTimeout(r, 50));
      activas--;
      return "t";
    });
    const cola = new ColaSubtitulos(traducir);
    cola.alFragmento({ id: 1, texto: "1", final: true, t: 100 });
    cola.alFragmento({ id: 2, texto: "2", final: true, t: 100 });
    cola.alFragmento({ id: 3, texto: "3", final: true, t: 100 });
    await cola.alTerminar();
    expect(maxActivas).toBeLessThanOrEqual(2);
  });
});
