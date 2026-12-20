import { describe, it, expect } from "vitest";
import {
    fusionarPestanas, pestanaActiva, moverPestana, cambiarPestana,
    nuevaPestanaPropia, esAreaInterna,
} from "@/components/creacion/centro-creacion";
import { pestanasPorDefecto } from "@/lib/creacion/pestanas";

const base = pestanasPorDefecto();

describe("pestanaActiva (?area= y ?createEntity= → pestaña)", () => {
    it("traduce las áreas viejas por id", () => {
        for (const a of ["lienzo", "editor", "fragua", "pizarras", "publicar"]) {
            expect(pestanaActiva(base, a, null)?.id).toBe(a);
        }
    });
    it("traduce ?area=entidades y ?createEntity= a Creadores", () => {
        expect(pestanaActiva(base, "entidades", null)?.id).toBe("creadores");
        expect(pestanaActiva(base, "lienzo", "proyecto")?.id).toBe("creadores");
    });
    it("sin coincidencia o sin parámetro cae en la primera visible", () => {
        expect(pestanaActiva(base, "inventada", null)?.id).toBe("lienzo");
        const sinLienzo = cambiarPestana(base, "lienzo", { visible: false });
        expect(pestanaActiva(sinLienzo, null, null)?.id).toBe("editor");
    });
});

describe("edición de pestañas", () => {
    it("fusionar: lo guardado manda por id y se ordena", () => {
        const guardada = { ...base[0], nombre: "Mi lienzo", orden: 99 };
        const r = fusionarPestanas(base, [guardada]);
        expect(r.find((p) => p.id === "lienzo")?.nombre).toBe("Mi lienzo");
        expect(r[r.length - 1].id).toBe("lienzo");
    });
    it("mover renumera el orden sin huecos", () => {
        const r = moverPestana(base, "pizarras", "lienzo");
        expect(r[0].id).toBe("pizarras");
        expect(r.map((p) => p.orden)).toEqual(r.map((_, i) => i));
    });
    it("mover con ids que no existen no cambia el orden", () => {
        expect(moverPestana(base, "x", "lienzo").map((p) => p.id)).toEqual(base.map((p) => p.id));
    });
    it("nueva pestaña propia solo con ruta interna", () => {
        expect(nuevaPestanaPropia("Mía", "/estudio", 3, 1)?.esPersonalizada).toBe(true);
        expect(nuevaPestanaPropia("Mía", "https://malo.example", 3, 1)).toBeNull();
        expect(nuevaPestanaPropia("Mía", "//malo.example", 3, 1)).toBeNull();
        expect(nuevaPestanaPropia("  ", "/ok", 3, 1)).toBeNull();
    });
    it("las áreas viejas usan el contenido viejo; las demás, su ruta", () => {
        expect(esAreaInterna({ area: "entidades" })).toBe(true);
        expect(esAreaInterna({ area: "estudio" })).toBe(false);
    });
});
