import { describe, it, expect } from "vitest";
import { filtrarVersiones, obtenerEtiquetaTexto, type VersionInfo } from "../ramas-version";

describe("ramas-version", () => {
    const mockVersiones: VersionInfo[] = [
        { id: "1", paqueteId: "pkg", etiqueta: "oficial", fecha: "2026-01-01", autor: "dev", instalable: true },
        { id: "2", paqueteId: "pkg", etiqueta: "prueba-publica", fecha: "2026-01-02", autor: "dev", instalable: true },
        { id: "3", paqueteId: "pkg", etiqueta: "rama", fecha: "2026-01-03", autor: "user", instalable: false },
    ];

    it("filtra correctamente por tipo", () => {
        expect(filtrarVersiones(mockVersiones, "oficial")).toHaveLength(1);
        expect(filtrarVersiones(mockVersiones, "prueba-publica")).toHaveLength(1);
        expect(filtrarVersiones(mockVersiones, "rama")).toHaveLength(1);
    });

    it("devuelve todas si no se especifica tipo", () => {
        expect(filtrarVersiones(mockVersiones)).toHaveLength(3);
    });

    it("devuelve los textos correctos", () => {
        expect(obtenerEtiquetaTexto("oficial")).toBe("Oficial · beta");
        expect(obtenerEtiquetaTexto("prueba-publica")).toBe("Prueba pública");
    });
});
