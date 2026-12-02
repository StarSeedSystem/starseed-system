// ESC1130E — Modelo puro de los elementos del escritorio: tipo real por sus
// señales, migración de lo ya guardado y formas icono/tarjeta/ventana.
import { describe, expect, it } from "vitest";
import {
    normalizeState, inferirKindElemento, formaDeIcono, viewModeDeForma,
} from "../desktop-store";

describe("tipo real de cada elemento (migración al cargar)", () => {
    it("deduce widget, app, archivo, enlace y carpeta por sus señales", () => {
        expect(inferirKindElemento({ kind: "app", refId: "CALCULATOR" })).toBe("widget");
        expect(inferirKindElemento({ kind: "app", refId: "messages" })).toBe("app");
        expect(inferirKindElemento({ kind: "app", url: "https://x/y.png", fileKind: "image" })).toBe("file");
        expect(inferirKindElemento({ kind: "app", url: "https://example.com" })).toBe("link");
        expect(inferirKindElemento({ kind: "app", children: [] })).toBe("folder");
        expect(inferirKindElemento({ kind: "browser", url: "https://example.com" })).toBe("link");
    });

    it("corrige un escritorio viejo con TODO guardado como app", () => {
        const estado = normalizeState({
            desktops: [{
                id: "d1", name: "Viejo", windows: [], icons: [
                    { id: "1", kind: "app", name: "Calculadora", refId: "CALCULATOR" },
                    { id: "2", kind: "app", name: "Mensajes", refId: "messages" },
                    { id: "3", kind: "app", name: "Foto", url: "https://x/y.png", fileKind: "image" },
                    { id: "4", kind: "app", name: "Web", url: "https://example.com" },
                    { id: "5", kind: "app", name: "Proyectos", children: [] },
                    { id: "6", kind: "browser", name: "Viejo", url: "https://example.com" },
                ],
            }],
            activeId: "d1",
        });
        expect(estado?.desktops[0].icons.map((i) => i.kind)).toEqual([
            "widget", "app", "file", "link", "folder", "link",
        ]);
        // El widget que quedó como app genérica recupera su tarjeta viva.
        expect(estado?.desktops[0].icons[0].viewMode).toBe("preview");
    });

    it("conserva la forma ventana y normaliza una forma desconocida a icono", () => {
        const estado = normalizeState({
            desktops: [{
                id: "d1", name: "Formas", windows: [], icons: [
                    { id: "1", kind: "widget", refId: "CALCULATOR", viewMode: "window" },
                    { id: "2", kind: "app", refId: "messages", viewMode: "otra" },
                ],
            }],
            activeId: "d1",
        });
        expect(estado?.desktops[0].icons[0].viewMode).toBe("window");
        expect(estado?.desktops[0].icons[1].viewMode).toBe("icon");
    });

    it("traduce formas a modos de vista y de vuelta", () => {
        expect(viewModeDeForma("icono")).toBe("icon");
        expect(viewModeDeForma("tarjeta")).toBe("preview");
        expect(viewModeDeForma("ventana")).toBe("window");
        expect(formaDeIcono({ viewMode: "icon" })).toBe("icono");
        expect(formaDeIcono({ viewMode: "preview" })).toBe("tarjeta");
        expect(formaDeIcono({ viewMode: "window" })).toBe("ventana");
    });
});
