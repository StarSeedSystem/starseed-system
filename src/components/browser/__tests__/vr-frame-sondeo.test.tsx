import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, cleanup, waitFor } from "@testing-library/react";

vi.mock("@/context/appearance-context", () => ({
    useAppearance: () => ({ config: { themeStore: { activeMode: "primary" } } }),
}));

const mockSondear = vi.fn();
vi.mock("@/components/xr/shell/sondeo-navegador", () => ({
    sondearNavegador: () => mockSondear(),
}));

import VrArFrame from "../vr-frame";

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

describe("VrArFrame - sondeo", () => {
    it("refleja soporte VR sí y AR no cuando el sondeo devuelve {tieneXR: true, vr: true, ar: false}", async () => {
        mockSondear.mockResolvedValue({
            ua: "test-ua",
            seguro: true,
            tieneXR: true,
            vr: true,
            ar: false,
            ofreceSesion: false,
            tactil: false,
            webgl2: true,
            webgpu: false,
            instalada: false,
        });

        render(
            <VrArFrame
                url="https://example.com"
                title="Ejemplo VR"
                embeddable={true}
                onClose={() => {}}
            />
        );

        await waitFor(() => {
            expect(screen.getByText("WebXR VR")).toBeDefined();
        });
        expect(screen.queryByText("Sin WebXR")).toBeNull();
        expect(screen.getByText("Entrar en VR")).toBeDefined();
    });

    it("refleja el resultado de sin soporte cuando tieneXR es falso", async () => {
        mockSondear.mockResolvedValue({
            ua: "test-ua",
            seguro: true,
            tieneXR: false,
            vr: false,
            ar: false,
            ofreceSesion: false,
            tactil: false,
            webgl2: false,
            webgpu: false,
            instalada: false,
        });

        render(
            <VrArFrame
                url="https://example.com"
                title="Ejemplo sin XR"
                embeddable={true}
                onClose={() => {}}
            />
        );

        await waitFor(() => {
            expect(screen.getByText("Sin WebXR")).toBeDefined();
        });
        expect(screen.queryByText("WebXR VR")).toBeNull();
        expect(screen.queryByText("Entrar en VR")).toBeNull();
    });

    it("maneja soporte AR cuando vr es falso y ar es verdadero", async () => {
        mockSondear.mockResolvedValue({
            ua: "test-ua",
            seguro: true,
            tieneXR: true,
            vr: false,
            ar: true,
            ofreceSesion: false,
            tactil: false,
            webgl2: true,
            webgpu: false,
            instalada: false,
        });

        render(
            <VrArFrame
                url="https://example.com"
                title="Ejemplo AR"
                embeddable={true}
                onClose={() => {}}
            />
        );

        await waitFor(() => {
            expect(screen.getByText("WebXR AR")).toBeDefined();
        });
        expect(screen.getByText("Entrar en AR")).toBeDefined();
    });
});
