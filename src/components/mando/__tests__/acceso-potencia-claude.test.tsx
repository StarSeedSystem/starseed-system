import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { EVENTO_IR_A_PESTANA } from "@/lib/mando/ir-a-pestana";
import { borrarFotos, guardarFoto } from "@/lib/mando/ultima-foto";
import { AccesoPotenciaClaude } from "../acceso-potencia-claude";

const ESTADO = { nivel: "maximo", niveles: [{ id: "maximo", nombre: "Máximo", resumen: "", semana: 100, sesion: 100 }] };

afterEach(() => {
    borrarFotos();
    vi.unstubAllGlobals();
});

describe("acceso a la potencia de Claude", () => {
    it("enseña el último nivel conocido aunque el servidor no conteste", async () => {
        vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
        guardarFoto("potencia-claude", ESTADO);
        render(<AccesoPotenciaClaude />);
        expect(await screen.findByText(/Potencia de Claude: Máximo/)).toBeTruthy();
    });

    it("abre la sección sin recargar si la consola está montada; si no, sigue el enlace", async () => {
        vi.stubGlobal("fetch", vi.fn(async () => Response.json(ESTADO)));
        render(<AccesoPotenciaClaude />);
        const enlace = await screen.findByRole("link", { name: /Potencia de Claude: Máximo/ });
        expect(enlace.getAttribute("href")).toContain("pestana=potencia-claude");
        const pedidas: string[] = [];
        const consola = (e: Event) => {
            pedidas.push((e as CustomEvent<string>).detail);
            e.preventDefault();
        };
        window.addEventListener(EVENTO_IR_A_PESTANA, consola);
        expect(fireEvent.click(enlace)).toBe(false);
        window.removeEventListener(EVENTO_IR_A_PESTANA, consola);
        expect(pedidas).toEqual(["potencia-claude"]);
        expect(fireEvent.click(enlace)).toBe(true);
    });
});
