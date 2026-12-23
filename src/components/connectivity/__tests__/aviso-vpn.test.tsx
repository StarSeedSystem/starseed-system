import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import type { EstadoVpn } from "@/lib/network/vpn-activa";

const vpn = vi.hoisted(() => ({ estado: "no" as string }));
vi.mock("@/lib/network/vpn-activa", () => ({ useVpnActiva: () => vpn.estado as EstadoVpn }));

import { AvisoVpn } from "../aviso-vpn";

afterEach(cleanup);

describe("AvisoVpn", () => {
  it("con una VPN encendida dice qué hacer para seguir viendo las neuronas cercanas", () => {
    vpn.estado = "activa";
    render(<AvisoVpn />);
    expect(screen.getByRole("status").textContent).toMatch(/VPN encendida.*permite la red local/);
  });

  it("sin VPN no ocupa sitio, salvo donde se pide verlo siempre", () => {
    vpn.estado = "no";
    const { container, rerender } = render(<AvisoVpn />);
    expect(container.childElementCount).toBe(0);
    rerender(<AvisoVpn siempre />);
    expect(screen.getByRole("status").textContent).toMatch("No se ve ninguna VPN");
  });

  it("si no se puede saber, no dice que no hay", () => {
    vpn.estado = "no-se-sabe";
    render(<AvisoVpn siempre />);
    expect(screen.getByRole("status").textContent).toMatch("Aquí no se puede saber");
  });
});
