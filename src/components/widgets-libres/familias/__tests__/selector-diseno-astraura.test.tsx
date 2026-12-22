import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { SelectorDisenoAstraura } from "../selector-diseno-astraura";
import { DISENOS } from "@/lib/widgets/astraura/disenos";
import { ATAJOS_DEFECTO, FORMAS_ASTRAURA, PALETAS_ASTRAURA } from "@/lib/widgets/astraura/apariencia";
import type { AparienciaAstraura } from "../use-diseno-astraura";

const cambiar = vi.fn();
const apariencia = {
    forma: "auto", paleta: "astraura", atajos: [...ATAJOS_DEFECTO],
    elegirForma: vi.fn(), elegirPaleta: vi.fn(), cambiarAtajos: vi.fn(),
} satisfies AparienciaAstraura;

beforeEach(() => vi.clearAllMocks());
afterEach(cleanup);

function abrir(extra: Partial<React.ComponentProps<typeof SelectorDisenoAstraura>> = {}) {
    const r = render(<div data-testid="widget"><SelectorDisenoAstraura valor="auto" degradado={false} onCambiar={cambiar} {...extra} /></div>);
    const boton = screen.getByRole("button", { name: /Diseño y opciones/ });
    fireEvent.click(boton);
    return { ...r, boton, panel: screen.getByRole("dialog") };
}
const grupo = (nombre: string) => within(screen.getByRole("radiogroup", { name: nombre }));

describe("SelectorDisenoAstraura", () => {
    it("el panel se abre fuera del widget, así que nunca se sale de él ni se recorta", () => {
        const { panel } = abrir();
        expect(screen.getByTestId("widget")).not.toContainElement(panel);
    });

    it("ofrece Automático y los cuatro diseños, cada uno con su explicación", () => {
        abrir({ actual: "acciones" });
        expect(grupo("Diseño").getAllByRole("radio")).toHaveLength(5);
        for (const d of Object.values(DISENOS)) {
            expect(screen.getByText(d.nombre)).toBeInTheDocument();
            expect(screen.getByText(d.sirvePara)).toBeInTheDocument();
        }
        expect(screen.getByText(/Ahora: Acciones/)).toBeInTheDocument();
    });

    it("marca solo el elegido", () => {
        abrir({ valor: "conversacion" });
        for (const r of grupo("Diseño").getAllByRole("radio")) {
            expect(r).toHaveAttribute("aria-checked", String(r.getAttribute("aria-label") === "Conversación"));
        }
    });

    it("tocar un diseño lo aplica al momento y deja el panel abierto", () => {
        abrir();
        fireEvent.click(screen.getByRole("radio", { name: "Voz" }));
        expect(cambiar).toHaveBeenCalledWith("voz");
        expect(screen.getByRole("dialog")).toBeInTheDocument();
    });

    it("las flechas recorren los diseños y dan la vuelta", () => {
        abrir({ valor: "voz" });
        const voz = screen.getByRole("radio", { name: "Voz" });
        fireEvent.keyDown(voz, { key: "ArrowDown" });
        expect(cambiar).toHaveBeenLastCalledWith("auto");
        expect(screen.getByRole("radio", { name: "Automático" })).toHaveFocus();
        fireEvent.keyDown(voz, { key: "ArrowUp" });
        expect(cambiar).toHaveBeenLastCalledWith("acciones");
    });

    it("Escape y Cerrar cierran sin cambiar nada y el foco vuelve al botón", async () => {
        const { boton, panel } = abrir({ valor: "acciones" });
        fireEvent.keyDown(panel, { key: "Escape" });
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
        await waitFor(() => expect(boton).toHaveFocus());
        fireEvent.click(boton);
        fireEvent.click(screen.getByRole("button", { name: "Cerrar" }));
        expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
        expect(cambiar).not.toHaveBeenCalled();
    });

    it("avisa cuando el tamaño no deja ver el diseño elegido", () => {
        abrir({ valor: "voz", degradado: true });
        expect(screen.getByRole("status")).toHaveTextContent("Este tamaño es pequeño");
    });

    it("cambia la forma y los colores de la Protomolécula", () => {
        abrir({ apariencia });
        expect(grupo("Forma de la Protomolécula").getAllByRole("radio")).toHaveLength(FORMAS_ASTRAURA.length);
        expect(grupo("Colores").getAllByRole("radio")).toHaveLength(PALETAS_ASTRAURA.length);
        fireEvent.click(screen.getByRole("radio", { name: "Dodecaedro" }));
        expect(apariencia.elegirForma).toHaveBeenCalledWith("dodecaedro");
        fireEvent.click(screen.getByRole("radio", { name: "Alquimia" }));
        expect(apariencia.elegirPaleta).toHaveBeenCalledWith("alquimia");
    });

    it("guarda un atajo al salir del campo, y también si se cierra el panel a medias", () => {
        const { panel } = abrir({ apariencia });
        const campo = screen.getByRole("textbox", { name: "Atajo 1" });
        fireEvent.blur(campo);
        expect(apariencia.cambiarAtajos).not.toHaveBeenCalled();
        fireEvent.change(campo, { target: { value: "Léeme las noticias" } });
        fireEvent.keyDown(panel, { key: "Escape" });
        expect(apariencia.cambiarAtajos).toHaveBeenCalledTimes(1);
        expect(apariencia.cambiarAtajos.mock.calls[0]![0][0]).toBe("Léeme las noticias");
    });

    it("vuelve a los atajos de fábrica", () => {
        abrir({ apariencia: { ...apariencia, atajos: ["Uno"] } });
        fireEvent.click(screen.getByRole("button", { name: "Volver a los de fábrica" }));
        expect(apariencia.cambiarAtajos).toHaveBeenCalledWith([...ATAJOS_DEFECTO]);
        expect(screen.getByRole("textbox", { name: "Atajo 1" })).toHaveValue(ATAJOS_DEFECTO[0]);
    });
});
