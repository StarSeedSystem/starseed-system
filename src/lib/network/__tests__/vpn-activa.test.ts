import { describe, expect, it, vi } from "vitest";
import { crearLectorVpn, estadoVpn } from "@/lib/network/vpn-activa";
import { sameNetworkDevices, type DeviceInfo } from "@/lib/network/device-registry";

const respuesta = (cuerpo: unknown, status = 200) => new Response(JSON.stringify(cuerpo), { status });

describe("VPN1223A · estado de la VPN", () => {
  it("solo afirma lo que dijo el sistema", () => {
    expect(estadoVpn({ salida: true, privada: true })).toBe("activa");
    expect(estadoVpn({ salida: false, privada: true })).toBe("privada");
    expect(estadoVpn({ salida: false, privada: false })).toBe("no");
    expect(estadoVpn({ salida: null, privada: false })).toBe("no-se-sabe");
    expect(estadoVpn(null)).toBe("no-se-sabe");
  });

  it("varios paneles comparten una lectura, que se renueva al minuto", async () => {
    let t = 0;
    const post = vi.fn(async () => respuesta({ salida: true, privada: false }));
    const leer = crearLectorVpn(post, () => t);
    expect(await Promise.all([leer(), leer()])).toEqual(Array(2).fill({ salida: true, privada: false }));
    expect(post).toHaveBeenCalledTimes(1);
    t = 60_000;
    await leer();
    expect(post).toHaveBeenCalledTimes(2);
  });

  it("en la web o con una app anterior no insiste cada minuto", async () => {
    let t = 0;
    const post = vi.fn(async () => respuesta({ error: "accion" }, 404));
    const leer = crearLectorVpn(post, () => t);
    expect(await leer()).toBeNull();
    t = 5 * 60_000;
    expect(await leer()).toBeNull();
    expect(post).toHaveBeenCalledTimes(1);
  });
});

describe("VPN1223A · «en tu red» con una VPN", () => {
  const d = (id: string, vpn?: boolean): DeviceInfo => ({ id, label: id, platform: "", userAgent: "", publicIp: "1.2.3.4", lastSeen: 0, vpn });

  it("la misma IP pública no prueba nada si uno de los dos sale por una VPN", () => {
    expect(sameNetworkDevices([d("a"), d("b"), d("c", true), d("e", false)], d("a")).map((x) => x.id)).toEqual(["b", "e"]);
    expect(sameNetworkDevices([d("a", true), d("b")], d("a", true))).toEqual([]);
  });
});
