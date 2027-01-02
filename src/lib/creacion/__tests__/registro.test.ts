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

    it("busca herramientas por texto", () => {
        const res = buscar("Lienzo");
        expect(res.length).toBeGreaterThan(0);
    });

    it("encuentra el generador de imágenes al buscar carteles o portadas", () => {
        for (const q of ["cartel", "portada"]) expect(buscar(q).map((h) => h.id)).toContain("imagenes-ia");
        expect(rutaDe("imagenes-ia")).toBe("/habilidades");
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
