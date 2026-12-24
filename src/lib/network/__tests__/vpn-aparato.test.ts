import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { marcarPermisoEnMarcha, permisoEnMarcha } from "@/lib/nativa/permisos-cadena";

const llamar = vi.fn();
vi.mock("@/lib/nativa/puente", () => ({ puenteNativo: () => ({ disponible: true, llamar }) }));

import { vpnAparato } from "../vpn-aparato";

describe("la VPN del aparato avisa de que hay un permiso en marcha", () => {
  beforeEach(() => { llamar.mockReset(); marcarPermisoEnMarcha(null); });
  afterEach(() => marcarPermisoEnMarcha(null));

  it("mientras Android pregunta al encenderla, y ya no cuando contesta", async () => {
    let durante = false;
    llamar.mockImplementation(async () => { durante = permisoEnMarcha(); return { ok: true, valor: { fase: "encendida" } }; });
    await vpnAparato.orden("encender");
    expect(durante).toBe(true);
    expect(permisoEnMarcha()).toBe(false);
  });

  it("si la persona dice que no, tampoco se queda la marca", async () => {
    llamar.mockResolvedValue({ ok: false, motivo: "No se dio el permiso." });
    await expect(vpnAparato.orden("encender")).rejects.toThrow("permiso");
    expect(permisoEnMarcha()).toBe(false);
  });

  it("apagarla no marca nada", async () => {
    let durante = false;
    llamar.mockImplementation(async () => { durante = permisoEnMarcha(); return { ok: true, valor: { fase: "apagada" } }; });
    await vpnAparato.orden("apagar");
    expect(durante).toBe(false);
  });

  it("al abrir los ajustes del sistema la marca sigue, porque la persona aún está allí", async () => {
    llamar.mockResolvedValue({ ok: true });
    expect(await vpnAparato.ajustesDelSistema()).toBe(true);
    expect(permisoEnMarcha()).toBe(true);
    llamar.mockResolvedValue({ ok: false, motivo: "no" });
    expect(await vpnAparato.ajustesDelSistema()).toBe(false);
    expect(permisoEnMarcha()).toBe(false);
  });
});
