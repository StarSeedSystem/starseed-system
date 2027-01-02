import { describe, it, expect } from "vitest";
import { claveCacheTimbre } from "../cache-key";
import type { Timbre } from "../timbres-catalogo";

describe("claveCacheTimbre", () => {
    const timbreBase: Timbre = {
        id: "test-timbre",
        nombre: "Test",
        genero: "neutra",
        desc: "Test timbre",
        local: { voz: "em_alex", speed: 1.0 },
        sistema: { bases: ["Paulina"], pitch: 1.0, rate: 1.0 },
        expr: { arco: 0.1, vivacidad: 0.1, calidez: 0.1 },
    };

    it("incluye el id del timbre", () => {
        const t1 = { ...timbreBase, id: "timbre-1" };
        const t2 = { ...timbreBase, id: "timbre-2" };
        expect(claveCacheTimbre("hola", t1)).not.toBe(claveCacheTimbre("hola", t2));
    });

    it("incluye la voz local", () => {
        const t1 = { ...timbreBase, local: { ...timbreBase.local, voz: "ef_dora" } };
        const t2 = { ...timbreBase, local: { ...timbreBase.local, voz: "em_alex" } };
        expect(claveCacheTimbre("hola", t1)).not.toBe(claveCacheTimbre("hola", t2));
    });

    it("incluye la velocidad", () => {
        const t1 = { ...timbreBase, local: { ...timbreBase.local, speed: 1.0 } };
        const t2 = { ...timbreBase, local: { ...timbreBase.local, speed: 1.2 } };
        expect(claveCacheTimbre("hola", t1)).not.toBe(claveCacheTimbre("hola", t2));
    });

    it("incluye el instruct", () => {
        const t1 = { ...timbreBase, local: { ...timbreBase.local, instruct: "female, young adult" } };
        const t2 = { ...timbreBase, local: { ...timbreBase.local, instruct: "male, elderly" } };
        const t3 = { ...timbreBase, local: { ...timbreBase.local, instruct: undefined } };
        expect(claveCacheTimbre("hola", t1)).not.toBe(claveCacheTimbre("hola", t2));
        expect(claveCacheTimbre("hola", t1)).not.toBe(claveCacheTimbre("hola", t3));
        expect(claveCacheTimbre("hola", t2)).not.toBe(claveCacheTimbre("hola", t3));
    });

    it("incluye la referencia de audio", () => {
        const t1 = { ...timbreBase, local: { ...timbreBase.local, ref: "/refs/mi-voz.wav" } };
        const t2 = { ...timbreBase, local: { ...timbreBase.local, ref: "/refs/otra-voz.wav" } };
        const t3 = { ...timbreBase, local: { ...timbreBase.local, ref: undefined } };
        expect(claveCacheTimbre("hola", t1)).not.toBe(claveCacheTimbre("hola", t2));
        expect(claveCacheTimbre("hola", t1)).not.toBe(claveCacheTimbre("hola", t3));
        expect(claveCacheTimbre("hola", t2)).not.toBe(claveCacheTimbre("hola", t3));
    });

    it("incluye el flag clon", () => {
        const t1 = { ...timbreBase, local: { ...timbreBase.local, clon: true } };
        const t2 = { ...timbreBase, local: { ...timbreBase.local, clon: false } };
        const t3 = { ...timbreBase, local: { ...timbreBase.local, clon: undefined } };
        expect(claveCacheTimbre("hola", t1)).not.toBe(claveCacheTimbre("hola", t2));
        expect(claveCacheTimbre("hola", t1)).not.toBe(claveCacheTimbre("hola", t3));
        expect(claveCacheTimbre("hola", t2)).not.toBe(claveCacheTimbre("hola", t3));
    });

    it("incluye la seed", () => {
        const t1 = { ...timbreBase, local: { ...timbreBase.local, seed: 42 } };
        const t2 = { ...timbreBase, local: { ...timbreBase.local, seed: 123 } };
        const t3 = { ...timbreBase, local: { ...timbreBase.local, seed: undefined } };
        expect(claveCacheTimbre("hola", t1)).not.toBe(claveCacheTimbre("hola", t2));
        expect(claveCacheTimbre("hola", t1)).not.toBe(claveCacheTimbre("hola", t3));
        expect(claveCacheTimbre("hola", t2)).not.toBe(claveCacheTimbre("hola", t3));
    });

    it("incluye el pitch", () => {
        const t1 = { ...timbreBase, local: { ...timbreBase.local, pitch: 1.2 } };
        const t2 = { ...timbreBase, local: { ...timbreBase.local, pitch: 0.8 } };
        const t3 = { ...timbreBase, local: { ...timbreBase.local, pitch: undefined } };
        expect(claveCacheTimbre("hola", t1)).not.toBe(claveCacheTimbre("hola", t2));
        expect(claveCacheTimbre("hola", t1)).not.toBe(claveCacheTimbre("hola", t3));
        expect(claveCacheTimbre("hola", t2)).not.toBe(claveCacheTimbre("hola", t3));
    });

    it("incluye el texto", () => {
        const t = timbreBase;
        expect(claveCacheTimbre("hola mundo", t)).not.toBe(claveCacheTimbre("adios mundo", t));
    });

    it("ignora espacios en blanco al inicio y final del texto", () => {
        const t = timbreBase;
        expect(claveCacheTimbre("  hola  ", t)).toBe(claveCacheTimbre("hola", t));
    });

    it("produce claves deterministas para el mismo input", () => {
        const t = { ...timbreBase, local: { ...timbreBase.local, instruct: "test", ref: "/ref.wav", seed: 42, pitch: 1.1, clon: true } };
        expect(claveCacheTimbre("hola", t)).toBe(claveCacheTimbre("hola", t));
    });
});
