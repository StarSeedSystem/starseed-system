import { describe, it, expect } from "vitest";
import { extraerEnlacesMensaje, clasificarCategoriaMedia, urlPreviewSeguroArchivo } from "@/lib/mando/mensajes-ricos-canal";
import type { AdjuntoRicoCanal } from "@/lib/mando/mensajes-ricos-canal";

describe("panel-chat-especializado - funciones puras", () => {
    describe("extraerEnlacesMensaje", () => {
        it("extrae URLs externas del texto", () => {
            const texto = "Visita https://ejemplo.com y https://otro.org/pagina";
            const enlaces = extraerEnlacesMensaje(texto);
            expect(enlaces).toHaveLength(2);
            expect(enlaces[0]).toEqual({ url: "https://ejemplo.com", tipo: "externo", dominio: "ejemplo.com" });
            expect(enlaces[1]).toEqual({ url: "https://otro.org/pagina", tipo: "externo", dominio: "otro.org" });
        });

        it("extrae rutas internas del texto", () => {
            const texto = "Archivo en /ruta/archivo.txt y /otra/ruta";
            const enlaces = extraerEnlacesMensaje(texto);
            expect(enlaces).toHaveLength(2);
            expect(enlaces[0]).toEqual({ url: "/ruta/archivo.txt", tipo: "interno" });
            expect(enlaces[1]).toEqual({ url: "/otra/ruta", tipo: "interno" });
        });

        it("maneja texto sin enlaces", () => {
            const enlaces = extraerEnlacesMensaje("Solo texto plano");
            expect(enlaces).toHaveLength(0);
        });

        it("mezcla URLs externas e internas", () => {
            const texto = "Ver https://sitio.com y /local/archivo";
            const enlaces = extraerEnlacesMensaje(texto);
            expect(enlaces).toHaveLength(2);
            const externos = enlaces.filter((e) => e.tipo === "externo");
            const internos = enlaces.filter((e) => e.tipo === "interno");
            expect(externos).toHaveLength(1);
            expect(internos).toHaveLength(1);
        });
    });

    describe("clasificarCategoriaMedia", () => {
        it("clasifica imágenes por formato", () => {
            expect(clasificarCategoriaMedia("foto.png", "PNG")).toBe("imagen");
            expect(clasificarCategoriaMedia("imagen.jpg", "JPG")).toBe("imagen");
            expect(clasificarCategoriaMedia("archivo.svg", "SVG")).toBe("imagen");
        });

        it("clasifica videos por formato", () => {
            expect(clasificarCategoriaMedia("video.mp4", "MP4")).toBe("video");
            expect(clasificarCategoriaMedia("clip.mov", "MOV")).toBe("video");
        });

        it("clasifica audio por formato", () => {
            expect(clasificarCategoriaMedia("audio.mp3", "MP3")).toBe("audio");
            expect(clasificarCategoriaMedia("musica.wav", "WAV")).toBe("audio");
        });

        it("clasifica documentos por formato", () => {
            expect(clasificarCategoriaMedia("doc.pdf", "PDF")).toBe("documento");
            expect(clasificarCategoriaMedia("documento.docx", "DOCX")).toBe("documento");
        });

        it("clasifica como 'otro' formatos desconocidos", () => {
            expect(clasificarCategoriaMedia("archivo.xyz", "XYZ")).toBe("otro");
            expect(clasificarCategoriaMedia("datos.bin", "BIN")).toBe("otro");
        });
    });

    describe("urlPreviewSeguroArchivo", () => {
        it("devuelve url_preview si existe", () => {
            const adjunto: AdjuntoRicoCanal = {
                nombre: "test.png",
                formato: "PNG",
                url_preview: "https://preview.com/img.png",
            };
            expect(urlPreviewSeguroArchivo(adjunto)).toBe("https://preview.com/img.png");
        });

        it("devuelve url_visor si no hay url_preview", () => {
            const adjunto: AdjuntoRicoCanal = {
                nombre: "test.png",
                formato: "PNG",
                url_visor: "https://visor.com/img.png",
            };
            expect(urlPreviewSeguroArchivo(adjunto)).toBe("https://visor.com/img.png");
        });

        it("devuelve ruta de biblioteca si no hay preview ni visor", () => {
            const adjunto: AdjuntoRicoCanal = {
                nombre: "test.png",
                formato: "PNG",
                url_biblioteca: "/archivos/test.png",
            };
            expect(urlPreviewSeguroArchivo(adjunto)).toBe("/library/archivos/test.png");
        });

        it("devuelve undefined si no hay URLs", () => {
            const adjunto: AdjuntoRicoCanal = {
                nombre: "test.png",
                formato: "PNG",
            };
            expect(urlPreviewSeguroArchivo(adjunto)).toBeUndefined();
        });

        it("prioriza url_preview sobre url_visor", () => {
            const adjunto: AdjuntoRicoCanal = {
                nombre: "test.png",
                formato: "PNG",
                url_preview: "https://preview.com/img.png",
                url_visor: "https://visor.com/img.png",
            };
            expect(urlPreviewSeguroArchivo(adjunto)).toBe("https://preview.com/img.png");
        });
    });
});
