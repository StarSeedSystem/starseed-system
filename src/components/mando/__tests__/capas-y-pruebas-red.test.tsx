/**
 * LAB1220G · «Capas de red» (Red y nodos) lleva dos subpestañas: «Capas» (lo de siempre) y «Pruebas» (matriz de
 * pruebas de la malla). El tema ya tiene 5 secciones: «Pruebas» no es una sección nueva sino una subpestaña.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom/vitest";

vi.mock("@/components/mando/panel-capas-red", () => ({ PanelCapasRed: () => <p>panel de capas</p> }));
vi.mock("@/components/mando/panel-pruebas-malla", () => ({ PanelPruebasMalla: () => <p>panel de pruebas</p> }));

import { AppearanceProvider } from "@/context/appearance-context";
import { CapasYPruebasRed } from "../capas-y-pruebas-red";
import { resolverPestana } from "@/lib/mando/metagenesis-temas";

afterEach(cleanup);

describe("CapasYPruebasRed (LAB1220G)", () => {
    it("abre en «Capas» y deja pasar a «Pruebas»", async () => {
        render(
            <AppearanceProvider>
                <CapasYPruebasRed />
            </AppearanceProvider>,
        );
        expect(screen.getByText("panel de capas")).toBeInTheDocument();
        await userEvent.click(screen.getByRole("tab", { name: "Pruebas" }));
        expect(screen.getByText("panel de pruebas")).toBeInTheDocument();
    });

    it("puede abrir directamente en «Pruebas»", () => {
        render(
            <AppearanceProvider>
                <CapasYPruebasRed inicial="pruebas" />
            </AppearanceProvider>,
        );
        expect(screen.getByText("panel de pruebas")).toBeInTheDocument();
    });

    it("?pestana=pruebas y ?pestana=pruebas-malla llevan a la sección de capas de red", () => {
        expect(resolverPestana("pruebas")).toBe("capas-red");
        expect(resolverPestana("pruebas-malla")).toBe("capas-red");
    });
});
