import { describe, it, expect } from "vitest";

import {
    extraerEnlacesMensaje,
    clasificarCategoriaMedia,
    urlPreviewSeguroArchivo,
    type AdjuntoRicoCanal,
    type EnlaceDetectadoCanal,
} from "@/lib/mando/mensajes-ricos-canal";

describe("extraerEnlacesMensaje", () => {
    it("devuelve array vacío para texto vacío o nulo", () => {
        expect(extraerEnlacesMensaje("")).toEqual([]);
        expect(extraerEnlacesMensaje("   ")).toEqual([]);
        // @ts-expect-error probar entrada nula
        expect(extraerEnlacesMensaje(null)).toEqual([]);
        // @ts-expect-error probar entrada undefined
        expect(extraerEnlacesMensaje(undefined)).toEqual([]);
    });

    it("extrae URLs externas con dominio", () => {
        const texto = "Visita https://example.com y https://github.com/user/repo";
        const enlaces = extraerEnlacesMensaje(texto);

        expect(enlaces).toHaveLength(2);
        expect(enlaces[0]).toEqual({
            url: "https://example.com",
            tipo: "externo",
            dominio: "example.com",
        });
        expect(enlaces[1]).toEqual({
            url: "https://github.com/user/repo",
            tipo: "externo",
            dominio: "github.com",
        });
    });

    it("extrae rutas internas /library y /biblioteca/visor", () => {
        const texto = "Ver /library/documentos/abc123 y /biblioteca/visor/xyz789";
        const enlaces = extraerEnlacesMensaje(texto);

        expect(enlaces).toHaveLength(2);
        expect(enlaces[0]).toEqual({
            url: "/library/documentos/abc123",
            tipo: "interno",
        });
        expect(enlaces[1]).toEqual({
            url: "/biblioteca/visor/xyz789",
            tipo: "interno",
        });
    });

    it("mezcla URLs externas e internas en orden de aparición", () => {
        const texto = "Lee https://example.com y luego /library/archivo.pdf";
        const enlaces = extraerEnlacesMensaje(texto);

        expect(enlaces).toHaveLength(2);
        expect(enlaces[0].tipo).toBe("externo");
        expect(enlaces[0].url).toBe("https://example.com");
        expect(enlaces[1].tipo).toBe("interno");
        expect(enlaces[1].url).toBe("/library/archivo.pdf");
    });

    it("ignora URLs malformadas y las marca como externas sin dominio", () => {
        const texto = "Visita https://malformada y https://bien.formada.com";
        const enlaces = extraerEnlacesMensaje(texto);

        expect(enlaces).toHaveLength(2);
        expect(enlaces[0].tipo).toBe("externo");
        expect(enlaces[0].url).toBe("https://malformada");
        expect(enlaces[0].dominio).toBeUndefined();
        expect(enlaces[1].dominio).toBe("bien.formada.com");
    });
});

