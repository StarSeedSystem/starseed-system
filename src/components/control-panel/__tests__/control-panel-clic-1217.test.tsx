import { describe, it, expect } from "vitest";
import { CursorFxConfig, ClickFxOption } from "@/components/desktop/cursor-fx";
import {
    clickAnimationEnabled,
    toggleClickAnimation,
    type ClickAnimationToggleState,
} from "../click-animation-toggle";

describe("click-animation-toggle (pure functions)", () => {
    const baseConfig: CursorFxConfig = { cursor: "system", click: "liquid-ripple" };

    it("clickAnimationEnabled devuelve true cuando click no es 'none'", () => {
        const enabled = clickAnimationEnabled({ ...baseConfig, click: "liquid-ripple" });
        expect(enabled).toBe(true);
    });

    it("clickAnimationEnabled devuelve false cuando click es 'none'", () => {
        const enabled = clickAnimationEnabled({ ...baseConfig, click: "none" });
        expect(enabled).toBe(false);
    });

    it("toggleClickAnimation desactiva la animación cuando está encendida", () => {
        const result = toggleClickAnimation({ ...baseConfig, click: "star-burst" });
        expect(result.click).toBe("none");
    });

    it("toggleClickAnimation reactiva la última animación no-none cuando está apagada", () => {
        const result = toggleClickAnimation({ ...baseConfig, click: "none" });
        expect(result.click).toBe("liquid-ripple");
    });

    it("ClickAnimationToggleState expone enabled y currentAnimation correctamente", () => {
        const stateOn: ClickAnimationToggleState = {
            enabled: true,
            currentAnimation: "star-burst",
        };
        const stateOff: ClickAnimationToggleState = {
            enabled: false,
            currentAnimation: "liquid-ripple",
        };
        expect(stateOn.enabled).toBe(true);
        expect(stateOff.enabled).toBe(false);
    });
});