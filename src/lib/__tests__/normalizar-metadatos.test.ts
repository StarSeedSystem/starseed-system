import { describe, expect, it } from "vitest";
import { normalizarMetadatos } from "../../../scripts/transformacion/normalizar-metadatos";

describe("normalizarMetadatos", () => {
    it("deja intacto un objeto normal y devuelve una copia (nombres en minúsculas)", () => {
        const entrada = { titulo: "Cultura", Autor: "Maggasukha", anio: 2026 };
        const salida = normalizarMetadatos(entrada);
        expect(salida).toEqual({ titulo: "Cultura", autor: "Maggasukha", anio: 2026 });
        expect(salida).not.toBe(entrada);
        expect(entrada).toEqual({ titulo: "Cultura", Autor: "Maggasukha", anio: 2026 });
    });

    it("elimina los espacios en blanco alrededor de los strings", () => {
        const salida = normalizarMetadatos({ "  TITULO  ": "  Cultura  ", descripcion: "\tTexto\t" });
        expect(salida).toEqual({ titulo: "Cultura", descripcion: "Texto" });
    });

    it("convierte los booleanos en 'true'/'false' y aplana los arrays anidados", () => {
        const salida = normalizarMetadatos({
            Activo: true,
            archived: false,
            etiquetas: [["cultura", "paz"], ["comunidad"]],
            anidados: { Visible: true },
        });
        expect(salida).toEqual({
            activo: "true",
            archived: "false",
            etiquetas: ["cultura", "paz", "comunidad"],
            anidados: { visible: "true" },
        });
    });
});
