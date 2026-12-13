import { afterEach, describe, it, expect } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom/vitest";
import { ETAPAS_PRODUCCION } from "@/lib/library/capas-personales";
import { existsSync } from "node:fs";
import path from "node:path";
import { BarraHerramientasDisenoAbierto } from "../barra-herramientas-diseno-abierto";

const ETAPAS = ["00 Ficha", "01 Guion", "02 Storyboard", "03 Plan de escenas", "04 Bocetos", "05 Referencias", "06 Assets", "07 Higgsfield", "08 Montaje", "09 Difusión"] as const;

function paginaExiste(ruta: string): boolean {
    const raiz = path.join(process.cwd(), "src", "app");
    return [path.join(raiz, "(app)", ruta, "page.tsx"), path.join(raiz, ruta, "page.tsx")].some((p) => existsSync(p));
}
function pintar() { return render(<BarraHerramientasDisenoAbierto />); }
async function seleccionar(etapa: string) { await userEvent.setup().click(screen.getByRole("button", { name: etapa })); }

describe("BarraHerramientasDisenoAbierto", () => {
    afterEach(() => cleanup());

    it("renderiza el selector con todos los pasos, en orden", () => {
        pintar();
        ETAPAS.forEach((etapa) => {
            expect(screen.getByRole("button", { name: etapa })).toBeInTheDocument();
        });
    });

    it("lista los pasos canónicos (ETAPAS_PRODUCCION) en su orden", () => {
        pintar();
        const ids = screen.getAllByTestId(/^etapa-/).map((b) => b.getAttribute("data-testid")!.replace("etapa-", ""));
        expect(ids).toEqual([...ETAPAS_PRODUCCION]);
        expect(ids.slice(0, 4)).toEqual(["00-ficha", "01-guion", "02-storyboard", "03-plan-escenas"]);
    });

    it("un paso sin herramientas de diseño abierto (01 Guion) se enseña y lo dice", async () => {
        pintar();
        await seleccionar("01 Guion");
        expect(screen.getByText(/se trabaja en la carpeta del caso/)).toBeInTheDocument();
    });

    it("la primera etapa (00 Ficha) está seleccionada por defecto", () => {
        pintar();
        const botonFicha = screen.getByRole("button", { name: "00 Ficha" });
        expect(botonFicha).toHaveAttribute("aria-pressed", "true");
    });

    it("cambia la etapa seleccionada al hacer clic", async () => {
        pintar();
        const user = userEvent.setup();
        const botonAssets = screen.getByRole("button", { name: "06 Assets" });
        expect(botonAssets).toHaveAttribute("aria-pressed", "false");
        await user.click(botonAssets);
        expect(botonAssets).toHaveAttribute("aria-pressed", "true");
        expect(screen.getByRole("button", { name: "00 Ficha" })).toHaveAttribute("aria-pressed", "false");
    });

    it("muestra herramientas para la etapa 04 Bocetos (vector: Inkscape)", async () => {
        pintar();
        await seleccionar("04 Bocetos");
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

    it("los enlaces a la Biblioteca tienen cursor-pointer", async () => {
        pintar();
        await seleccionar("04 Bocetos");
        expect(screen.getByTestId("link-biblioteca-inkscape")).toHaveClass("cursor-pointer");
    });

    it("botones de etapa tienen cursor-pointer", () => { pintar(); ETAPAS.forEach((e) => expect(screen.getByRole("button", { name: e })).toHaveClass("cursor-pointer")); });

    it("no enlaza a /produccion/<id> (esa ruta no existe): solo a la Biblioteca", async () => {
        pintar();
        await seleccionar("04 Bocetos");
        expect(screen.getByTestId("link-biblioteca-inkscape")).toBeInTheDocument();
        expect(screen.queryByTestId("link-produccion-inkscape")).not.toBeInTheDocument();
        expect(document.querySelector('a[href^="/produccion"]')).toBeNull();
    });

    it("todos los enlaces internos de todas las etapas llevan a una página que existe", async () => {
        pintar();
        const user = userEvent.setup();
        const rutas = new Set<string>();
        for (const etapa of ETAPAS) {
            await user.click(screen.getByRole("button", { name: etapa }));
            document.querySelectorAll("a[href^='/']").forEach((a) => rutas.add(a.getAttribute("href")!.split("?")[0]));
        }
        expect(rutas.size).toBeGreaterThan(0);
        for (const ruta of rutas) expect(paginaExiste(ruta), ruta).toBe(true);
    });

    it("etapa 05 Referencias deja vacío: ninguna herramienta de metagenesis es pizarra", async () => {
        pintar();
        await seleccionar("05 Referencias");
        expect(screen.getByText("Sin herramientas open source para esta etapa en la superficie MetaGenesis.")).toBeInTheDocument();
    });

    it("muestra herramientas para la etapa 07 Higgsfield (3d + video: Blender)", async () => {
        pintar();
        await seleccionar("07 Higgsfield");
        expect(screen.getByText("Blender")).toBeInTheDocument();
        expect(screen.getByTestId("link-biblioteca-blender")).toHaveAttribute("href", "/library?q=Blender");
    });

    it("muestra herramientas para la etapa 09 Difusión (video/audio/color-lut: FFmpeg, Audacity)", async () => {
        pintar();
        await seleccionar("09 Difusión");
        expect(screen.getByText("FFmpeg")).toBeInTheDocument();
        expect(screen.getByText("Audacity")).toBeInTheDocument();
        expect(screen.getByTestId("link-biblioteca-ffmpeg")).toHaveAttribute("href", "/library?q=FFmpeg");
    });

    it("no muestra herramientas que no pertenecen a la superficie metaGenesis", async () => {
        pintar();
        await seleccionar("09 Difusión");
        // Penpot/Tldraw/Excalidraw son de pizarras/genesis, no de metagenesis
        expect(screen.queryByText("Penpot")).not.toBeInTheDocument();
        expect(screen.queryByText("tldraw")).not.toBeInTheDocument();
        expect(screen.queryByText("Excalidraw")).not.toBeInTheDocument();
    });

    it("al cambiar de etapa oculta las herramientas de la etapa anterior", async () => {
        pintar();
        await seleccionar("04 Bocetos");
        expect(screen.getByText("Inkscape")).toBeInTheDocument();
        await seleccionar("09 Difusión");
        expect(screen.queryByText("Inkscape")).not.toBeInTheDocument();
    });
});