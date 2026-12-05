// ESC1130E — Cada elemento del escritorio conserva su tipo, su componente y su
// icono; todo lo agregado se puede editar; y los escritorios viejos que lo
// guardaron todo como «app» se corrigen solos al cargar.

import { beforeEach, describe, expect, it } from "vitest";
import { FileText, Folder, Globe, LayoutGrid } from "lucide-react";
import {
    addIcon, componenteDeIcono, createDesktop, findIconInTree,
    readDesktopsSnapshot, setDesktopIconSize, updateIcon,
    type DesktopIcon, type NewIconInput,
} from "../desktop-store";
import { resolveIconVisual } from "../desktop-icon";
import { APP_CATALOG, getApp } from "@/components/dashboard/apps/app-catalog";
import { WIDGET_MANIFEST } from "@/components/dashboard/widget-manifest";

const LS_KEY = "starseed.desktops.v1";
const WIDGET = Object.keys(WIDGET_MANIFEST)[0];

function nuevoEscritorio(): string {
    return createDesktop("Pruebas");
}

function iconoGuardado(desktopId: string, iconId: string): DesktopIcon {
    const d = readDesktopsSnapshot().desktops.find((x) => x.id === desktopId);
    const icon = d ? findIconInTree(d.icons, iconId) : null;
    if (!icon) throw new Error(`No se encontró el icono ${iconId}`);
    return icon;
}

beforeEach(() => {
    localStorage.clear();
});

describe("agregar por tipo", () => {
    it("guarda cada tipo con su tipo real y lo pinta con su componente e icono", () => {
        const appId = APP_CATALOG[0].id;
        const app = getApp(appId);
        const desktopId = nuevoEscritorio();

        const casos: Array<{ input: NewIconInput; componente: string }> = [
            { input: { kind: "app", name: "App", refId: appId }, componente: "app" },
            { input: { kind: "widget", name: "Widget", refId: WIDGET, viewMode: "preview" }, componente: "widget" },
            { input: { kind: "file", name: "informe.pdf", url: "https://x/informe.pdf", fileKind: "pdf" }, componente: "archivo" },
            { input: { kind: "link", name: "StarSeed", url: "https://starseed-os.vercel.app" }, componente: "navegador" },
            { input: { kind: "folder", name: "Proyectos" }, componente: "carpeta" },
        ];

        const ids = casos.map(({ input }) => addIcon(desktopId, input));
        const guardados = ids.map((id) => iconoGuardado(desktopId, id));

        guardados.forEach((icon, i) => {
            expect(icon.kind).toBe(casos[i].input.kind);
            expect(componenteDeIcono(icon)).toBe(casos[i].componente);
        });

        // Un icono propio por tipo, no la «app genérica» para todos.
        expect(resolveIconVisual(guardados[0]).Lucide).toBe(getApp(appId)?.icon);
        expect(resolveIconVisual(guardados[1]).Lucide).toBe(LayoutGrid);
        expect(resolveIconVisual(guardados[2]).Lucide).toBe(FileText);
        expect(resolveIconVisual(guardados[3]).Lucide).toBe(Globe);
        expect(resolveIconVisual(guardados[4]).Lucide).toBe(Folder);
    });
});

describe("editar lo agregado", () => {
    it("guarda tamaño, forma y nombre de un elemento individual", () => {
        const desktopId = nuevoEscritorio();
        const id = addIcon(desktopId, { kind: "widget", name: "Widget", refId: WIDGET });

        updateIcon(desktopId, id, { size: "lg", viewMode: "preview", name: "Renombrado" });

        const icon = iconoGuardado(desktopId, id);
        expect(icon.size).toBe("lg");
        expect(icon.sizeExplicit).toBe(true);
        expect(icon.viewMode).toBe("preview");
        expect(icon.name).toBe("Renombrado");
    });

    it("aplica tamaño a todo el escritorio sin romper el ajuste individual", () => {
        const desktopId = nuevoEscritorio();
        const uno = addIcon(desktopId, { kind: "link", name: "Uno", url: "https://uno.example" });
        const dos = addIcon(desktopId, { kind: "folder", name: "Dos" }, undefined);
        updateIcon(desktopId, uno, { size: "sm" });

        setDesktopIconSize(desktopId, "lg");

        const d = readDesktopsSnapshot().desktops.find((x) => x.id === desktopId)!;
        expect(d.view?.iconSize).toBe("lg");
        expect(iconoGuardado(desktopId, uno).size).toBe("lg");
        expect(iconoGuardado(desktopId, uno).sizeExplicit).toBeUndefined();
        expect(iconoGuardado(desktopId, dos).size).toBe("lg");
    });
});

