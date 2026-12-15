import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import React from "react";
import { render, screen } from "@testing-library/react";

import { ProfileHeader } from "../profile-header";

const mockAdn = {
    id: "adn-123",
    kind: "avatar-adn" as const,
    title: "Test Avatar",
    url: undefined,
    origin: "avatar",
    savedAt: 1_000_000_000,
    rev: 1,
    visibilidad: "privado" as const,
    raw: JSON.stringify({
        v: 1,
        id: "adn-123",
        nombre: "Test Avatar",
        dueno: { tipo: "perfil", id: "user-1" },
        base: { tipo: "orbe" },
        esqueleto: { tipo: "ninguno", articulaciones: 0 },
        morfologia: {},
        materiales: {},
        piezas: [],
        expresionBase: {},
        aura: { tono: 260, intensidad: 0.6, ligadaEmocion: true },
        movimiento: { energia: 0.5, amplitud: 0.5, ritmo: 0.5, postura: 0.5 },
        visibilidad: "privado",
        procedencia: [],
        rev: 1,
    }),
};

vi.mock("@/context/account-context", () => ({
    useAccount: () => ({ user: null, profile: null, loading: false }),
}));

vi.mock("@/context/appearance-context", () => ({
    AppearanceProvider: ({ children }: { children: any }) => <>{children}</>,
    useAppearance: () => ({ config: { themeStore: { activeMode: "light" } } }),
}));

vi.mock("@/lib/avatares/adaptadores/almacen-adn", () => ({
    adnActualDeDueno: vi.fn().mockReturnValue(mockAdn),
}));

describe("ProfileHeader · avatar con ADN", () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it("renderiza avatar cuando hay avatar3d con URL", () => {
        const profileData = {
            user_id: "user-1",
            profile_id: undefined,
            name: "Test User",
            handle: "@testuser",
            bio: "",
            avatar: "",
            cover: "",
            isUser: true,
            pageType: "personal",
            avatar3d: { url: "https://example.com/model.glb" },
        };

        const { rerender } = render(<ProfileHeader profileData={profileData} />);

        const pulseAnimation = screen.getByRole("img", {
            name: /avatar/,
        });

        expect(pulseAnimation).toBeInTheDocument();
    });

    it("adnActualDeDueno se llama con dueno {tipo: 'perfil', id}", () => {
        const profileData = {
            user_id: "user-1",
            profile_id: undefined,
            name: "Test User",
            handle: "@testuser",
            bio: "",
            avatar: "",
            cover: "",
            isUser: true,
            pageType: "personal",
            avatar3d: { url: "https://example.com/model.glb" },
        };

        render(<ProfileHeader profileData={profileData} />);

        const adnCall = vi.mocked(adnActualDeDueno).mock.calls[0][0];
        expect(adnCall).toEqual(
            expect.objectContaining({ tipo: "perfil", id: "user-1" })
        );
    });

    it("no renderiza animate-pulse cuando no hay GLB", () => {
        const profileData = {
            user_id: "user-1",
            profile_id: undefined,
            name: "Test User",
            handle: "@testuser",
            bio: "",
            avatar: "",
            cover: "",
            isUser: true,
            pageType: "personal",
            avatar3d: undefined,
        };

        render(<ProfileHeader profileData={profileData} />);

        const pulseElements = screen.getAllByRole("img", {
            name: /avatar/,
        });

        const hasAnimatePulse = pulseElements.some((el) =>
            el.getAttribute("style")?.includes("animate-pulse")
        );

        expect(hasAnimatePulse).toBeFalsy();
    });
});
