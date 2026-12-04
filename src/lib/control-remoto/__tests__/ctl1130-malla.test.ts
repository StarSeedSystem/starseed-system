import { describe, it, expect } from "vitest";
import { esModoMalla, GRACIA_MALLA_MS } from "../fuente-pantalla";

describe("esModoMalla", () => {
    it("debe activar malla en linux sin webrtc", () => {
        expect(esModoMalla("linux", false)).toBe(true);
    });

    it("no debe activar malla en linux con webrtc", () => {
        expect(esModoMalla("linux", true)).toBe(false);
    });

    it("no debe activar malla en macos sin webrtc", () => {
        expect(esModoMalla("macos", false)).toBe(false);
    });
});
