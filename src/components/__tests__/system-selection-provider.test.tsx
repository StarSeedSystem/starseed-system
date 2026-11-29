import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import "@testing-library/jest-dom/vitest";
import { SystemSelectionProvider } from "../system-selection-provider";
import {
    contrasteRelativo,
    esColorSeleccionValido,
} from "@/lib/seleccion/colores-seleccion";

function seleccionarTextoReal(texto: string): HTMLParagraphElement {
    const parrafo = document.createElement("p");
    parrafo.textContent = texto;
    document.body.appendChild(parrafo);
    const rango = document.createRange();
    rango.selectNodeContents(parrafo);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(rango);
    return parrafo;
}

function abrirMenu() {
    act(() => {
        document.dispatchEvent(new Event("selectionchange"));
    });
}

afterEach(() => {
    cleanup();
    window.getSelection()?.removeAllRanges();
    document.body.textContent = "";
    document.documentElement.style.removeProperty("--selection-background");
    document.documentElement.style.removeProperty("--selection-foreground");
});

describe("SystemSelectionProvider · menú único de selección", () => {
    it("con texto real seleccionado no queda vacío y el menú sale con sus acciones", async () => {
        render(
            <SystemSelectionProvider>
                <p>Texto de lectura</p>
            </SystemSelectionProvider>,
        );
        seleccionarTextoReal("La flor de la vida se selecciona libremente");
        expect(window.getSelection()?.toString()).not.toBe("");
        abrirMenu();

        const menu = await screen.findByRole("menu", { name: "Acciones del texto seleccionado" });
        expect(menu).toBeInTheDocument();
        expect(screen.getByRole("menuitem", { name: "Copiar" })).toBeInTheDocument();
        expect(screen.getByRole("menuitem", { name: "Guardar en Biblioteca" })).toBeInTheDocument();
        expect(screen.getByRole("menuitem", { name: "Compartir" })).toBeInTheDocument();
        expect(screen.getByRole("menuitem", { name: "Conversar con Astraura" })).toBeInTheDocument();
        expect(screen.getByRole("menuitem", { name: "Investigar en el navegador" })).toBeInTheDocument();
        expect(screen.getByRole("menuitem", { name: "Más" })).toBeInTheDocument();
        expect(screen.queryByRole("menuitem", { name: "Cortar" })).toBeNull();
        expect(screen.queryByRole("menuitem", { name: "Pegar" })).toBeNull();
    });

    it("en un campo editable añade Cortar y Pegar, y «Más» abre leer, traducir y crear nota", async () => {
        render(
            <SystemSelectionProvider>
                <input aria-label="campo" defaultValue="texto editable" />
            </SystemSelectionProvider>,
        );
        const campo = screen.getByLabelText("campo") as HTMLInputElement;
        campo.focus();
        campo.setSelectionRange(0, 5);
        abrirMenu();

        await screen.findByRole("menu", { name: "Acciones del texto seleccionado" });
        expect(screen.getByRole("menuitem", { name: "Cortar" })).toBeInTheDocument();
        expect(screen.getByRole("menuitem", { name: "Pegar" })).toBeInTheDocument();

        fireEvent.click(screen.getByRole("menuitem", { name: "Más" }));
        expect(await screen.findByRole("menuitem", { name: "Leer en voz alta" })).toBeInTheDocument();
        expect(screen.getByRole("menuitem", { name: "Traducir" })).toBeInTheDocument();
        expect(screen.getByRole("menuitem", { name: "Crear nota" })).toBeInTheDocument();
    });

    it("no abre dentro de una superficie marcada como control y cierra con Escape", async () => {
        render(
            <SystemSelectionProvider>
                <div data-ss-no-selection>Asa de arrastre</div>
            </SystemSelectionProvider>,
        );
        const zona = document.querySelector("[data-ss-no-selection]") as HTMLElement;
        const rango = document.createRange();
        rango.selectNodeContents(zona);
        window.getSelection()?.removeAllRanges();
        window.getSelection()?.addRange(rango);
        abrirMenu();
        await act(async () => {
            await new Promise((resolver) => setTimeout(resolver, 120));
        });
        expect(screen.queryByRole("menu")).toBeNull();

        seleccionarTextoReal("otra lectura");
        abrirMenu();
        const menu = await screen.findByRole("menu", { name: "Acciones del texto seleccionado" });
        fireEvent.keyDown(menu, { key: "Escape" });
        await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    });

    it("corrige un --selection-background vacío y deja un color válido que contrasta con el fondo", () => {
        // El color de ::selection no es legible desde jsdom; se comprueba el token
        // normalizado, que es el que alimenta la regla CSS `::selection`.

        document.documentElement.style.setProperty("--selection-background", "");
        render(
            <SystemSelectionProvider>
                <span>contenido</span>
            </SystemSelectionProvider>,
        );
        const fondo = document.documentElement.style.getPropertyValue("--selection-background");
        expect(esColorSeleccionValido(fondo)).toBe(true);
        expect(fondo).not.toBe("transparent");
        expect(contrasteRelativo(fondo, "#0B1020")).toBeGreaterThanOrEqual(3);
    });
});
