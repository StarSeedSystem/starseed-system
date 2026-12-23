import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { UltimaFotoPulso } from "../ultima-foto-pulso";
import { borrarFotos, guardarFoto } from "@/lib/mando/ultima-foto";

describe("UltimaFotoPulso", () => {
    afterEach(() => { cleanup(); borrarFotos(); });

    it("sin foto no pinta nada", () => {
        render(<UltimaFotoPulso />);
        expect(screen.queryByTestId("ultima-foto-pulso")).toBeNull();
    });

    it("con foto enseña las cuentas y de cuándo son", async () => {
        guardarFoto("estado", {
            generadoEn: new Date(Date.now() - 3 * 60_000).toISOString(),
            cuentas: { ola: "Ola 1222", integradas: 7, enCurso: 3, fallidas: 1, sinCambios: 0, pendientes: 12, esperandoAprobacion: 0 },
        });
        render(<UltimaFotoPulso />);
        expect(await screen.findByText(/hace 3 min · Ola 1222/)).toBeInTheDocument();
        expect(screen.getByText("12")).toBeInTheDocument();
    });
});
