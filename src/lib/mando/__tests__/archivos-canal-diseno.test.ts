import { describe, it, expect } from "vitest";
import {
    normalizarAdjuntosDiseno,
    agruparAdjuntosPorFormato,
    etiquetaFormatoDiseno,
    type AdjuntoCanalDiseno,
    type AdjuntosPorFormato,
    FORMATOS_DISENO,
} from "../archivos-canal-diseno";

const adjuntosMock: AdjuntoCanalDiseno[] = [
    {
        nombre: "diseño.svg",
        formato: "vector-svg",
        tamano: 1024,
        ruta_capa: "produccion-starseed/diseños/diseño.svg",
        url_biblioteca: "/library/diseño.svg",
        url_visor: "/visor/diseño.svg",
        url_drive: "https://drive.google.com/diseño.svg",
    },
    {
        nombre: "captura.png",
        formato: "imagen",
        tamano: 2048,
        ruta_capa: "produccion-starseed/imágenes/captura.png",
        url_biblioteca: "/library/captura.png",
        url_visor: "/visor/captura.png",
    },
    {
        nombre: "animación.mp4",
        formato: "video",
        tamano: 51200,
        ruta_capa: "produccion-starseed/videos/animación.mp4",
        url_biblioteca: "/library/animación.mp4",
        url_visor: "/visor/animación.mp4",
        url_drive: "https://drive.google.com/animación.mp4",
    },
    {
        nombre: "sonido.wav",
        formato: "audio",
        tamano: 10240,
        ruta_capa: "produccion-starseed/audio/sonido.wav",
        url_biblioteca: "/library/sonido.wav",
        url_visor: "/visor/sonido.wav",
    },
    {
        nombre: "timeline.otio",
        formato: "timeline",
        tamano: 512,
        ruta_capa: "produccion-starseed/timelines/timeline.otio",
        url_biblioteca: "/library/timeline.otio",
        url_visor: "/visor/timeline.otio",
    },
    {
        nombre: "escena.blend",
        formato: "blender-3d",
        tamano: 204800,
        ruta_capa: "produccion-starseed/3d/escena.blend",
        url_biblioteca: "/library/escena.blend",
        url_visor: "/visor/escena.blend",
    },
    {
        nombre: "lut.cube",
        formato: "lut",
        tamano: 256,
        ruta_capa: "produccion-starseed/luts/lut.cube",
        url_biblioteca: "/library/lut.cube",
        url_visor: "/visor/lut.cube",
    },
    {
        nombre: "hyperframes.html",
        formato: "hyperframes-html",
        tamano: 4096,
        ruta_capa: "produccion-starseed/hyperframes/hyperframes.html",
        url_biblioteca: "/library/hyperframes.html",
        url_visor: "/visor/hyperframes.html",
    },
    {
        nombre: "datos.json",
        formato: "json",
        tamano: 2048,
        ruta_capa: "produccion-starseed/datos/datos.json",
        url_biblioteca: "/library/datos.json",
        url_visor: "/visor/datos.json",
    },
    {
        nombre: "documento.md",
        formato: "markdown",
        tamano: 1024,
        ruta_capa: "produccion-starseed/docs/documento.md",
        url_biblioteca: "/library/documento.md",
        url_visor: "/visor/documento.md",
    },
    {
        nombre: "tabla.csv",
        formato: "csv",
        tamano: 512,
        ruta_capa: "produccion-starseed/csv/tabla.csv",
        url_biblioteca: "/library/tabla.csv",
        url_visor: "/visor/tabla.csv",
    },
    {
        nombre: "archivo.bin",
        formato: "archivo",
        tamano: 8192,
        ruta_capa: "produccion-starseed/archivos/archivo.bin",
        url_biblioteca: "/library/archivo.bin",
        url_visor: "/visor/archivo.bin",
    },
];

