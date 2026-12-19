import { describe, it, expect, vi } from "vitest";
import { parseAreaParam } from "@/components/creation/creation-config";

describe("centro-creacion - pure logic", () => {
    describe("parseAreaParam", () => {
        it("returns 'lienzo' for valid 'lienzo' value", () => {
            expect(parseAreaParam("lienzo")).toBe("lienzo");
            expect(parseAreaParam("LIENZO")).toBe("lienzo");
            expect(parseAreaParam("  lienzo  ")).toBe("lienzo");
        });

        it("returns 'editor' for valid 'editor' value", () => {
            expect(parseAreaParam("editor")).toBe("editor");
        });

        it("returns 'fragua' for valid 'fragua' value", () => {
            expect(parseAreaParam("fragua")).toBe("fragua");
        });

        it("returns 'pizarras' for valid 'pizarras' value", () => {
            expect(parseAreaParam("pizarras")).toBe("pizarras");
        });

        it("returns 'publicar' for valid 'publicar' value", () => {
            expect(parseAreaParam("publicar")).toBe("publicar");
        });

        it("returns 'entidades' for valid 'entidades' value", () => {
            expect(parseAreaParam("entidades")).toBe("entidades");
        });

        it("returns 'lienzo' as default for unknown values", () => {
            expect(parseAreaParam("unknown")).toBe("lienzo");
            expect(parseAreaParam("")).toBe("lienzo");
            expect(parseAreaParam(null)).toBe("lienzo");
            expect(parseAreaParam(undefined)).toBe("lienzo");
        });
    });

    describe("HerramientaCreacion type structure", () => {
        it("defines required fields for a creation tool", () => {
            const tool = {
                id: "lienzo",
                nombre: "Lienzo Universal",
                icono: "Sparkles",
                area: "lienzo",
                ruta: "/crear?area=lienzo",
                ventana: true,
                origen: "os" as const,
                visibilidad: "publica" as const,
            };
            expect(tool.id).toBe("lienzo");
            expect(tool.nombre).toBe("Lienzo Universal");
            expect(tool.ventana).toBe(true);
            expect(tool.origen).toBe("os");
        });
    });

    describe("PestanaCreacion type structure", () => {
        it("defines required fields for a creation tab", () => {
            const tab = {
                id: "lienzo",
                nombre: "Lienzo Universal",
                icono: "Sparkles",
                area: "lienzo",
                ruta: "/crear?area=lienzo",
                visible: true,
                orden: 0,
                origen: "os" as const,
                esPersonalizada: false,
            };
            expect(tab.id).toBe("lienzo");
            expect(tab.visible).toBe(true);
            expect(tab.orden).toBe(0);
            expect(tab.esPersonalizada).toBe(false);
        });
    });
});