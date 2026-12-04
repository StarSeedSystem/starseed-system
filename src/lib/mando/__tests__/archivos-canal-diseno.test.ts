import { describe, it, expect } from "vitest";
import {
    normalizarAdjuntosDiseno,
    agruparAdjuntosPorFormato,
    etiquetaFormatoDiseno,
    type AdjuntoCanalDiseno,
} from "../archivos-canal-diseno";

const BASE = "/library?tab=personal&capa=produccion-starseed&ruta=";

describe("archivos-canal-diseno", () => {
    describe("normalizarAdjuntosDiseno", () => {
        it("construye el enlace principal a Biblioteca desde ruta_capa y conserva Drive", () => {
            const salida = normalizarAdjuntosDiseno([
                {
                    nombre: "Cartel final.svg",
                    formato: "vector-svg",
                    tamano: 2048,
                    ruta_capa: "produccion-starseed/diseno/Cartel final.svg",
                    url_visor: "/visor/cartel",
                    url_drive: "https://drive.google.com/cartel",
                },
            ]);
            expect(salida).toHaveLength(1);
            const [adjunto] = salida;
            expect(adjunto.nombre).toBe("Cartel final.svg");
            expect(adjunto.formato).toBe("vector-svg");
            expect(adjunto.tamano).toBe(2048);
            expect(adjunto.ruta_capa).toBe("diseno/Cartel final.svg");
            expect(adjunto.url_biblioteca).toBe(`${BASE}diseno/Cartel%20final.svg`);
            expect(adjunto.url_visor).toBe("/visor/cartel");
            expect(adjunto.url_drive).toBe("https://drive.google.com/cartel");
        });

        it("infiere el formato por extensión cuando falta o no se reconoce", () => {
            const salida = normalizarAdjuntosDiseno([
                { nombre: "render.mp4" },
                { nombre: "escena.blend" },
                { nombre: "corte.cube" },
                { nombre: "index.html" },
                { nombre: "props.json" },
                { nombre: "notas.md" },
                { nombre: "datos.csv" },
                { nombre: "foto.png" },
                { nombre: "mezcla.wav" },
                { nombre: "misterio.xyz", formato: "desconocido" },
            ]);
            expect(salida.map((a) => a.formato)).toEqual([
                "video", "blender-3d", "lut", "hyperframes-html", "json",
                "markdown", "csv", "imagen", "audio", "archivo",
            ]);
        });

        it("respeta formatos explícitos y sinónimos", () => {
            const salida = normalizarAdjuntosDiseno([
                { nombre: "a", formato: "SVG" },
                { nombre: "b", formato: "timeline" },
                { nombre: "c", formato: "hyperframes" },
                { nombre: "d", formato: "blender3d" },
            ]);
            expect(salida.map((a) => a.formato)).toEqual([
                "vector-svg", "timeline", "hyperframes-html", "blender-3d",
            ]);
        });

        it("mantiene Drive como respaldo secundario si no hay ruta de Biblioteca", () => {
            const salida = normalizarAdjuntosDiseno([
                { nombre: "guion.md", formato: "markdown", url_drive: "https://drive.google.com/guion" },
            ]);
            expect(salida[0].url_biblioteca).toBeUndefined();
            expect(salida[0].url_drive).toBe("https://drive.google.com/guion");
        });

        it("conserva url_biblioteca explícita cuando no hay ruta de capa", () => {
            const salida = normalizarAdjuntosDiseno([
                { nombre: "ficha.pdf", formato: "archivo", url_biblioteca: "/biblioteca/ficha.pdf" },
            ]);
            expect(salida[0].url_biblioteca).toBe("/biblioteca/ficha.pdf");
        });

        it("rechaza rutas absolutas o con «..» y no filtra el disco", () => {
            const salida = normalizarAdjuntosDiseno([
                { nombre: "a.svg", formato: "vector-svg", ruta_capa: "/Users/alex/secreto.svg" },
                { nombre: "b.svg", formato: "vector-svg", ruta_capa: "../../etc/passwd" },
            ]);
            expect(salida[0].ruta_capa).toBeUndefined();
            expect(salida[0].url_biblioteca).toBeUndefined();
            expect(salida[1].url_biblioteca).toBeUndefined();
        });

        it("ignora entradas inválidas y devuelve lista vacía si la raíz no es un arreglo", () => {
            expect(normalizarAdjuntosDiseno(null)).toEqual([]);
            expect(normalizarAdjuntosDiseno("no-es-lista")).toEqual([]);
            expect(normalizarAdjuntosDiseno([null, 42, {}, { nombre: "   " }, { formato: "imagen" }])).toEqual([]);
        });
    });

    describe("agruparAdjuntosPorFormato", () => {
        const lista: AdjuntoCanalDiseno[] = [
            { nombre: "a.mp4", formato: "video" },
            { nombre: "b.png", formato: "imagen" },
            { nombre: "c.mp4", formato: "video" },
            { nombre: "d.xyz", formato: "archivo" },
        ];

        it("agrupa por formato conservando el orden de aparición", () => {
            const grupos = agruparAdjuntosPorFormato(lista);
            expect(Object.keys(grupos)).toEqual(["video", "imagen", "archivo"]);
            expect(grupos.video?.map((a) => a.nombre)).toEqual(["a.mp4", "c.mp4"]);
            expect(grupos.imagen).toHaveLength(1);
            expect(grupos.archivo).toHaveLength(1);
        });

        it("devuelve un objeto vacío para una lista vacía", () => {
            expect(agruparAdjuntosPorFormato([])).toEqual({});
        });
    });

    describe("etiquetaFormatoDiseno", () => {
        it("devuelve etiquetas en español con acentos", () => {
            expect(etiquetaFormatoDiseno("vector-svg")).toBe("Vector SVG");
            expect(etiquetaFormatoDiseno("imagen")).toBe("Imagen");
            expect(etiquetaFormatoDiseno("video")).toBe("Vídeo");
            expect(etiquetaFormatoDiseno("timeline")).toBe("Línea de tiempo");
            expect(etiquetaFormatoDiseno("blender-3d")).toBe("Blender 3D");
            expect(etiquetaFormatoDiseno("lut")).toBe("LUT de color");
            expect(etiquetaFormatoDiseno("hyperframes-html")).toBe("HTML HyperFrames");
            expect(etiquetaFormatoDiseno("markdown")).toBe("Markdown");
            expect(etiquetaFormatoDiseno("archivo")).toBe("Archivo");
        });
    });
});