describe("archivos-canal-diseno", () => {
    describe("normalizarAdjuntosDiseno", () => {
        it("construye url_biblioteca completa con tab=personal y capa=produccion-starseed", () => {
            const resultado = normalizarAdjuntosDiseno(adjuntosMock);

            const svg = resultado.find((a) => a.nombre === "diseño.svg");
            expect(svg).toBeDefined();
            expect(svg?.url_biblioteca).toBe(
                "/library?tab=personal&capa=produccion-starseed&ruta=produccion-starseed%2Fdise%C3%B1os%2Fdise%C3%B1o.svg"
            );
        });

        it("mantiene url_drive como respaldo secundario cuando existe", () => {
            const resultado = normalizarAdjuntosDiseno(adjuntosMock);

            const svg = resultado.find((a) => a.nombre === "diseño.svg");
            expect(svg?.url_drive).toBe("https://drive.google.com/diseño.svg");

            const mp4 = resultado.find((a) => a.nombre === "animación.mp4");
            expect(mp4?.url_drive).toBe("https://drive.google.com/animación.mp4");
        });

        it("no añade url_drive cuando no existe en el original", () => {
            const resultado = normalizarAdjuntosDiseno(adjuntosMock);

            const png = resultado.find((a) => a.nombre === "captura.png");
            expect(png?.url_drive).toBeUndefined();
        });

        it("preserva todos los campos originales", () => {
            const resultado = normalizarAdjuntosDiseno(adjuntosMock);

            const svg = resultado.find((a) => a.nombre === "diseño.svg");
            expect(svg?.nombre).toBe("diseño.svg");
            expect(svg?.formato).toBe("vector-svg");
            expect(svg?.tamano).toBe(1024);
            expect(svg?.ruta_capa).toBe("produccion-starseed/diseños/diseño.svg");
            expect(svg?.url_visor).toBe("/visor/diseño.svg");
        });

        it("maneja array vacío", () => {
            const resultado = normalizarAdjuntosDiseno([]);
            expect(resultado).toEqual([]);
        });

        it("normaliza todos los formatos soportados", () => {
            const resultado = normalizarAdjuntosDiseno(adjuntosMock);
            expect(resultado.length).toBe(adjuntosMock.length);
        });
    });

    describe("agruparAdjuntosPorFormato", () => {
        it("agrupa adjuntos por formato", () => {
            const normalizados = normalizarAdjuntosDiseno(adjuntosMock);
            const agrupados = agruparAdjuntosPorFormato(normalizados);

            expect(agrupados["vector-svg"].length).toBe(1);
            expect(agrupados["imagen"].length).toBe(1);
            expect(agrupados["video"].length).toBe(1);
            expect(agrupados["audio"].length).toBe(1);
            expect(agrupados["timeline"].length).toBe(1);
            expect(agrupados["blender-3d"].length).toBe(1);
            expect(agrupados["lut"].length).toBe(1);
            expect(agrupados["hyperframes-html"].length).toBe(1);
            expect(agrupados["json"].length).toBe(1);
            expect(agrupados["markdown"].length).toBe(1);
            expect(agrupados["csv"].length).toBe(1);
            expect(agrupados["archivo"].length).toBe(1);
        });

        it("incluye todos los formatos aunque estén vacíos", () => {
            const normalizados = normalizarAdjuntosDiseno([adjuntosMock[0]]);
            const agrupados = agruparAdjuntosPorFormato(normalizados);

            for (const formato of FORMATOS_DISENO) {
                expect(agrupados[formato]).toBeDefined();
                expect(Array.isArray(agrupados[formato])).toBe(true);
            }
        });

        it("maneja array vacío", () => {
            const agrupados = agruparAdjuntosPorFormato([]);
            for (const formato of FORMATOS_DISENO) {
                expect(agrupados[formato]).toEqual([]);
            }
        });
    });

    describe("etiquetaFormatoDiseno", () => {
        it("devuelve etiquetas en español con acentos", () => {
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
});