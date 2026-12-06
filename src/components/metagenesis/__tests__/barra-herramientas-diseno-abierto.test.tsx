import { afterEach, describe, it, expect } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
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

    it("cambia la etapa seleccionada al hacer clic", async () => {
        pintar();
        const user = userEvent.setup();
        const botonAssets = screen.getByRole("button", { name: "06 Assets" });
        expect(botonAssets).toHaveAttribute("aria-pressed", "false");
        await user.click(botonAssets);
        expect(botonAssets).toHaveAttribute("aria-pressed", "true");
        expect(screen.getByRole("button", { name: "04 Bocetos" })).toHaveAttribute("aria-pressed", "false");
    });

    it("muestra herramientas para la etapa 04 Bocetos (vector: Inkscape)", () => {
        pintar();
        expect(screen.getByText("Inkscape")).toBeInTheDocument();
        expect(screen.getByTestId("link-biblioteca-inkscape")).toHaveAttribute("href", "/library?q=Inkscape");
    });

    it("muestra herramientas para la etapa 06 Assets (raster + vector: Krita, Inkscape)", async () => {
        pintar();
        const user = userEvent.setup();
        const botonAssets = screen.getByRole("button", { name: "06 Assets" });
        await user.click(botonAssets);
        expect(screen.getByText("Krita")).toBeInTheDocument();
        expect(screen.getByText("Inkscape")).toBeInTheDocument();
        expect(screen.getByTestId("link-biblioteca-krita")).toHaveAttribute("href", "/library?q=Krita");
    });

    it("muestra herramientas para la etapa 08 Montaje (video + timeline)", async () => {
        pintar();
        const user = userEvent.setup();
        const botonMontaje = screen.getByRole("button", { name: "08 Montaje" });
        await user.click(botonMontaje);
        expect(screen.getByText("Kdenlive")).toBeInTheDocument();
        expect(screen.getByText("Olive")).toBeInTheDocument();
        expect(screen.getByText("Natron")).toBeInTheDocument();
        expect(screen.getByText("OpenTimelineIO")).toBeInTheDocument();
        expect(screen.getByText("HyperFrames")).toBeInTheDocument();
        expect(screen.getByText("Blender")).toBeInTheDocument();
    });

    it("los enlaces a la Biblioteca y a la carpeta de producción tienen cursor-pointer", () => {
        pintar();
        const enlaceBiblioteca = screen.getByTestId("link-biblioteca-inkscape");
        expect(enlaceBiblioteca).toHaveClass("cursor-pointer");
    });

    it("botones de etapa tienen cursor-pointer", () => {
        pintar();
        ETAPAS.forEach((etapa) => {
            expect(screen.getByRole("button", { name: etapa })).toHaveClass("cursor-pointer");
        });
    });
});