// @vitest-environment jsdom
// ESC1130E — Agregar cada tipo, pintarlo con su componente/icono, editarlo y
// persistir la migración de un escritorio viejo mal guardado.
import React from "react";
import { beforeEach, describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { Folder, Globe, Image as ImageIcon, LayoutGrid } from "lucide-react";
import {
    addIcon, updateIcon, readDesktopsSnapshot, seedIfEmpty,
    aplicarForma, aplicarFormaATodos, quitarTodosLosElementos,
    type DesktopIcon, type NewIconInput,
} from "../desktop-store";
import { DesktopIconTile, resolveIconVisual } from "../desktop-icon";
import { getApp } from "@/components/dashboard/apps/app-catalog";

const LS_KEY = "starseed.desktops.v1";
let version = 0;

function sembrar(icons: unknown[] = []) {
    version += 1;
    localStorage.setItem(LS_KEY, JSON.stringify({
        desktops: [{ id: "d1", name: "Inicio", icons, windows: [] }],
        activeId: "d1",
        snap: true,
        savedAt: version,
    }));
}

function icono(parcial: Partial<DesktopIcon> & Pick<DesktopIcon, "id" | "kind" | "name">): DesktopIcon {
    return { x: 0, y: 0, size: "md", viewMode: "icon", ...parcial };
}

beforeEach(() => {
    localStorage.clear();
    sembrar();
});

describe("agregar: cada tipo se guarda y se pinta con su icono", () => {
    it("guarda el kind correcto de app, widget, archivo, carpeta y navegador", () => {
        const entradas: NewIconInput[] = [
            { kind: "app", refId: "messages", name: "Mensajes" },
            { kind: "widget", refId: "CALCULATOR", name: "Calculadora", viewMode: "preview" },
            { kind: "file", name: "Foto", url: "https://x/y.png", fileKind: "image" },
            { kind: "folder", name: "Proyectos" },
            { kind: "link", name: "Ejemplo", url: "https://example.com" },
        ];
        for (const entrada of entradas) addIcon("d1", entrada);
        const guardados = readDesktopsSnapshot().desktops[0].icons;
        expect(guardados.map((i) => i.kind)).toEqual(["app", "widget", "file", "folder", "link"]);
    });

    it("resuelve el icono propio de cada tipo", () => {
        const casos: Array<[DesktopIcon, unknown]> = [
            [icono({ id: "a", kind: "app", name: "Mensajes", refId: "messages" }), getApp("messages")?.icon],
            [icono({ id: "w", kind: "widget", name: "Calculadora", refId: "CALCULATOR" }), LayoutGrid],
            [icono({ id: "f", kind: "file", name: "Foto", fileKind: "image" }), ImageIcon],
            [icono({ id: "c", kind: "folder", name: "Proyectos" }), Folder],
            [icono({ id: "l", kind: "link", name: "Ejemplo" }), Globe],
        ];
        for (const [icon, esperado] of casos) expect(resolveIconVisual(icon).Lucide).toBe(esperado);
    });

    it("pinta cada tipo con su marca y la forma ventana con su marco", () => {
        for (const kind of ["app", "widget", "file", "folder", "link"] as const) {
            const { container, unmount } = render(<DesktopIconTile icon={icono({ id: kind, kind, name: kind })} />);
            expect(container.querySelector(`[data-kind="${kind}"]`)).toBeTruthy();
            unmount();
        }
        const { container } = render(
            <DesktopIconTile icon={icono({ id: "v", kind: "folder", name: "Ventana", viewMode: "window" })} />,
        );
        expect(container.querySelector('[data-forma="ventana"]')).toBeTruthy();
    });
});

describe("editar: la forma, el tamaño y el nombre se guardan", () => {
    it("edita un elemento individual y lo persiste", () => {
        const id = addIcon("d1", { kind: "folder", name: "Proyectos" });
        aplicarForma("d1", id, "ventana");
        updateIcon("d1", id, { name: "Proyectos 2026", size: "lg" });
        const guardado = readDesktopsSnapshot().desktops[0].icons.find((i) => i.id === id);
        expect(guardado?.name).toBe("Proyectos 2026");
        expect(guardado?.size).toBe("lg");
        expect(guardado?.viewMode).toBe("window");
    });

    it("aplica forma a todo el escritorio y puede quitar todo", () => {
        addIcon("d1", { kind: "folder", name: "Uno" });
        addIcon("d1", { kind: "link", name: "Dos", url: "https://example.com" });
        aplicarFormaATodos("d1", "tarjeta");
        expect(readDesktopsSnapshot().desktops[0].icons.every((i) => i.viewMode === "preview")).toBe(true);
        quitarTodosLosElementos("d1");
        expect(readDesktopsSnapshot().desktops[0].icons).toHaveLength(0);
    });

    it("persiste en disco la migración de un escritorio viejo al cargar", () => {
        sembrar([
            { id: "1", kind: "app", name: "Calculadora", refId: "CALCULATOR" },
            { id: "2", kind: "app", name: "Web", url: "https://example.com" },
        ]);
        seedIfEmpty();
        const crudo = JSON.parse(localStorage.getItem(LS_KEY) ?? "{}");
        expect(crudo.desktops[0].icons.map((i: DesktopIcon) => i.kind)).toEqual(["widget", "link"]);
    });
});
