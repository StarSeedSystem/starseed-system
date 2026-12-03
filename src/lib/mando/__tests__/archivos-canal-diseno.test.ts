import { describe, it, expect } from "vitest";

import {
    AdjuntoCanalDiseno,
    normalizarAdjuntosDiseno,
    agruparAdjuntosPorFormato,
    etiquetaFormatoDiseno,
} from "@/lib/mando/archivos-canal-diseno";

describe("AdjuntoCanalDiseno", () => {
    it("acepta todos los formatos válidos", () => {
        const formatos: AdjuntoCanalDiseno["formato"][] = [
            "vector-svg",
            "imagen",
            "video",
            "audio",
            "timeline",
            "blender-3d",
            "lut",
            "hyperframes-html",
            "json",
            "markdown",
            "csv",
            "archivo",
        ];
        for (const formato of formatos) {
            const adjunto: AdjuntoCanalDiseno = {
                nombre: "test",
                formato,
                tamano: 100,
                ruta_capa: "produccion-starseed/test",
                url_biblioteca: "",
                url_visor: "",
                url_drive: "",
            };
            expect(adjunto.formato).toBe(formato);
        }
    });
});

describe("etiquetaFormatoDiseno", () => {
    it("devuelve etiquetas en español con acentos para cada formato", () => {
        expect(etiquetaFormatoDiseno("vector-svg")).toBe("Vector SVG");
        expect(etiquetaFormatoDiseno("imagen")).toBe("Imagen");
        expect(etiquetaFormatoDiseno("video")).toBe("Vídeo");
        expect(etiquetaFormatoDiseno("audio")).toBe("Audio");
        expect(etiquetaFormatoDiseno("timeline")).toBe("Línea de tiempo");
        expect(etiquetaFormatoDiseno("blender-3d")).toBe("Blender 3D");
        expect(etiquetaFormatoDiseno("lut")).toBe("LUT");
        expect(etiquetaFormatoDiseno("hyperframes-html")).toBe("HyperFrames HTML");
        expect(etiquetaFormatoDiseno("json")).toBe("JSON");
        expect(etiquetaFormatoDiseno("markdown")).toBe("Markdown");
        expect(etiquetaFormatoDiseno("csv")).toBe("CSV");
        expect(etiquetaFormatoDiseno("archivo")).toBe("Archivo");
    });

    it("devuelve el formato original para valores desconocidos", () => {
        expect(etiquetaFormatoDiseno("desconocido")).toBe("desconocido");
    });
});

describe("normalizarAdjuntosDiseno", () => {
    it("construye url_biblioteca principal y mantiene url_drive como respaldo", () => {
        const raw = [
            {
                nombre: "diseño.svg",
                formato: "vector-svg" as const,
                tamano: 2048,
                ruta_capa: "produccion-starseed/diseno/logo.svg",
                url_drive: "https://drive.google.com/file/d/abc123",
            },
        ];

        const resultado = normalizarAdjuntosDiseno(raw);

        expect(resultado).toHaveLength(1);
        expect(resultado[0].nombre).toBe("diseño.svg");
        expect(resultado[0].formato).toBe("vector-svg");
        expect(resultado[0].tamano).toBe(2048);
        expect(resultado[0].ruta_capa).toBe("produccion-starseed/diseno/logo.svg");
        expect(resultado[0].url_biblioteca).toBe(
            "/library?tab=personal&capa=produccion-starseed&ruta=diseno/logo.svg"
        );
        expect(resultado[0].url_visor).toBe("");
        expect(resultado[0].url_drive).toBe("https://drive.google.com/file/d/abc123");
    });

    it("maneja ruta_capa con subdirectorios y extrae la ruta relativa a la capa", () => {
        const raw = [
            {
                nombre: "video.mp4",
                formato: "video" as const,
                tamano: 1024000,
                ruta_capa: "produccion-starseed/proyectos/animacion/video.mp4",
                url_drive: "https://drive.google.com/file/d/xyz789",
            },
        ];

        const resultado = normalizarAdjuntosDiseno(raw);

        expect(resultado[0].url_biblioteca).toBe(
            "/library?tab=personal&capa=produccion-starseed&ruta=proyectos/animacion/video.mp4"
        );
    });

    it("maneja capa revision-taller además de produccion-starseed", () => {
        const raw = [
            {
                nombre: "revision.json",
                formato: "json" as const,
                tamano: 512,
                ruta_capa: "revision-taller/feedback/comentarios.json",
                url_drive: "",
            },
        ];

        const resultado = normalizarAdjuntosDiseno(raw);

        expect(resultado[0].url_biblioteca).toBe(
            "/library?tab=personal&capa=revision-taller&ruta=feedback/comentarios.json"
        );
    });

    it("devuelve url_visor vacía y url_drive como respaldo cuando no hay url_drive en raw", () => {
        const raw = [
            {
                nombre: "imagen.png",
                formato: "imagen" as const,
                tamano: 1024,
                ruta_capa: "produccion-starseed/assets/imagen.png",
            },
        ];

        const resultado = normalizarAdjuntosDiseno(raw);

        expect(resultado[0].url_visor).toBe("");
        expect(resultado[0].url_drive).toBe("");
    });

    it("maneja array vacío", () => {
        expect(normalizarAdjuntosDiseno([])).toEqual([]);
    });
});

describe("agruparAdjuntosPorFormato", () => {
    it("agrupa adjuntos por formato correctamente", () => {
        const lista: AdjuntoCanalDiseno[] = [
            {
                nombre: "a.svg",
                formato: "vector-svg",
                tamano: 100,
                ruta_capa: "produccion-starseed/a.svg",
                url_biblioteca: "",
                url_visor: "",
                url_drive: "",
            },
            {
                nombre: "b.png",
                formato: "imagen",
                tamano: 200,
                ruta_capa: "produccion-starseed/b.png",
                url_biblioteca: "",
                url_visor: "",
                url_drive: "",
            },
            {
                nombre: "c.svg",
                formato: "vector-svg",
                tamano: 150,
                ruta_capa: "produccion-starseed/c.svg",
                url_biblioteca: "",
                url_visor: "",
                url_drive: "",
            },
        ];

        const grupos = agruparAdjuntosPorFormato(lista);

        expect(grupos["vector-svg"]).toHaveLength(2);
        expect(grupos["imagen"]).toHaveLength(1);
        expect(grupos["video"]).toBeUndefined();
    });

    it("devuelve objeto vacío para array vacío", () => {
        expect(agruparAdjuntosPorFormato([])).toEqual({});
    });

    it("mantiene el orden de inserción dentro de cada grupo", () => {
        const lista: AdjuntoCanalDiseno[] = [
            { nombre: "1", formato: "imagen", tamano: 1, ruta_capa: "", url_biblioteca: "", url_visor: "", url_drive: "" },
            { nombre: "2", formato: "video", tamano: 2, ruta_capa: "", url_biblioteca: "", url_visor: "", url_drive: "" },
            { nombre: "3", formato: "imagen", tamano: 3, ruta_capa: "", url_biblioteca: "", url_visor: "", url_drive: "" },
        ];

        const grupos = agruparAdjuntosPorFormato(lista);

        expect(grupos["imagen"]!.map((a) => a.nombre)).toEqual(["1", "3"]);
        expect(grupos["video"]!.map((a) => a.nombre)).toEqual(["2"]);
    });
});
