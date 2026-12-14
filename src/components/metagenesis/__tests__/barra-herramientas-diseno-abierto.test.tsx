import { afterEach, beforeEach, describe, it, expect, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom/vitest";
import { AppearanceProvider } from "@/context/appearance-context";
import { ETAPAS_PRODUCCION } from "@/lib/library/capas-personales";
import { BarraHerramientasDisenoAbierto } from "../barra-herramientas-diseno-abierto";

function renderWithProviders(ui: React.ReactElement) {
  return render(<AppearanceProvider>{ui}</AppearanceProvider>);
}

const ETAPAS = ["00 Ficha", "01 Guion", "02 Storyboard", "03 Plan de escenas", "04 Bocetos", "05 Referencias", "06 Assets", "07 Higgsfield", "08 Montaje", "09 Difusión"] as const;

// En jsdom los módulos de Node llegan «externalizados» (vacíos): se cargan los reales con importActual.
const { existsSync } = await vi.importActual<typeof import("node:fs")>("node:fs");
const { join } = await vi.importActual<typeof import("node:path")>("node:path");

function paginaExiste(ruta: string): boolean {
    const raiz = join(process.cwd(), "src", "app");
    return [join(raiz, "(app)", ruta, "page.tsx"), join(raiz, ruta, "page.tsx")].some((p) => existsSync(p));
}
function pintar() { return renderWithProviders(<BarraHerramientasDisenoAbierto />); }
async function seleccionar(etapa: string) { await userEvent.setup().click(screen.getByRole("button", { name: etapa })); }

const mockFetch = vi.fn();
global.fetch = mockFetch;

// La capa real: la raíz tiene categorías numeradas («1 · Películas y ensayos») y dentro los proyectos «#NN · …».
const CAT = "1 · Películas y ensayos";
const PROYECTO = `${CAT}/#01 · Mi Película`;
const VACIO = { items: [], capa: "produccion-starseed", actualizado: "2026-12-12T10:00:00.000Z" };
const CAPA: Record<string, { items: Array<Record<string, unknown>> }> = {
    "": { items: [{ nombre: CAT, tipo: "folder", ruta: CAT, modificado: "2026-12-13T10:00:00.000Z" }] },
    [CAT]: { items: [{ nombre: "#01 · Mi Película", tipo: "folder", ruta: PROYECTO, modificado: "2026-12-10T10:00:00.000Z" }] },
    [PROYECTO]: { items: [{ nombre: "07-higgsfield", tipo: "folder", ruta: `${PROYECTO}/07-higgsfield`, modificado: "2026-12-11T10:00:00.000Z" }] },
    [`${PROYECTO}/07-higgsfield`]: {
        items: [{ nombre: "escena-01.mp4", tipo: "file", ruta: `${PROYECTO}/07-higgsfield/escena-01.mp4`, extension: "mp4", tamaño: 1024000, modificado: "2026-12-13T10:00:00.000Z" }],
    },
};

function setupMocks() {
    mockFetch.mockReset();
    mockFetch.mockImplementation((url: string) => {
        const ruta = decodeURIComponent(new URL(url, "http://x").searchParams.get("ruta") ?? "");
        return Promise.resolve({ ok: true, status: 200, json: async () => ({ ...VACIO, ruta, ...(CAPA[ruta] ?? {}) }) });
    });
}

describe("BarraHerramientasDisenoAbierto", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.setSystemTime(new Date("2026-12-14T10:00:00.000Z"));
        localStorage.clear();
        setupMocks();
    });

    afterEach(() => {
        cleanup();
        vi.useRealTimers();
        localStorage.clear();
    });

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

    // --- NUEVOS TESTS para ArchivosPasoProyecto ---

    it("muestra el título 'Archivos del paso' antes que 'Herramientas del paso'", () => {
        pintar();
        const tituloArchivos = screen.getByText("Archivos del paso");
        const tituloHerramientas = screen.getByText("Herramientas del paso");
        // El título de archivos debe aparecer antes en el DOM que el de herramientas
        expect(tituloArchivos).toBeInTheDocument();
        expect(tituloHerramientas).toBeInTheDocument();
        const container = screen.getByLabelText("Barra de herramientas de diseño abierto");
        expect(container).toBeInTheDocument();
        // Verificar orden: primero archivos, luego herramientas
        const textosContainer = container.textContent || "";
        const idxArchivos = textosContainer.indexOf("Archivos del paso");
        const idxHerramientas = textosContainer.indexOf("Herramientas del paso");
        expect(idxArchivos).toBeLessThan(idxHerramientas);
    });

    it("tiene el título 'Archivos del paso' visible sobre ArchivosPasoProyecto", async () => {
        pintar();
        expect(screen.getByText("Archivos del paso")).toBeInTheDocument();
        // Verificar que está cerca del selector de proyecto (que es parte de ArchivosPasoProyecto)
        await waitFor(() => {
            expect(screen.getByLabelText("Seleccionar proyecto")).toBeInTheDocument();
        });
    });

    it("tiene el título 'Herramientas del paso' visible sobre las tarjetas de herramientas", async () => {
        pintar();
        await seleccionar("04 Bocetos");
        expect(screen.getByText("Herramientas del paso")).toBeInTheDocument();
        expect(screen.getByText("Inkscape")).toBeInTheDocument();
    });

    it("al cambiar de pestaña cambia el paso activo en ArchivosPasoProyecto", async () => {
        pintar();
        // Por defecto está en 00-ficha
        await waitFor(() => {
            expect(screen.getByLabelText("Seleccionar proyecto")).toBeInTheDocument();
        });
        // Cambiar a 07 Higgsfield
        await seleccionar("07 Higgsfield");
        // El componente ArchivosPasoProyecto debe recibir la nueva etapa
        await waitFor(() => {
            expect(screen.getByText("escena-01.mp4")).toBeInTheDocument();
        });
        // Cambiar a 04 Bocetos (no tiene archivos en mock)
        await seleccionar("04 Bocetos");
        await waitFor(() => {
            expect(screen.getByText("Este paso aún no tiene archivos")).toBeInTheDocument();
        });
    });

    it("ArchivosPasoProyecto recibe la etapa correcta al renderizar (00-ficha por defecto)", async () => {
        pintar();
        // El componente debe renderizar el selector de proyecto para la etapa 00-ficha
        await waitFor(() => {
            expect(screen.getByLabelText("Seleccionar proyecto")).toBeInTheDocument();
        });
    });
});