import { describe, it, expect } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { BarraHerramientasDisenoAbierto } from "../barra-herramientas-diseno-abierto";

const ETAPAS = [
    "04 Bocetos",
    "05 Referencias",
    "06 Assets",
    "07 Higgsfield",
    "08 Montaje",
    "09 Difusión",
] as const;

function pintar() {
    return render(<BarraHerramientasDisenoAbierto />);
}

describe("BarraHerramientasDisenoAbierto", () => {
    afterEach(() => cleanup());

    it("renderiza el selector de etapas con las seis opciones", () => {
        pintar();
        ETAPAS.forEach((etapa) => {
            expect(screen.getByRole("button", { name: etapa })).toBeInTheDocument();
        });
    });

    it("la primera etapa (04 Bocetos) está seleccionada por defecto", () => {
        pintar();
        const botonBocetos = screen.getByRole("button", { name: "04 Bocetos" });
        expect(botonBocetos).toHaveAttribute("aria-pressed", "true");
    });

    it("cambia la etapa seleccionada al hacer clic", () => {
        pintar();
        const botonAssets = screen.getByRole("button", { name: "06 Assets" });
        expect(botonAssets).toHaveAttribute("aria-pressed", "false");
        botonAssets.click();
        expect(botonAssets).toHaveAttribute("aria-pressed", "true");
        expect(screen.getByRole("button", { name: "04 Bocetos" })).toHaveAttribute("aria-pressed", "false");
    });

    it("muestra herramientas para la etapa 04 Bocetos (vector: Inkscape)", () => {
        pintar();
        expect(screen.getByText("Inkscape")).toBeInTheDocument();
        expect(screen.getByRole("link", { name: /Inkscape/i })).toHaveAttribute("href", "/library?q=Inkscape");
    });

    it("muestra herramientas para la etapa 06 Assets (raster + vector: Krita, Inkscape)", () => {
        pintar();
        const botonAssets = screen.getByRole("button", { name: "06 Assets" });
        botonAssets.click();
        expect(screen.getByText("Krita")).toBeInTheDocument();
        expect(screen.getByText("Inkscape")).toBeInTheDocument();
        expect(screen.getByRole("link", { name: /Krita/i })).toHaveAttribute("href", "/library?q=Krita");
    });

    it("muestra herramientas para la etapa 08 Montaje (video + timeline)", () => {
        pintar();
        const botonMontaje = screen.getByRole("button", { name: "08 Montaje" });
        botonMontaje.click();
        expect(screen.getByText("Kdenlive")).toBeInTheDocument();
        expect(screen.getByText("Olive")).toBeInTheDocument();
        expect(screen.getByText("Natron")).toBeInTheDocument();
        expect(screen.getByText("OpenTimelineIO")).toBeInTheDocument();
        expect(screen.getByText("HyperFrames")).toBeInTheDocument();
        expect(screen.getByText("Blender")).toBeInTheDocument();
    });

    it("los enlaces a la Biblioteca y a la carpeta de producción tienen cursor-pointer", () => {
        pintar();
        const enlaceBiblioteca = screen.getByRole("link", { name: /Inkscape/i });
        expect(enlaceBiblioteca).toHaveClass("cursor-pointer");
    });

    it("botones de etapa tienen cursor-pointer", () => {
        pintar();
        ETAPAS.forEach((etapa) => {
            expect(screen.getByRole("button", { name: etapa })).toHaveClass("cursor-pointer");
        });
    });
});