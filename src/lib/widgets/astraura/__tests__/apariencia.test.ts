import { describe, expect, it } from "vitest";
import { ATAJOS_DEFECTO, MAX_ATAJOS, MAX_LETRAS_ATAJO, PALETAS_ASTRAURA, acentosDe, atajosValidos, formaValida, paletaValida } from "../apariencia";

describe("apariencia del widget de Astraura", () => {
    it("lo que no existe vuelve a lo de fábrica", () => {
        expect(formaValida("teseracto")).toBe("teseracto");
        expect(formaValida("cubo")).toBe("auto");
        expect(formaValida(undefined)).toBe("auto");
        expect(paletaValida("alquimia")).toBe("alquimia");
        expect(paletaValida(7)).toBe("astraura");
    });

    it("cada paleta da dos acentos", () => {
        for (const p of PALETAS_ASTRAURA) for (const c of acentosDe(p.id)) expect(c).toMatch(/^#/);
    });

    it("los atajos llegan limpios, sin repetir y como mucho cuatro", () => {
        expect(atajosValidos(["  Hola   mundo ", "Hola mundo", "", 3, "b", "c", "d", "e"])).toEqual(["Hola mundo", "b", "c", "d"]);
        expect(atajosValidos(["x".repeat(500)])[0]).toHaveLength(MAX_LETRAS_ATAJO);
        expect(atajosValidos('["Uno"]')).toEqual(["Uno"]);
    });

    it("vacío o roto, los de fábrica", () => {
        for (const x of [undefined, null, [], ["", " "], "{no", 4]) expect(atajosValidos(x)).toEqual([...ATAJOS_DEFECTO]);
        expect(ATAJOS_DEFECTO.length).toBeLessThanOrEqual(MAX_ATAJOS);
    });
});
