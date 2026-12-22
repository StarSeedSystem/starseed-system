import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { argumentosNivelador, porcentaje, type EstadoNivelador } from "@/lib/mando/nivelador-claude-tipos";
import { PotenciaClaude } from "../potencia-claude";

const ESTADO: EstadoNivelador = {
    nivel: "equilibrado", desde: null, por: null, nota: null,
    niveles: [
        { id: "equilibrado", nombre: "Equilibrado", resumen: "Dura la semana.", semana: 85, sesion: 60 },
        { id: "maximo", nombre: "Máximo", resumen: "Claude va primero en todo.", semana: 100, sesion: 100 },
    ],
    puede: false, motivo: "límite de la semana", lectura: { sesion_pct: 24, semana_pct: 78 },
    especialistas: [{ id: "malla", nombre: "Malla", predeterminado: "opus", elegido: null }],
    modelos: {},
};

afterEach(() => vi.unstubAllGlobals());

describe("nivelador de Claude", () => {
    it("solo acepta niveles y modelos que existen", () => {
        expect(argumentosNivelador({ nivel: "maximo" })).toEqual({ args: ["poner", "maximo", "--por", "MetaGenesis"] });
        expect(argumentosNivelador({ especialista: "malla", modelo: "fable" })).toEqual({ args: ["modelo", "malla", "fable"] });
        for (const malo of [null, {}, { nivel: "turbo" }, { especialista: "--por", modelo: "opus" }, { especialista: "malla", modelo: "gpt" }]) {
            expect(argumentosNivelador(malo)).toHaveProperty("error");
        }
        expect(porcentaje(null)).toBe("sin dato");
    });

    it("enseña el nivel y el motivo reales, y al pulsar Máximo lo guarda", async () => {
        const pedir = vi.fn(async (_url: string, op?: RequestInit) =>
            Response.json(op?.method === "POST" ? { ...ESTADO, nivel: "maximo" } : ESTADO));
        vi.stubGlobal("fetch", pedir);
        render(<PotenciaClaude />);
        expect(await screen.findByText(/no puede trabajar ahora: límite de la semana/)).toBeTruthy();
        expect(screen.getByText(/semana\s+78 %/)).toBeTruthy();
        fireEvent.click(screen.getByRole("radio", { name: "Máximo" }));
        await waitFor(() => expect(screen.getByRole("radio", { name: "Máximo" }).getAttribute("aria-checked")).toBe("true"));
        const post = pedir.mock.calls.find((c) => c[1]?.method === "POST");
        expect(JSON.parse(String(post?.[1]?.body))).toEqual({ nivel: "maximo" });
    });

    it("si no se puede guardar, el nivel no cambia en pantalla", async () => {
        vi.stubGlobal("fetch", vi.fn(async (_u: string, op?: RequestInit) =>
            op?.method === "POST" ? Response.json({ error: "no" }, { status: 500 }) : Response.json(ESTADO)));
        render(<PotenciaClaude />);
        fireEvent.click(await screen.findByRole("radio", { name: "Máximo" }));
        await waitFor(() => expect((screen.getByRole("radio", { name: "Máximo" }) as HTMLButtonElement).disabled).toBe(false));
        expect(screen.getByRole("radio", { name: "Equilibrado" }).getAttribute("aria-checked")).toBe("true");
    });
});
