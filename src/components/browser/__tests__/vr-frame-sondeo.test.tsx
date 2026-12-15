import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { AppearanceProvider } from "@/context/appearance-context";

const mockSondear = vi.hoisted(() => ({ datos: null as { tieneXR: boolean; vr: boolean | null; ar: boolean | null; ofreceSesion: boolean } | null }));

vi.mock("@/components/xr/shell/sondeo-navegador", () => ({
    sondearNavegador: () => Promise.resolve(mockSondear.datos),
}));

import VrArFrame from "../vr-frame";

const renderFrame = () => render(<AppearanceProvider><VrArFrame url="https://example.com" title="Ejemplo" embeddable={true} onClose={() => {}} /></AppearanceProvider>);

describe("VrArFrame", () => {
    afterEach(() => {
        cleanup();
        mockSondear.datos = null;
    });

    it("muestra 'Sin WebXR' cuando no hay soporte XR", async () => {
        mockSondear.datos = { tieneXR: false, vr: null, ar: null, ofreceSesion: false };
        renderFrame();
        expect(await screen.findByText("Sin WebXR")).toBeInTheDocument();
    });

    it("ofrrece entrar en VR cuando el sondeo indica vr disponible", async () => {
        mockSondear.datos = { tieneXR: true, vr: true, ar: false, ofreceSesion: true };
        renderFrame();
        expect(await screen.findByText("WebXR VR")).toBeInTheDocument();
        expect(screen.getByText("Entrar en VR")).toBeInTheDocument();
    });

    it("muestra AR pero no VR cuando solo AR está disponible", async () => {
        mockSondear.datos = { tieneXR: true, vr: false, ar: true, ofreceSesion: false };
        renderFrame();
        expect(await screen.findByText("WebXR AR")).toBeInTheDocument();
        expect(screen.getByText("Entrar en AR")).toBeInTheDocument();
    });

    it("no muestra botón de entrada cuando VR y AR son false", () => {
        mockSondear.datos = { tieneXR: true, vr: false, ar: false, ofreceSesion: false };
        renderFrame();
        expect(screen.queryByText("Entrar en VR")).toBeNull();
        expect(screen.queryByText("Entrar en AR")).toBeNull();
    });
});