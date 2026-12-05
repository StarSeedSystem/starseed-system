// ESC1205A — Abrir, pintar y añadir cada tipo vivo. Las piezas reutilizadas
// (control remoto, centro de control, Astraura, neuronas) van con dobles.

import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";

const abrirControl = vi.fn();
vi.mock("@/components/control-remoto/anfitrion-control", () => ({ abrirVentanaControl: abrirControl }));
vi.mock("@/components/layout/trinity/tabs/quick-settings-tab", () => ({
    QuickSettingsTab: () => <div data-testid="doble-ajustes" />,
}));
vi.mock("@/components/dashboard/dashboard-ai-suggestions", () => ({
    DashboardAiSuggestions: ({ dashboardName }: { dashboardName?: string }) => (
        <div data-testid="doble-sugerencias">{dashboardName}</div>
    ),
}));
vi.mock("@/lib/neurons/neurons", () => ({
    listNeurons: async () => [
        { id: "aqui", name: "Este", isThisDevice: true },
        { id: "otra-1", name: "Portátil", isThisDevice: false },
    ],
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

import { addIcon, createDesktop, openWindow, readDesktopsSnapshot, type NewIconInput } from "../desktop-store";
import { iconoDeVentana } from "../desktop-tipos";
import { useOpenDesktopIcon } from "../desktop-open";
import { DesktopIconTile } from "../desktop-icon";
import { VivosTab } from "../desktop-add-vivos";

const escritorio = (id: string) => readDesktopsSnapshot().desktops.find((d) => d.id === id)!;

function crear(input: NewIconInput) {
    const d = createDesktop("Pruebas");
    const id = addIcon(d, input);
    return { d, icon: escritorio(d).icons.find((i) => i.id === id)! };
}

beforeEach(() => {
    cleanup();
    localStorage.clear();
    abrirControl.mockClear();
});

describe("abrir", () => {
    it("el control remoto usa la ventana flotante que ya existe", async () => {
        const { d, icon } = crear(iconoDeVentana({ tipo: "control", ref: "otra-1" }, "Portátil", "icono"));
        renderHook(() => useOpenDesktopIcon(d)).result.current(icon);
        await waitFor(() => expect(abrirControl).toHaveBeenCalledWith("otra-1", "Portátil"));
        expect(escritorio(d).windows).toHaveLength(0);
    });

    it("una app fijada abre su misma ventana", () => {
        const { d, icon } = crear(iconoDeVentana({ tipo: "browser", ref: "https://a.example" }, "Web", "icono"));
        renderHook(() => useOpenDesktopIcon(d)).result.current(icon);
        expect(escritorio(d).windows[0].contentRef).toMatchObject({ type: "browser", ref: "https://a.example" });
    });

    it.each(["ajustes", "sugerencias"] as const)("«%s» abre una ventana de su tipo", (tipo) => {
        const { d, icon } = crear({ kind: tipo, name: tipo });
        renderHook(() => useOpenDesktopIcon(d)).result.current(icon);
        expect(escritorio(d).windows[0].contentRef.type).toBe(tipo);
    });
});

describe("pintar según formato", () => {
    it("en formato icono no monta el contenido vivo", () => {
        const { d, icon } = crear({ kind: "ajustes", name: "Ajustes", formato: "icono" });
        render(<DesktopIconTile icon={icon} desktopId={d} />);
        expect(screen.queryByTestId("elemento-vivo")).toBeNull();
        expect(screen.getByText("Ajustes")).toBeTruthy();
    });

    it("el panel de ajustes monta el centro de control real", async () => {
        const { d, icon } = crear({ kind: "ajustes", name: "Ajustes", formato: "panel" });
        render(<DesktopIconTile icon={icon} desktopId={d} />);
        expect(screen.getByTestId("elemento-vivo").getAttribute("data-formato")).toBe("panel");
        expect(await screen.findByTestId("doble-ajustes")).toBeTruthy();
    });

    it("las opciones inteligentes reciben lo que está abierto", async () => {
        const { d, icon } = crear({ kind: "sugerencias", name: "Ideas", formato: "tarjeta" });
        openWindow(d, { type: "browser", ref: "https://a.example", name: "Mi web" });
        render(<DesktopIconTile icon={icon} desktopId={d} />);
        expect((await screen.findByTestId("doble-sugerencias")).textContent).toContain("Mi web");
    });

    it("la tarjeta de control remoto pide la ventana solo al pulsar", async () => {
        const { d, icon } = crear(iconoDeVentana({ tipo: "control", ref: "otra-1" }, "Portátil", "tarjeta"));
        render(<DesktopIconTile icon={icon} desktopId={d} />);
        expect(abrirControl).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole("button", { name: /Controlar/ }));
        await waitFor(() => expect(abrirControl).toHaveBeenCalledWith("otra-1", "Portátil"));
    });
});

describe("añadir", () => {
    it("ventanas: ofrece lo abierto y las OTRAS neuronas, con el formato elegido", async () => {
        const d = createDesktop("Pruebas");
        openWindow(d, { type: "browser", ref: "https://a.example", name: "Mi web" });
        const onAdd = vi.fn();
        render(<VivosTab tab="ventanas" desktop={escritorio(d)} added={new Set()} onAdd={onAdd} />);
        expect(await screen.findByText("Portátil")).toBeTruthy();
        expect(screen.queryByText("Este")).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Panel" }));
        fireEvent.click(screen.getByRole("button", { name: /Añadir Portátil/ }));
        fireEvent.click(screen.getByRole("button", { name: /Añadir Mi web/ }));
        expect(onAdd.mock.calls.map((c) => c[1])).toMatchObject([
            { kind: "ventana", formato: "panel", ventana: { tipo: "control", ref: "otra-1" } },
            { kind: "ventana", formato: "panel", ventana: { tipo: "browser", ref: "https://a.example" } },
        ]);
    });

    it.each(["ajustes", "sugerencias"] as const)("«%s» se añade con su tipo", (tipo) => {
        const d = createDesktop("Pruebas");
        const onAdd = vi.fn();
        render(<VivosTab tab={tipo} desktop={escritorio(d)} added={new Set()} onAdd={onAdd} />);
        fireEvent.click(screen.getByRole("button", { name: /^Añadir/ }));
        expect(onAdd.mock.calls[0][1]).toMatchObject({ kind: tipo, formato: "tarjeta" });
    });
});
