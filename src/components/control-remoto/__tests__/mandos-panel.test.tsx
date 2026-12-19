import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import MandosPanel from "../mandos-panel";
import { type Mando } from "@/lib/control-remoto/mando-modelo";

const mandosBasicos: Mando[] = [
    {
        id: "tv-basico",
        nombre: "TV Básico",
        aparato: "tv",
        vias: ["infrarrojo", "wifi-local"] as const,
        botones: [
            { id: "tv-power", etiqueta: "Encender", accion: { tipo: "ir", protocolo: "NEC", codigo: "1" } as const },
            { id: "tv-home", etiqueta: "Inicio", accion: { tipo: "ir", protocolo: "NEC", codigo: "D" } as const },
        ] as const,
        version: 1,
    } as const,
    {
        id: "luces",
        nombre: "Luces",
        aparato: "luces",
        vias: ["wifi-local", "malla"] as const,
        botones: [
            { id: "luces-on", etiqueta: "Encender", accion: { tipo: "comando", texto: "on" } as const },
        ] as const,
        version: 1,
    } as const,
];

const mandosConEje: Mando[] = [
    {
        id: "robot-basico",
        nombre: "Robot Básico",
        aparato: "robot",
        vias: ["bluetooth-hid", "wifi-local", "malla"] as const,
        botones: [
            { id: "robot-x", etiqueta: "Eje X", accion: { tipo: "eje", eje: "x", min: -100, max: 100 } as const },
            { id: "robot-y", etiqueta: "Eje Y", accion: { tipo: "eje", eje: "y", min: -100, max: 100 } as const },
        ] as const,
        version: 1,
    } as const,
];

describe("MandosPanel", () => {
    const onElegir = jest.fn();
    const onPulsar = jest.fn();

    beforeEach(() => {
        onElegir.mockClear();
        onPulsar.mockClear();
    });

    test("renderiza mensaje cuando no hay mandos", () => {
        render(
            <MandosPanel
                mandos={[]}
                activoId={null}
                onElegir={onElegir}
                onPulsar={onPulsar}
                viasDisponibles=["infrarrojo"]
            />
        );

        const mensaje = screen.getByText(/Aún no hay mandos/i);
        expect(mensaje).toBeInTheDocument();
    });

    test("renderiza selector de mando con opciones", () => {
        render(
            <MandosPanel
                mandos={mandosBasicos}
                activoId={null}
                onElegir={onElegir}
                onPulsar={onPulsar}
                viasDisponibles=["infrarrojo", "wifi-local"]
            />
        );

        const select = screen.getByRole("select", { name: /Mando/i });
        expect(select).toBeInTheDocument();

        const opciones = select.querySelectorAll("option");
        expect(opciones.length).toBe(3); // + placeholder

        fireEvent.change(select, { target: { value: "tv-basico" } });
        expect(onElegir).toHaveBeenCalledWith("tv-basico");
    });

    test("muestra botones del mando activo seleccionado", () => {
        render(
            <MandosPanel
                mandos={mandosBasicos}
                activoId="tv-basico"
                onElegir={onElegir}
                onPulsar={onPulsar}
                viasDisponibles=["infrarrojo", "wifi-local"]
            />
        );

        const button = screen.getByRole("button", { name: /Encender/i });
        expect(button).toBeInTheDocument();

        fireEvent.click(button);
        expect(onPulsar).toHaveBeenCalledWith("tv-basico", "tv-power");
    });

    test("usa input type=range para botones de tipo eje", () => {
        render(
            <MandosPanel
                mandos={mandosConEje}
                activoId="robot-basico"
                onElegir={onElegir}
                onPulsar={onPulsar}
                viasDisponibles=["bluetooth-hid", "wifi-local", "malla"]
            />
        );

        const rangeX = screen.getByRole("range", { name: "Eje X" });
        expect(rangeX).toBeInTheDocument();

        const rangeY = screen.getByRole("range", { name: "Eje Y" });
        expect(rangeY).toBeInTheDocument();
    });

    test("muestra aviso cuando el mando no tiene vía disponible", () => {
        render(
            <MandosPanel
                mandos={mandosBasicos}
                activoId="tv-basico"
                onElegir={onElegir}
                onPulsar={onPulsar}
                viasDisponibles=["bluetooth-hid"]
            />
        );

        const aviso = screen.getByRole("status", { name: /Este mando no tiene un medio disponible/ });
        expect(aviso).toBeInTheDocument();
    });

    test("deshabilita botones cuando el mando no tiene vía disponible", () => {
        const handlePulsar = jest.fn();
        render(
            <MandosPanel
                mandos={mandosBasicos}
                activoId="tv-basico"
                onElegir={onElegir}
                onPulsar={handlePulsar}
                viasDisponibles=["bluetooth-hid"]
            />
        );

        const button = screen.getByRole("button", { name: /Encender/i });
        expect(button).toHaveAttribute("disabled");
    });

    test("llama onPulsar correcto en clic de botón", () => {
        render(
            <MandosPanel
                mandos={mandosBasicos}
                activoId="tv-basico"
                onElegir={onElegir}
                onPulsar={onPulsar}
                viasDisponibles=["infrarrojo", "wifi-local"]
            />
        );

        const button = screen.getByRole("button", { name: /Inicio/i });
        fireEvent.click(button);
        expect(onPulsar).toHaveBeenCalledWith("tv-basico", "tv-home");
    });

    test("aplica clases min-h-11 min-w-11 para objetivos táctiles", () => {
        render(
            <MandosPanel
                mandos={mandosBasicos}
                activoId="tv-basico"
                onElegir={onElegir}
                onPulsar={onPulsar}
                viasDisponibles=["infrarrojo", "wifi-local"]
            />
        );

        const button = screen.getByRole("button", { name: /Encender/i });
        expect(button).toHaveClass("min-h-11");
        expect(button).toHaveClass("min-w-11");
    });

    test("usa aria-label correcto en botones", () => {
        render(
            <MandosPanel
                mandos={mandosBasicos}
                activoId="tv-basico"
                onElegir={onElegir}
                onPulsar={onPulsar}
                viasDisponibles=["infrarrojo", "wifi-local"]
            />
        );

        const button = screen.getByRole("button", { name: /Encender/i });
        expect(button).toHaveAttribute(
            "aria-label",
            "Encender en TV Básico"
        );
    });

    test("usa data-boton-id en botones", () => {
        render(
            <MandosPanel
                mandos={mandosBasicos}
                activoId="tv-basico"
                onElegir={onElegir}
                onPulsar={onPulsar}
                viasDisponibles=["infrarrojo", "wifi-local"]
            />
        );

        const button = screen.getByRole("button", { name: /Encender/i });
        expect(button).toHaveAttribute("data-boton-id", "tv-power");
    });

    test("usa input type=range con aria-label para ejes", () => {
        render(
            <MandosPanel
                mandos={mandosConEje}
                activoId="robot-basico"
                onElegir={onElegir}
                onPulsar={onPulsar}
                viasDisponibles=["bluetooth-hid", "wifi-local", "malla"]
            />
        );

        const range = screen.getByRole("range", { name: "Eje X" });
        expect(range).toHaveAttribute("aria-label", "Eje X");
    });
});