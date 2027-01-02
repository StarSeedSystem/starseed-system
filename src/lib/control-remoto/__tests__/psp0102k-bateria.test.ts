// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { leerBateriaAparato } from "../lecturas-pruebas";

const poner = (v: unknown) => Object.defineProperty(navigator, "getBattery", { value: v, configurable: true });
afterEach(() => poner(undefined));

describe("PSP0102K · leer la batería", () => {
    it("porcentaje y carga", async () => {
        poner(async () => ({ level: 0.734, charging: false }));
        expect(await leerBateriaAparato()).toMatchObject({ pct: 73, cargando: false });
    });
    it("sin dato se dice, no se inventa", async () => {
        poner(undefined);
        await expect(leerBateriaAparato()).rejects.toThrow("sin-dato-de-bateria");
    });
});
