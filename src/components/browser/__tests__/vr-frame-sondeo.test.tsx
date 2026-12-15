import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DatosNavegador } from "@/lib/xr/capacidades";

vi.mock("@/context/appearance-context", () => ({
    useAppearance: () => ({
        config: {
            themeStore: { activeMode: "default" },
            liquidGlass: { enabled: false, applyToUI: false },
        },
    }),
}));

const mockSondear = vi.hoisted(() => vi.fn<() => Promise<DatosNavegador>>());

vi.mock("@/components/xr/shell/sondeo-navegador", () => ({
    sondearNavegador: mockSondear,
}));

import VrArFrame from "../vr-frame";

const BASE: DatosNavegador = {
    ua: "",
    seguro: true,
    tieneXR: false,
    vr: false,
    ar: false,
    ofreceSesion: false,
    tactil: false,
    webgl2: false,
    webgpu: false,
    instalada: false,
};

function datos(extra: Partial<DatosNavegador>): DatosNavegador {
    return { ...BASE, ...extra };
}

function montarMarco() {
    return render(
        <VrArFrame
            url="https://ejemplo.test"
            title="Ejemplo"
            embeddable={false}
            onClose={() => undefined}
        />,
    );
}

beforeEach(() => {
    mockSondear.mockReset();
});

afterEach(() => {
    cleanup();
});

describe("VrArFrame · sondeo común de XR", () => {
    it("ofrece VR cuando el sondeo la confirma y no ofrece AR", async () => {
        mockSondear.mockResolvedValue(datos({ tieneXR: true, vr: true, ar: false }));
        montarMarco();

        expect(await screen.findByText("WebXR VR")).toBeTruthy();
        expect(screen.getByRole("button", { name: /Entrar en VR/i })).toBeTruthy();
        expect(screen.queryByRole("button", { name: /Entrar en AR/i })).toBeNull();
        expect(mockSondear).toHaveBeenCalledTimes(1);
    });

    it("sin WebXR muestra el respaldo y no ofrece entrar", async () => {
        mockSondear.mockResolvedValue(datos({ tieneXR: false }));
        montarMarco();

        expect(await screen.findByText("Sin WebXR")).toBeTruthy();
        expect(screen.queryByRole("button", { name: /Entrar en VR/i })).toBeNull();
        expect(screen.getByText(/no permite incrustarse/i)).toBeTruthy();
    });

    it("un sondeo que rechaza muestra el respaldo sin lanzar", async () => {
        mockSondear.mockRejectedValue(new Error("falló el sondeo"));
        montarMarco();

        expect(await screen.findByText("Sin WebXR")).toBeTruthy();
        expect(screen.getByText(/no permite incrustarse/i)).toBeTruthy();
    });
});
