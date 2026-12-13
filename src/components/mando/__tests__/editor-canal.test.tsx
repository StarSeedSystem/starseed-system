import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import "@testing-library/jest-dom/vitest";
import { createHash } from "node:crypto";
import { EditorCanal } from "@/components/mando/espacio/editor-canal";

const ORIGINAL = "# Estado\nuno\ndos\n";

function simular(respuestaPost: () => Response) {
    const posts: Array<Record<string, unknown>> = [];
    vi.stubGlobal("fetch", vi.fn(async (entrada: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(String(entrada), "http://localhost");
        if (init?.method === "POST") {
            posts.push(JSON.parse(String(init.body)));
            return respuestaPost();
        }
        return Response.json({ ok: true, propuestas: [{ id: "PR-20261212100000-abc123", estado: "propuesta", t: "2026-12-12T10:00:00Z", nota: "antes", lineas: 2 }] });
    }));
    return posts;
}

describe("EditorCanal", () => {
    afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

    it("editar → diff en vivo → proponer → llama onPedirCambio con el texto del canal", async () => {
        const posts = simular(() => Response.json({ ok: true, id: "PR-X", texto: "Aplica la propuesta `PR-X` a `memory/state.md`: nota. (2 líneas cambiadas; el diff está en mando/canales/propuestas/PR-X.json)" }));
        const onPedir = vi.fn();
        render(<EditorCanal canal="principal" raizId="memorias" ruta="memory/state.md" original={ORIGINAL} onCerrar={() => {}} onPedirCambio={onPedir} />);
        const proponer = screen.getByRole("button", { name: "Proponer este cambio" });
        expect(proponer).toBeDisabled();
        expect(screen.getByText("Sin cambios todavía.")).toBeInTheDocument();
        fireEvent.change(screen.getByLabelText("Contenido del archivo"), { target: { value: "# Estado\nuno\ntres\n" } });
        const diff = screen.getByTestId("diff-en-vivo");
        expect(within(diff).getByText("- dos")).toBeInTheDocument();
        expect(within(diff).getByText("+ tres")).toBeInTheDocument();
        fireEvent.change(screen.getByLabelText(/Nota para el director/), { target: { value: "nota" } });
        expect(proponer).toBeEnabled();
        fireEvent.click(proponer);
        await waitFor(() => expect(onPedir).toHaveBeenCalledTimes(1));
        expect(onPedir.mock.calls[0][0]).toMatch(/^Aplica la propuesta `PR-X` a `memory\/state\.md`: nota\./);
        expect(posts).toHaveLength(1);
        expect(posts[0]).toMatchObject({
            canal: "principal", raizId: "memorias", ruta: "memory/state.md", nuevo: "# Estado\nuno\ntres\n", nota: "nota",
            baseSha256: createHash("sha256").update(ORIGINAL, "utf8").digest("hex"),
        });
        expect(await screen.findByTestId("propuesta-hecha")).toBeInTheDocument();
        expect(await screen.findByTestId("lista-propuestas")).toHaveTextContent("PR-20261212100000-abc123");
    });

    it("muestra el 409 en llano y no llama onPedirCambio", async () => {
        simular(() => Response.json({ ok: false, error: "El archivo cambió desde que lo abriste. Ábrelo otra vez y repite tu cambio." }, { status: 409 }));
        const onPedir = vi.fn();
        render(<EditorCanal canal="principal" raizId="memorias" ruta="memory/state.md" original={ORIGINAL} onCerrar={() => {}} onPedirCambio={onPedir} />);
        fireEvent.change(screen.getByLabelText("Contenido del archivo"), { target: { value: "x" } });
        fireEvent.click(screen.getByRole("button", { name: "Proponer este cambio" }));
        expect(await screen.findByRole("alert")).toHaveTextContent("El archivo cambió");
        expect(onPedir).not.toHaveBeenCalled();
    });

    it("un archivo recortado no deja editar y dice por qué", () => {
        simular(() => Response.json({}));
        render(<EditorCanal canal="principal" raizId="memorias" ruta="memory/grande.md" original="parte" recortado onCerrar={() => {}} onPedirCambio={() => {}} />);
        expect(screen.getByTestId("editor-recortado")).toHaveTextContent(/pasa de 200 KB/i);
        expect(screen.queryByLabelText("Contenido del archivo")).toBeNull();
        expect(screen.queryByRole("button", { name: "Proponer este cambio" })).toBeNull();
    });
});
