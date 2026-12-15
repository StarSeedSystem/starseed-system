import { describe, expect, it } from "vitest";
import { filasLlamables, type NeuronaLlamable } from "../neuronas-llamables";

function base(n: {
    id?: string;
    nombre?: string;
    enLinea?: boolean;
    esEsteAparato?: boolean;
    ultimaVez?: string;
    medios?: { enlaceLocal?: boolean; bluetooth?: boolean; internet?: boolean };
}): NeuronaLlamable {
    return {
        id: n.id ?? "n1",
        nombre: n.nombre ?? "Neurona",
        enLinea: n.enLinea ?? true,
        esEsteAparato: n.esEsteAparato ?? false,
        ultimaVez: n.ultimaVez,
        medios: {
            enlaceLocal: n.medios?.enlaceLocal ?? false,
            bluetooth: n.medios?.bluetooth ?? false,
            internet: n.medios?.internet ?? false,
        },
    };
}

describe("neuronas-llamables (LLA1214B)", () => {
    it("excluye el aparato actual (esEsteAparato)", () => {
        const out = filasLlamables([
            base({ id: "a", nombre: "A", esEsteAparato: true, medios: { enlaceLocal: true } }),
            base({ id: "b", nombre: "B", medios: { enlaceLocal: true } }),
        ]);
        expect(out.map((f) => f.id)).toEqual(["b"]);
    });

    it("desconectada sin ultimaVez → motivo «Desconectada»", () => {
        const out = filasLlamables([base({ id: "x", nombre: "X", enLinea: false })]);
        expect(out[0]).toMatchObject({ puedeLlamar: false, motivo: "Desconectada", mejorMedio: null, tipos: [] });
    });

    it("desconectada con ultimaVez → motivo «Desconectada · visto <ultimaVez>»", () => {
        const out = filasLlamables([base({ id: "x", nombre: "X", enLinea: false, ultimaVez: "hace 2 h" })]);
        expect(out[0].motivo).toBe("Desconectada · visto hace 2 h");
    });

    it("en línea sin medios → no llamable, motivo «Sin enlace con esa neurona»", () => {
        const out = filasLlamables([base({ id: "x", nombre: "X", medios: {} })]);
        expect(out[0]).toMatchObject({ puedeLlamar: false, motivo: "Sin enlace con esa neurona", mejorMedio: null, tipos: [] });
    });

    it("solo bluetooth → mejorMedio «bluetooth», tipos [\"audio\",\"video\"]", () => {
        const out = filasLlamables([base({ id: "x", nombre: "X", medios: { bluetooth: true } })]);
        expect(out[0]).toMatchObject({ puedeLlamar: true, mejorMedio: "bluetooth", tipos: ["audio", "video"] });
    });

    it("enlace-local → mejorMedio «enlace-local\", los tres tipos", () => {
        const out = filasLlamables([base({ id: "x", nombre: "X", medios: { enlaceLocal: true } })]);
        expect(out[0]).toMatchObject({ puedeLlamar: true, mejorMedio: "enlace-local", tipos: ["audio", "video", "pantalla"] });
    });

    it("internet → mejorMedio \"internet\", los tres tipos", () => {
        const out = filasLlamables([base({ id: "x", nombre: "X", medios: { internet: true } })]);
        expect(out[0]).toMatchObject({ puedeLlamar: true, mejorMedio: "internet", tipos: ["audio", "video", "pantalla"] });
    });

    it("prioridad enlace-local > bluetooth > internet", () => {
        const out = filasLlamables([
            base({ id: "a", nombre: "A", medios: { bluetooth: true, internet: true } }),
            base({ id: "b", nombre: "B", medios: { enlaceLocal: true, bluetooth: true } }),
            base({ id: "c", nombre: "C", medios: { enlaceLocal: true, internet: true } }),
        ]);
        expect(out.find((f) => f.id === "a")?.mejorMedio).toBe("bluetooth");
        expect(out.find((f) => f.id === "b")?.mejorMedio).toBe("enlace-local");
        expect(out.find((f) => f.id === "c")?.mejorMedio).toBe("enlace-local");
    });

    it("orden: puedeLlamar primero, luego por nombre (Intl.Collator es)", () => {
        const out = filasLlamables([
            base({ id: "a", nombre: "zeta", medios: { internet: true } }),
            base({ id: "b", nombre: "alpha", enLinea: false }),
            base({ id: "c", nombre: "beta", medios: { bluetooth: true } }),
            base({ id: "d", nombre: "gamma", medios: { enlaceLocal: true } }),
        ]);
        expect(out.map((f) => f.nombre)).toEqual(["beta", "gamma", "zeta", "alpha"]);
    });

    it("orden estable y determinista con mismos nombres", () => {
        const out1 = filasLlamables([
            base({ id: "a", nombre: "Neurona", medios: { internet: true } }),
            base({ id: "b", nombre: "Neurona", medios: { bluetooth: true } }),
        ]);
        const out2 = filasLlamables([
            base({ id: "b", nombre: "Neurona", medios: { bluetooth: true } }),
            base({ id: "a", nombre: "Neurona", medios: { internet: true } }),
        ]);
        expect(out1.map((f) => f.id)).toEqual(out2.map((f) => f.id));
    });
});
