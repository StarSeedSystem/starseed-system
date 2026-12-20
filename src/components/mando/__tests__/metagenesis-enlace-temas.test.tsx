/**
 * MGX1220P5 · El enlace de la cabecera de /metagenesis dice «Temas» (antes «Secciones y ajustes») y,
 * al pulsarlo, lleva a la navegación con el foco en el tema activo.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { AppearanceProvider } from "@/context/appearance-context";
import { NavegacionPestanasMetaGenesis } from "../navegacion-pestanas-metagenesis";
import { DESCRIPCION_DE_TEMA, TEMAS_METAGENESIS, pestanasPorTema } from "@/lib/mando/metagenesis-temas";

// La consola entera no hace falta: basta su navegación, abierta en «Red y nodos».
vi.mock("@/components/mando/centro-mando", () => ({
    CentroMando: () => (
        <NavegacionPestanasMetaGenesis
            pestanas={pestanasPorTema()}
            grupos={TEMAS_METAGENESIS.map((t) => t.nombre as string)}
            pestanaActiva="espacios"
            alCambiarPestana={() => {}}
            etiquetaPliegue="Plegar todo"
            todoPlegado={false}
            alAlternarPliegue={() => {}}
            descripciones={DESCRIPCION_DE_TEMA}
        />
    ),
}));
vi.mock("@/components/mando/metagenesis-remoto", () => ({
    MetaGenesisRemoto: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/metagenesis/metagenesis-autonoma", () => ({
    MetaGenesisAutonoma: () => <div data-testid="autonoma-stub" />,
}));
vi.mock("@/components/metagenesis/aviso-ventana-nueva", () => ({ AvisoVentanaNueva: () => null }));

const { default: MetaGenesisPage } = await import("@/app/(app)/metagenesis/page");

afterEach(() => cleanup());

describe("P5 · «Temas» en la cabecera", () => {
    it("el enlace se llama «Temas» y pone el foco en el tema activo", () => {
        const bajar = vi.fn();
        Element.prototype.scrollIntoView = bajar;
        render(
            <AppearanceProvider>
                <MetaGenesisPage />
            </AppearanceProvider>,
        );
        expect(screen.queryByText("Secciones y ajustes")).toBeNull();
        const enlace = screen.getByRole("link", { name: "Temas" });
        fireEvent.click(enlace);
        const nav = screen.getByRole("navigation", { name: "Temas de MetaGenesis" });
        const activo = within(nav).getByRole("button", { name: /^Red y nodos/ });
        expect(activo).toHaveAttribute("aria-pressed", "true");
        expect(activo).toHaveFocus();
        expect(bajar).toHaveBeenCalled();
    });
});
