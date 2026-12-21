// CUR1221E — El portal de la orilla manda el cursor a la neurona de ese lado (con
// el ratón bloqueado) y la otra neurona lo dibuja y entrega su clic dentro de StarSeed.
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const avisoError = vi.fn();
vi.mock("sonner", () => ({ toast: { error: (...a: unknown[]) => avisoError(...a), success: vi.fn() } }));
vi.mock("@/lib/neurons/neurons", () => ({
    listNeurons: async () => [{ id: "aparato-1", name: "Mac", isThisDevice: true }, { id: "n-2", name: "Tableta", online: true }],
    nombreEsteAparato: () => "Mac",
}));

import { CursorRemotoCapa, OrillaPaso, motivoLegible } from "../paso-cursor-host";
import { CursorOrillasPanel } from "../cursor-orillas-panel";
import { editarOrillas, leerOrillas } from "@/lib/desktop/cursor-paso/orillas";
import { EVENTO_PUNTERO_REMOTO } from "@/lib/desktop/cursor-paso/recibir";
import type { ArgsPuntero } from "@/lib/desktop/cursor-paso/paso";

beforeEach(() => {
    localStorage.clear();
    localStorage.setItem("starseed.neuron.device-id", "aparato-1");
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1000 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 800 });
});

function mover(tipo: string, props: Record<string, number>) {
    const e = new MouseEvent(tipo, { bubbles: true, clientX: props.clientX ?? 0, clientY: props.clientY ?? 0 });
    for (const [k, v] of Object.entries(props)) Object.defineProperty(e, k, { value: v });
    if (tipo === "pointermove") Object.defineProperty(e, "pointerType", { value: "mouse" });
    return e;
}

describe("OrillaPaso", () => {
    it("tocar la orilla muestra el portal; su clic bloquea el ratón y manda entra, mueve, clic y sale", async () => {
        editarOrillas("aparato-1", { orillas: { izquierda: "n-2" } });
        const enviados: ArgsPuntero[] = [];
        const conectar = vi.fn(async (neurona: string) => ({
            mandar: async (a: ArgsPuntero) => { enviados.push({ ...a }); return { ok: true }; },
            cerrar: vi.fn(),
            neurona,
        }));
        let bloqueado: Element | null = null;
        Object.defineProperty(document, "pointerLockElement", { configurable: true, get: () => bloqueado });
        document.body.requestPointerLock = vi.fn(() => { bloqueado = document.body; }) as never;
        document.exitPointerLock = vi.fn(() => { bloqueado = null; });

        render(<OrillaPaso conectar={conectar} />);
        await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
        const ahora = Date.now();
        const reloj = vi.spyOn(Date, "now");
        reloj.mockReturnValue(ahora);
        act(() => { window.dispatchEvent(mover("pointermove", { clientX: 0, clientY: 400 })); });
        reloj.mockReturnValue(ahora + 300);
        act(() => { window.dispatchEvent(mover("pointermove", { clientX: 0, clientY: 400 })); });
        reloj.mockRestore();

        const portal = await screen.findByRole("button", { name: "Pasar el cursor a «Tableta»" });
        await act(async () => { fireEvent.click(portal, { clientX: 0, clientY: 400 }); });
        expect(document.body.requestPointerLock).toHaveBeenCalled();
        await screen.findByRole("status");
        expect(screen.getByRole("status").textContent).toContain("Tu cursor está en «Tableta»");
        await waitFor(() => expect(enviados[0]).toMatchObject({ fase: "entra", x: 0.996, y: 0.5, nombre: "Mac", orilla: "izquierda", color: "#00f0ff" }));
        expect(conectar).toHaveBeenCalledWith("n-2");

        act(() => { document.dispatchEvent(mover("mousemove", { movementX: -100, movementY: 80 })); });
        const clic = mover("click", { button: 0 });
        const local = vi.fn();
        document.body.addEventListener("click", local);
        act(() => { document.body.dispatchEvent(clic); });
        expect(local).not.toHaveBeenCalled();
        await waitFor(() => expect(enviados.some((a) => a.golpe === "clic")).toBe(true));
        expect(enviados.find((a) => a.fase === "mueve" && !a.golpe)).toMatchObject({ x: 0.896, y: 0.6 });

        act(() => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
        await waitFor(() => expect(enviados[enviados.length - 1].fase).toBe("sale"));
        expect(document.exitPointerLock).toHaveBeenCalled();
        expect(screen.queryByRole("status")).toBeNull();
    });

    it("explica cada negativa", () => {
        expect(motivoLegible("no-autorizado", "Tableta")).toContain("Control remoto");
        expect(motivoLegible("no-acepta-cursor", "Tableta")).toContain("Recibir el cursor");
    });
});

describe("CursorRemotoCapa", () => {
    it("dibuja el cursor de la otra neurona con su nombre y entrega su clic", async () => {
        document.body.innerHTML = "";
        render(<><button>Destino</button><CursorRemotoCapa /></>);
        const destino = screen.getByRole("button", { name: "Destino" });
        const clic = vi.fn();
        destino.addEventListener("click", clic);
        Object.defineProperty(document, "elementFromPoint", { configurable: true, value: () => destino });
        const enviar = (a: ArgsPuntero) => act(() => { window.dispatchEvent(new CustomEvent(EVENTO_PUNTERO_REMOTO, { detail: a })); });
        enviar({ fase: "entra", x: 0.5, y: 0.25, color: "#ff2bd6", nombre: "Mac" });
        expect(screen.getByText("Mac")).toBeTruthy();
        const capa = document.querySelector("[data-cursor-remoto]") as HTMLElement;
        expect(capa.style.transform).toMatch(/^translate\(/);
        expect(capa.innerHTML).toContain("e-remoto");
        enviar({ fase: "mueve", x: 0.5, y: 0.25, golpe: "clic" });
        expect(clic).toHaveBeenCalledTimes(1);
        enviar({ fase: "sale", x: 0.5, y: 0.25 });
        expect(document.querySelector("[data-cursor-remoto]")).toBeNull();
    });
});

describe("CursorOrillasPanel", () => {
    it("asigna una neurona a una orilla y apaga recibir", async () => {
        render(<CursorOrillasPanel aparato="aparato-1" />);
        const izq = await screen.findByRole("combobox", { name: "Neurona en la orilla izquierda" });
        await waitFor(() => expect(screen.getAllByRole("option", { name: /Tableta/ }).length).toBeGreaterThan(0));
        expect(screen.queryAllByRole("option", { name: /^Mac/ })).toHaveLength(0);
        fireEvent.change(izq, { target: { value: "n-2" } });
        expect(leerOrillas().aparatos["aparato-1"].orillas).toEqual({ izquierda: "n-2" });
        fireEvent.click(screen.getByRole("checkbox", { name: "Recibir el cursor de mis neuronas" }));
        expect(leerOrillas().aparatos["aparato-1"].recibir).toBe(false);
    });
});
