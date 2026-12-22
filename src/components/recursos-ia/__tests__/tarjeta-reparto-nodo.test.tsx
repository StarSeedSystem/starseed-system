import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { ofreceIaPublica } from "@/lib/network/ia-publica";
import { TarjetaRepartoNodo } from "../tarjeta-reparto-nodo";

const BASE = { servidor: true, motores: [{ id: "a1", nombre: "A1", modelos: 2, nodo: true }], modelos: [{ nombre: "qwen.gguf", gb: 1 }], nodos: ["starseed-a1"], reparto: null, publica: { activo: false, solicitudesDia: 200 } };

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

it("ofrecer la IA empieza apagado, avisa de lo que se ve y se guarda en este navegador", async () => {
    const ordenes: unknown[] = [];
    let publica = BASE.publica;
    vi.stubGlobal("fetch", vi.fn(async (_u: string, init?: RequestInit) => {
        if (init?.body) {
            const o = JSON.parse(String(init.body));
            ordenes.push(o);
            publica = { activo: o.encender, solicitudesDia: o.solicitudesDia };
        }
        return Response.json({ ...BASE, publica });
    }));
    render(<TarjetaRepartoNodo />);
    const caja = await screen.findByTestId("ofrecer-publica");
    expect(caja.textContent).toContain("StarSeed: no");
    expect(caja.textContent).toContain("ver tu dirección de internet");
    expect(ofreceIaPublica()).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Ofrecerla" }));
    fireEvent.change(await screen.findByLabelText("Preguntas al día"), { target: { value: "50" } });
    await waitFor(() => expect(ordenes).toHaveLength(2));
    expect(ofreceIaPublica()).toBe(true);
    await waitFor(() => expect((screen.getByRole("button", { name: "Dejar de ofrecerla" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Dejar de ofrecerla" }));
    await screen.findByRole("button", { name: "Ofrecerla" });
    expect(ofreceIaPublica()).toBe(false);
    expect(ordenes).toEqual([200, 50, 50].map((solicitudesDia, i) => ({ accion: "ofrecer", encender: i < 2, solicitudesDia })));
});

it("prefiere las liberadas de fábrica y deja apagarlo", async () => {
    const ordenes: unknown[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_u: string, init?: RequestInit) => {
        if (init?.body) ordenes.push(JSON.parse(String(init.body)));
        return Response.json({ ...BASE, liberados: ordenes.length === 0 });
    }));
    render(<TarjetaRepartoNodo />);
    const casilla = (await screen.findByRole("checkbox", { name: /Preferir las versiones liberadas/ })) as HTMLInputElement;
    expect(casilla.checked).toBe(true);
    fireEvent.click(casilla);
    await waitFor(() => expect(casilla.checked).toBe(false));
    expect(ordenes).toEqual([{ accion: "preferir", liberados: false }]);
});
