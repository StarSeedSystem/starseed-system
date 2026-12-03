import "@testing-library/jest-dom/vitest";
import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PanelConversacion, estadoDeLado, formatearMs, type PanelConversacionProps } from "../panel-conversacion";
import type { TurnoCompleto } from "@/lib/traductor/conversacion";

const turnos: TurnoCompleto[] = [
    { quien: "A", texto: "Hola, ¿qué tal?", traduccion: "Hi, how are you?", msReconocer: 820, msTraducir: 140, msHablar: 950 },
    { quien: "B", texto: "Muy bien, gracias", traduccion: "Very well, thanks", msReconocer: 610, msTraducir: 120, msHablar: 0 },
];

function base(extra: Partial<PanelConversacionProps> = {}): PanelConversacionProps {
    return {
        estado: { fase: "inactivo" },
        turnos,
        idiomaA: "Español",
        idiomaB: "Inglés",
        reconocimientoA: true,
        reconocimientoB: true,
        vozA: true,
        vozB: true,
        audioSaleDelAparato: false,
        onPulsarHablar: vi.fn(),
        onEscribir: vi.fn(),
        ...extra,
    };
}

function montar(extra: Partial<PanelConversacionProps> = {}): PanelConversacionProps {
    const props = base(extra);
    render(<PanelConversacion {...props} />);
    return props;
}

describe("formatearMs y estadoDeLado", () => {
    it("muestra los milisegundos reales y marca la ausencia de dato", () => {
        expect(formatearMs(820)).toBe("820 ms");
        expect(formatearMs(0)).toBe("0 ms");
        expect(formatearMs(-1)).toBe("—");
        expect(formatearMs(Number.NaN)).toBe("—");
    });

    it("describe la fase por lado", () => {
        expect(estadoDeLado({ fase: "inactivo" }, "A")).toBe("Listo");
        const estado = { fase: "escuchando", quien: "A", inicioMs: 0, parcial: "hola" } as const;
        expect(estadoDeLado(estado, "A")).toBe("Escuchando: hola");
        expect(estadoDeLado(estado, "B")).toBe("En espera");
    });
});

