/** AvatarVivo · si el resolutor de «biblioteca:» falla (rechaza, no solo `ok: false`), se dice en pantalla. */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("@/components/aurora/quantum-orb", () => ({ QuantumOrb: () => null }));
vi.mock("@/lib/avatares/adaptadores/resolver-ref-biblioteca", () => ({
  resolverRefBiblioteca: () => Promise.reject(new Error("catálogo roto")),
  soloMismoOrigen: () => (u: string) => u,
}));

import { AvatarVivo } from "../avatar-vivo";
import { adnPorDefecto } from "@/lib/avatares/adn/adn";

afterEach(cleanup);

describe("AvatarVivo · fallo del resolutor", () => {
  it("avisa con el motivo", async () => {
    const adn = adnPorDefecto("a1", "Prueba", { tipo: "perfil", id: "u1" });
    render(<AvatarVivo adn={{ ...adn, base: { tipo: "vrm", ref: "biblioteca:avatares/plantillas/a.vrm" } }} />);
    expect(await screen.findByText(/No se pudo leer el avatar de la Biblioteca: catálogo roto/)).toBeTruthy();
  });
});
