// @vitest-environment jsdom
// ESC1205A — Tipos nuevos del escritorio: ventana de cualquier cosa, ajustes
// rápidos y opciones inteligentes. Modelo guardado, formatos y migración.

import { beforeEach, describe, expect, it } from "vitest";
import {
    addIcon, componenteDeIcono, createDesktop, findIconInTree, normalizeState,
    openWindow, readDesktopsSnapshot, updateIcon, type DesktopIcon,
} from "../desktop-store";
import { formatoDeIcono, iconoDeVentana } from "../desktop-tipos";

function guardado(desktopId: string, iconId: string): DesktopIcon {
    const d = readDesktopsSnapshot().desktops.find((x) => x.id === desktopId);
    const icon = d ? findIconInTree(d.icons, iconId) : null;
    if (!icon) throw new Error(`No se encontró el icono ${iconId}`);
    return icon;
}

function cargar(icons: unknown[], windows: unknown[] = []) {
    return normalizeState({ desktops: [{ id: "d", name: "D", icons, windows }], activeId: "d" })!.desktops[0];
}

const base = { name: "X", x: 0.1, y: 0.1, size: "md", viewMode: "icon" };

beforeEach(() => localStorage.clear());

describe("tipo ventana", () => {
    it("guarda el control remoto de otra neurona y lo conserva al recargar", () => {
        const d = createDesktop("P");
        const id = addIcon(d, iconoDeVentana({ tipo: "control", ref: "neurona-1" }, "Portátil", "tarjeta"));
        const icon = guardado(d, id);
        expect(icon.kind).toBe("ventana");
        expect(icon.ventana).toEqual({ tipo: "control", ref: "neurona-1" });
        expect(icon.formato).toBe("tarjeta");
        expect(componenteDeIcono(icon)).toBe("ventana");
    });

    it("guarda una app abierta con su referencia y metadatos", () => {
        const d = createDesktop("P");
        const id = addIcon(d, iconoDeVentana({ tipo: "browser", ref: "https://a.example", meta: { k: "v" } }, "Web", "panel"));
        expect(guardado(d, id).ventana).toEqual({ tipo: "browser", ref: "https://a.example", meta: { k: "v" } });
    });

    it("descarta un destino corrupto sin romper el escritorio", () => {
        const [icon] = cargar([{ ...base, id: "a", kind: "ventana", ventana: { tipo: "nada", ref: 3 } }]).icons;
        expect(icon.ventana).toBeUndefined();
        expect(icon.kind).toBe("ventana");
    });
});

describe("tipos ajustes y sugerencias", () => {
    it.each(["ajustes", "sugerencias"] as const)("guarda «%s» con su tipo, componente y formato", (tipo) => {
        const d = createDesktop("P");
        const id = addIcon(d, { kind: tipo, name: tipo, formato: "panel" });
        expect(guardado(d, id).kind).toBe(tipo);
        expect(guardado(d, id).formato).toBe("panel");
        expect(componenteDeIcono(guardado(d, id))).toBe(tipo);
        updateIcon(d, id, { formato: "ventana", name: "Otro" });
        expect(guardado(d, id).formato).toBe("ventana");
        expect(guardado(d, id).name).toBe("Otro");
    });

    it.each(["ajustes", "sugerencias"] as const)("la ventana de «%s» sobrevive a la recarga", (tipo) => {
        const d = createDesktop("P");
        openWindow(d, { type: tipo, ref: tipo });
        const win = readDesktopsSnapshot().desktops.find((x) => x.id === d)!.windows[0];
        expect(win.contentRef.type).toBe(tipo);
    });
});

describe("migración de lo guardado", () => {
    it("lo antiguo no cambia de tipo y su formato sale de la vista previa", () => {
        const { icons } = cargar([
            { ...base, id: "a", kind: "link", url: "https://a.example" },
            { ...base, id: "b", kind: "file", url: "https://a.example/f.png", fileKind: "image", viewMode: "preview" },
        ]);
        expect(icons.map((i) => i.kind)).toEqual(["link", "file"]);
        expect(icons.map(formatoDeIcono)).toEqual(["icono", "tarjeta"]);
        expect(icons.every((i) => i.formato === undefined)).toBe(true);
    });

    it("recupera un elemento nuevo que una versión vieja reescribió como app", () => {
        const { icons } = cargar([
            { ...base, id: "a", kind: "app", refId: "ss:ajustes" },
            { ...base, id: "b", kind: "app", refId: "ss:sugerencias" },
            { ...base, id: "c", kind: "app", ventana: { tipo: "control", ref: "n1" } },
        ]);
        expect(icons.map((i) => i.kind)).toEqual(["ajustes", "sugerencias", "ventana"]);
    });
});
