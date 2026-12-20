import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { ComponentProps } from "react";
import { MandosPanel } from "../mandos-panel";
import { PLANTILLAS } from "@/lib/control-remoto/mando-catalogo";
import type { Mando } from "@/lib/control-remoto/mando-modelo";

afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});

const tv = PLANTILLAS.find((p) => p.id === "tv-basico") as Mando;
const otro = PLANTILLAS.find((p) => p.id !== "tv-basico") as Mando;

function montar(extra: Partial<ComponentProps<typeof MandosPanel>> = {}) {
    const onElegir = vi.fn();
    const onPulsar = vi.fn();
    render(
        <MandosPanel mandos={[tv, otro]} activoId="tv-basico" onElegir={onElegir} onPulsar={onPulsar}
            viasDisponibles={["infrarrojo"]} {...extra} />,
    );
    return { onElegir, onPulsar };
}

describe("MandosPanel", () => {
    it("pinta la plantilla tv-basico con todos sus botones", () => {
        montar();
        expect(screen.getAllByRole("button")).toHaveLength(tv.botones.length);
        expect(screen.getByRole("button", { name: "Encender en TV Básico" })).toBeInTheDocument();
    });

    it("el clic llama a onPulsar con el mando y el botón correctos", () => {
        const { onPulsar } = montar();
        fireEvent.click(screen.getByRole("button", { name: "Silenciar en TV Básico" }));
        expect(onPulsar).toHaveBeenCalledWith("tv-basico", "tv-mute");
    });

    it("sin vía disponible desactiva los botones y avisa", () => {
        montar({ viasDisponibles: ["serie"] });
        expect(screen.getByRole("status")).toHaveTextContent("Este mando no tiene un medio disponible ahora.");
        for (const b of screen.getAllByRole("button")) expect(b).toBeDisabled();
    });

    it("el cambio de select llama a onElegir", () => {
        const { onElegir } = montar();
        fireEvent.change(screen.getByLabelText("Mando"), { target: { value: otro.id } });
        expect(onElegir).toHaveBeenCalledWith(otro.id);
    });

    it("sin mandos enseña el mensaje vacío", () => {
        render(<MandosPanel mandos={[]} activoId={null} onElegir={() => {}} onPulsar={() => {}} viasDisponibles={[]} />);
        expect(screen.getByText("Aún no hay mandos. Crea uno desde una plantilla.")).toBeInTheDocument();
    });

    it("un botón de eje es un deslizador y vibra al pulsar si se pide", () => {
        const vibrate = vi.fn();
        vi.stubGlobal("navigator", { vibrate });
        const eje: Mando = {
            id: "m-eje", nombre: "Robot X", aparato: "robot", vias: ["wifi-local"], version: 1,
            botones: [{ id: "vel", etiqueta: "Velocidad", accion: { tipo: "eje", eje: "velocidad", min: 0, max: 10 } }],
        };
        const onPulsar = vi.fn();
        render(<MandosPanel mandos={[eje]} activoId="m-eje" onElegir={() => {}} onPulsar={onPulsar}
            viasDisponibles={["wifi-local"]} vibrar />);
        const rango = screen.getByLabelText("Velocidad");
        expect(rango).toHaveAttribute("type", "range");
        expect(rango).toHaveAttribute("max", "10");
        fireEvent.change(rango, { target: { value: "7" } });
        expect(onPulsar).toHaveBeenCalledWith("m-eje", "vel");
        expect(vibrate).toHaveBeenCalledWith(10);
    });
});
