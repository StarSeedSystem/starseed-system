/**
 * StarSeed OS — Click FX Timing Constants
 * ---------------------------------------
 * Single source of truth for click animation durations and TTLs.
 * Used by both the CSS (via template literal interpolation) and the React cleanup logic.
 * Pure module — no side effects, no React, no DOM.
 */

export type ClickFxKind = "liquid-ripple" | "star-burst" | "neon-bubble";

/** Animation duration in milliseconds (matches CSS @keyframes duration). */
export const CLICK_FX_DURATION_MS: Record<ClickFxKind, number> = {
    "liquid-ripple": 720,
    "star-burst": 680,
    "neon-bubble": 820,
} as const;

/**
 * Time-to-live for the React effect node (ms).
 * Must be >= animation duration so the element stays mounted until the animation completes.
 * We add a small buffer to account for browser paint timing.
 */
export const CLICK_FX_TTL_MS: Record<ClickFxKind, number> = {
    "liquid-ripple": 750,
    "star-burst": 700,
    "neon-bubble": 850,
} as const;

/**
 * Cleanup timeout = TTL + buffer.
 * The buffer ensures the animation has fully completed (including `forwards` fill)
 * before the React node is unmounted.
 */
export const CLEANUP_BUFFER_MS = 80;

export function cleanupTimeoutMs(kind: ClickFxKind): number {
    return CLICK_FX_TTL_MS[kind] + CLEANUP_BUFFER_MS;
}

/** CSS animation duration string (e.g., "0.72s") for use in template literals. */
export function cssDuration(kind: ClickFxKind): string {
    return `${(CLICK_FX_DURATION_MS[kind] / 1000).toFixed(2)}s`;
}

/** Container style that allows animations to complete without clipping. */
export const CONTAINER_STYLE = {
    position: "fixed" as const,
    inset: 0,
    zIndex: 200,
    pointerEvents: "none" as const,
    // NO overflow-hidden: animations must be free to extend beyond viewport edges
    overflow: "visible" as const,
} as const;

/** Verify that TTL >= duration for all kinds (compile-time check via test). */
export function verifyTimingConsistency(): void {
    for (const kind of ["liquid-ripple", "star-burst", "neon-bubble"] as ClickFxKind[]) {
        if (CLICK_FX_TTL_MS[kind] < CLICK_FX_DURATION_MS[kind]) {
            throw new Error(
                `TTL (${CLICK_FX_TTL_MS[kind]}ms) < duration (${CLICK_FX_DURATION_MS[kind]}ms) for ${kind}`
            );
        }
    }
}
