import { describe, it, expect } from "vitest";
import {
    normalizarAdjuntosDiseno,
    agruparAdjuntosPorFormato,
    etiquetaFormatoDiseno,
    type AdjuntoCanalDiseno,
    type FormatoAdjuntoCanalDiseno,
} from "../archivos-canal-diseno";

describe("archivos-canal-diseno", () => {
    describe("FormatoAdjuntoCanalDiseno", () => {
        it("incluye todos los formatos esperados", () => {
            const formatos: FormatoAdjuntoCanalDiseno[] = [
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
            expect(formatos.length).toBe(12);
        });
    });

    describe("AdjuntoCanalDiseno", () => {
        it("crea un adjunto con todos los campos", () => {
            const adjunto: AdjuntoCanalDiseno = {
                nombre: "logo.svg",
                formato: "vector-svg",
                tamano: 2048,
                ruta_capa: "produccion-starseed/logos",
                url_biblioteca: "/library?tab=personal&capa=produccion-starseed&ruta=produccion-starseed%2Flogos%2Flogo.svg",
                url_visor: "/visor/logo.svg",
                url_drive: "https://drive.google.com/file/d/abc123",
            };
            expect(adjunto.nombre).toBe("logo.svg");
            expect(adjunto.formato).toBe("vector-svg");
            expect(adjunto.tamano).toBe(2048);
            expect(adjunto.ruta_capa).toBe("produccion-starseed/logos");
            expect(adjunto.url_biblioteca).toContain("produccion-starseed%2Flogos%2Flogo.svg");
            expect(adjunto.url_visor).toBe("/visor/logo.svg");
            expect(adjunto.url_drive).toBe("https://drive.google.com/file/d/abc123");
        });

        it("permite campos opcionales", () => {
            const adjunto: AdjuntoCanalDiseno = {
                nombre: "documento.pdf",
                formato: "archivo",
                tamano: 1024,
            };
            expect(adjunto.ruta_capa).toBeUndefined();
            expect(adjunto.url_biblioteca).toBeUndefined();
            expect(adjunto.url_visor).toBeUndefined();
            expect(adjunto.url_drive).toBeUndefined();
        });
    });

    describe("normalizarAdjuntosDiseno", () => {
        it("normaliza un array de adjuntos crudos construyendo url_biblioteca codificada", () => {
            const raw = [
                {
                    nombre: "diseño.svg",
                    formato: "vector-svg",
                    tamano: 1024,
                    ruta_capa: "produccion-starseed/diseños",
                },
                {
                    nombre: "video.mp4",
                    formato: "video",
                    tamano: 50_000_000,
                    ruta_capa: "produccion-starseed/videos",
                },
            ];

            const resultado = normalizarAdjuntosDiseno(raw);

            expect(resultado.length).toBe(2);
            expect(resultado[0].nombre).toBe("diseño.svg");
            expect(resultado[0].formato).toBe("vector-svg");
            expect(resultado[0].url_biblioteca).toBe(
                "/library?tab=personal&capa=produccion-starseed&ruta=produccion-starseed%2Fdise%C3%B1os%2Fdise%C3%B1o.svg"
            );
            expect(resultado[1].url_biblioteca).toBe(
                "/library?tab=personal&capa=produccion-starseed&ruta=produccion-starseed%2Fvideos%2Fvideo.mp4"
            );
        });

        it("mantiene url_drive como respaldo secundario si viene en raw", () => {
            const raw = [
                {
                    nombre: "archivo.blend",
                    formato: "blender-3d",
                    tamano: 10_000_000,
                    ruta_capa: "produccion-starseed/3d",
                    url_drive: "https://drive.google.com/file/d/xyz789",
                },
            ];

            const resultado = normalizarAdjuntosDiseno(raw);

            expect(resultado[0].url_drive).toBe("https://drive.google.com/file/d/xyz789");
            expect(resultado[0].url_biblioteca).toBe(
                "/library?tab=personal&capa=produccion-starseed&ruta=produccion-starseed%2F3d%2Farchivo.blend"
            );
        });

        it("ignora adjuntos sin nombre o formato válido", () => {
            const raw = [
                { nombre: "valido.svg", formato: "vector-svg", tamano: 100, ruta_capa: "capa" },
                { formato: "imagen", tamano: 200 },
                { nombre: "sin-formato", tamano: 300 },
                { nombre: "formato-invalido.txt", formato: "txt", tamano: 400, ruta_capa: "capa" },
                null,
                undefined,
            ];

            const resultado = normalizarAdjuntosDiseno(raw);

            expect(resultado.length).toBe(1);
            expect(resultado[0].nombre).toBe("valido.svg");
        });

        it("devuelve array vacío para entrada vacía o nula", () => {
            expect(normalizarAdjuntosDiseno([])).toEqual([]);
            expect(normalizarAdjuntosDiseno(null as unknown)).toEqual([]);
            expect(normalizarAdjuntosDiseno(undefined as unknown)).toEqual([]);
        });

        it("codifica correctamente caracteres especiales en la ruta", () => {
            const raw = [
                {
                    nombre: "archivo con espacios & símbolos.svg",
                    formato: "vector-svg",
                    tamano: 500,
                    ruta_capa: "producción starseed/diseños#especiales",
                },
            ];

            const resultado = normalizarAdjuntosDiseno(raw);

            expect(resultado[0].url_biblioteca).toContain(
                "producci%C3%B3n%20starseed%2Fdise%C3%B1os%23especiales%2Farchivo%20con%20espacios%20%26%20s%C3%ADmbolos.svg"
            );
        });
    });

    describe("agruparAdjuntosPorFormato", () => {
        it("agrupa adjuntos por su formato", () => {
            const lista: AdjuntoCanalDiseno[] = [
                { nombre: "a.svg", formato: "vector-svg", tamano: 100 },
                { nombre: "b.png", formato: "imagen", tamano: 200 },
                { nombre: "c.svg", formato: "vector-svg", tamano: 300 },
                { nombre: "d.mp4", formato: "video", tamano: 400 },
            ];

            const grupos = agruparAdjuntosPorFormato(lista);

            expect(grupos.get("vector-svg")).toHaveLength(2);
            expect(grupos.get("imagen")).toHaveLength(1);
            expect(grupos.get("video")).toHaveLength(1);
            expect(grupos.get("audio")).toBeUndefined();
        });

        it("devuelve Map vacío para array vacío", () => {
            const grupos = agruparAdjuntosPorFormato([]);
            expect(grupos.size).toBe(0);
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

        it("devuelve el formato original como fallback para valores desconocidos", () => {
            expect(etiquetaFormatoDiseno("desconocido" as FormatoAdjuntoCanalDiseno)).toBe("desconocido");
            expect(etiquetaFormatoDiseno("otro-formato" as FormatoAdjuntoCanalDiseno)).toBe("otro-formato");
        });
    });
});