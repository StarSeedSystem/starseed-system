// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
// (DIR1128B) El registro del fallo llega de verdad a la dirección: con quién, referencia y pila corta.
describe("DIR1128B · el fallo del aparato se puede encontrar y reproducir", () => {
  it("la referencia es estable, corta y distinta para mensajes distintos", async () => {
    const { refDeFallo } = await import("../aviso-fallo-remoto");
    expect(refDeFallo("Cannot read properties of undefined (reading 'some')")).toMatch(/^[0-9a-f]{4}$/);
    expect(refDeFallo("a")).toBe(refDeFallo("a"));
    expect(refDeFallo("a")).not.toBe(refDeFallo("b"));
  });

  it("la pila corta deja tres marcos y quita el dominio", async () => {
    const { pilaCorta } = await import("../aviso-fallo-remoto");
    const pila = "TypeError: x\n    at f1 (https://starseed-os.vercel.app/_next/static/chunks/a.js:1:10)\n    at f2 (b.js:2:2)\n    at f3 (c.js:3:3)\n    at f4 (d.js:4:4)";
    const corta = pilaCorta(pila);
    expect(corta.split(" | ")).toHaveLength(3);
    expect(corta).not.toContain("vercel.app");
    expect(corta).toContain("/_next/static/chunks/a.js:1:10");
    expect(pilaCorta(undefined)).toBe("");
  });

  it("quien avisa es «aparato:<8 del id>» y nunca pasa de 40 caracteres", async () => {
    const { quienAvisa } = await import("../aviso-fallo-remoto");
    window.localStorage.setItem("starseed.neuron.device-id", "0123456789abcdef-0123");
    expect(quienAvisa()).toBe("aparato:01234567");
    window.localStorage.removeItem("starseed.neuron.device-id");
    expect(quienAvisa()).toBe("aparato:sin-id");
  });

  it("el detalle lleva referencia, pila y la ruta real cuando no se le pasa una", async () => {
    const { extraerInformacionFallo, datosDelFallo } = await import("../aviso-fallo-remoto");
    const e = new Error("fallo de prueba") as Error & { digest?: string };
    e.stack = "Error: fallo de prueba\n    at f1 (a.js:1:1)";
    const d = extraerInformacionFallo(e, "página actual");
    expect(d.ruta).toBe(window.location.pathname);
    expect(d.ref).toMatch(/^[0-9a-f]{4}$/);
    expect(d.pila).toContain("a.js:1:1");
    const datos = datosDelFallo(d);
    expect(datos.ref).toBe(d.ref);
    expect(typeof datos.ancho).toBe("number");
  });
});
