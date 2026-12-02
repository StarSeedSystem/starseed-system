import { describe, it, expect } from "vitest";
import { asegurarPerfilPorDefecto } from "../profiles";

describe("asegurarPerfilPorDefecto", () => {
    it("no lanza error y maneja simulación correctamente", async () => {
        await expect(asegurarPerfilPorDefecto()).resolves.not.toThrow();
    });
});
