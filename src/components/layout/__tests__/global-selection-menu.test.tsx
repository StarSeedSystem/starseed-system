import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import "@testing-library/jest-dom/vitest";

import { GlobalSelectionMenu } from "@/components/layout/global-selection-menu";

function seleccionarTexto(nodo: Node): void {
    const rango = document.createRange();
    rango.selectNodeContents(nodo);
    const seleccion = window.getSelection();
    seleccion?.removeAllRanges();
    seleccion?.addRange(rango);
    document.dispatchEvent(new Event("selectionchange"));
}

describe("GlobalSelectionMenu · selección real de texto", () => {
    afterEach(() => {
        window.getSelection()?.removeAllRanges();
    });

    it("mantiene la selección no vacía y muestra el menú único con sus acciones", async () => {
        render(
            <div>
                <p data-testid="lectura">Texto real para seleccionar y probar el menú.</p>
                <GlobalSelectionMenu />
            </div>,
        );

        const parrafo = screen.getByTestId("lectura");
        await act(async () => {
            seleccionarTexto(parrafo);
            await new Promise((resolver) => requestAnimationFrame(() => resolver(null)));
        });

        expect(window.getSelection()?.toString()).toContain("Texto real para seleccionar");

        const barra = await screen.findByRole("toolbar", { name: /Acciones de la selección/i });
        expect(barra).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Copiar" })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Seleccionar todo" })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Guardar en Biblioteca" })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Compartir" })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Conversar con Astraura" })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Investigar en el navegador" })).toBeInTheDocument();
        expect(screen.getByRole("button", { name: "Más acciones" })).toBeInTheDocument();
    });

    it("no ofrece Cortar ni Pegar cuando la selección no está en un campo editable", async () => {
        render(
            <div>
                <p data-testid="lectura">Solo lectura, sin edición.</p>
                <GlobalSelectionMenu />
            </div>,
        );

        await act(async () => {
            seleccionarTexto(screen.getByTestId("lectura"));
            await new Promise((resolver) => requestAnimationFrame(() => resolver(null)));
        });

        await screen.findByRole("toolbar", { name: /Acciones de la selección/i });
        expect(screen.queryByRole("button", { name: "Cortar" })).not.toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Pegar" })).not.toBeInTheDocument();
    });
});
