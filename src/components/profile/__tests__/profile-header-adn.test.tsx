import { describe, it, expect, vi, afterEach } from "vitest";
import React from "react";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";

vi.mock("@/components/avatares/avatar-vivo", () => ({
    AvatarVivo: () => <div data-testid="avatar-vivo" />,
}));
vi.mock("@/components/profile/avatar-3d", () => ({
    Avatar3DVisor: () => <div data-testid="avatar-3d" />,
}));
vi.mock("@/components/profile/profile-stats-blocks", () => ({ ProfileStatsBlocks: () => null }));
vi.mock("@/components/profile/foto-con-marco", () => ({ FotoConMarco: () => null }));
vi.mock("@/lib/avatares/adaptadores/almacen-adn", () => ({
    adnActualDeDueno: () => null,
    parseAdnEntry: async (e: { raw: string }) => JSON.parse(e.raw),
}));

import { ProfileHeader } from "../profile-header";

const base = { user_id: "u1", name: "Ana", handle: "@ana", bio: "", avatar: "", cover: "" };
const conGlb = { ...base, avatar3d: { url: "https://x/a.glb" } };
const entrada = { raw: JSON.stringify({ id: "a1" }) } as never;

afterEach(cleanup);

describe("ProfileHeader · ADN de avatar vivo", () => {
    it("pinta AvatarVivo y no el visor GLB si hay ADN", async () => {
        render(<ProfileHeader profileData={conGlb} leerAdn={() => entrada} />);
        await waitFor(() => expect(screen.getByTestId("avatar-vivo")).toBeInTheDocument());
        expect(screen.queryByTestId("avatar-3d")).toBeNull();
    });

    it("mantiene el visor GLB si el lector devuelve null", async () => {
        render(<ProfileHeader profileData={conGlb} leerAdn={() => null} />);
        expect(await screen.findByTestId("avatar-3d")).toBeInTheDocument();
        expect(screen.queryByTestId("avatar-vivo")).toBeNull();
    });

    it("mantiene el visor GLB si el lector lanza", async () => {
        const leerAdn = () => {
            throw new Error("falla");
        };
        render(<ProfileHeader profileData={conGlb} leerAdn={leerAdn} />);
        expect(await screen.findByTestId("avatar-3d")).toBeInTheDocument();
        expect(screen.queryByTestId("avatar-vivo")).toBeNull();
    });

    it("sin ADN ni GLB no pinta ningún visor", async () => {
        render(<ProfileHeader profileData={base} leerAdn={() => null} />);
        await waitFor(() => expect(screen.getByText("Ana")).toBeInTheDocument());
        expect(screen.queryByTestId("avatar-vivo")).toBeNull();
        expect(screen.queryByTestId("avatar-3d")).toBeNull();
    });
});
