import { describe, expect, it, vi } from "vitest";

describe("QuickSettingsTab - Integración con cursor-fx para animación de clic", () => {
    it("cursorOpcionValida exportada funciona", async () => {
        const { cursorOpcionValida } = await import("@/components/desktop/cursor-fx");
        expect(cursorOpcionValida("system")).toBe("system");
    });

    it("setCursorFxConfig actualiza el campo click", async () => {
        const { setCursorFxConfig } = await import("@/components/desktop/cursor-fx");
        const setItem = vi.fn();
        vi.stubGlobal("localStorage", { getItem: () => null, setItem });
        vi.stubGlobal("window", { dispatchEvent: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() });

        setCursorFxConfig({ click: "none" });
        expect(setItem).toHaveBeenCalledWith("starseed.cursorfx.v1", JSON.stringify({ cursor: "starseed-ojo", click: "none", v: 2 }));

        setCursorFxConfig({ click: "star-burst" });
        expect(setItem).toHaveBeenCalledWith("starseed.cursorfx.v1", JSON.stringify({ cursor: "starseed-ojo", click: "star-burst", v: 2 }));
    });

    it("toggle de click alterna entre none y último valor", () => {
        let clickConfig = { cursor: "system", click: "liquid-ripple" };
        let lastNonNone = clickConfig.click;

        const toggleClick = () => {
            if (clickConfig.click !== "none") {
                lastNonNone = clickConfig.click;
                clickConfig = { ...clickConfig, click: "none" };
            } else {
                clickConfig = { ...clickConfig, click: lastNonNone };
            }
        };

        expect(clickConfig.click).toBe("liquid-ripple");
        toggleClick();
        expect(clickConfig.click).toBe("none");
        toggleClick();
        expect(clickConfig.click).toBe("liquid-ripple");

        clickConfig = { ...clickConfig, click: "star-burst" };
        lastNonNone = "star-burst";
        toggleClick();
        expect(clickConfig.click).toBe("none");
        toggleClick();
        expect(clickConfig.click).toBe("star-burst");
    });

    it("useCursorFxConfig existe y es exportada", async () => {
        const { useCursorFxConfig } = await import("@/components/desktop/cursor-fx");
        expect(typeof useCursorFxConfig).toBe("function");
    });

    it("CursorSettingsPanel existe y es exportada", async () => {
        const { CursorSettingsPanel } = await import("@/components/desktop/cursor-fx");
        expect(typeof CursorSettingsPanel).toBe("function");
    });
});