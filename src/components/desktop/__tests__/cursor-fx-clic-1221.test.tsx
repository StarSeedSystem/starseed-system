// CLK1221C — La animación del clic se ve entera: ningún efecto se borra antes de que
// termine su última capa (el anillo 3 de «liquid-ripple» acaba a los 890 ms) y la capa
// va encima de ventanas y diálogos.
import React from "react";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import {
    CLICK_FX_LAYERS,
    CLICK_FX_Z_INDEX,
    RIPPLE_RING_DELAYS_MS,
    clickFxEndMs,
    cleanupTimeoutMs,
    type ClickFxKind,
} from "@/lib/desktop/cursor-fx-timing";
import { CursorFxHost } from "@/components/desktop/cursor-fx";

const KINDS: ClickFxKind[] = ["liquid-ripple", "star-burst", "neon-bubble"];

describe("tiempos de las capas del clic", () => {
    it("el nodo vive hasta que termina la última capa de cada efecto", () => {
        for (const kind of KINDS) {
            for (const capa of CLICK_FX_LAYERS[kind]) {
                expect(cleanupTimeoutMs(kind)).toBeGreaterThanOrEqual(capa.delayMs + capa.durationMs);
            }
        }
    });

    it("el anillo exterior de la onda líquida termina a los 890 ms", () => {
        expect(RIPPLE_RING_DELAYS_MS[2]).toBe(170);
        expect(clickFxEndMs("liquid-ripple")).toBe(890);
        expect(cleanupTimeoutMs("liquid-ripple")).toBeGreaterThan(890);
    });
});

describe("CursorFxHost pinta el clic entero y encima de todo", () => {
    beforeEach(() => {
        vi.useFakeTimers();
        // Estas pruebas miden la onda líquida (desde CUR1221A el de fábrica es el parpadeo).
        localStorage.setItem("starseed.cursorfx.v1", JSON.stringify({ cursor: "system", click: "liquid-ripple", v: 2 }));
        if (!window.matchMedia) {
            Object.defineProperty(window, "matchMedia", {
                configurable: true,
                value: () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }),
            });
        }
    });
    afterEach(() => {
        cleanup();
        vi.useRealTimers();
        localStorage.removeItem("starseed.cursorfx.v1");
    });

    it("los tres anillos siguen montados a los 880 ms y se van al terminar", () => {
        const { container } = render(<CursorFxHost />);
        act(() => {
            window.dispatchEvent(new MouseEvent("pointerdown", { clientX: 120, clientY: 80, button: 0, bubbles: true }));
        });
        expect(container.querySelectorAll(".ss-cfx-ring").length).toBe(3);
        act(() => {
            vi.advanceTimersByTime(880);
        });
        expect(container.querySelectorAll(".ss-cfx-ring").length).toBe(3);
        act(() => {
            vi.advanceTimersByTime(cleanupTimeoutMs("liquid-ripple") - 880 + 5);
        });
        expect(container.querySelectorAll(".ss-cfx-ring").length).toBe(0);
    });

    it("la capa va encima de ventanas y diálogos y no captura eventos", () => {
        const { container } = render(<CursorFxHost />);
        const capa = container.querySelector("[data-cursor-fx-capa]") as HTMLElement;
        expect(capa).toBeTruthy();
        expect(Number(capa.style.zIndex)).toBe(CLICK_FX_Z_INDEX);
        expect(capa.style.pointerEvents).toBe("none");
        expect(capa.className).not.toContain("z-[200]");
    });
});
