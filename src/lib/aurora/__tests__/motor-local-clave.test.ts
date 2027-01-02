import { describe, expect, it } from "vitest";
import { claveSintesis } from "@/lib/aurora/motor-local";
import { TIMBRES, type Timbre } from "@/lib/aurora/timbres-catalogo";

const base = TIMBRES[0];
const conLocal = (cambio: Partial<Timbre["local"]>): Timbre => ({ ...base, local: { ...base.local, ...cambio } });

describe("claveSintesis: la caché distingue todo lo que cambia el audio", () => {
    it.each<[string, Partial<Timbre["local"]>]>([
        ["speed", { speed: 1.3 }],
        ["instruct", { instruct: "male, elderly, very low pitch" }],
        ["ref", { ref: "refs/otra.wav" }],
        ["clon", { clon: true }],
    ])("cambia la clave si cambia %s", (_nombre, cambio) => {
        expect(claveSintesis("Hola", conLocal(cambio))).not.toBe(claveSintesis("Hola", base));
    });

    it("comparte la clave entre peticiones idénticas", () => {
        expect(claveSintesis("  Hola ", conLocal({}))).toBe(claveSintesis("Hola", base));
    });
});
