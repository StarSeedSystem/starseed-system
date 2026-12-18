import { CursorFxConfig, ClickFxOption } from "@/components/desktop/cursor-fx";

export interface ClickAnimationToggleState {
    enabled: boolean;
    currentAnimation: Exclude<ClickFxOption, "none">;
}

const DEFAULT_ANIMATION: Exclude<ClickFxOption, "none"> = "liquid-ripple";

export function clickAnimationEnabled(config: CursorFxConfig): boolean {
    return config.click !== "none";
}

export function getClickAnimationToggleState(config: CursorFxConfig): ClickAnimationToggleState {
    return {
        enabled: clickAnimationEnabled(config),
        currentAnimation: config.click !== "none" ? config.click : DEFAULT_ANIMATION,
    };
}

export function toggleClickAnimation(config: CursorFxConfig): Partial<CursorFxConfig> {
    if (config.click !== "none") {
        return { click: "none" };
    }
    return { click: DEFAULT_ANIMATION };
}