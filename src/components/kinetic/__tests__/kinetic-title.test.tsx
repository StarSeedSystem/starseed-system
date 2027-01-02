import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { KineticTitle } from "../KineticTitle";

const COLORES_TRINITY = [
    "text-trinity-azure",
    "text-trinity-emerald",
    "text-trinity-amber",
    "text-trinity-crimson",
] as const;

function simularPreferenciaMovimiento(reducido: boolean): void {
    vi.stubGlobal("matchMedia", (query: string) => ({
        matches: reducido && query.includes("prefers-reduced-motion"),
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false,
    }));
}

afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});

describe("KineticTitle", () => {
    it("renderiza el titular y cada uno de sus tramos", () => {
        const { getByRole, container } = render(
            <KineticTitle titulo="Semilla de luz viva" />,
        );
        expect(getByRole("heading").textContent).toContain("Semilla de luz viva");
        const tramos = container.querySelectorAll("[data-tramo]");
        expect(tramos).toHaveLength(4);
        expect(Array.from(tramos).map((t) => t.textContent?.trim())).toEqual([
            "Semilla",
            "de",
            "luz",
            "viva",
        ]);
    });

    it("en la variante expresiva el texto usa solo azul y esmeralda, uno por tramo", () => {
        const { container } = render(
            <KineticTitle titulo="Semilla de luz viva" variante="expresiva" />,
        );
        const tramos = Array.from(container.querySelectorAll<HTMLElement>("[data-tramo]"));
        const porTramo = tramos.map((tramo) =>
            COLORES_TRINITY.filter((color) => tramo.classList.contains(color)),
        );
        expect(porTramo).toEqual([
            ["text-trinity-azure"],
            ["text-trinity-emerald"],
            ["text-trinity-azure"],
            ["text-trinity-emerald"],
        ]);
    });

    it("deja el ámbar en la regla y el carmesí en un único punto de la expresiva", () => {
        const { container } = render(
            <KineticTitle titulo="Semilla de luz viva" variante="expresiva" />,
        );
        expect(container.querySelector("[data-horizonte]")?.className).toContain("bg-trinity-amber");
        const puntos = container.querySelectorAll("[data-anchor]");
        expect(puntos).toHaveLength(1);
        expect(puntos[0].getAttribute("aria-hidden")).toBe("true");
        expect(container.querySelectorAll('[class*="trinity-crimson"]')).toHaveLength(1);
    });

    it("las palabras suben desde una máscara, sin fundido ni escala", () => {
        const { container } = render(
            <KineticTitle titulo="Semilla viva" variante="experimental" />,
        );
        const piezas = Array.from(container.querySelectorAll<HTMLElement>("[data-pieza]"));
        expect(piezas).toHaveLength("Semillaviva".length);
        for (const pieza of piezas) {
            expect(pieza.closest("[data-mascara]")?.classList.contains("overflow-hidden")).toBe(true);
            expect(pieza.style.opacity).toBe("");
            expect(pieza.style.transform).toContain("translateY");
            expect(pieza.style.transform).not.toContain("scale");
        }
        expect(container.querySelectorAll("[data-subrayado]")).toHaveLength(2);
        expect(container.querySelector("[data-anchor]")).toBeNull();
    });

    it("con prefers-reduced-motion no anima ni transforma el texto", () => {
        simularPreferenciaMovimiento(true);
        const { getByRole, container } = render(
            <KineticTitle titulo="Semilla de luz viva" />,
        );
        const titulo = getByRole("heading");
        expect(titulo.getAttribute("data-movimiento")).toBe("reducido");
        expect(titulo.textContent).toContain("Semilla de luz viva");
        const tramos = Array.from(container.querySelectorAll<HTMLElement>("[data-tramo]"));
        expect(tramos).toHaveLength(4);
        for (const tramo of tramos) {
            expect(tramo.style.transform === "" || tramo.style.transform === "none").toBe(true);
            expect(tramo.style.opacity === "" || tramo.style.opacity === "1").toBe(true);
        }
    });

    it("pinta la línea de horizonte una sola vez en el DOM", () => {
        const { container } = render(<KineticTitle titulo="Semilla de luz viva" />);
        const lineas = container.querySelectorAll("[data-horizonte]");
        expect(lineas).toHaveLength(1);
        expect(lineas[0].getAttribute("aria-hidden")).toBe("true");
    });

    it("el horizonte parte el alto en 1:2 sin cruzar el centro", () => {
        const { container } = render(<KineticTitle titulo="Semilla viva" />);
        const linea = container.querySelector("[data-horizonte]");
        expect(linea?.classList.contains("top-1/3")).toBe(true);
    });
});
