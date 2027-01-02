import { describe, it, expect } from "vitest";
import { herramientas, porArea, buscar, registrar, rutaDe } from "../registro";

describe("registro de herramientas de creación", () => {
    it("devuelve la lista por defecto con todas las superficies", () => {
        const lista = herramientas();
        expect(lista.length).toBeGreaterThan(0);
        expect(rutaDe("lienzo")).toBeDefined();
    });

    it("incluye todas las superficies y rutas creativas requeridas", () => {
        const rutasEsperadas = [
            "/crear?area=lienzo",
            "/estudio",
            "/design-canvas",
            "/pizarra",
            "/pizarras",
            "/protomolecula",
            "/escena",
            "/tabla",
            "/documento",
            "/presentacion",
            "/convertir",
            "/publicar",
            "/publish",
        ];
        const allRutas = herramientas().map((h) => h.ruta);
        for (const r of rutasEsperadas) {
            const found = allRutas.some((route) => route.includes(r.split("?")[0]));
            expect(found, `Ruta no encontrada: ${r}`).toBe(true);
        }
    });

    it("incluye Wan2.2 para generación de vídeo", () => {
        const wan = herramientas().find((h) => h.id === "wan22");
        expect(wan).toBeDefined();
        expect(wan!.nombre).toBe("Wan2.2 Vídeo");
        expect(wan!.area).toBe("video");
        expect(wan!.ruta).toBe("/crear?area=video&tool=wan22");
    });

    it("busca herramientas por texto", () => {
        const res = buscar("Lienzo");
        expect(res.length).toBeGreaterThan(0);
    });

    it("busca Wan2.2 por nombre parcial", () => {
        const res = buscar("wan");
        expect(res.length).toBeGreaterThan(0);
        expect(res.some((h) => h.id === "wan22")).toBe(true);
    });

    it("permite registrar una nueva herramienta", () => {
        const antes = herramientas().length;
        registrar({
            id: "prueba-nueva",
            nombre: "Herramienta de Prueba",
            icono: "Sparkles",
            area: "lienzo",
            ruta: "/prueba",
            ventana: true,
            origen: "cuenta",
            visibilidad: "privada",
        });
        expect(herramientas().length).toBe(antes + 1);
        expect(rutaDe("prueba-nueva")).toBe("/prueba");
    });
});
