import { describe, it, expect } from "vitest";
import {
    normalizarAdjuntosDiseno,
    agruparAdjuntosPorFormato,
    FORMATOS_SOPORTADOS,
    type AdjuntoNormalizado,
    type AdjuntosPorFormato,
} from "../archivos-canal-diseno";

import type { AdjuntoRicoCanal } from "@/lib/mando/mensajes-ricos-canal";

const adjuntosMock: AdjuntoRicoCanal[] = [
    {
        nombre: "diseño.svg",
        formato: "svg",
        categoria_media: "vector",
        url_biblioteca: "/library/diseño.svg",
        url_drive: "https://drive.google.com/diseño.svg",
    },
    {
        nombre: "captura.png",
        formato: "png",
        categoria_media: "imagen",
        url_biblioteca: "/library/captura.png",
    },
    {
        nombre: "animación.mp4",
        formato: "mp4",
        categoria_media: "video",
        url_biblioteca: "/library/animación.mp4",
        url_drive: "https://drive.google.com/animación.mp4",
    },
    {
        nombre: "sonido.wav",
        formato: "wav",
        categoria_media: "audio",
        url_biblioteca: "/library/sonido.wav",
    },
    {
        nombre: "timeline.otio",
        formato: "otio",
        categoria_media: "documento",
        url_biblioteca: "/library/timeline.otio",
    },
    {
        nombre: "escena.blend",
        formato: "blend",
        categoria_media: "documento",
        url_biblioteca: "/library/escena.blend",
    },
    {
        nombre: "lut.cube",
        formato: "cube",
        categoria_media: "documento",
        url_biblioteca: "/library/lut.cube",
    },
    {
        nombre: "documento.pdf",
        formato: "pdf",
        categoria_media: "documento",
        url_biblioteca: "/library/documento.pdf",
    },
    {
        nombre: "archivo.txt",
        formato: "txt",
        categoria_media: "documento",
        url_biblioteca: "/library/archivo.txt",
    },
];

describe("archivos-canal-diseno", () => {
    describe("normalizarAdjuntosDiseno", () => {
        it("normaliza formatos a mayúsculas y agrega tieneCopiaDrive", () => {
            const resultado = normalizarAdjuntosDiseno(adjuntosMock);

            expect(resultado.length).toBe(7);

            const svg = resultado.find((a) => a.nombre === "diseño.svg");
            expect(svg?.formatoNormalizado).toBe("SVG");
            expect(svg?.tieneCopiaDrive).toBe(true);

            const png = resultado.find((a) => a.nombre === "captura.png");
            expect(png?.formatoNormalizado).toBe("PNG");
            expect(png?.tieneCopiaDrive).toBe(false);

            const mp4 = resultado.find((a) => a.nombre === "animación.mp4");
            expect(mp4?.formatoNormalizado).toBe("MP4");
            expect(mp4?.tieneCopiaDrive).toBe(true);
        });

        it("filtra formatos no soportados", () => {
            const resultado = normalizarAdjuntosDiseno(adjuntosMock);

            const pdf = resultado.find((a) => a.nombre === "documento.pdf");
            expect(pdf).toBeUndefined();

            const txt = resultado.find((a) => a.nombre === "archivo.txt");
            expect(txt).toBeUndefined();
        });

        it("maneja array vacío", () => {
            const resultado = normalizarAdjuntosDiseno([]);
            expect(resultado).toEqual([]);
        });

        it("normaliza formatos en minúsculas y mixtos", () => {
            const adjuntos: AdjuntoRicoCanal[] = [
                { nombre: "a.svg", formato: "SVG", url_biblioteca: "/lib/a.svg" },
                { nombre: "b.png", formato: "Png", url_biblioteca: "/lib/b.png" },
                { nombre: "c.mp4", formato: "Mp4", url_biblioteca: "/lib/c.mp4" },
            ];

            const resultado = normalizarAdjuntosDiseno(adjuntos);
            expect(resultado[0].formatoNormalizado).toBe("SVG");
            expect(resultado[1].formatoNormalizado).toBe("PNG");
            expect(resultado[2].formatoNormalizado).toBe("MP4");
        });
    });

    describe("agruparAdjuntosPorFormato", () => {
        it("agrupa adjuntos por formato normalizado", () => {
            const normalizados = normalizarAdjuntosDiseno(adjuntosMock);
            const agrupados = agruparAdjuntosPorFormato(normalizados);

            expect(agrupados.SVG.length).toBe(1);
            expect(agrupados.PNG.length).toBe(1);
            expect(agrupados.MP4.length).toBe(1);
            expect(agrupados.WAV.length).toBe(1);
            expect(agrupados.OTIO.length).toBe(1);
            expect(agrupados.BLEND.length).toBe(1);
            expect(agrupados.CUBE.length).toBe(1);
        });

        it("incluye todos los formatos soportados aunque estén vacíos", () => {
            const normalizados = normalizarAdjuntosDiseno([adjuntosMock[0]]);
            const agrupados = agruparAdjuntosPorFormato(normalizados);

            for (const formato of FORMATOS_SOPORTADOS) {
                expect(agrupados[formato]).toBeDefined();
                expect(Array.isArray(agrupados[formato])).toBe(true);
            }
        });

        it("maneja array vacío", () => {
            const agrupados = agruparAdjuntosPorFormato([]);
            for (const formato of FORMATOS_SOPORTADOS) {
                expect(agrupados[formato]).toEqual([]);
            }
        });
    });
});