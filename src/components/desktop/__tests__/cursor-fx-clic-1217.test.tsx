import { describe, expect, it } from "vitest";
import {
    CLICK_FX_DURATION_MS,
    CLICK_FX_TTL_MS,
    CLEANUP_BUFFER_MS,
    cleanupTimeoutMs,
    cssDuration,
    CONTAINER_STYLE,
    verifyTimingConsistency,
    type ClickFxKind,
} from "@/lib/desktop/cursor-fx-timing";
import { sonAnimacionesClicHabilitadas, type CursorFxConfig } from "@/components/desktop/cursor-fx";

const KINDS: ClickFxKind[] = ["liquid-ripple", "star-burst", "neon-bubble"];

describe("cursor-fx timing constants", () => {
    it("TTL is greater than or equal to animation duration for all kinds", () => {
        for (const kind of KINDS) {
            expect(CLICK_FX_TTL_MS[kind]).toBeGreaterThanOrEqual(CLICK_FX_DURATION_MS[kind]);
        }
    });

    it("cleanupTimeoutMs returns TTL + buffer", () => {
        for (const kind of KINDS) {
            expect(cleanupTimeoutMs(kind)).toBe(CLICK_FX_TTL_MS[kind] + CLEANUP_BUFFER_MS);
        }
    });

    it("cssDuration returns correct seconds string with 2 decimals", () => {
        expect(cssDuration("liquid-ripple")).toBe("0.72s");
        expect(cssDuration("star-burst")).toBe("0.68s");
        expect(cssDuration("neon-bubble")).toBe("0.82s");
    });

    it("CONTAINER_STYLE allows animations to complete without clipping (overflow: visible)", () => {
        expect(CONTAINER_STYLE.overflow).toBe("visible");
        expect(CONTAINER_STYLE.pointerEvents).toBe("none");
        expect(CONTAINER_STYLE.position).toBe("fixed");
        expect(CONTAINER_STYLE.inset).toBe(0);
        expect(CONTAINER_STYLE.zIndex).toBe(2147483647);
    });

    it("verifyTimingConsistency does not throw when TTL >= duration", () => {
        expect(() => verifyTimingConsistency()).not.toThrow();
    });
});

describe("sonAnimacionesClicHabilitadas", () => {
    it("returns true when click option is not 'none'", () => {
        expect(sonAnimacionesClicHabilitadas({ cursor: "system", click: "liquid-ripple" })).toBe(true);
        expect(sonAnimacionesClicHabilitadas({ cursor: "system", click: "star-burst" })).toBe(true);
        expect(sonAnimacionesClicHabilitadas({ cursor: "system", click: "neon-bubble" })).toBe(true);
    });

    it("returns false when click option is 'none'", () => {
        expect(sonAnimacionesClicHabilitadas({ cursor: "system", click: "none" })).toBe(false);
    });

    it("returns true with undefined config (uses default)", () => {
        expect(sonAnimacionesClicHabilitadas(undefined as unknown as CursorFxConfig)).toBe(true);
    });
});