describe("clasificarCategoriaMedia", () => {
    it("clasifica imágenes por extensión", () => {
        expect(clasificarCategoriaMedia("foto.jpg", "")).toBe("imagen");
        expect(clasificarCategoriaMedia("foto.JPEG", "")).toBe("imagen");
        expect(clasificarCategoriaMedia("icono.png", "")).toBe("imagen");
        expect(clasificarCategoriaMedia("animacion.gif", "")).toBe("imagen");
        expect(clasificarCategoriaMedia("vector.svg", "")).toBe("imagen");
        expect(clasificarCategoriaMedia("foto.webp", "")).toBe("imagen");
        expect(clasificarCategoriaMedia("foto.avif", "")).toBe("imagen");
    });

    it("clasifica videos por extensión", () => {
        expect(clasificarCategoriaMedia("video.mp4", "")).toBe("video");
        expect(clasificarCategoriaMedia("clip.webm", "")).toBe("video");
        expect(clasificarCategoriaMedia("pelicula.mov", "")).toBe("video");
        expect(clasificarCategoriaMedia("video.mkv", "")).toBe("video");
    });

    it("clasifica audio por extensión", () => {
        expect(clasificarCategoriaMedia("cancion.mp3", "")).toBe("audio");
        expect(clasificarCategoriaMedia("audio.wav", "")).toBe("audio");
        expect(clasificarCategoriaMedia("sonido.ogg", "")).toBe("audio");
        expect(clasificarCategoriaMedia("lossless.flac", "")).toBe("audio");
    });

    it("clasifica documentos por extensión", () => {
        expect(clasificarCategoriaMedia("doc.pdf", "")).toBe("documento");
        expect(clasificarCategoriaMedia("texto.txt", "")).toBe("documento");
        expect(clasificarCategoriaMedia("readme.md", "")).toBe("documento");
        expect(clasificarCategoriaMedia("documento.docx", "")).toBe("documento");
    });

    it("clasifica código por extensión", () => {
        expect(clasificarCategoriaMedia("app.ts", "")).toBe("codigo");
        expect(clasificarCategoriaMedia("comp.tsx", "")).toBe("codigo");
        expect(clasificarCategoriaMedia("script.js", "")).toBe("codigo");
        expect(clasificarCategoriaMedia("config.json", "")).toBe("codigo");
        expect(clasificarCategoriaMedia("main.py", "")).toBe("codigo");
        expect(clasificarCategoriaMedia("lib.rs", "")).toBe("codigo");
    });

    it("usa el formato MIME cuando no hay extensión reconocida", () => {
        expect(clasificarCategoriaMedia("archivo", "image/png")).toBe("imagen");
        expect(clasificarCategoriaMedia("archivo", "video/mp4")).toBe("video");
        expect(clasificarCategoriaMedia("archivo", "audio/mpeg")).toBe("audio");
        expect(clasificarCategoriaMedia("archivo", "application/pdf")).toBe("documento");
        expect(clasificarCategoriaMedia("archivo", "text/plain")).toBe("documento");
        expect(clasificarCategoriaMedia("archivo", "application/json")).toBe("codigo");
        expect(clasificarCategoriaMedia("archivo", "text/javascript")).toBe("codigo");
    });

    it("devuelve 'otro' para tipos desconocidos", () => {
        expect(clasificarCategoriaMedia("archivo.xyz", "application/unknown")).toBe("otro");
        expect(clasificarCategoriaMedia("sin-extensión", "")).toBe("otro");
    });
});

describe("urlPreviewSeguroArchivo", () => {
    const adjuntoBase: AdjuntoRicoCanal = {
        nombre: "test.pdf",
        formato: "application/pdf",
    };

    it("devuelve null para adjunto nulo o indefinido", () => {
        // @ts-expect-error probar entrada nula
        expect(urlPreviewSeguroArchivo(null)).toBeNull();
        // @ts-expect-error probar entrada undefined
        expect(urlPreviewSeguroArchivo(undefined)).toBeNull();
    });

    it("prioriza url_preview sobre las demás", () => {
        const adjunto: AdjuntoRicoCanal = {
            ...adjuntoBase,
            url_preview: "https://preview.example.com/1",
            url_visor: "https://visor.example.com/1",
            url_biblioteca: "https://biblio.example.com/1",
        };
        expect(urlPreviewSeguroArchivo(adjunto)).toBe("https://preview.example.com/1");
    });

    it("usa url_visor si no hay url_preview", () => {
        const adjunto: AdjuntoRicoCanal = {
            ...adjuntoBase,
            url_visor: "https://visor.example.com/1",
            url_biblioteca: "https://biblio.example.com/1",
        };
        expect(urlPreviewSeguroArchivo(adjunto)).toBe("https://visor.example.com/1");
    });

    it("usa url_biblioteca si no hay url_preview ni url_visor", () => {
        const adjunto: AdjuntoRicoCanal = {
            ...adjuntoBase,
            url_biblioteca: "https://biblio.example.com/1",
        };
        expect(urlPreviewSeguroArchivo(adjunto)).toBe("https://biblio.example.com/1");
    });

    it("usa url_drive como último recurso", () => {
        const adjunto: AdjuntoRicoCanal = {
            ...adjuntoBase,
            url_drive: "https://drive.example.com/1",
        };
        expect(urlPreviewSeguroArchivo(adjunto)).toBe("https://drive.example.com/1");
    });

    it("devuelve null si no hay ninguna URL de preview", () => {
        expect(urlPreviewSeguroArchivo(adjuntoBase)).toBeNull();
    });
});
