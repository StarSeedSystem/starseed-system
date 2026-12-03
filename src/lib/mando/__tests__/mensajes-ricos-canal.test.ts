import { describe, it, expect } from "vitest";
import {
    extraerEnlacesMensaje,
    clasificarCategoriaMedia,
    urlPreviewSeguroArchivo,
    ContextoEntregaCanal,
    EstadoNodoSincronia,
    PermisosCapaCanal,
    RespuestaArchivoCanal,
    AdjuntoRicoCanal,
    EnlaceDetectadoCanal,
} from "../mensajes-ricos-canal";

describe("mensajes-ricos-canal", () => {
    describe("ContextoEntregaCanal", () => {
        it("crea un contexto de entrega con los campos esperados", () => {
            const ctx: ContextoEntregaCanal = {
                proyecto: "test-proyecto",
                paso: "paso-1",
                parte: "parte-A",
                plan: "plan-maestro",
                estado: "pendiente",
                resumen: "resumen test",
                version: "1.0.0",
            };
            expect(ctx.proyecto).toBe("test-proyecto");
            expect(ctx.paso).toBe("paso-1");
            expect(ctx.parte).toBe("parte-A");
            expect(ctx.plan).toBe("plan-maestro");
            expect(ctx.estado).toBe("pendiente");
            expect(ctx.resumen).toBe("resumen test");
            expect(ctx.version).toBe("1.0.0");
        });
    });

    describe("EstadoNodoSincronia", () => {
        it("crea un estado de nodo con campos opcionales", () => {
            const estadoMin: EstadoNodoSincronia = { nodo: "nodo-1", estado: "ok" };
            expect(estadoMin.nodo).toBe("nodo-1");
            expect(estadoMin.estado).toBe("ok");
            expect(estadoMin.detalle).toBeUndefined();

            const estadoFull: EstadoNodoSincronia = {
                nodo: "nodo-1",
                estado: "ok",
                detalle: "detalle fine",
            };
            expect(estadoFull.detalle).toBe("detalle fine");
        });
    });

    describe("PermisosCapaCanal", () => {
        it("crea permisos de capa con todos los campos", () => {
            const perms: PermisosCapaCanal = {
                capa: "capa-visibilidad",
                visibilidad: "privada",
                acceso: "read",
                propietario: "alex",
                ruta_raiz: "/library",
            };
            expect(perms.capa).toBe("capa-visibilidad");
            expect(perms.visibilidad).toBe("privada");
            expect(perms.acceso).toBe("read");
            expect(perms.propietario).toBe("alex");
            expect(perms.ruta_raiz).toBe("/library");
        });
    });

    describe("RespuestaArchivoCanal", () => {
        it("crea respuesta de archivo con campos opcionales", () => {
            const respMin: RespuestaArchivoCanal = { mensaje_id: "msg-123", accion: "subir" };
            expect(respMin.mensaje_id).toBe("msg-123");
            expect(respMin.accion).toBe("subir");
            expect(respMin.archivo).toBeUndefined();
            expect(respMin.version).toBeUndefined();

            const respFull: RespuestaArchivoCanal = {
                mensaje_id: "msg-123",
                archivo: "archivo.txt",
                version: "2.0.0",
                accion: "subir",
            };
            expect(respFull.archivo).toBe("archivo.txt");
            expect(respFull.version).toBe("2.0.0");
        });
    });

    describe("AdjuntoRicoCanal", () => {
        it("crea un adjunto rico con todos los campos", () => {
            const adjunto: AdjuntoRicoCanal = {
                nombre: "documento.pdf",
                formato: "pdf",
                categoria_media: "documento",
                mime: "application/pdf",
                tamano: 1024,
                ruta_capa: "/library/docs",
                url_biblioteca: "/biblioteca",
                url_visor: "/visor",
                url_preview: "/preview",
                url_drive: "/drive",
                extracto: "extracto del documento",
                herramientas_abiertas: true,
                version: "1.0.0",
                versiones: ["1.0.0", "1.1.0"],
            };
            expect(adjunto.nombre).toBe("documento.pdf");
            expect(adjunto.formato).toBe("pdf");
            expect(adjunto.categoria_media).toBe("documento");
            expect(adjunto.mime).toBe("application/pdf");
            expect(adjunto.tamano).toBe(1024);
            expect(adjunto.ruta_capa).toBe("/library/docs");
            expect(adjunto.url_biblioteca).toBe("/biblioteca");
            expect(adjunto.url_visor).toBe("/visor");
            expect(adjunto.url_preview).toBe("/preview");
            expect(adjunto.url_drive).toBe("/drive");
            expect(adjunto.extracto).toBe("extracto del documento");
            expect(adjunto.herramientas_abiertas).toBe(true);
            expect(adjunto.version).toBe("1.0.0");
            expect(adjunto.versiones).toEqual(["1.0.0", "1.1.0"]);
        });
    });

    describe("EnlaceDetectadoCanal", () => {
        it("crea un enlace detectado con tipo externo", () => {
            const enlace: EnlaceDetectadoCanal = {
                url: "https://example.com",
                tipo: "externo",
                dominio: "example.com",
            };
            expect(enlace.url).toBe("https://example.com");
            expect(enlace.tipo).toBe("externo");
            expect(enlace.dominio).toBe("example.com");
        });

        it("crea un enlace detectado con tipo interno", () => {
            const enlace: EnlaceDetectadoCanal = {
                url: "/library/docs",
                tipo: "interno",
            };
            expect(enlace.url).toBe("/library/docs");
            expect(enlace.tipo).toBe("interno");
            expect(enlace.dominio).toBeUndefined();
        });
    });

    describe("extraerEnlacesMensaje", () => {
        it("distingue URLs externas https:// de rutas internas", () => {
            const texto = "Ver https://example.com y /library/docs y /biblioteca/visor";
            const enlaces = extraerEnlacesMensaje(texto);
            expect(enlaces.length).toBe(3);
            expect(enlaces[0].tipo).toBe("externo");
            expect(enlaces[1].tipo).toBe("interno");
            expect(enlaces[2].tipo).toBe("interno");
        });
    });

    describe("clasificarCategoriaMedia", () => {
        it("clasifica tipos de media comunes", () => {
            expect(clasificarCategoriaMedia("foto", "image")).toBe("imagen");
            expect(clasificarCategoriaMedia("video", "mp4")).toBe("video");
            expect(clasificarCategoriaMedia("audio", "mp3")).toBe("audio");
            expect(clasificarCategoriaMedia("doc", "pdf")).toBe("documento");
        });
    });

    describe("urlPreviewSeguroArchivo", () => {
        it("genera URL segura para adjunto", () => {
            const adjunto = {
                url_visor: "/visor/documento",
                url_preview: "/preview/documento",
            } as AdjuntoRicoCanal;
            const url = urlPreviewSeguroArchivo(adjunto);
            expect(url).toBe("/preview/documento");
        });
    });
});