describe("agregar por tipo", () => {
    it("guarda cada tipo con su tipo real y lo pinta con su componente e icono", () => {
        const desktopId = nuevoEscritorio();

        const casos: Array<{ input: NewIconInput; componente: string }> = [
            { input: { kind: "app", name: "App", refId: APP_CATALOG[0].id }, componente: "app" },
            { input: { kind: "widget", name: "Widget", refId: WIDGET, viewMode: "preview" }, componente: "widget" },
            { input: { kind: "file", name: "informe.pdf", url: "https://x/informe.pdf", fileKind: "pdf" }, componente: "archivo" },
            { input: { kind: "link", name: "StarSeed", url: "https://starseed-os.vercel.app" }, componente: "navegador" },
            { input: { kind: "folder", name: "Proyectos" }, componente: "carpeta" },
            { input: { kind: "remote", name: "Control remoto", accent: "#F97316" }, componente: "remote" },
            { input: { kind: "quick-settings", name: "Ajustes rápidos", accent: "#EC4899" }, componente: "quick-settings" },
            { input: { kind: "smart", name: "Opciones inteligentes", accent: "#14B8A6" }, componente: "smart" },
        ];

        const ids = casos.map(({ input }) => addIcon(desktopId, input));
        const guardados = ids.map((id) => iconoGuardado(desktopId, id));

        guardados.forEach((icon, i) => {
            expect(icon.kind).toBe(casos[i].input.kind);
            expect(componenteDeIcono(icon)).toBe(casos[i].componente);
        });
    });
});

describe("editar lo agregado", () => {
    it("guarda tamaño, forma y nombre de un elemento individual", () => {
        const desktopId = nuevoEscritorio();
        const id = addIcon(desktopId, { kind: "widget", name: "Widget", refId: WIDGET });

        updateIcon(desktopId, id, { size: "lg", viewMode: "preview", name: "Renombrado" });

        const icon = iconoGuardado(desktopId, id);
        expect(icon.size).toBe("lg");
        expect(icon.sizeExplicit).toBe(true);
        expect(icon.viewMode).toBe("preview");
        expect(icon.name).toBe("Renombrado");
    });

    it("applica tamaño a todo el escritorio sin romper el ajuste individual", () => {
        const desktopId = nuevoEscritorio();
        const uno = addIcon(desktopId, { kind: "link", name: "Uno", url: "https://uno.example" });
        const dos = addIcon(desktopId, { kind: "folder", name: "Dos" }, undefined);
        updateIcon(desktopId, uno, { size: "sm" });

        setDesktopIconSize(desktopId, "lg");

        const d = readDesktopsSnapshot().desktops.find((x) => x.id === desktopId)!;
        expect(d.view?.iconSize).toBe("lg");
        expect(iconoGuardado(desktopId, uno).size).toBe("lg");
        expect(iconoGuardado(desktopId, uno).sizeExplicit).toBeUndefined();
        expect(iconoGuardado(desktopId, dos).size).toBe("lg");
    });
});

describe("migración de lo ya guardado", () => {
    it("corrige al cargar un escritorio viejo que lo guardó todo como app", () => {
        const legacy = {
            desktops: [{
                id: "viejo", name: "Viejo", windows: [],
                icons: [
                    { id: "a", kind: "app", refId: "app", name: "App", x: 0.1, y: 0.1, size: "md", viewMode: "icon" },
                    { id: "w", kind: "app", refId: WIDGET, name: "Widget", x: 0.2, y: 0.1, size: "md", viewMode: "icon" },
                    { id: "f", kind: "app", name: "foto.png", url: "https://x/foto.png", fileKind: "image", x: 0.3, y: 0.1, size: "md", viewMode: "icon" },
                    { id: "l", kind: "app", name: "Web", url: "https://starseed-os.vercel.app", x: 0.4, y: 0.1, size: "md", viewMode: "icon" },
                    { id: "o", kind: "app", name: "Carpeta", children: [], x: 0.5, y: 0.1, size: "md", viewMode: "icon" },
                ],
            }],
            activeId: "viejo",
            snap: true,
            savedAt: 1,
        };
        localStorage.setItem(LS_KEY, JSON.stringify(legacy));

        const state = readDesktopsSnapshot();
        const tipos = state.desktops[0].icons.map((i) => i.kind);
        expect(tipos).toEqual(["app", "widget", "file", "link", "folder"]);
    });
});
