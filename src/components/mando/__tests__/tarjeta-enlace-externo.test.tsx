import "@testing-library/jest-dom/vitest";
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { TarjetaEnlaceExterno } from "../tarjeta-enlace-externo";

describe("TarjetaEnlaceExterno", () => {
    it("renderiza enlaces con target=_blank y rel=noopener noreferrer", () => {
        const urls = ["https://example.com", "https://another-site.org"];
        render(
            <TarjetaEnlaceExterno urls={urls}>
                <span data-testid="children">Niños</span>
            </TarjetaEnlaceExterno>
        );

        const enlaces = screen.getAllByRole("link");
        expect(enlaces.length).toBe(2);
        enlaces.forEach((enlace) => {
            expect(enlace).toHaveAttribute("target", "_blank");
            expect(enlace).toHaveAttribute("rel", "noopener noreferrer");
        });
    });

    it("muestra 'Previsualizando…' cuando no hay metadatos", () => {
        render(
            <TarjetaEnlaceExterno urls={["https://example.com"]}>
                <span data-testid="meta" />
            </TarjetaEnlaceExterno>
        );

        const texto = screen.getByText("Previsualizando…");
        expect(texto).toBeInTheDocument();
    });

    it("muestra la estructura de enlace con cursor-pointer y atributos correctos", () => {
        render(
            <TarjetaEnlaceExterno urls={["https://example.com"]}>
                <span data-testid="meta" />
            </TarjetaEnlaceExterno>
        );

        const enlace = screen.getByRole("link");
        const contenedor = enlace.parentElement;
        expect(contenedor).toHaveClass("cursor-pointer");
        expect(enlace).toHaveAttribute("target", "_blank");
        expect(enlace).toHaveAttribute("rel", "noopener noreferrer");
    });
});