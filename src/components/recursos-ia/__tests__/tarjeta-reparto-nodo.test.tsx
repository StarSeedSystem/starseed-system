import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { TarjetaRepartoNodo } from "../tarjeta-reparto-nodo";

const BASE = { servidor: true, motores: [{ id: "a1", nombre: "A1", modelos: 2, nodo: true }], modelos: [{ nombre: "qwen.gguf", gb: 1 }], nodos: ["starseed-a1"], reparto: null };

afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
});

it("en la web, donde no hay nodo, no pinta nada", async () => {
    const f = vi.fn(async () => new Response("", { status: 404 }));
    vi.stubGlobal("fetch", f);
    const { container } = render(<TarjetaRepartoNodo />);
    await waitFor(() => expect(f).toHaveBeenCalled());
    expect(container.innerHTML).toBe("");
});

it("enseña quién contesta, parte un modelo y lo apaga", async () => {
    const ordenes: unknown[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_u: string, init?: RequestInit) => {
        if (!init?.body) return Response.json(BASE);
        const o = JSON.parse(String(init.body));
        ordenes.push(o);
        return Response.json({ ...BASE, reparto: o.accion === "repartir" ? { modelo: o.modelo, ayudantes: o.ayudantes, desde: "", listo: false } : null });
    }));
    render(<TarjetaRepartoNodo />);
    expect(await screen.findByText("Nodo A1: 2 modelos")).toBeTruthy();
    const partir = screen.getByRole("button", { name: "Partir y encender" }) as HTMLButtonElement;
    expect(partir.disabled).toBe(true);
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "qwen.gguf" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "A1" }));
    fireEvent.click(partir);
    fireEvent.click(await screen.findByRole("button", { name: "Apagar este reparto" }));
    await waitFor(() => expect(ordenes).toEqual([{ accion: "repartir", modelo: "qwen.gguf", ayudantes: ["starseed-a1"] }, { accion: "apagar" }]));
});

it("dice por qué no se pudo", async () => {
    vi.stubGlobal("fetch", vi.fn(async (_u: string, init?: RequestInit) => (init?.body ? Response.json({ error: "No se pudo: falta node." }, { status: 500 }) : Response.json(BASE))));
    render(<TarjetaRepartoNodo />);
    fireEvent.click(await screen.findByRole("button", { name: "Apagar" }));
    expect((await screen.findByRole("status")).textContent).toContain("falta node");
});
