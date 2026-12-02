// @vitest-environment jsdom
// ESC1130E · Cada tipo se agrega como lo que es, se puede editar (forma) y
// los elementos viejos mal guardados se migran solos al cargar.

import { describe, it, expect, beforeEach } from "vitest";
import {
    inferirTipoIcono, formaDeIcono, FORMAS_ELEMENTO,
    addIcon, seedIfEmpty, readDesktopsSnapshot, setAllIconsViewMode,
    findIconInTree, type DesktopIconKind, type NewIconInput,
} from "../desktop-store";
import { desktopIconVisual } from "../desktop-file-icons";

const LS_KEY = "starseed.desktops.v1";

function soloId(): string {
    return readDesktopsSnapshot().desktops[0].id;
}

beforeEach(() => {
    localStorage.clear();
    seedIfEmpty();
});

describe("inferirTipoIcono · tipo real de un elemento", () => {
    it("deduce widget por su referencia al registro", () => {
        expect(inferirTipoIcono({ kind: "app", refId: "AGORA_CAUSAL" })).toBe("widget");
    });

    it("deduce folder por sus hijos", () => {
        expect(inferirTipoIcono({ kind: "app", children: [] })).toBe("folder");
    });

    it("deduce archivo por fileKind, texto o miniatura", () => {
        expect(inferirTipoIcono({ kind: "app", fileKind: "image" })).toBe("file");
        expect(inferirTipoIcono({ kind: "app", text: "nota" })).toBe("file");
        expect(inferirTipoIcono({ kind: "app", thumbUrl: "https://x/t.png" })).toBe("file");
    });

    it("deduce enlace por una URL sin datos de archivo", () => {
        expect(inferirTipoIcono({ kind: "app", url: "https://starseed.os" })).toBe("link");
    });

    it("conserva los tipos ya correctos", () => {
        for (const kind of ["app", "file", "folder", "widget", "link"] as DesktopIconKind[]) {
            expect(inferirTipoIcono({ kind })).toBe(kind);
        }
    });
});

describe("agregar · cada tipo se guarda como lo que es y con su icono", () => {
    const casos: Array<{ kind: DesktopIconKind; input: NewIconInput; grupo: string }> = [
        { kind: "app", input: { kind: "app", refId: "app-mensajes", name: "Mensajes", accent: "#007FFF" }, grupo: "app" },
        { kind: "widget", input: { kind: "widget", refId: "AGORA_CAUSAL", name: "Ágora" }, grupo: "widget" },
        { kind: "file", input: { kind: "file", name: "Foto", url: "https://x/foto.png", fileKind: "image" }, grupo: "image" },
        { kind: "link", input: { kind: "link", name: "Web", url: "https://starseed.os" }, grupo: "link" },
        { kind: "folder", input: { kind: "folder", name: "Proyectos" }, grupo: "folder" },
    ];

    it("conserva el kind de cada tipo agregado", () => {
        const desk = soloId();
        for (const c of casos) {
            const id = addIcon(desk, c.input);
            const icon = findIconInTree(readDesktopsSnapshot().desktops[0].icons, id);
            expect(icon?.kind).toBe(c.kind);
            // Cada tipo tiene su icono/etiqueta propia, no una app genérica.
            expect(desktopIconVisual(icon!).group).toBe(c.grupo);
        }
    });
});

describe("editar · forma individual y para todo el escritorio", () => {
    it("mapea icono/tarjeta desde viewMode", () => {
        expect(formaDeIcono({ viewMode: "icon" })).toBe("icono");
        expect(formaDeIcono({ viewMode: "preview" })).toBe("tarjeta");
        expect(FORMAS_ELEMENTO.map((f) => f.id)).toEqual(["icono", "tarjeta"]);
    });

    it("aplica la misma forma a todos los elementos", () => {
        const desk = soloId();
        addIcon(desk, { kind: "app", refId: "app-mensajes", name: "Mensajes" });
        addIcon(desk, { kind: "folder", name: "Carpeta" });
        addIcon(desk, { kind: "link", name: "Web", url: "https://starseed.os" });

        setAllIconsViewMode(desk, "preview");
        const icons = readDesktopsSnapshot().desktops[0].icons;
        expect(icons.every((i) => i.viewMode === "preview")).toBe(true);
        expect(icons.every((i) => formaDeIcono(i) === "tarjeta")).toBe(true);
    });
});

describe("migrar · un elemento viejo mal guardado se corrige al cargar", () => {
    it("corrige kind app a widget/archivo/enlace/folder y lo persiste", () => {
        const base = { x: 0.1, y: 0.1, size: "md", viewMode: "icon", name: "x" };
        localStorage.setItem(LS_KEY, JSON.stringify({
            desktops: [{
                id: "d1", name: "Viejo", icons: [
                    { ...base, id: "w", kind: "app", refId: "AGORA_CAUSAL", name: "Ágora" },
                    { ...base, id: "f", kind: "app", fileKind: "image", url: "https://x/a.png", name: "Foto" },
                    { ...base, id: "l", kind: "app", url: "https://starseed.os", name: "Web" },
                    { ...base, id: "c", kind: "app", name: "Carpeta", children: [] },
                ],
                windows: [],
            }],
            activeId: "d1", snap: true, savedAt: 123,
        }));

        const icons = readDesktopsSnapshot().desktops[0].icons;
        expect(icons.map((i) => i.kind)).toEqual(["widget", "file", "link", "folder"]);

        const guardado = JSON.parse(localStorage.getItem(LS_KEY) ?? "{}");
        expect(guardado.desktops[0].icons.map((i: { kind: string }) => i.kind))
            .toEqual(["widget", "file", "link", "folder"]);
    });
});

describe("quitar · individual y para todo el escritorio", () => {
    it("vacía todos los elementos sin tocar las ventanas", async () => {
        const { clearDesktopIcons, openWindow } = await import("../desktop-store");
        const desk = soloId();
        addIcon(desk, { kind: "app", refId: "app-mensajes", name: "Mensajes" });
        addIcon(desk, { kind: "folder", name: "Carpeta" });
        openWindow(desk, { type: "app", ref: "app-mensajes", name: "Mensajes" });

        clearDesktopIcons(desk);
        const d = readDesktopsSnapshot().desktops[0];
        expect(d.icons).toEqual([]);
        expect(d.windows.length).toBe(1);
    });
});
