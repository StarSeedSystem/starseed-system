/**
 * FOR1221A · «Control directo» en el dock
 * ─────────────────────────────────────────────────────────────────────────────
 * Monta el dock de verdad con la función «Control directo» visible y comprueba que
 * está habilitada y que abre LA MISMA sesión que el orbe (el controlador compartido),
 * con el origen «dock».
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, fireEvent, cleanup, waitFor } from "@testing-library/react";

vi.mock("next/navigation", () => ({
    useRouter: () => ({ push: vi.fn() }),
    usePathname: () => "/hub",
}));
vi.mock("@/context/perimeter-context", () => ({
    usePerimeter: () => ({ activeEdge: "anchor", setActiveEdge: vi.fn() }),
}));
vi.mock("@/context/appearance-context", () => ({
    useAppearance: () => ({ config: { trinity: { dockBehavior: "always-visible", dockDensity: "comfortable" } } }),
}));
vi.mock("@/lib/ui/rito-activo", () => ({ useRitoActivo: () => false }));
vi.mock("@/components/ui/confirm-dialog", () => ({ useConfirm: () => async () => true }));
vi.mock("../../trinity-fab", () => ({ TrinityFab: () => null }));
vi.mock("../iconos/montaje-iconos-dock", () => ({ default: () => null }));
vi.mock("@/components/dashboard/apps/app-catalog", () => ({
    APP_CATALOG: [{ id: "mensajes", description: "Mensajería de StarSeed.", open: { route: "/messages" } }],
}));

import { OmniDock } from "../../omni-dock";
import { ControladorControlUI, __fijarControlDirectoUI } from "@/lib/control-directo/control-ui";
import { CONFIG_DEFAULTS, FUNCIONES_DEFAULTS_VERSION, FUNCIONES_STORAGE_KEY, toFuncionesPayload } from "@/lib/dock/funciones-basicas";

function entorno() {
    Object.defineProperty(window, "matchMedia", {
        writable: true,
        configurable: true,
        value: vi.fn().mockImplementation((q: string) => ({
            matches: q.includes("fine") || q.includes("hover"),
            media: q,
            onchange: null,
            addListener: vi.fn(),
            removeListener: vi.fn(),
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
            dispatchEvent: vi.fn(),
        })),
    });
}

let controlador: ControladorControlUI;

beforeEach(() => {
    cleanup();
    localStorage.clear();
    entorno();
    const config = CONFIG_DEFAULTS.map((c) => (c.id === "control-directo" ? { ...c, visible: true } : { ...c }));
    localStorage.setItem(FUNCIONES_STORAGE_KEY, JSON.stringify(toFuncionesPayload(config, FUNCIONES_DEFAULTS_VERSION)));
    controlador = new ControladorControlUI({ leerAjustes: undefined });
    __fijarControlDirectoUI(controlador);
});
afterEach(() => {
    __fijarControlDirectoUI(null);
    vi.restoreAllMocks();
});

describe("OmniDock · Control directo (FOR1221A)", () => {
    it("la función está habilitada, dice qué hace y abre la sesión compartida desde el dock", async () => {
        render(<OmniDock />);
        const boton = await waitFor(() => {
            const b = document.querySelector<HTMLButtonElement>('[data-funcion-rapida="control-directo"]');
            expect(b).toBeTruthy();
            return b!;
        });
        expect(boton.getAttribute("aria-disabled")).toBeNull();
        expect(boton.getAttribute("aria-label")).toMatch(/Control directo de Astraura/);
        expect(controlador.getSnapshot().abierta).toBe(false);
        fireEvent.click(boton);
        expect(controlador.getSnapshot().abierta).toBe(true);
        expect(controlador.getSnapshot().origen).toBe("dock");
    });
});
