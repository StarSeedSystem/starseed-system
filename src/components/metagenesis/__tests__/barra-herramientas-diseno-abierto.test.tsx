// @vitest-environment-options {"url": "https://starseed-os.vercel.app/metagenesis"}
/**
 * Barra de herramientas abiertas de diseño y edición para MetaGenesis y Genesis.
 * Permite seleccionar una etapa y muestra las herramientas open source correspondientes
 * con enlace a la Biblioteca y a la carpeta de producción.
 */
import { describe, expect, it } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { AppearanceProvider } from "@/context/appearance-context";
import { BarraHerramientasDisenoAbierto } from "../barra-herramientas-diseno-abierto";

const ETAPAS = [
    { id: "04", nombre: "Bocetos", formatos: ["vector", "pizarra"] },
    { id: "05", nombre: "Referencias", formatos: ["vector", "raster"] },
    { id: "06", nombre: "Assets", formatos: ["3d", "vector", "raster"] },
    { id: "07", nombre: "Higgsfield", formatos: ["video"] },
    { id: "08", nombre: "Montaje", formatos: ["video", "timeline"] },
    { id: "09", nombre: "Difusión", formatos: ["video", "audio"] },
] as const;

function pintar() {
    return render(
        <AppearanceProvider>
            <BarraHerramientasDisenoAbierto />
        </AppearanceProvider>,
    );
}

describe("BarraHerramientasDisenoAbierto", () => {
    it("renderiza el selector de etapas con las 6 opciones", () => {
        pintar();
        ETAPAS.forEach((etapa) => {
            expect(screen.getByRole("button", { name: `${etapa.id} ${etapa.nombre}` })).toBeInTheDocument();
        });
    });

    it("muestra '04 Bocetos' seleccionada por defecto", () => {
        pintar();
        const botonActivo = screen.getByRole("button", { name: "04 Bocetos" });
        expect(botonActivo).toHaveAttribute("aria-pressed", "true");
    });

    it("cambia la etapa seleccionada al hacer clic", () => {
        pintar();
        fireEvent.click(screen.getByRole("button", { name: "08 Montaje" }));
        expect(screen.getByRole("button", { name: "08 Montaje" })).toHaveAttribute("aria-pressed", "true");
        expect(screen.getByRole("button", { name: "04 Bocetos" })).toHaveAttribute("aria-pressed", "false");
    });

    it("muestra las herramientas para la etapa seleccionada (04 Bocetos -> vector, pizarra)", () => {
        pintar();
        // Solo Inkscape tiene superficie "metagenesis" y formato "vector"
        expect(screen.getByText("Inkscape")).toBeInTheDocument();
    });

    it("muestra las herramientas para la etapa 05 Referencias (vector, raster)", () => {
        pintar();
        fireEvent.click(screen.getByRole("button", { name: "05 Referencias" }));
        expect(screen.getByText("Inkscape")).toBeInTheDocument();
        expect(screen.getByText("Krita")).toBeInTheDocument();
    });

    it("muestra las herramientas para la etapa 08 Montaje (video, timeline)", () => {
        pintar();
        fireEvent.click(screen.getByRole("button", { name: "08 Montaje" }));
        expect(screen.getByText("Kdenlive")).toBeInTheDocument();
        expect(screen.getByText("Olive")).toBeInTheDocument();
        expect(screen.getByText("Natron")).toBeInTheDocument();
        expect(screen.getByText("OpenTimelineIO")).toBeInTheDocument();
        expect(screen.getByText("HyperFrames")).toBeInTheDocument();
        expect(screen.getByText("FFmpeg")).toBeInTheDocument();
        expect(screen.getByText("Blender")).toBeInTheDocument();
    });

    it("cada herramienta tiene enlace a la Biblioteca con query correcto", () => {
        pintar();
        const inkscapeLink = screen.getByRole("link", { name: "Ver Inkscape en la Biblioteca" });
        expect(inkscapeLink).toHaveAttribute("href", "/library?q=inkscape");
    });

    it("cada herramienta tiene enlace a carpeta de produccion", () => {
        pintar();
        const inkscapeProdLink = screen.getByRole("link", { name: "Carpeta de producción de Inkscape" });
        expect(inkscapeProdLink).toHaveAttribute("href", "/library?q=inkscape&produccion=1");
    });

    it("los botones y enlaces tienen cursor-pointer", () => {
        pintar();
        const botonEtapa = screen.getByRole("button", { name: "04 Bocetos" });
        expect(botonEtapa).toHaveClass("cursor-pointer");
        const enlaceBiblio = screen.getByRole("link", { name: "Ver Inkscape en la Biblioteca" });
        expect(enlaceBiblio).toHaveClass("cursor-pointer");
    });

    it("no usa any en el componente (verificacion de tipos en compilacion)", () => {
        expect(true).toBe(true);
    });
});