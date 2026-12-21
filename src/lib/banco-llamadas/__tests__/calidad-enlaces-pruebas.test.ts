/** LAB1220G · el almacén que lee el radar: lo publicado por las tandas, con aviso a los suscriptores. */
import { describe, expect, it } from "vitest";
import { calidadDe, leerCalidadEnlaces, publicarCalidadEnlaces, suscribirCalidadEnlaces } from "../calidad-enlaces-pruebas";

describe("calidad por enlace para el radar (LAB1220G)", () => {
    it("publica, avisa y busca por pareja sin orden", () => {
        let avisos = 0;
        const quitar = suscribirCalidadEnlaces(() => avisos++);
        publicarCalidadEnlaces([{ a: "2f497ab2", b: "62d50afc", carril: "ble-gatt", ok: 2, fallos: 0, ultimoMs: 120, ultimoKbps: null, t: 1 }]);
        expect(avisos).toBe(1);
        expect(leerCalidadEnlaces()).toHaveLength(1);
        expect(calidadDe("62d50afc", "2f497ab2", "ble-gatt")?.ultimoMs).toBe(120);
        expect(calidadDe("62d50afc", "2f497ab2", "lan-tcp")).toBeNull();
        quitar();
        publicarCalidadEnlaces([]);
        expect(avisos).toBe(1);
    });
});
