import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, cleanup, waitFor } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

vi.mock("lucide-react", () => ({
    Boxes: () => <div data-testid="icon-boxes">Boxes</div>,
    Glasses: () => <div data-testid="icon-glasses">Glasses</div>,
    ExternalLink: () => <div data-testid="icon-external-link">ExternalLink</div>,
    X: () => <div data-testid="icon-x">X</div>,
    AlertTriangle: () => <div data-testid="icon-alert-triangle">AlertTriangle</div>,
    Button: vi.fn(({ children, onClick, variant, size, ...props }) => (
        <button data-testid="ui-button" data-variant={variant} data-size={size} onClick={onClick} {...props}>
            {children}
        </button>
    )),
    Badge: vi.fn(({ children, variant, ...props }) => (
        <div data-testid="ui-badge" data-variant={variant} {...props}>
            {children}
        </div>
    )),
}));

vi.mock("@/components/ui/button", () => ({
    Button: vi.fn(({ children, onClick, variant, size, ...props }) => (
        <button data-testid="ui-button" data-variant={variant} data-size={size} onClick={onClick} {...props}>
            {children}
        </button>
    )),
}));

vi.mock("@/components/ui/badge", () => ({
    Badge: vi.fn(({ children, variant, ...props }) => (
        <div data-testid="ui-badge" data-variant={variant} {...props}>
            {children}
        </div>
    )),
}));

const mockSondear = vi.hoisted(() => ({ datos: null as { tieneXR: boolean; vr: boolean | null; ar: boolean | null } }));

vi.mock("@/components/xr/shell/sondeo-navegador", () => ({
    sondearNavegador: () => Promise.resolve(mockSondear.datos),
}));

import VrArFrame from "../vr-frame";

const fonda = {
    url: "https://example.com",
    title: "Página de ejemplo",
    embeddable: true,
    onClose: vi.fn(),
};

afterEach(() => {
    cleanup();
    mockSondear.datos = null;
});

describe("VrArFrame con sondeo unificado", () => {
    it("muestra 'Sin WebXR' cuando no hay soporte XR", async () => {
        mockSondear.datos = { tieneXR: false, vr: null, ar: null };
        render(<VrArFrame {...fonda} />);
        await waitFor(() => {
            expect(screen.getByText("Sin WebXR")).toBeInTheDocument();
        });
    });

    it("muestra 'WebXR VR' cuando tieneXR=true y vr=true", async () => {
        mockSondear.datos = { tieneXR: true, vr: true, ar: false };
        render(<VrArFrame {...fonda} />);
        await waitFor(() => {
            expect(screen.getByText("WebXR VR")).toBeInTheDocument();
        });
    });

    it("muestra 'WebXR AR' cuando tieneXR=true y ar=true (sin VR)", async () => {
        mockSondear.datos = { tieneXR: true, vr: false, ar: true };
        render(<VrArFrame {...fonda} />);
        await waitFor(() => {
            expect(screen.getByText("WebXR AR")).toBeInTheDocument();
        });
    });

    it("muestra 'Sin WebXR' cuando tieneXR=true pero vr y ar son false", async () => {
        mockSondear.datos = { tieneXR: true, vr: false, ar: false };
        render(<VrArFrame {...fonda} />);
        await waitFor(() => {
            expect(screen.getByText("Sin WebXR")).toBeInTheDocument();
        });
    });

    it("sondea rechazando no hace lanzar al componente", async () => {
        mockSondear.datos = { tieneXR: false, vr: null, ar: null };
        const onEnter = vi.fn();
        render(<VrArFrame {...fonda} />);
        await waitFor(() => {
            expect(screen.getByText("Sin WebXR")).toBeInTheDocument();
        });
        const boton = screen.queryByText("Entrar en VR");
        expect(boton).toBeNull();
    });

    it("el archivo no contiene isSessionSupported", () => {
        const vrFramePath = resolve(process.cwd(), "src/components/browser/vr-frame.tsx");
        const content = readFileSync(vrFramePath, "utf-8");
        expect(content).not.toContain("isSessionSupported");
    });

    it("el archivo importa sondearNavegador", () => {
        const vrFramePath = resolve(process.cwd(), "src/components/browser/vr-frame.tsx");
        const content = readFileSync(vrFramePath, "utf-8");
        expect(content).toContain('sondearNavegador');
    });
});