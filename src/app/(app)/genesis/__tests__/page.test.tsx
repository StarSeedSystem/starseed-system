/**
 * GEN1223A — /genesis tiene que montar Genesis de verdad.
 * El 23-12 un agente integró una página de relleno («Genesis Page») sobre la real y salió publicada:
 * tsc y las pruebas pasaban porque ninguna importaba la página.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

vi.mock("@/components/genesis/selector-nivel", () => ({
    SelectorNivelGenesis: () => <div data-testid="selector-nivel" />,
    urlConsolaMetaGenesis: (busqueda: string) => `/metagenesis${busqueda}`,
}));
vi.mock("@/components/metagenesis/aviso-ventana-nueva", () => ({ AvisoVentanaNueva: () => null }));

import GenesisPage from "../page";

const ubicacion = window.location;
const replace = vi.fn();

function irA(search: string) {
    Object.defineProperty(window, "location", { configurable: true, value: { search, replace } });
}

beforeEach(() => replace.mockClear());
afterEach(() => {
    cleanup();
    Object.defineProperty(window, "location", { configurable: true, value: ubicacion });
});

describe("página /genesis", () => {
    it("monta el selector de Genesis, PoliGenesis y MetaGenesis", () => {
        irA("");
        render(<GenesisPage />);
        expect(screen.getByTestId("selector-nivel")).toBeInTheDocument();
        expect(replace).not.toHaveBeenCalled();
    });

    it.each(["?pestana=oficina", "?ambito=os"])("lleva %s a la consola de MetaGenesis", (busqueda) => {
        irA(busqueda);
        render(<GenesisPage />);
        expect(replace).toHaveBeenCalledWith(`/metagenesis${busqueda}`);
    });
});

/** Página cuyo único contenido es un rótulo del tipo `<div>Genesis Page</div>`. */
const RELLENO = /return\s*\(?\s*<(\w+)>\s*[\w\s-]*\bPage\s*<\/\1>\s*\)?\s*;?\s*\}\s*$/;

function paginas(dir: string): string[] {
    return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
        const ruta = join(dir, e.name);
        if (e.isDirectory()) return paginas(ruta);
        return e.name === "page.tsx" ? [ruta] : [];
    });
}

describe("ninguna ruta es una página de relleno", () => {
    it("reconoce la que se publicó el 23-12", () => {
        expect(RELLENO.test("export default function GenesisPage() {\n    return <div>Genesis Page</div>;\n}\n")).toBe(true);
    });

    it("todas las page.tsx de src/app tienen contenido propio", () => {
        const app = join(__dirname, "../../..");
        const lista = paginas(app);
        expect(lista.length).toBeGreaterThan(10);
        expect(lista.filter((r) => RELLENO.test(readFileSync(r, "utf8"))).map((r) => relative(app, r))).toEqual([]);
    });
});
