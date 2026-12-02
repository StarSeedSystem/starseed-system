import { describe, it, expect, vi, afterEach, beforeEach } from "vitest"

afterEach(() => {
    vi.restoreAllMocks()
})

describe("asegurarPerfilPorDefecto", () => {
    it("debe exportar la función", async () => {
        const { asegurarPerfilPorDefecto } = await import("../profiles.ts")
        expect(typeof asegurarPerfilPorDefecto).toBe("function")
    })

    it("debe ser idempotente - no lanza, devuelve null sin sesión", async () => {
        const { asegurarPerfilPorDefecto } = await import("../profiles.ts")
        const result = await asegurarPerfilPorDefecto(null)
        expect(result).toBeNull()
    })
})

describe("profileKindLabel", () => {
    it("retorna etiquetas correctas en español", async () => {
        const { profileKindLabel } = await import("../profiles.ts")
        expect(profileKindLabel("personal")).toBe("Personal")
        expect(profileKindLabel("grupal")).toBe("Grupal")
        expect(profileKindLabel("publico")).toBe("Público")
        expect(profileKindLabel("tematico")).toBe("Temático")
        expect(profileKindLabel("civic")).toBe("Cívico")
        expect(profileKindLabel("artistic")).toBe("Artístico")
        expect(profileKindLabel("professional")).toBe("Profesional")
        expect(profileKindLabel("custom")).toBe("Personalizado")
    })
})

describe("profileKindHint", () => {
    it("retorna pistas correctas en español", async () => {
        const { profileKindHint } = await import("../profiles.ts")
        expect(profileKindHint("personal")).toBe("Tu faceta individual: lo tuyo, a tu ritmo.")
        expect(profileKindHint("grupal")).toBe("Una identidad llevada entre varias cuentas.")
        expect(profileKindHint("publico")).toBe("Cara pública abierta a toda la red.")
        expect(profileKindHint("tematico")).toBe("Centrado en uno o varios temas concretos.")
    })
})