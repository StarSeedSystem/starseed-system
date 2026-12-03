import { describe, expect, it } from "vitest";
import { ariaLabelBloque, altImagenBloque, acceptPorTipo } from "../lienzo-composer";

describe("ariaLabelBloque", () => {
    it("genera etiqueta accesible para subir bloque", () => {
        const result = ariaLabelBloque("subir", "Imagen", 2);
        expect(result).toBe("Subir bloque de Imagen (posición 2)");
    });

    it("genera etiqueta accesible para bajar bloque", () => {
        const result = ariaLabelBloque("bajar", "Texto", 1);
        expect(result).toBe("Bajar bloque de Texto (posición 1)");
    });

    it("genera etiqueta accesible para quitar bloque", () => {
        const result = ariaLabelBloque("quitar", "Enlace", 3);
        expect(result).toBe("Quitar bloque de Enlace (posición 3)");
    });
});

describe("altImagenBloque", () => {
    it("incluye nombre de archivo en el alt cuando existe", () => {
        const result = altImagenBloque("foto-vacaciones.jpg");
        expect(result).toBe("Imagen adjunta: foto-vacaciones.jpg");
    });

    it("devuelve texto genérico cuando no hay nombre", () => {
        expect(altImagenBloque(null)).toBe("Imagen adjunta a la creación");
        expect(altImagenBloque(undefined)).toBe("Imagen adjunta a la creación");
        expect(altImagenBloque("")).toBe("Imagen adjunta a la creación");
    });

    it("trima espacios del nombre", () => {
        const result = altImagenBloque("  mi-imagen.png  ");
        expect(result).toBe("Imagen adjunta: mi-imagen.png");
    });
});

describe("acceptPorTipo", () => {
    it("retorna image/* para tipo imagen", () => {
        expect(acceptPorTipo("imagen")).toBe("image/*");
    });

    it("retorna */* para cualquier otro tipo", () => {
        expect(acceptPorTipo("texto")).toBe("*/*");
        expect(acceptPorTipo("archivo")).toBe("*/*");
        expect(acceptPorTipo("enlace")).toBe("*/*");
        expect(acceptPorTipo("widget")).toBe("*/*");
    });
});
