import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { EditorCanal } from "../editor-canal";

function montar(fetchSim: ReturnType<typeof vi.fn>) {
    vi.stubGlobal("fetch", fetchSim);
    render(<EditorCanal canal="principal" raizId="memorias" ruta="memory/state.md" original={"uno\n"} onCerrar={() => {}} onPedirCambio={() => {}} />);
    fireEvent.change(screen.getByLabelText("Contenido del archivo"), { target: { value: "dos\n" } });
}

const esEncargo = (i: unknown) => { const b = (i as RequestInit | undefined)?.body; return typeof b === "string" && JSON.parse(b).accion === "encargar"; };
const respuesta = (cuerpo: unknown, status = 200) => new Response(JSON.stringify(cuerpo), { status, headers: { "Content-Type": "application/json" } });

function sim(encargar: () => Response) {
    return vi.fn(async (_url: unknown, init?: RequestInit) => {
        if (!init?.body) return respuesta({ ok: true, propuestas: [] });
        if (esEncargo(init)) return encargar();
        return respuesta({ ok: true, id: "PR-20261212100000-abc123", texto: "Aplica la propuesta" });
    });
}

describe("EditorCanal · encargar a los agentes", () => {
    afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

    it("no aparece hasta que hay propuesta; luego pide confirmación en dos pasos y muestra la cola", async () => {
        const f = sim(() => respuesta({ ok: true, yaEncargada: false, cola: "propuesta-canal-abc123", tarea: "PRCabc123" }));
        montar(f);
        expect(screen.queryByTestId("encargar-agentes")).toBeNull();
        fireEvent.click(screen.getByText("Proponer este cambio"));
        await waitFor(() => expect(screen.getByTestId("encargar-agentes")).toBeInTheDocument());
        expect(screen.getByText(/nada se escribe desde el navegador/)).toBeInTheDocument();
        fireEvent.click(screen.getByText("Encargar a los agentes"));
        // paso 1 no llama a la red
        expect(f.mock.calls.some(([, i]) => esEncargo(i))).toBe(false);
        fireEvent.click(screen.getByText("Sí, encargar"));
        await waitFor(() => expect(screen.getByTestId("encargo-hecho")).toHaveTextContent("Encargo en cola: propuesta-canal-abc123 · tarea PRCabc123"));
        const llamada = f.mock.calls.find(([, i]) => esEncargo(i));
        expect(JSON.parse(String((llamada![1] as RequestInit).body))).toEqual({ accion: "encargar", id: "PR-20261212100000-abc123" });
    });

    it("Cancelar vuelve al primer paso sin encargar", async () => {
        const f = sim(() => respuesta({ ok: true, cola: "x", tarea: "y" }));
        montar(f);
        fireEvent.click(screen.getByText("Proponer este cambio"));
        await waitFor(() => screen.getByText("Encargar a los agentes"));
        fireEvent.click(screen.getByText("Encargar a los agentes"));
        fireEvent.click(screen.getByText("Cancelar"));
        expect(screen.getByText("Encargar a los agentes")).toBeInTheDocument();
        expect(screen.queryByTestId("encargo-hecho")).toBeNull();
    });

    it("muestra el error del servidor y deja reintentar", async () => {
        const f = sim(() => respuesta({ ok: false, error: "Esa ruta es de claves." }, 422));
        montar(f);
        fireEvent.click(screen.getByText("Proponer este cambio"));
        await waitFor(() => screen.getByText("Encargar a los agentes"));
        fireEvent.click(screen.getByText("Encargar a los agentes"));
        fireEvent.click(screen.getByText("Sí, encargar"));
        await waitFor(() => expect(screen.getByText("Esa ruta es de claves.")).toBeInTheDocument());
        expect(screen.getByText("Encargar a los agentes")).toBeInTheDocument();
        expect(screen.queryByTestId("encargo-hecho")).toBeNull();
    });
});
