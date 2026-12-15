/**
 * LLA1116B — neuronas llamables y filas de llamada (2026-12-15).
 * Un caso por criterio: filtro, desconexión, medios, tipos, orden.
 */
import { describe, it, expect } from "vitest";
import { filasLlamables, type NeuronaLlamable, type FilaLlamable } from "@/lib/llamadas/neuronas-llamables";

const hace = (id: string, nombre: string, enLinea: boolean, esEsteAparato: boolean, ultimaVez?: string, override?: Partial<NeuronaLlamable>): NeuronaLlamable => {
    const base: NeuronaLlamable = { id, nombre, enLinea, esEsteAparato, ...(ultimaVez && { ultimaVez }), medios: { enlaceLocal: false, bluetooth: false, internet: false } };
    return { ...base, ...override };
};

describe("filasLlamables (NEU1116B)", () => {
    it("filtra las neuronas con esEsteAparato true", () => {
        const neuronas = [
            hace("n1", "Neurona A", true, false),
            hace("n2", "Neurona B", true, true),
        ];
        const resultado = filasLlamables(neuronas);
        expect(resultado).toHaveLength(1);
        expect(resultado[0].id).toBe("n1");
    });

    it("marca como Desconectada cuando enLinea es false y tiene ultimaVez", () => {
        const neurona = hace("n1", "Neurona A", false, false, "2026-11-03T14:12:00Z");
        const [{ motivo }] = filasLlamables([neurona]);
        expect(motivo).toBe("Desconectada · visto 2026-11-03T14:12:00Z");
    });

    it("marca como Desconectada cuando enLinea es false sin ultimaVez", () => {
        const neurona = hace("n1", "Neurona A", false, false);
        const [{ motivo }] = filasLlamables([neurona]);
        expect(motivo).toBe("Desconectada");
    });

    it("devuelve motivo Sin enlace con esa neurona cuando no hay medio y enLinea", () => {
        const neurona = hace("n1", "Neurona A", true, false, undefined, { medios: { enlaceLocal: false, bluetooth: false, internet: false } });
        const [{ motivo }] = filasLlamables([neurona]);
        expect(motivo).toBe("Sin enlace con esa neurona");
    });

    it("bluetooth-only → mejorMedio bluetooth y tipos [audio, video]", () => {
        const neurona = hace("n1", "Neurona A", true, false, undefined, {
            medios: { enlaceLocal: false, bluetooth: true, internet: false },
        });
        const [{ mejorMedio, tipos }] = filasLlamables([neurona]);
        expect(mejorMedio).toBe("bluetooth");
        expect(tipos).toEqual(["audio", "video"]);
    });

    it("enlace-local → mejorMedio enlace-local y tipos [audio, video, pantalla]", () => {
        const neurona = hace("n1", "Neurona A", true, false, undefined, {
            medios: { enlaceLocal: true, bluetooth: false, internet: false },
        });
        const [{ mejorMedio, tipos }] = filasLlamables([neurona]);
        expect(mejorMedio).toBe("enlace-local");
        expect(tipos).toEqual(["audio", "video", "pantalla"]);
    });

    it("internet → mejorMedio internet y tipos [audio, video, pantalla]", () => {
        const neurona = hace("n1", "Neurona A", true, false, undefined, {
            medios: { enlaceLocal: false, bluetooth: false, internet: true },
        });
        const [{ mejorMedio, tipos }] = filasLlamables([neurona]);
        expect(mejorMedio).toBe("internet");
        expect(tipos).toEqual(["audio", "video", "pantalla"]);
    });

    it("ordena: podeLlamar primero (true antes que false), luego por nombre", () => {
        const neuronas = [
            hace("n3", "Z neurona", true, false, undefined, { medios: { enlaceLocal: true, bluetooth: false, internet: false } }),
            hace("n1", "A neurona", false, false),
            hace("n2", "B neurona", true, false, undefined, { medios: { enlaceLocal: false, bluetooth: true, internet: false } }),
        ];
        const resultado = filasLlamables(neuronas);
        // True group sorted by name: "B neurona" < "Z neurona"; then false group.
        expect(resultado[0].puedeLlamar).toBe(true);
        expect(resultado[1].puedeLlamar).toBe(true);
        expect(resultado[2].puedeLlamar).toBe(false);
        expect(resultado[0].nombre).toBe("B neurona");
        expect(resultado[1].nombre).toBe("Z neurona");
        expect(resultado[2].nombre).toBe("A neurona");
    });

    it("ordena por nombre con Intl.Collator('es') al mismo nivel de puedeLlamar", () => {
        const neuronas = [
            hace("n2", "Barra", true, false, undefined, { medios: { enlaceLocal: true, bluetooth: false, internet: false } }),
            hace("n1", "Alpha", true, false, undefined, { medios: { enlaceLocal: true, bluetooth: false, internet: false } }),
        ];
        const resultado = filasLlamables(neuronas);
        expect(resultado[0].nombre).toBe("Alpha");
        expect(resultado[1].nombre).toBe("Barra");
    });
});