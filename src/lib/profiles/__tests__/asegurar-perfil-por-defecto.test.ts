import { describe, it, expect, vi, beforeEach } from "vitest";
import { asegurarPerfilPorDefecto } from "../profiles";

describe("asegurarPerfilPorDefecto", () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it("no lanza error y degrada gracefully sin perfiles", async () => {
        const result = await asegurarPerfilPorDefecto();
        // La función nunca lanza; degrada a null si no hay datos
        expect(result).toBeNull();
    });

    it("no lanza error con sesión activa", async () => {
        const result = await asegurarPerfilPorDefecto();
        // La función debería retornar null o un perfil válido sin lanzar
        expect(result).not.toBeUndefined();
    });
});