// CUR1221C — «Tus cursores» en el configurador: subir un archivo, elegir la punta,
// guardarlo y usarlo como cursor (también desde el host del cursor), instalar de la
// Biblioteca/Librería y exportar el paquete.
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const guardados = vi.hoisted(() => ({ items: [] as unknown[], publicos: [] as unknown[] }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/" }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), message: vi.fn() }) }));
vi.mock("@/components/library/finder/publish-dialog", () => ({ PublishDialog: () => <div data-testid="publicar" /> }));
vi.mock("@/lib/library/entity-library", () => ({
    useMyLibraryDestinations: () => ({ destinations: [{ ref: { kind: "user", id: "u1" } }] }),
    readLibrarySnapshot: () => ({ items: guardados.items }),
    listLibrary: async () => ({ items: guardados.items }),
    saveItem: vi.fn(async () => ({ ok: true, id: "item-1" })),
    libraryRef: (k: string, id: string) => ({ kind: k, id }),
}));
vi.mock("@/lib/library/public-catalog", () => ({ listPublicItems: async () => guardados.publicos }));

import { CursorPropiosPanel } from "@/components/desktop/cursor-propios-panel";
import { CursorFxHost, cursorOpcionValida, cursorPreviewUri, setCursorFxConfig } from "@/components/desktop/cursor-fx";
import { CLAVE_CURSORES_PROPIOS, listarCursoresPropios, opcionDePropio, paqueteATexto, paqueteDePreset } from "@/lib/desktop/cursores/propios";
import { leerAjustesCursor } from "@/lib/desktop/cursor-ajustes";

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><path d="M2 2 L28 14 L16 17 L11 29 Z" fill="#00f0ff"/></svg>';

function archivo(contenido: string, nombre: string): File {
    const f = new File([contenido], nombre);
    // jsdom no trae File.arrayBuffer en todas las versiones.
    Object.defineProperty(f, "arrayBuffer", { value: async () => new TextEncoder().encode(contenido).buffer });
    return f;
}

beforeEach(() => { localStorage.clear(); guardados.items = []; guardados.publicos = []; });
afterEach(() => cleanup());

describe("Tus cursores", () => {
    it("sube un SVG, se elige la punta tocando, se guarda y queda en uso", async () => {
        const onElegir = vi.fn();
        render(<CursorPropiosPanel ambito="cuenta" actual="starseed-ojo" onElegir={onElegir} onElegirClic={vi.fn()} />);
        fireEvent.change(screen.getByLabelText("Archivo de cursor"), { target: { files: [archivo(SVG, "Flecha_mia.svg")] } });
        const punta = await screen.findByRole("button", { name: /Punta en 0, 0/ });
        fireEvent.keyDown(punta, { key: "ArrowRight" });
        fireEvent.keyDown(screen.getByRole("button", { name: /Punta en 1, 0/ }), { key: "ArrowDown" });
        expect(screen.getByDisplayValue("Flecha mia")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Guardar y usar" }));
        const [c] = listarCursoresPropios();
        expect(c).toMatchObject({ nombre: "Flecha mia", hx: 1, hy: 1, formato: "svg" });
        expect(onElegir).toHaveBeenCalledWith(opcionDePropio(c.id));
        expect(await screen.findByRole("button", { name: "Usar «Flecha mia»" })).toBeTruthy();
    });

    it("un preajuste .starseed-cursor.json cambia los ajustes del Cursor StarSeed y su clic", async () => {
        const onElegir = vi.fn(), onElegirClic = vi.fn();
        render(<CursorPropiosPanel ambito={{ neurona: "aparato-2" }} actual={undefined} onElegir={onElegir} onElegirClic={onElegirClic} />);
        const p = paqueteDePreset("Ámbar", { ajustes: { aura: "#ffbf00", tamano: 44 }, click: "star-burst" });
        fireEvent.change(screen.getByLabelText("Archivo de cursor"), { target: { files: [archivo(paqueteATexto(p), "ambar.starseed-cursor.json")] } });
        await waitFor(() => expect(leerAjustesCursor().neuronas["aparato-2"]).toMatchObject({ aura: "#ffbf00", tamano: 44 }));
        expect(onElegir).toHaveBeenCalledWith("starseed-ojo");
        expect(onElegirClic).toHaveBeenCalledWith("star-burst");
    });

    it("instala un cursor público de «Cursores y clics»", async () => {
        const paquete = { formato: "starseed.cursor", version: 1, nombre: "Semilla pública", cursor: { formato: "svg", svg: SVG, ancho: 32, alto: 32, hx: 2, hy: 2 } };
        guardados.publicos = [{ id: "pub-1", name: "semilla", createdAt: "2026-12-21", payload: { content: JSON.stringify(paquete) } }];
        const onElegir = vi.fn();
        render(<CursorPropiosPanel ambito="cuenta" actual="starseed-ojo" onElegir={onElegir} onElegirClic={vi.fn()} />);
        fireEvent.click(screen.getByRole("button", { name: /Instalar de la Biblioteca/ }));
        fireEvent.click(await screen.findByRole("button", { name: /Semilla pública/ }));
        expect(listarCursoresPropios()[0]).toMatchObject({ nombre: "Semilla pública", origen: "libreria", hx: 2 });
        expect(onElegir).toHaveBeenCalledWith(opcionDePropio(listarCursoresPropios()[0].id));
    });
});

describe("cursor-fx con cursores propios", () => {
    it("acepta `propio-<id>` y pinta su imagen; sin el cursor en esta neurona no pinta nada", () => {
        expect(cursorOpcionValida("propio-abc123")).toBe("propio-abc123");
        expect(cursorOpcionValida("propio-../x")).toBe("system");
        expect(cursorPreviewUri("propio-abc123")).toBeNull();
        localStorage.setItem(CLAVE_CURSORES_PROPIOS, JSON.stringify([{ id: "abc123", nombre: "x", formato: "svg", svg: SVG, ancho: 32, alto: 32, hx: 3, hy: 4, origen: "archivo", creado: "" }]));
        expect(cursorPreviewUri("propio-abc123")).toMatch(/^data:image\/svg\+xml/);
    });

    it("el host pone el cursor propio con su punta en toda la página", async () => {
        localStorage.setItem(CLAVE_CURSORES_PROPIOS, JSON.stringify([{ id: "abc123", nombre: "x", formato: "svg", svg: SVG, ancho: 32, alto: 32, hx: 3, hy: 4, origen: "archivo", creado: "" }]));
        setCursorFxConfig({ cursor: "propio-abc123" });
        render(<CursorFxHost />);
        await waitFor(() => expect(document.getElementById("starseed-cursorfx-style")?.textContent).toMatch(/cursor: url\("data:image\/svg\+xml[^"]+"\) 3 4, auto !important/));
    });
});
