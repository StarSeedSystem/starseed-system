import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

const acceso = { miembro: false };
const enLaMac = { valor: false };

vi.mock("next/dynamic", () => ({
    default: (cargar: () => Promise<unknown>) => {
        const fuente = String(cargar);
        return () => <div data-testid={/consola-metagenesis/.test(fuente) ? "nivel-meta" : "nivel-poli"} />;
    },
}));
vi.mock("../mi-genesis", () => ({ MiGenesis: () => <div data-testid="nivel-mi" /> }));
vi.mock("@/lib/metagenesis/accesos", () => ({ miAccesoMetaGenesis: async () => ({ miembro: acceso.miembro, dueno: false }) }));
vi.mock("@/lib/metagenesis/remoto", () => ({ abiertoEnLaMac: () => enLaMac.valor }));

import { navegacion, nivelDeLaUrl, SelectorNivelGenesis, urlConsolaMetaGenesis } from "../selector-nivel";

function irA(busqueda: string) {
    window.history.replaceState(null, "", `/genesis${busqueda}`);
}

beforeEach(() => {
    acceso.miembro = false;
    enLaMac.valor = false;
    window.localStorage.clear();
    irA("");
});
afterEach(cleanup);

describe("selector de niveles de /genesis", () => {
    it("lee el nivel de la URL; los enlaces viejos con ?pestana= son de MetaGenesis", () => {
        expect(nivelDeLaUrl(new URLSearchParams("nivel=poli"))).toBe("poli");
        expect(nivelDeLaUrl(new URLSearchParams("pestana=oficina"))).toBe("meta");
        expect(nivelDeLaUrl(new URLSearchParams("ambito=grupo-x"))).toBe("meta");
        expect(nivelDeLaUrl(new URLSearchParams("entidad=abc"))).toBe("poli");
        expect(nivelDeLaUrl(new URLSearchParams("nivel=raro"))).toBeNull();
    });

    it("una cuenta sin acceso ve Mi Genesis y PoliGenesis, nunca MetaGenesis", async () => {
        render(<SelectorNivelGenesis />);
        expect(await screen.findByTestId("nivel-mi")).toBeInTheDocument();
        expect(screen.getByTestId("genesis-nivel-poli")).toBeInTheDocument();
        expect(screen.queryByTestId("genesis-nivel-meta")).toBeNull();
        fireEvent.click(screen.getByTestId("genesis-nivel-poli"));
        expect(await screen.findByTestId("nivel-poli")).toBeInTheDocument();
        expect(window.location.search).toContain("nivel=poli");
    });

    it("un enlace viejo de MetaGenesis sin acceso explica y abre Mi Genesis", async () => {
        irA("?pestana=oficina");
        render(<SelectorNivelGenesis />);
        expect(await screen.findByTestId("nivel-mi")).toBeInTheDocument();
        expect(screen.getByText(/no tiene acceso/)).toBeInTheDocument();
        expect(screen.queryByTestId("nivel-meta")).toBeNull();
    });

    it("una cuenta miembro con un enlace viejo (?pestana=) ve MetaGenesis con las tres pestañas", async () => {
        acceso.miembro = true;
        irA("?pestana=procesos&ambito=os");
        render(<SelectorNivelGenesis />);
        expect(await screen.findByTestId("nivel-meta")).toBeInTheDocument();
        expect(screen.getByTestId("genesis-nivel-mi")).toBeInTheDocument();
        // La página /genesis lo lleva a la consola conservando los parámetros:
        expect(urlConsolaMetaGenesis("?pestana=procesos&ambito=os")).toBe("/metagenesis?pestana=procesos&ambito=os");
    });

    it("la redirección conserva ?canal= del Director", () => {
        expect(urlConsolaMetaGenesis("?pestana=director&canal=contactos&otro=1")).toBe("/metagenesis?pestana=director&canal=contactos");
    });

    it("en esta máquina se ven las tres pestañas y se abre en Genesis, sin saltar a /metagenesis (GEN1220A)", async () => {
        const ir = vi.spyOn(navegacion, "ir").mockImplementation(() => undefined);
        enLaMac.valor = true;
        render(<SelectorNivelGenesis />);
        expect(await screen.findByTestId("nivel-mi")).toBeInTheDocument();
        for (const n of ["mi", "poli", "meta"]) expect(screen.getByTestId(`genesis-nivel-${n}`)).toBeInTheDocument();
        expect(ir).not.toHaveBeenCalled();
        ir.mockRestore();
    });

    it("una cuenta desarrolladora abre en Genesis con las tres pestañas, sin saltar a MetaGenesis (GEN1220A)", async () => {
        const ir = vi.spyOn(navegacion, "ir").mockImplementation(() => undefined);
        acceso.miembro = true;
        render(<SelectorNivelGenesis />);
        expect(await screen.findByTestId("nivel-mi")).toBeInTheDocument();
        expect(screen.getByTestId("genesis-nivel-mi")).toHaveAttribute("aria-selected", "true");
        for (const n of ["poli", "meta"]) expect(screen.getByTestId(`genesis-nivel-${n}`)).toBeInTheDocument();
        expect(screen.queryByTestId("nivel-meta")).toBeNull();
        expect(ir).not.toHaveBeenCalled();
        ir.mockRestore();
    });

    it("haber abierto MetaGenesis la última vez no hace saltar a ella (GEN1220A)", async () => {
        const ir = vi.spyOn(navegacion, "ir").mockImplementation(() => undefined);
        acceso.miembro = true;
        window.localStorage.setItem("starseed.genesis.nivel.v1", "meta");
        render(<SelectorNivelGenesis />);
        expect(await screen.findByTestId("nivel-mi")).toBeInTheDocument();
        expect(ir).not.toHaveBeenCalled();
        ir.mockRestore();
    });

    it("elegir MetaGenesis monta la consola aquí y las tres pestañas siguen a la vista", async () => {
        acceso.miembro = true;
        render(<SelectorNivelGenesis />);
        fireEvent.click(await screen.findByTestId("genesis-nivel-meta"));
        expect(await screen.findByTestId("nivel-meta")).toBeInTheDocument();
        for (const n of ["mi", "poli", "meta"]) expect(screen.getByTestId(`genesis-nivel-${n}`)).toBeInTheDocument();
        expect(window.localStorage.getItem("starseed.genesis.nivel.v1")).not.toBe("meta");
    });

    it("?nivel=meta de un miembro abre la consola dentro de /genesis", async () => {
        acceso.miembro = true;
        irA("?nivel=meta");
        render(<SelectorNivelGenesis />);
        expect(await screen.findByTestId("nivel-meta")).toBeInTheDocument();
        expect(screen.getByTestId("genesis-nivel-mi")).toBeInTheDocument();
    });

    it("PoliGenesis recordado se respeta", async () => {
        window.localStorage.setItem("starseed.genesis.nivel.v1", "poli");
        render(<SelectorNivelGenesis />);
        expect(await screen.findByTestId("nivel-poli")).toBeInTheDocument();
    });
});
