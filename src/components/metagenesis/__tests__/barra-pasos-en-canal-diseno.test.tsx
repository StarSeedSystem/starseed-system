import { afterEach, describe, it, expect } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import "@testing-library/jest-dom/vitest";
import { ETAPAS_PRODUCCION } from "@/lib/library/capas-personales";
import { BarraHerramientasDisenoAbierto } from "../barra-herramientas-diseno-abierto";

const ROTULOS_ESPERADOS = [
    "00 Ficha",
    "01 Guion",
    "02 Storyboard",
    "03 Plan de escenas",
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

describe("BarraHerramientasDisenoAbierto en el canal Audiovisual y diseño", () => {
    afterEach(() => cleanup());

    it("renderiza el selector con los 9 pasos de ETAPAS_PRODUCCION en orden", () => {
        pintar();
        ROTULOS_ESPERADOS.forEach((rotulo) => {
            expect(screen.getByRole("button", { name: rotulo })).toBeInTheDocument();
        });
    });

    it("los data-testid de los botones coinciden con ETAPAS_PRODUCCION completas", () => {
        pintar();
        const ids = screen
            .getAllByTestId(/^etapa-/)
            .map((b) => b.getAttribute("data-testid")!.replace("etapa-", ""));
        expect(ids).toEqual([...ETAPAS_PRODUCCION]);
    });

    it("el primer paso en el DOM es 00 Ficha", () => {
        pintar();
        const botones = screen.getAllByRole("button", { name: /^\d\d / });
        expect(botones[0]).toHaveTextContent("00 Ficha");
    });

    it("el último paso en el DOM es 09 Difusión", () => {
        pintar();
        const botones = screen.getAllByRole("button", { name: /^\d\d / });
        expect(botones[botones.length - 1]).toHaveTextContent("09 Difusión");
    });

    it("todos los botones de etapa tienen cursor-pointer", () => {
        pintar();
        ROTULOS_ESPERADOS.forEach((rotulo) => {
            expect(screen.getByRole("button", { name: rotulo })).toHaveClass("cursor-pointer");
        });
    });

    it("muestra herramientas para la etapa 04 Bocetos (seleccionada al hacer clic)", async () => {
        pintar();
        const user = userEvent.setup();
        await user.click(screen.getByRole("button", { name: "04 Bocetos" }));
        expect(screen.getByRole("button", { name: "04 Bocetos" })).toHaveAttribute("aria-pressed", "true");
        expect(screen.getByText("Inkscape")).toBeInTheDocument();
    });

    it("al cambiar de etapa se actualizan las herramientas mostradas", async () => {
        pintar();
        const user = userEvent.setup();
        await user.click(screen.getByRole("button", { name: "04 Bocetos" }));
        expect(screen.getByText("Inkscape")).toBeInTheDocument();
        await user.click(screen.getByRole("button", { name: "08 Montaje" }));
        expect(screen.getByRole("button", { name: "08 Montaje" })).toHaveAttribute("aria-pressed", "true");
        expect(screen.getByText("Kdenlive")).toBeInTheDocument();
        expect(screen.queryByText("Inkscape")).not.toBeInTheDocument();
    });

    it("los pasos 00-03 se pueden seleccionar y muestran mensaje: se trabaja en la carpeta del caso", async () => {
        pintar();
        const user = userEvent.setup();
        await user.click(screen.getByRole("button", { name: "00 Ficha" }));
        expect(screen.getByRole("button", { name: "00 Ficha" })).toHaveAttribute("aria-pressed", "true");
        expect(screen.getByText(/se trabaja en la carpeta del caso/)).toBeInTheDocument();
        await user.click(screen.getByRole("button", { name: "01 Guion" }));
        expect(screen.getByRole("button", { name: "01 Guion" })).toHaveAttribute("aria-pressed", "true");
        expect(screen.getByText(/se trabaja en la carpeta del caso/)).toBeInTheDocument();
        await user.click(screen.getByRole("button", { name: "02 Storyboard" }));
        expect(screen.getByRole("button", { name: "02 Storyboard" })).toHaveAttribute("aria-pressed", "true");
        expect(screen.getByText(/se trabaja en la carpeta del caso/)).toBeInTheDocument();
        await user.click(screen.getByRole("button", { name: "03 Plan de escenas" }));
        expect(screen.getByRole("button", { name: "03 Plan de escenas" })).toHaveAttribute("aria-pressed", "true");
        expect(screen.getByText(/se trabaja en la carpeta del caso/)).toBeInTheDocument();
    });
});
