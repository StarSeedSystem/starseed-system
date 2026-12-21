/**
 * cable-enlace.test — Pruebas unitarias para clasificador y enlaces por cable (2026-12-14).
 * ═════════════════════════════════════════════════════════════════════════════════════════════
 */

import { describe, it, expect } from "vitest";
import {
  clasificarInterfaz,
  enlacesPorCable,
  velocidadEfectivaMbps,
  type InterfazRed,
} from "../cable-enlace";

describe("cable-enlace", () => {
  it("clasifica correctamente las interfaces de red", () => {
    expect(clasificarInterfaz({ nombre: "eth0", activa: true })).toBe("ethernet");
    expect(clasificarInterfaz({ nombre: "eno1", activa: true })).toBe("ethernet");
    expect(clasificarInterfaz({ nombre: "enp3s0", activa: true })).toBe("ethernet");
    
    // Nueva regla: enN requiere tipo ethernet explícito
    expect(clasificarInterfaz({ nombre: "en0", activa: true, tipo: "ethernet" })).toBe("ethernet");
    expect(clasificarInterfaz({ nombre: "en0", activa: true })).toBe(null); // en0 sin tipo
    expect(clasificarInterfaz({ nombre: "en0", activa: true, tipo: "wifi" })).toBe(null); // en0 es wifi
    expect(clasificarInterfaz({ nombre: "en5", activa: true, tipo: "ethernet" })).toBe("ethernet");
    
    expect(clasificarInterfaz({ nombre: "enx1234567890ab", activa: true })).toBe("usb-red");
    expect(clasificarInterfaz({ nombre: "usb0", activa: true })).toBe("usb-red");
    expect(clasificarInterfaz({ nombre: "rndis0", activa: true })).toBe("usb-red");
    expect(clasificarInterfaz({ nombre: "ncm0", activa: true })).toBe("usb-red");
    expect(clasificarInterfaz({ nombre: "thunderbolt0", activa: true })).toBe("thunderbolt");
    expect(clasificarInterfaz({ nombre: "tb0", activa: true })).toBe("thunderbolt");
    expect(clasificarInterfaz({ nombre: "wlan0", activa: true })).toBe(null);
    expect(clasificarInterfaz({ nombre: "lo", activa: true })).toBe(null);
    expect(clasificarInterfaz({ nombre: "docker0", activa: true })).toBe(null);
  });

  it("filtra y valida enlaces por cable correctamente", () => {
    const interfaces: InterfazRed[] = [
      { nombre: "wlan0", tipo: "wifi", activa: true, ipv4: "192.168.1.10" },
      { nombre: "enx1234", activa: true, ipv4: "169.254.3.4", velocidadMbps: 480 },
      { nombre: "eth0", activa: true, ipv4: "999.1.1.1" }, // IP inválida
      { nombre: "eth1", activa: true, ipv4: "192.168.1.50", velocidadMbps: 1000 },
      { nombre: "tb0", activa: true, ipv4: "169.254.10.1", velocidadMbps: 10000 },
      { nombre: "en0", activa: true, tipo: "ethernet", ipv4: "192.168.1.200", velocidadMbps: 1000 }, // en0 válido con tipo
      { nombre: "eth2", activa: false, ipv4: "192.168.1.100", velocidadMbps: 1000 },
    ];

    const enlaces = enlacesPorCable(interfaces);
    // tb0, eth1, en0, enx1234
    expect(enlaces).toHaveLength(4);
    
    // Ordenados por velocidad: tb0(10000), eth1(1000), en0(1000), enx1234(480)
    expect(enlaces[0].interfaz).toBe("tb0");
    expect(enlaces[1].interfaz).toBe("en0"); // "en0" vs "eth1": en0.localeCompare("eth1") -> 'e'='e', 'n' < 't', so en0 < eth1
    expect(enlaces[2].interfaz).toBe("eth1");
    expect(enlaces[3].interfaz).toBe("enx1234");
  });

  it("calcula la velocidad efectiva correctamente", () => {
    const enlaceTb = {
      interfaz: "tb0",
      tipo: "thunderbolt" as const,
      velocidadMbps: null,
      ipv4: "169.254.1.2",
      puntoAPunto: true,
    };
    expect(velocidadEfectivaMbps(enlaceTb)).toBe(6000); // 10000 * 0.6

    const enlaceEth = {
      interfaz: "eth0",
      tipo: "ethernet" as const,
      velocidadMbps: 100,
      ipv4: "192.168.1.2",
      puntoAPunto: false,
    };
    expect(velocidadEfectivaMbps(enlaceEth)).toBe(60); // 100 * 0.6
  });
});
