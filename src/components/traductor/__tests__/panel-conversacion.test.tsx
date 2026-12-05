import "@testing-library/jest-dom/vitest";
import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PanelConversacion, estadoDeLado, formatearMs, turnoEnCurso, type PanelConversacionProps } from "../panel-conversacion";
import { TraductorApp } from "../traductor-app";
import type { EstadoConversacion, TurnoCompleto } from "@/lib/traductor/conversacion";
import type { MotorTraduccion } from "@/lib/traduccion/motor";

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

    it("describe el turno en curso solo del lado que lo tiene", () => {
        const inactivo: EstadoConversacion = { fase: "inactivo" };
        const escuchando: EstadoConversacion = { fase: "escuchando", quien: "A", inicioMs: 0, parcial: "ho" };
        const traduciendo: EstadoConversacion = { fase: "traduciendo", quien: "A", inicioMs: 0, textoOriginal: "hola", inicioTraduccionMs: 5 };
        const hablando: EstadoConversacion = { fase: "hablando", quien: "B", inicioMs: 0, texto: "hi", traduccion: "hola", inicioTraduccionMs: 5, inicioHablaMs: 9 };

        expect(turnoEnCurso(inactivo, "A")).toBeNull();
        expect(turnoEnCurso(escuchando, "A")).toBeNull();
        expect(turnoEnCurso(traduciendo, "A")).toEqual({ original: "hola", traduccion: null });
        expect(turnoEnCurso(traduciendo, "B")).toBeNull();
        expect(turnoEnCurso(hablando, "B")).toEqual({ original: "hi", traduccion: "hola" });
        expect(turnoEnCurso(hablando, "A")).toBeNull();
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

    it("muestra el turno en curso con su original, su traducción y su estado", () => {
        montar({
            estado: {
                fase: "hablando",
                quien: "A",
                inicioMs: 0,
                texto: "Mi turno nuevo",
                traduccion: "My new turn",
                inicioTraduccionMs: 10,
                inicioHablaMs: 20,
            },
        });
        const ladoA = within(screen.getByRole("region", { name: /Lado A/ }));
        expect(ladoA.getByText("Mi turno nuevo")).toBeInTheDocument();
        expect(ladoA.getByText("My new turn")).toBeInTheDocument();
        expect(ladoA.getByText("Hablando…")).toBeInTheDocument();
    });

    it("muestra el original mientras traduce y avisa de que aún no hay traducción", () => {
        montar({
            estado: { fase: "traduciendo", quien: "B", inicioMs: 0, textoOriginal: "Frase en curso", inicioTraduccionMs: 5 },
        });
        const ladoB = within(screen.getByRole("region", { name: /Lado B/ }));
        expect(ladoB.getByText("Frase en curso")).toBeInTheDocument();
        expect(ladoB.getByText("Traduciendo…")).toBeInTheDocument();
        expect(ladoB.getByText(/traducción en curso/i)).toBeInTheDocument();
    });

    it("se aplica en la pestaña Conversación de la app, con su aviso y sin micrófono si no hay reconocimiento", async () => {
        const motor: MotorTraduccion = { id: "paquete-local", alcance: "aparato", disponible: async () => true, traducir: async (textos) => textos };
        render(<TraductorApp motores={[motor]} />);
        await userEvent.click(screen.getByRole("tab", { name: "Conversación" }));
        expect(screen.getByTestId("panel-conversacion")).toBeInTheDocument();
        expect(screen.getByRole("note")).toHaveTextContent(/no es simultánea/i);
        const mics = screen.getAllByRole("button", { name: /micrófono no disponible/i });
        expect(mics).toHaveLength(2);
        mics.forEach((mic) => expect(mic).toBeDisabled());
        expect(screen.getAllByRole("button", { name: /escribir el turno/i })).toHaveLength(2);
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

        it("devuelve 'Escuchando…' cuando no hay texto parcial", () => {
            const estado = {
                fase: "escuchando",
                quien: "A" as const,
                inicioMs: 0,
                parcial: "",
            } as const;
            expect(estadoDeLado(estado, "A")).toBe("Escuchando…");
            expect(estadoDeLado(estado, "B")).toBe("En espera");
        });
    });
});