/**
 * Pruebas unitarias de voces de referencia y catálogo de timbres (TPR1201A).
 */
import { describe, expect, it } from "vitest";
import { TIMBRES, TIMBRE_PREDETERMINADO, buscarTimbre } from "@/lib/aurora/timbres";

describe("TPR1201A · Timbres y Voces de Referencia", () => {
    it("el catálogo contiene timbres válidos para cada género", () => {
        expect(TIMBRES.length).toBeGreaterThan(0);
        expect(TIMBRE_PREDETERMINADO.femenina).toBeDefined();
        expect(TIMBRE_PREDETERMINADO.masculina).toBeDefined();
        expect(TIMBRE_PREDETERMINADO.neutra).toBeDefined();
    });

    it("permite buscar un timbre por id", () => {
        const aurora = buscarTimbre("fem-aurora");
        expect(aurora).not.toBeNull();
        expect(aurora?.genero).toBe("femenina");
        expect(aurora?.local.voz).toBe("ef_dora");
    });

    it("devuelve null si el timbre no existe", () => {
        const noExiste = buscarTimbre("timbre-fantasma-inexistente");
        expect(noExiste).toBeNull();
    });
});
