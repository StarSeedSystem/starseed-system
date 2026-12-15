/**
 * NEU1116B — neuronasllamables: quién se puede llamar y por medio (2026-12-15) — vitest.
 * ═════════════════════════════════════════════════════════════════════════════════
 * Una prueba por criterio, comportamiento puro, sin red.
 */
import { describe, it, expect } from "vitest";
import { filasLlamables } from "@/lib/llamadas/neuronas-llamables";

const haceNeurona = (overrides: Partial<NeuronaLlamable>): NeuronaLlamable => ({
    id: "n1",
    nombre: "Neurona A",
    enLinea: true,
    esEsteAparato: false,
    medios: { enlaceLocal: false, bluetooth: false, internet: false },
    ...overrides,
});

const neurona = (overrides: Partial<NeuronaLlamable> = {}): NeuronaLlamable => ({
    id: "n1",
    nombre: "Neurona A",
    enLinea: true,
    esEsteAparato: false,
    ultimaVez: undefined,
    medios: { enlaceLocal: false, bluetooth: false, internet: false },
    ...overrides,
});

describe("filasLlamables (NEU1116B)", () => {
    it("bluetooth-only → mejorMedio bluetooth y tipos [audio, video]", () => {
        const result = filasLlamables([
            neurona({
                medios: { enlaceLocal: false, bluetooth: true, internet: false },
                nombre: "Neurona BT",
            }),
        ]);
        expect(result).toHaveLength(1);
        expect(result[0].mejorMedio).toBe("bluetooth");
        expect(result[0].tipos).toEqual(["audio", "video"]);
        expect(result[0].puedeLlamar).toBe(true);
    });

    it("con enlace-local o internet los tres tipos [audio, video, pantalla]", () => {
        const result = filasLlamables([
            neurona({ medios: { enlaceLocal: true, bluetooth: false, internet: false } }),
            neurona({ medios: { enlaceLocal: false, bluetooth: false, internet: true } }),
        ]);
        expect(result).toHaveLength(2);
        expect(result[0].mejorMedio).toBe("enlace-local");
        expect(result[0].tipos).toEqual(["audio", "video", "pantalla"]);
        expect(result[1].mejorMedio).toBe("internet");
        expect(result[1].tipos).toEqual(["audio", "video", "pantalla"]);
    });

    it("sin medio → no llamable, motivo Sin enlace con esa neurona", () => {
        const result = filasLlamables([
            neurona({ nombre: "Sin medio" }),
        ]);
        expect(result).toHaveLength(1);
        expect(result[0].puedeLlamar).toBe(false);
        expect(result[0].motivo).toBe("Sin enlace con esa neurona");
        expect(result[0].mejorMedio).toBeNull();
        expect(result[0].tipos).toEqual([]);
    });

    it("desconectada → motivo Desconectada · vista <ultimaVez> si existe", () => {
        const conUltimaVez = neurona({ enLinea: false, ultimaVez: "2026-11-20T15:30:00Z", nombre: "Desconexa" });
        const sinUltimaVez = neurona({ enLinea: false, nombre: "Desconectada" });

        const result = filasLlamables([conUltimaVez, sinUltimaVez]);
        expect(result).toHaveLength(2);
        const motivos = result.map((r) => r.motivo);
        expect(motivos).toEqual(expect.arrayContaining(["Desconectada · vista 2026-11-20T15:30:00Z", "Desconectada"]));
    });

    it("esEsteAparato → excluido del resultado", () => {
        const result = filasLlamables([
            neurona({ esEsteAparato: true, nombre: "Este Aparato" }),
            neurona({ nombre: "Otra Neurona" }),
        ]);
        expect(result).toHaveLength(1);
        expect(result[0].nombre).toBe("Otra Neurona");
    });

    it("orden: puedeLlamar primero, luego por nombre (es)", () => {
        const result = filasLlamables([
            neurona({ nombre: "Zebra", enLinea: true, medios: { bluetooth: true, enlaceLocal: false, internet: false }, esEsteAparato: false }),
            neurona({ nombre: "Alfa", enLinea: true, medios: { bluetooth: true, enlaceLocal: false, internet: false }, esEsteAparato: false }),
            neurona({ nombre: "Meco", enLinea: false, medios: { enlaceLocal: true, bluetooth: false, internet: false }, esEsteAparato: false }),
        ]);
        expect(result[0].nombre).toBe("Alfa");
        expect(result[1].nombre).toBe("Zebra");
        expect(result[2].puedeLlamar).toBe(false);
        expect(result[2].nombre).toBe("Meco");
    });

    it("sin medios y no en línea → motivo Desconectada · vista <ultimaVez>", () => {
        const result = filasLlamables([
            neurona({ enLinea: false, medios: { enlaceLocal: false, bluetooth: false, internet: false }, ultimaVez: "2026-10-12T08:00:00Z", nombre: "Ausente" }),
        ]);
        expect(result).toHaveLength(1);
        expect(result[0].puedeLlamar).toBe(false);
        expect(result[0].motivo).toBe("Desconectada · vista 2026-10-12T08:00:00Z");
    });

    it("en línea con medios → podeLlamar true, motivo vacío", () => {
        const result = filasLlamables([
            neurona({ nombre: "Conectada", medios: { enlaceLocal: true, bluetooth: false, internet: false } }),
        ]);
        expect(result).toHaveLength(1);
        expect(result[0].puedeLlamar).toBe(true);
        expect(result[0].motivo).toBe("");
    });
});