import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { GenerarCanal } from "../generar-canal";

const ENTREGA = {
    id: "m1",
    texto: "Entrega de bocetos",
    archivos: [{ nombre: "boceto-1.svg", formato: "svg", ruta_capa: "produccion-starseed/caso/04-bocetos-3d/boceto-1.svg" }],
    nodos_sync: [{ nodo: "Maggabox", estado: "al día" }],
};

function simular(mensajes: unknown[] | "error") {
    const f = vi.fn(async () => mensajes === "error"
        ? ({ ok: false, status: 500, json: async () => ({}) })
        : ({ ok: true, status: 200, json: async () => ({ mensajes }) }));
    vi.stubGlobal("fetch", f);
    return f;
}

describe("GenerarCanal", () => {
    beforeEach(() => { simular([]); });
    afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

    it("sin archivo: lo dice y sigue ofreciendo herramientas", async () => {
        render(<GenerarCanal canal="audiovisual" />);
        expect(screen.getByText(/Elige un archivo en la pestaña Archivos, o genera para todo el canal/)).toBeInTheDocument();
        expect(screen.getByTestId("herramienta-estudio")).toBeInTheDocument();
        await waitFor(() => expect(screen.getByTestId("sin-resultados")).toBeInTheDocument());
    });

    it("con archivo: enseña ruta, etapa y herramientas de su formato, y dice que el archivo hay que cargarlo", () => {
        render(<GenerarCanal canal="audiovisual" archivo={{ raizId: "entregas", ruta: "caso/04-bocetos-3d/a.svg" }} />);
        expect(screen.getByText("caso/04-bocetos-3d/a.svg")).toBeInTheDocument();
        expect(screen.getByText(/etapa 04-bocetos-3d/)).toBeInTheDocument();
        expect(screen.getByTestId("herramienta-inkscape")).toBeInTheDocument();
        expect(screen.getAllByText(/el archivo hay que cargarlo allí/).length).toBeGreaterThan(0);
    });

    it("Higgsfield: etiqueta de aprobación y sin botón de generar", () => {
        render(<GenerarCanal canal="audiovisual" archivo={{ raizId: "entregas", ruta: "caso/07-higgsfield/toma.mp4" }} />);
        const tarjeta = screen.getByTestId("herramienta-higgsfield");
        expect(tarjeta).toHaveTextContent("necesita tu aprobación");
        expect(tarjeta).not.toHaveTextContent(/generar/i);
        expect(screen.getByRole("link", { name: "Ver propuesta de Higgsfield" })).toHaveAttribute("href", "/metagenesis");
    });

    it("Pedir variaciones llama a onPedir con N, ruta y etapa, sin enviar", () => {
        const onPedir = vi.fn();
        render(<GenerarCanal canal="audiovisual" archivo={{ raizId: "entregas", ruta: "caso/04-bocetos-3d/a.svg" }} onPedir={onPedir} />);
        fireEvent.change(screen.getByLabelText("Número de variaciones"), { target: { value: "5" } });
        fireEvent.change(screen.getByLabelText("Qué quieres conseguir"), { target: { value: "más sobrias" } });
        fireEvent.change(screen.getByLabelText("Herramienta para las variaciones"), { target: { value: "inkscape" } });
        fireEvent.click(screen.getByRole("button", { name: "Pedir variaciones" }));
        expect(onPedir).toHaveBeenCalledTimes(1);
        expect(onPedir).toHaveBeenCalledWith("Haz 5 variaciones de `caso/04-bocetos-3d/a.svg` (etapa 04-bocetos-3d) con Inkscape: más sobrias");
    });

    it("sin archivo también pide variaciones; N fuera de rango se acota", () => {
        const onPedir = vi.fn();
        render(<GenerarCanal canal="contactos" onPedir={onPedir} />);
        fireEvent.change(screen.getByLabelText("Número de variaciones"), { target: { value: "40" } });
        fireEvent.click(screen.getByRole("button", { name: "Pedir variaciones" }));
        expect(onPedir).toHaveBeenCalledWith("Propón 6 variaciones de lo que produce este canal.");
    });

    it("sin onPedir el botón queda desactivado y lo explica", () => {
        render(<GenerarCanal canal="audiovisual" />);
        expect(screen.getByRole("button", { name: "Pedir variaciones" })).toBeDisabled();
    });

    it("resultados: muestra las entregas con archivos y pide otra variación de una", async () => {
        simular([{ id: "m0", texto: "solo texto" }, ENTREGA]);
        const onPedir = vi.fn();
        render(<GenerarCanal canal="audiovisual" onPedir={onPedir} />);
        await waitFor(() => expect(screen.getByTestId("lista-resultados")).toBeInTheDocument());
        expect(screen.getByText("Entrega de bocetos")).toBeInTheDocument();
        expect(screen.getByText(/Maggabox al día/)).toBeInTheDocument();
        fireEvent.click(screen.getByRole("button", { name: "Pedir otra variación de boceto-1.svg" }));
        expect(onPedir).toHaveBeenCalledWith(expect.stringMatching(/^Haz 1 variación de `produccion-starseed\/caso\/04-bocetos-3d\/boceto-1\.svg` \(etapa 04-bocetos-3d\)/));
    });

    it("error al leer el canal: lo dice en llano", async () => {
        simular("error");
        render(<GenerarCanal canal="audiovisual" />);
        await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/Las entregas aparecen en la conversación del canal/));
    });

    it("muestra el estado de carga antes de la respuesta", () => {
        vi.stubGlobal("fetch", vi.fn(() => new Promise(() => {})));
        render(<GenerarCanal canal="audiovisual" />);
        expect(screen.getByText(/Buscando entregas/)).toBeInTheDocument();
    });
});
