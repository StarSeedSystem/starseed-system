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

import { SelectorNivelGenesis } from "@/components/genesis/selector-nivel";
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

describe("GEN1217A: SelectorNivelGenesis muestra las tres opciones", () => {
    it("una cuenta normal ve Genesis, PoliGenesis y MetaGenesis (deshabilitada)", async () => {
        render(<SelectorNivelGenesis />);
        expect(await screen.findByTestId("nivel-mi")).toBeInTheDocument();
        expect(screen.getByTestId("genesis-nivel-poli")).toBeInTheDocument();
        const metaBtn = screen.getByTestId("genesis-nivel-meta");
        expect(metaBtn).toBeInTheDocument();
        expect(metaBtn).toHaveAttribute("aria-disabled", "true");
        expect(metaBtn).toHaveTextContent("MetaGenesis");
    });

    it("una cuenta normal al clicar MetaGenesis no abre ventana y ve aviso", async () => {
        render(<SelectorNivelGenesis />);
        const metaBtn = await screen.findByTestId("genesis-nivel-meta");
        fireEvent.click(metaBtn);
        await waitFor(() => expect(screen.getByText(/no tiene acceso/)).toBeInTheDocument());
        expect(abrirMetaGenesis).not.toHaveBeenCalled();
    });

    it("una cuenta de desarrollo ve las tres opciones y MetaGenesis habilitada", async () => {
        acceso.miembro = true;
        acceso.dueno = false;
        render(<SelectorNivelGenesis />);
        expect(await screen.findByTestId("genesis-nivel-mi")).toBeInTheDocument();
        expect(screen.getByTestId("genesis-nivel-poli")).toBeInTheDocument();
        const metaBtn = screen.getByTestId("genesis-nivel-meta");
        expect(metaBtn).toBeInTheDocument();
        expect(metaBtn).toHaveAttribute("aria-disabled", "false");
    });

    it("una cuenta de desarrollo al clicar MetaGenesis abre en ventana nueva", async () => {
        acceso.miembro = true;
        render(<SelectorNivelGenesis />);
        const metaBtn = await screen.findByTestId("genesis-nivel-meta");
        fireEvent.click(metaBtn);
        await waitFor(() => expect(abrirMetaGenesis).toHaveBeenCalledWith("/metagenesis"));
    });

    it("en esta máquina MetaGenesis está disponible y abre en ventana nueva", async () => {
        enLaMac.valor = true;
        render(<SelectorNivelGenesis />);
        const metaBtn = await screen.findByTestId("genesis-nivel-meta");
        expect(metaBtn).toHaveAttribute("aria-disabled", "false");
        fireEvent.click(metaBtn);
        await waitFor(() => expect(abrirMetaGenesis).toHaveBeenCalledWith("/metagenesis"));
    });
});
