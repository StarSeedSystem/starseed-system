// REP-inukaasith-twindesk — La forma de usar el ratón en todo el sistema se elige sola en cada aparato.
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CursorOrillasPanel } from "../cursor-orillas-panel";
import { TWINDESK_WEB_LOCAL, entornoSistema, esEquipo, planSistema } from "@/lib/desktop/cursor-paso/sistema-entero";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1";
const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36";

afterEach(() => vi.restoreAllMocks());

describe("planSistema", () => {
    it.each([["macos", "#mac"], ["windows", "#windows"], ["linux", "#linux"], ["android", "#android"]] as const)(
        "en %s propone su programa y dice cuánto ocupa", (os, ancla) => {
            const p = planSistema({ os }, []);
            expect(p.modo).toBe("programa");
            expect(p.enlace?.url.endsWith(ancla)).toBe(true);
            expect(p.descarga).toMatch(/MB/);
        });

    it("en iPhone usa el navegador con un ordenador propio y lo nombra", () => {
        const p = planSistema({ os: "ios" }, ["Mac de casa"]);
        expect(p.modo).toBe("navegador");
        expect(p.enlace?.url).toBe(TWINDESK_WEB_LOCAL);
        expect(p.pasos[0]).toContain("Mac de casa");
    });

    it("sin otro ordenador lo explica y no ofrece un enlace que fallaría", () => {
        for (const os of ["ios", "unknown"] as const) {
            const p = planSistema({ os }, []);
            expect(p.modo).toBe("sin-equipo");
            expect(p.enlace).toBeNull();
        }
    });

    it("un Chromebook o un televisor no reciben el programa de Linux o Android", () => {
        const cros = entornoSistema("linux", "Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) Chrome/140.0");
        expect(planSistema(cros, ["PC"]).modo).toBe("navegador");
        expect(planSistema(entornoSistema("linux", "Mozilla/5.0 (SMART-TV; Linux; Tizen 7.0)"), ["PC"]).modo).toBe("navegador");
        expect(planSistema(entornoSistema("windows", WINDOWS), []).modo).toBe("programa");
    });

    it("un televisor con Android recibe su app aunque se anuncie como SmartTV", () => {
        const tele = entornoSistema("android", "Mozilla/5.0 (Linux; Android 12; SmartTV) AppleWebKit/537.36 Chrome/120.0 Safari/537.36");
        expect(planSistema(tele, ["PC"]).modo).toBe("programa");
    });

    it("solo un ordenador sirve de equipo", () => {
        expect(["desktop", "laptop", "mobile", "tablet", "server", undefined].map((k) => esEquipo(k))).toEqual([true, true, false, false, false, false]);
    });

    it("la plataforma corrige el tipo: PC táctil sí; Chromebook, iPad que se anuncia como Mac y teléfono no", () => {
        expect(esEquipo("tablet", "Windows")).toBe(true);
        expect(esEquipo("desktop", "otro")).toBe(false);
        expect(esEquipo("tablet", "macOS")).toBe(false);
        expect(esEquipo("desktop", "Android")).toBe(false);
        expect(esEquipo("laptop", "Linux")).toBe(true);
    });
});

describe("el panel de las orillas", () => {
    const mirar = async (agente: string, kind: string) => {
        vi.spyOn(navigator, "userAgent", "get").mockReturnValue(agente);
        const cargar = async () => [{ id: "yo", name: "Este", kind: "desktop", isThisDevice: true }, { id: "n-2", name: "Torre", kind }];
        render(<CursorOrillasPanel aparato="yo" cargar={cargar} />);
        await screen.findAllByRole("option", { name: "Torre" });
    };

    it("en Windows enlaza la descarga oficial, plegada y sin abrir nada", async () => {
        const abrir = vi.spyOn(window, "open").mockReturnValue(null);
        await mirar(WINDOWS, "mobile");
        expect(screen.getByText("Abrir la página de descarga").closest("a")?.getAttribute("href")).toContain("twindesk.org/download/#windows");
        expect(screen.getByText("Abrir la página de descarga").closest("details")?.open).toBe(false);
        expect(abrir).not.toHaveBeenCalled();
    });

    it("en iPhone ofrece twindesk.local solo si la cuenta tiene un ordenador", async () => {
        await mirar(IPHONE, "desktop");
        expect(screen.getByText("Abrir twindesk.local").closest("a")?.getAttribute("href")).toBe(TWINDESK_WEB_LOCAL);
    });

    it("en iPhone sin ordenador explica qué falta", async () => {
        await mirar(IPHONE, "tablet");
        expect(screen.queryByText("Abrir twindesk.local")).toBeNull();
        expect(screen.getByText(/necesita un ordenador tuyo/)).toBeTruthy();
    });

    it("en iPhone no cuenta un Chromebook como ordenador", async () => {
        vi.spyOn(navigator, "userAgent", "get").mockReturnValue(IPHONE);
        const cargar = async () => [{ id: "cb", name: "Chromebook", kind: "desktop", capabilities: { platform: "otro" } }];
        render(<CursorOrillasPanel aparato="yo" cargar={cargar} />);
        expect(await screen.findByText(/aún no tiene otro/)).toBeTruthy();
        expect(screen.queryByText("Abrir twindesk.local")).toBeNull();
    });

    it("en iPhone cuenta también el ordenador cuyas orillas se están editando", async () => {
        vi.spyOn(navigator, "userAgent", "get").mockReturnValue(IPHONE);
        const cargar = async () => [{ id: "yo", name: "iPhone", kind: "mobile", isThisDevice: true }, { id: "mac", name: "Mac de casa", kind: "desktop" }];
        render(<CursorOrillasPanel aparato="mac" cargar={cargar} />);
        expect(await screen.findByText("Abrir twindesk.local")).toBeTruthy();
        expect(screen.getByText(/Mac de casa/)).toBeTruthy();
    });

    it("si la lista no se puede leer, no afirma que falte un ordenador", async () => {
        vi.spyOn(navigator, "userAgent", "get").mockReturnValue(IPHONE);
        const cargar = async () => { throw new Error("sin red"); };
        render(<CursorOrillasPanel aparato="yo" cargar={cargar} />);
        expect(await screen.findByText(/Todavía no se ha podido ver/)).toBeTruthy();
        expect(screen.queryByText(/aún no tiene otro/)).toBeNull();
    });
});
