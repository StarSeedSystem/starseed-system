/**
 * MGX1220P4 · Cada tema de MetaGenesis lleva su icono (lucide, nunca emoji) y el acento Trinity de su
 * familia: zenith (dirección, conocimiento), horizonte (tareas, enjambre), lógica (versiones,
 * herramientas, red) y ancla (ajustes).
 */
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { AppearanceProvider } from "@/context/appearance-context";
import { NavegacionPestanasMetaGenesis } from "../navegacion-pestanas-metagenesis";
import { ACENTO_DE_TEMA, DESCRIPCION_DE_TEMA, TEMAS_METAGENESIS, pestanasPorTema } from "@/lib/mando/metagenesis-temas";

const TEMAS = TEMAS_METAGENESIS.map((t) => t.nombre as string);

function Nav({ activa = "procesos" }: { activa?: string }) {
    return (
        <AppearanceProvider>
            <NavegacionPestanasMetaGenesis
                pestanas={pestanasPorTema()}
                grupos={TEMAS}
                pestanaActiva={activa}
                alCambiarPestana={() => {}}
                etiquetaPliegue="Plegar todo"
                todoPlegado={false}
                alAlternarPliegue={() => {}}
                descripciones={DESCRIPCION_DE_TEMA}
            />
        </AppearanceProvider>
    );
}

afterEach(() => cleanup());

describe("P4 · Iconos y acento por tema", () => {
    it("cada tema enseña su icono (SVG oculto a lectores) y el acento de su familia", () => {
        render(<Nav />);
        const nav = screen.getByRole("navigation", { name: "Temas de MetaGenesis" });
        for (const t of TEMAS_METAGENESIS) {
            const boton = within(nav).getByRole("button", { name: new RegExp(`^${t.nombre}`) });
            const icono = boton.querySelector("svg");
            expect(icono, t.id).not.toBeNull();
            expect(icono).toHaveAttribute("aria-hidden", "true");
            expect(icono?.getAttribute("class") ?? "").toContain(`lucide-`);
            expect(boton).toHaveAttribute("data-acento", ACENTO_DE_TEMA[t.id]);
        }
        expect(within(nav).getByRole("button", { name: /^Tareas y olas/ }).querySelector("svg")?.getAttribute("class")).toContain("lucide-list-checks");
        expect(within(nav).getByRole("button", { name: /^Ajustes/ }).querySelector("svg")?.getAttribute("class")).toContain("lucide-settings");
    });

    it("el tema activo se pinta con su acento (horizonte esmeralda para Tareas, ancla carmesí para Ajustes)", () => {
        render(<Nav />);
        const nav = screen.getByRole("navigation", { name: "Temas de MetaGenesis" });
        const tareas = within(nav).getByRole("button", { name: /^Tareas y olas/ });
        expect(tareas).toHaveAttribute("aria-pressed", "true");
        expect(tareas.className).toContain("emerald");
        cleanup();
        render(<Nav activa="ajustes" />);
        const ajustes = within(screen.getByRole("navigation", { name: "Temas de MetaGenesis" })).getByRole("button", { name: /^Ajustes/ });
        expect(ajustes).toHaveAttribute("aria-pressed", "true");
        expect(ajustes.className).toContain("rose");
        fireEvent.focus(ajustes);
        expect(ajustes.className).toContain("focus-visible:ring-2");
    });
});
