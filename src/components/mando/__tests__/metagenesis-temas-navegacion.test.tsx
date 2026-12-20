/**
 * MGX1220A · Cada pestaña antigua de MetaGenesis se alcanza desde la navegación por temas
 * (tema → sección), con ratón y con teclado, y los `?pestana=` viejos abren lo mismo en la consola.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { useState } from "react";
import { AppearanceProvider } from "@/context/appearance-context";
import { NavegacionPestanasMetaGenesis } from "../navegacion-pestanas-metagenesis";
import {
    DESCRIPCION_DE_TEMA,
    SECCIONES_METAGENESIS,
    TEMAS_METAGENESIS,
    pestanasPorTema,
} from "@/lib/mando/metagenesis-temas";

const PESTANAS = pestanasPorTema();
const TEMAS = TEMAS_METAGENESIS.map((t) => t.nombre as string);

function NavegacionReal({ inicial = "procesos", alCambiar }: { inicial?: string; alCambiar?: (id: string) => void }) {
    const [activa, setActiva] = useState(inicial);
    return (
        <AppearanceProvider>
            <NavegacionPestanasMetaGenesis
                pestanas={PESTANAS}
                grupos={TEMAS}
                pestanaActiva={activa}
                alCambiarPestana={(id) => {
                    setActiva(id);
                    alCambiar?.(id);
                }}
                etiquetaPliegue="Plegar todo"
                todoPlegado={false}
                alAlternarPliegue={() => {}}
                descripciones={DESCRIPCION_DE_TEMA}
            />
        </AppearanceProvider>
    );
}

afterEach(() => {
    cleanup();
    window.localStorage.clear();
});

describe("Navegación por temas de MetaGenesis (MGX1220A)", () => {
    it("en primer plano hay 8 temas y como mucho 5 secciones, con la frase del tema", () => {
        render(<NavegacionReal />);
        const temas = within(screen.getByRole("navigation", { name: "Temas de MetaGenesis" })).getAllByRole("button");
        expect(temas.map((b) => b.getAttribute("data-tema"))).toEqual(TEMAS);
        expect(screen.getAllByRole("tab").length).toBeLessThanOrEqual(5);
        expect(screen.getByTestId("descripcion-tema")).toHaveTextContent("Tareas y olas");
    });

    it("cada pestaña antigua se alcanza: su tema y luego su sección", () => {
        const alCambiar = vi.fn();
        render(<NavegacionReal alCambiar={alCambiar} />);
        const nav = screen.getByRole("navigation", { name: "Temas de MetaGenesis" });
        for (const s of SECCIONES_METAGENESIS) {
            const tema = TEMAS_METAGENESIS.find((t) => t.id === s.tema)!;
            fireEvent.click(within(nav).getByRole("button", { name: new RegExp(`^${tema.nombre}`) }));
            const tab = screen.getByRole("tab", { name: s.etiqueta });
            // Radix cambia de pestaña al pulsar (mousedown) o con el teclado.
            fireEvent.mouseDown(tab);
            if (!alCambiar.mock.calls.some(([id]) => id === s.id)) fireEvent.keyDown(tab, { key: "Enter" });
            expect(screen.getByRole("tab", { name: s.etiqueta })).toHaveAttribute("aria-selected", "true");
        }
    });

    it("las flechas recorren los temas y abren su primera sección", () => {
        render(<NavegacionReal />);
        const nav = screen.getByRole("navigation", { name: "Temas de MetaGenesis" });
        const primero = within(nav).getAllByRole("button")[0];
        primero.focus();
        fireEvent.keyDown(primero, { key: "ArrowRight" });
        expect(document.activeElement?.getAttribute("data-tema")).toBe(TEMAS[1]);
        expect(screen.getByRole("tab", { name: "Director de orquestación" })).toHaveAttribute("aria-selected", "true");
        fireEvent.keyDown(document.activeElement!, { key: "End" });
        expect(document.activeElement?.getAttribute("data-tema")).toBe("Ajustes");
        fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
        expect(document.activeElement?.getAttribute("data-tema")).toBe(TEMAS[0]);
    });
});

describe("La consola abre por `?pestana=` viejo lo mismo que antes", () => {
    it.each([
        ["director", "Director de orquestación"],
        ["voces", "Voces"],
        ["lanzamientos", "Versiones por capas"],
        ["mapa-medios", "Espacios y nodos"],
        ["red", "Esta neurona"],
    ])("?pestana=%s → «%s»", async (valor, etiqueta) => {
        vi.resetModules();
        vi.doMock("@/components/mando/EspaciosNodos", () => ({ EspaciosNodos: () => <div /> }));
        vi.stubGlobal("fetch", vi.fn(async () => {
            throw new Error("sin red en las pruebas");
        }));
        window.history.replaceState(null, "", `/metagenesis?pestana=${valor}`);
        const { CentroMando } = await import("../centro-mando");
        const { AppearanceProvider: Proveedor } = await import("@/context/appearance-context");
        render(
            <Proveedor>
                <CentroMando />
            </Proveedor>,
        );
        expect(await screen.findByRole("tab", { name: etiqueta, selected: true })).toBeInTheDocument();
        vi.unstubAllGlobals();
        window.history.replaceState(null, "", "/");
    }, 30_000);
});
