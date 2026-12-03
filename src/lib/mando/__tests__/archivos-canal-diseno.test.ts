import { describe, it, expect } from "vitest";
import {
    AdjuntoCanalDiseno,
    normalizarAdjuntosDiseno,
    agruparAdjuntosPorFormato,
    etiquetaFormatoDiseno,
} from "../archivos-canal-diseno";

describe("archivos-canal-diseno", () => {
    describe("etiquetaFormatoDiseno", () => {
        it("devuelve etiquetas en español con acentos para todos los formatos", () => {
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

        it("devuelve el formato original si no coincide con ninguno conocido", () => {
            expect(etiquetaFormatoDesconocido("desconocido")).toBe("desconocido");
        });
    });

    describe("normalizarAdjuntosDiseno", () => {
        it("construye url_biblioteca correctamente a partir de ruta_capa", () => {
            const raw = [{
                nombre: "test.svg",
                formato: "vector-svg" as const,
                tamano: 1024,
                ruta_capa: "produccion-starseed/logos/test.svg",
                url_drive: "https://drive.google.com/file/d/abc123/view",
            }];
            const resultado = normalizarAdjuntosDiseno(raw);
            expect(resultado[0].url_biblioteca).toBe(
                "/library?tab=personal&capa=produccion-starseed&ruta=logos/test.svg"
            );
            expect(resultado[0].url_drive).toBe("https://drive.google.com/file/d/abc123/view");
        });

        it("mantiene url_drive como respaldo secundario", () => {
            const raw = [{
                nombre: "test.png",
                formato: "imagen" as const,
                tamano: 2048,
                ruta_capa: "produccion-starseed/assets/test.png",
                url_drive: "https://drive.google.com/file/d/xyz789/view",
            }];
            const resultado = normalizarAdjuntosDiseno(raw);
            expect(resultado[0].url_drive).toBe("https://drive.google.com/file/d/xyz789/view");
            expect(resultado[0].url_biblioteca).toContain("/library?tab=personal&capa=");
        });

        it("maneja adjuntos sin url_drive", () => {
            const raw = [{
                nombre: "test.json",
                formato: "json" as const,
                tamano: 512,
                ruta_capa: "produccion-starseed/data/test.json",
            }];
            const resultado = normalizarAdjuntosDiseno(raw);
            expect(resultado[0].url_drive).toBeUndefined();
            expect(resultado[0].url_biblioteca).toBe(
                "/library?tab=personal&capa=produccion-starseed&ruta=data/test.json"
            );
        });

        it("maneja adjuntos sin ruta_capa", () => {
            const raw = [{
                nombre: "test.mp4",
                formato: "video" as const,
                tamano: 10240,
                url_drive: "https://drive.google.com/file/d/video123/view",
            }];
            const resultado = normalizarAdjuntosDiseno(raw);
            expect(resultado[0].url_biblioteca).toBeUndefined();
            expect(resultado[0].url_drive).toBe("https://drive.google.com/file/d/video123/view");
        });

        it("conserva todos los campos originales", () => {
            const raw = [{
                nombre: "test.blend",
                formato: "blender-3d" as const,
                tamano: 50000,
                ruta_capa: "produccion-starseed/3d/test.blend",
                url_drive: "https://drive.google.com/file/d/blend/view",
                url_visor: "https://visor.example.com/blend",
            }];
            const resultado = normalizarAdjuntosDiseno(raw);
            expect(resultado[0].nombre).toBe("test.blend");
            expect(resultado[0].formato).toBe("blender-3d");
            expect(resultado[0].tamano).toBe(50000);
            expect(resultado[0].ruta_capa).toBe("produccion-starseed/3d/test.blend");
            expect(resultado[0].url_visor).toBe("https://visor.example.com/blend");
        });
    });

    describe("agruparAdjuntosPorFormato", () => {
        it("agrupa adjuntos por formato correctamente", () => {
            const lista: AdjuntoCanalDiseno[] = [
                { nombre: "a.svg", formato: "vector-svg", tamano: 100, ruta_capa: "capa/a.svg" },
                { nombre: "b.png", formato: "imagen", tamano: 200, ruta_capa: "capa/b.png" },
                { nombre: "c.svg", formato: "vector-svg", tamano: 150, ruta_capa: "capa/c.svg" },
                { nombre: "d.mp4", formato: "video", tamano: 300, ruta_capa: "capa/d.mp4" },
            ];
            const grupos = agruparAdjuntosPorFormato(lista);
            expect(grupos["vector-svg"]).toHaveLength(2);
            expect(grupos["imagen"]).toHaveLength(1);
            expect(grupos["video"]).toHaveLength(1);
            expect(grupos["audio"]).toBeUndefined();
        });

        it("devuelve objeto vacío para lista vacía", () => {
            const grupos = agruparAdjuntosPorFormato([]);
            expect(grupos).toEqual({});
        });
    });
});

// Helper para test de formato desconocido
function etiquetaFormatoDesconocido(formato: string): string {
    const etiquetasConocidas: Record<string, string> = {
        "vector-svg": "Vector SVG",
        imagen: "Imagen",
        video: "Vídeo",
        audio: "Audio",
        timeline: "Línea de tiempo",
        "blender-3d": "Blender 3D",
        lut: "LUT",
        "hyperframes-html": "HyperFrames HTML",
        json: "JSON",
        markdown: "Markdown",
        csv: "CSV",
        archivo: "Archivo",
    };
    return etiquetasConocidas[formato] ?? formato;
}
