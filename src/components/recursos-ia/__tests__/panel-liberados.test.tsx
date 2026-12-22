// @vitest-environment jsdom
/** REP1222F · la versión liberada se enseña junto a cada modelo descargado, con su origen, y solo se sugiere. */
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import type { VersionLiberada } from "@/lib/astraura/modelos/liberados";
import { PanelLiberados } from "../panel-liberados";

const V: VersionLiberada = {
    repo: "mradermacher/Huihui-Qwen3.5-4B-abliterated-GGUF", clave: "qwen3.5-4b", base: "huihui-ai/x", oficial: "Qwen/Qwen3.5-4B", licencia: "apache-2.0", descargas: 1, creado: "2026-03-08",
    archivo: "m.gguf", gb: 2.7, sha256: "a".repeat(64), commit: "c", herramientas: true, id: "hf.co/mradermacher/Huihui-Qwen3.5-4B-abliterated-GGUF:Q4_K_M", pagina: "https://huggingface.co/x",
};
const LIB = { buscando: false, fallo: false, porModelo: { "qwen3.5-4b": V, "qwen2.5-coder-7b": null }, capaz: V, ligera: V };

afterEach(cleanup);

it("junta el mismo modelo de dos nodos, enseña el origen y copia la orden sin ejecutar nada", async () => {
    const writeText = vi.fn(async () => {});
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    render(<PanelLiberados lib={LIB} descargados={[{ id: "ollama/qwen3.5:4b", nodo: "" }, { id: "a1/ollama/qwen3.5:4b", nodo: "a1" }, { id: "a1/ollama/qwen2.5-coder:7b", nodo: "a1" }, { id: "a1/ollama/huihui_ai/qwen3.5-abliterated:4B", nodo: "a1" }]} />);
    const filas = screen.getByLabelText("Versión liberada de cada modelo descargado");
    expect(filas.children).toHaveLength(2);
    expect(filas.children[0]).toHaveTextContent("qwen3.5:4b en este nodo y A1");
    expect(filas.children[0]).toHaveTextContent("Sale de Qwen/Qwen3.5-4B");
    expect(filas.children[1]).toHaveTextContent("No hay ninguna cuyo origen se pueda comprobar");
    expect(screen.getByTestId("panel-liberados")).toHaveTextContent("Ya tienes: huihui_ai/qwen3.5-abliterated:4B en A1.");
    fireEvent.click(screen.getAllByRole("button")[0]);
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(`ollama pull ${V.id}`));
    vi.unstubAllGlobals();
});

it("no dice que no hay cuando lo que pasó es que no se pudo leer", () => {
    render(<PanelLiberados lib={{ ...LIB, fallo: true, porModelo: {}, capaz: null, ligera: null }} descargados={[{ id: "ollama/qwen3.5:4b", nodo: "" }]} />);
    expect(screen.getByRole("status")).toHaveTextContent("No se pudo leer");
    expect(screen.queryByText(/No hay ninguna/)).toBeNull();
});
