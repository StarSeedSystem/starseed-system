import { describe, expect, it } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { avisarSinConsola, ConsolaConectadaProvider, useConsolaConectada } from "../consola-conectada";

function Sonda() {
    return <p>{useConsolaConectada() ? "conectada" : "sin-conexion"}</p>;
}

describe("aviso «no conectada a Genesis» — dos condiciones", () => {
    it("no sale cuando la consola está conectada vía MetaGenesisRemoto (aunque /api/mando/estado dé 404)", () => {
        expect(avisarSinConsola(true, true)).toBe(false);
    });
    it("sale solo cuando de verdad no hay consola (404 real y sin MetaGenesisRemoto)", () => {
        expect(avisarSinConsola(true, false)).toBe(true);
        expect(avisarSinConsola(false, false)).toBe(false);
    });
    it("el contexto que pone MetaGenesisRemoto llega a la consola y suprime el aviso", () => {
        render(<ConsolaConectadaProvider value><Sonda /></ConsolaConectadaProvider>);
        expect(screen.getByText("conectada")).toBeInTheDocument();
        cleanup();
        render(<Sonda />);
        expect(screen.getByText("sin-conexion")).toBeInTheDocument();
    });
});