describe("PanelConversacion", () => {
    it("muestra el turno de cada lado con su texto original, su traducción y sus latencias", () => {
        montar();
        expect(screen.getByText("Hola, ¿qué tal?")).toBeInTheDocument();
        expect(screen.getByText("Hi, how are you?")).toBeInTheDocument();
        expect(screen.getByText("Muy bien, gracias")).toBeInTheDocument();
        expect(screen.getByText("Very well, thanks")).toBeInTheDocument();
        expect(screen.getByText(/Reconocido 820 ms · Traducido 140 ms · Hablado 950 ms/)).toBeInTheDocument();
        expect(screen.getByText(/Reconocido 610 ms · Traducido 120 ms · Hablado 0 ms/)).toBeInTheDocument();
    });

    it("desactiva el micrófono sin reconocimiento y ofrece escribir en ese lado", async () => {
        const props = montar({ reconocimientoA: false });
        const ladoA = within(screen.getByRole("region", { name: /Lado A/ }));
        const micA = ladoA.getByRole("button", { name: /micrófono no disponible en español/i });
        expect(micA).toBeDisabled();
        expect(ladoA.getByText(/sin reconocimiento de voz para este idioma/i)).toBeInTheDocument();
        await userEvent.click(ladoA.getByRole("button", { name: /escribir el turno/i }));
        expect(props.onEscribir).toHaveBeenCalledWith("A");
        expect(screen.getByRole("button", { name: /hablar en inglés/i })).toBeEnabled();
    });

    it("ofrece escribir cuando falta la voz de salida", () => {
        montar({ vozB: false });
        const ladoB = within(screen.getByRole("region", { name: /Lado B/ }));
        expect(ladoB.getByText(/sin voz de salida para este idioma/i)).toBeInTheDocument();
        expect(ladoB.getByRole("button", { name: /escribir el turno/i })).toBeInTheDocument();
    });

    it("avisa de que la traducción no es simultánea y de dónde sale el audio", () => {
        montar();
        const aviso = screen.getByRole("note");
        expect(aviso).toHaveTextContent(/no es simultánea/i);
        expect(aviso).toHaveTextContent(/se sintetiza en este aparato/i);
    });

    it("declara cuando el audio sale del aparato", () => {
        montar({ audioSaleDelAparato: true });
        expect(screen.getByRole("note")).toHaveTextContent(/se sintetiza fuera de este aparato/i);
    });

    it("pide el turno del lado que pulsa su micrófono disponible", async () => {
        const props = montar();
        await userEvent.click(screen.getByRole("button", { name: /hablar en inglés/i }));
        expect(props.onPulsarHablar).toHaveBeenCalledWith("B");
    });

    it("gira el lado B cuando girarB es true", () => {
        montar({ girarB: true });
        const ladoB = screen.getByRole("region", { name: /Lado B/ });
        expect(ladoB).toHaveClass("rotate-180");
    });

    it("muestra 'Aún no hay turnos en el lado A/B' cuando no hay turnos para ese lado", () => {
        montar({ turnos: [] });
        expect(screen.getByText("Aún no hay turnos en el lado A.")).toBeInTheDocument();
        expect(screen.getByText("Aún no hay turnos en el lado B.")).toBeInTheDocument();
    });

    it("muestra el idioma de cada mitad", () => {
        montar();
        expect(within(screen.getByRole("region", { name: /Lado A/ })).getByText("Español")).toBeInTheDocument();
        expect(within(screen.getByRole("region", { name: /Lado B/ })).getByText("Inglés")).toBeInTheDocument();
    });

    it("refleja «escuchando» en el lado que habla y «En espera» en el otro", () => {
        montar({ estado: { fase: "escuchando", quien: "A", inicioMs: 0, parcial: "" } });
        const ladoA = within(screen.getByRole("region", { name: /Lado A/ }));
        const ladoB = within(screen.getByRole("region", { name: /Lado B/ }));
        expect(ladoA.getByRole("status")).toHaveTextContent("Escuchando…");
        expect(ladoB.getByRole("status")).toHaveTextContent("En espera");
    });

    it("refleja «traduciendo…» en el lado activo", () => {
        montar({ estado: { fase: "traduciendo", quien: "B", inicioMs: 0, textoOriginal: "hola", inicioTraduccionMs: 5 } });
        expect(within(screen.getByRole("region", { name: /Lado B/ })).getByRole("status")).toHaveTextContent("Traduciendo…");
    });

    it("refleja «hablando…» en el lado activo", () => {
        montar({
            estado: {
                fase: "hablando",
                quien: "A",
                inicioMs: 0,
                texto: "hola",
                traduccion: "hello",
                inicioTraduccionMs: 5,
                inicioHablaMs: 10,
            },
        });
        expect(within(screen.getByRole("region", { name: /Lado A/ })).getByRole("status")).toHaveTextContent("Hablando…");
    });

    describe("estadoDeLado cubre todas las fases", () => {
        it("devuelve 'Traduciendo…' en fase traduciendo", () => {
            const estado = {
                fase: "traduciendo",
                quien: "A" as const,
                inicioMs: 0,
                textoOriginal: "hola",
                inicioTraduccionMs: 100,
            } as const;
            expect(estadoDeLado(estado, "A")).toBe("Traduciendo…");
            expect(estadoDeLado(estado, "B")).toBe("En espera");
        });

        it("devuelve 'Hablando…' en fase hablando", () => {
            const estado = {
                fase: "hablando",
                quien: "B" as const,
                inicioMs: 0,
                texto: "hola",
                traduccion: "hello",
                inicioTraduccionMs: 100,
                inicioHablaMs: 200,
            } as const;
            expect(estadoDeLado(estado, "B")).toBe("Hablando…");
            expect(estadoDeLado(estado, "A")).toBe("En espera");
        });

        it("devuelve 'Esperando turno (N)' en fase esperandoTurno", () => {
            const estado = {
                fase: "esperandoTurno" as const,
                quien: "A" as const,
                cola: [
                    { quien: "B" as const, texto: "x", traduccion: "x" },
                    { quien: "B" as const, texto: "y", traduccion: "y" },
                ],
            };
            expect(estadoDeLado(estado, "A")).toBe("Esperando turno (2)");
        });
    });
});