import { describe, expect, it } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { avisarSinConsola, ConsolaConectadaProvider, useConsolaConectada } from "../consola-conectada";
import { urlConsolaMetaGenesis } from "@/components/genesis/selector-nivel";

function Sonda() {
    return <p>{useConsolaConectada() ? "conectada" : "sin-conexion"}</p>;
}

describe("aviso «no conectada a Genesis»", () => {
    it("no sale cuando la consola local responde (aunque /api/mando/estado diera 404)", () => {
        expect(avisarSinConsola(true, true)).toBe(false);
    });
    it("sale solo cuando de verdad no hay consola", () => {
        expect(avisarSinConsola(true, false)).toBe(true);
        expect(avisarSinConsola(false, false)).toBe(false);
    });
    it("el contexto que pone MetaGenesisRemoto llega a la consola", () => {
        render(<ConsolaConectadaProvider value><Sonda /></ConsolaConectadaProvider>);
        expect(screen.getByText("conectada")).toBeInTheDocument();
        cleanup();
        render(<Sonda />);
        expect(screen.getByText("sin-conexion")).toBeInTheDocument();
    });
});

describe("/genesis lleva a /metagenesis", () => {
    it("conserva ?pestana= y ?ambito= y descarta lo demás", () => {
        expect(urlConsolaMetaGenesis("?pestana=procesos&ambito=os&nivel=meta&x=1")).toBe("/metagenesis?pestana=procesos&ambito=os");
        expect(urlConsolaMetaGenesis("")).toBe("/metagenesis");
    });
});
