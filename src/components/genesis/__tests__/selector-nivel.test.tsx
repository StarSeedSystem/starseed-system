import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

const acceso = { miembro: false, dueno: false };
const enLaMac = { valor: false };

vi.mock("next/dynamic", () => ({
    default: (cargar: () => Promise<unknown>) => {
        const fuente = String(cargar);
        return () => <div data-testid={/consola-metagenesis/.test(fuente) ? "nivel-meta" : "nivel-poli"} />;
    },
}));
vi.mock("@/components/genesis/mi-genesis", () => ({ MiGenesis: () => <div data-testid="nivel-mi" /> }));
vi.mock("@/lib/metagenesis/accesos", () => ({ miAccesoMetaGenesis: async () => ({ miembro: acceso.miembro, dueno: acceso.dueno }) }));
vi.mock("@/lib/metagenesis/remoto", () => ({ abiertoEnLaMac: () => enLaMac.valor }));
vi.mock("@/lib/metagenesis/abrir-ventana", () => ({
    abrirMetaGenesis: vi.fn(async () => "ventana"),
    alClicMetaGenesis: vi.fn(),
}));

import { navegacion, nivelDeLaUrl, SelectorNivelGenesis, urlConsolaMetaGenesis } from "../selector-nivel";
import { abrirMetaGenesis } from "@/lib/metagenesis/abrir-ventana";

function irA(busqueda: string) {
    window.history.replaceState(null, "", `/genesis${busqueda}`);
}

beforeEach(() => {
    acceso.miembro = false;
    acceso.dueno = false;
    enLaMac.valor = false;
    window.localStorage.clear();
    irA("");
    vi.clearAllMocks();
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

    it("una cuenta sin acceso ve las tres opciones: Mi Genesis, PoliGenesis y MetaGenesis (deshabilitada)", async () => {
        render(<SelectorNivelGenesis />);
        expect(await screen.findByTestId("nivel-mi")).toBeInTheDocument();
        expect(screen.getByTestId("genesis-nivel-poli")).toBeInTheDocument();
        const metaBtn = screen.getByTestId("genesis-nivel-meta");
        expect(metaBtn).toBeInTheDocument();
        expect(metaBtn).toHaveAttribute("aria-disabled", "true");
        expect(metaBtn).toHaveTextContent("MetaGenesis");
    });

    it("una cuenta sin acceso al clicar MetaGenesis ve aviso y no abre ventana", async () => {
        render(<SelectorNivelGenesis />);
        const metaBtn = await screen.findByTestId("genesis-nivel-meta");
        fireEvent.click(metaBtn);
        await waitFor(() => expect(screen.getByText(/no tiene acceso/)).toBeInTheDocument());
        expect(abrirMetaGenesis).not.toHaveBeenCalled();
    });

    it("un enlace viejo de MetaGenesis sin acceso explica y muestra Mi Genesis", async () => {
        irA("?pestana=oficina");
        render(<SelectorNivelGenesis />);
        expect(await screen.findByTestId("nivel-mi")).toBeInTheDocument();
        expect(screen.getByText(/no tiene acceso/)).toBeInTheDocument();
        const metaBtn = screen.getByTestId("genesis-nivel-meta");
        expect(metaBtn).toHaveAttribute("aria-disabled", "true");
    });

    it("una cuenta miembro con un enlace viejo no abre automáticamente; clic abre en ventana nueva", async () => {
        acceso.miembro = true;
        irA("?pestana=procesos&ambito=os");
        render(<SelectorNivelGenesis />);
        // No auto-open on mount
        expect(abrirMetaGenesis).not.toHaveBeenCalled();
        // Click opens in new window
        const metaBtn = await screen.findByTestId("genesis-nivel-meta");
        fireEvent.click(metaBtn);
        await waitFor(() => expect(abrirMetaGenesis).toHaveBeenCalledWith("/metagenesis?pestana=procesos&ambito=os"));
    });

    it("la redirección conserva ?canal= del Director", () => {
        expect(urlConsolaMetaGenesis("?pestana=director&canal=contactos&otro=1")).toBe("/metagenesis?pestana=director&canal=contactos");
    });

    it("en esta máquina MetaGenesis está disponible y clic abre en ventana nueva", async () => {
        enLaMac.valor = true;
        render(<SelectorNivelGenesis />);
        const metaBtn = await screen.findByTestId("genesis-nivel-meta");
        expect(metaBtn).toHaveAttribute("aria-disabled", "false");
        // No auto-open on mount
        expect(abrirMetaGenesis).not.toHaveBeenCalled();
        fireEvent.click(metaBtn);
        await waitFor(() => expect(abrirMetaGenesis).toHaveBeenCalledWith("/metagenesis"));
    });

    it("una cuenta miembro ve las tres opciones con MetaGenesis habilitada", async () => {
        acceso.miembro = true;
        render(<SelectorNivelGenesis />);
        expect(await screen.findByTestId("nivel-mi")).toBeInTheDocument();
        expect(screen.getByTestId("genesis-nivel-poli")).toBeInTheDocument();
        const metaBtn = screen.getByTestId("genesis-nivel-meta");
        expect(metaBtn).toBeInTheDocument();
        expect(metaBtn).toHaveAttribute("aria-disabled", "false");
    });

    it("una cuenta miembro al clicar MetaGenesis abre en ventana nueva", async () => {
        acceso.miembro = true;
        render(<SelectorNivelGenesis />);
        expect(abrirMetaGenesis).not.toHaveBeenCalled();
        const metaBtn = await screen.findByTestId("genesis-nivel-meta");
        fireEvent.click(metaBtn);
        await waitFor(() => expect(abrirMetaGenesis).toHaveBeenCalledWith("/metagenesis"));
    });
});
