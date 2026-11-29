import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as matchers from "@testing-library/jest-dom/matchers";
import { AppearanceProvider } from "@/context/appearance-context";
import { Boxes, List, Server } from "lucide-react";
import { RejillaPilares, FranjaContextoPilar, PILARES, type Pilar, type VistaPilar } from "../pilares";

expect.extend(matchers);
afterEach(cleanup);

const VISTAS: VistaPilar[] = [
    { id: "lista", etiqueta: "Lista", icono: List },
    { id: "3d", etiqueta: "3D", icono: Boxes },
    { id: "fuentes", etiqueta: "Fuentes", icono: Server },
];

function montarRejilla(activo: Pilar = "neuronas") {
    const onElegir = vi.fn();
    const { container } = render(
        <AppearanceProvider>
            <RejillaPilares
                activo={activo}
                onElegir={onElegir}
                hayCerebro
                resumenNeuronas={{ total: 3, enLinea: 2, aparatos: 4 }}
            />
        </AppearanceProvider>,
    );
    return { onElegir, container, botones: screen.getAllByRole("button") };
}

describe("rejilla de los 7 pilares (CER1128B)", () => {
    it("pinta los 7 pilares y Neuronas es el primero", () => {
        const { botones } = montarRejilla();
        expect(botones).toHaveLength(7);
        expect(botones[0]).toHaveTextContent("Neuronas");
        expect(botones[0]).toHaveAttribute("data-pilar", "neuronas");
    });

    it("Neuronas arranca seleccionado y con aria-current", () => {
        const { botones } = montarRejilla();
        expect(botones[0]).toHaveAttribute("aria-current", "page");
        expect(botones[0]).toHaveAttribute("aria-pressed", "true");
        expect(botones.slice(1).every((b) => !b.hasAttribute("aria-current"))).toBe(true);
    });

    it("solo el pilar activo lleva aria-current al cambiar", () => {
        const { botones } = montarRejilla("memoria");
        const memoria = botones.find((b) => b.getAttribute("data-pilar") === "memoria");
        expect(memoria).toHaveAttribute("aria-current", "page");
        expect(botones[0]).not.toHaveAttribute("aria-current");
    });

    it("la flecha derecha mueve el foco al siguiente pilar y lo elige", () => {
        const { botones, onElegir } = montarRejilla();
        botones[0].focus();
        fireEvent.keyDown(botones[0], { key: "ArrowRight" });
        expect(document.activeElement).toBe(botones[1]);
        expect(onElegir).toHaveBeenCalledWith("memoria");
    });

    it("la flecha izquierda da la vuelta y Fin va al último pilar", () => {
        const { botones, onElegir } = montarRejilla();
        botones[0].focus();
        fireEvent.keyDown(botones[0], { key: "ArrowLeft" });
        expect(document.activeElement).toBe(botones[6]);
        expect(onElegir).toHaveBeenCalledWith("procesos");
        fireEvent.keyDown(botones[6], { key: "Home" });
        expect(document.activeElement).toBe(botones[0]);
    });

    it("ninguna descripción se corta: texto completo y sin truncate/line-clamp", () => {
        const { container } = montarRejilla();
        for (const p of PILARES) {
            expect(screen.getByText(p.descripcion)).toBeInTheDocument();
        }
        const recortados = Array.from(container.querySelectorAll<HTMLElement>("*")).filter((el) =>
            /truncate|line-clamp/.test(el.className),
        );
        expect(recortados).toEqual([]);
    });

    it("el pilar principal muestra el resumen real de neuronas", () => {
        const { container } = montarRejilla();
        expect(container.textContent).toContain("3 neuronas");
        expect(container.textContent).toContain("2 en línea");
        expect(container.textContent).toContain("4 aparatos");
    });
});

describe("franja de contexto única (CER1128B)", () => {
    it("pinta las vistas del pilar como tablist y el botón de ajustes", () => {
        const onVistaChange = vi.fn();
        const onAbrirAjustes = vi.fn();
        render(
            <AppearanceProvider>
                <FranjaContextoPilar
                    pilar={PILARES[0]}
                    vistas={VISTAS}
                    vistaActiva="lista"
                    onVistaChange={onVistaChange}
                    ayuda="Memorias escriben el programa."
                    onAbrirAjustes={onAbrirAjustes}
                />
            </AppearanceProvider>,
        );
        expect(screen.getByRole("tablist", { name: /Vistas de Neuronas/ })).toBeInTheDocument();
        expect(screen.getAllByRole("tab")).toHaveLength(3);
        expect(screen.getByRole("tab", { name: /Lista/ })).toHaveAttribute("aria-selected", "true");
        fireEvent.click(screen.getByRole("tab", { name: /3D/ }));
        expect(onVistaChange).toHaveBeenCalledWith("3d");
        fireEvent.click(screen.getByRole("button", { name: /Ajustes de Neuronas/ }));
        expect(onAbrirAjustes).toHaveBeenCalledTimes(1);
        expect(screen.getByText("¿Cómo se conectan los pilares?")).toBeInTheDocument();
    });

    it("la flecha derecha mueve el foco entre las vistas", () => {
        const onVistaChange = vi.fn();
        render(
            <AppearanceProvider>
                <FranjaContextoPilar
                    pilar={PILARES[0]}
                    vistas={VISTAS}
                    vistaActiva="lista"
                    onVistaChange={onVistaChange}
                    onAbrirAjustes={vi.fn()}
                />
            </AppearanceProvider>,
        );
        const tabs = screen.getAllByRole("tab");
        tabs[0].focus();
        fireEvent.keyDown(tabs[0], { key: "ArrowRight" });
        expect(document.activeElement).toBe(tabs[1]);
        expect(onVistaChange).toHaveBeenCalledWith("3d");
    });
});
