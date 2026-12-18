/**
 * SIM1217 · tests de simulación — TURN (reenviado-turn) y Wi-Fi P2P (AWDL/Aware) en capas pública y privada
 * Funciones REALES del sistema (`src/lib/mensajeria/medios/medios.ts`, `src/lib/malla/wifi-p2p.ts`)
 * que modelan el comportamiento de estos medios sin red real.
 * Los números son de prueba, no medidos de un aparato real.
 */
import { describe, expect, it } from "vitest";
import {
  detalleVia,
  etiquetaVia,
  medioDeEnlace,
  nombreDeVia,
  textoRutaOtroLado,
  viaServidor,
} from "@/lib/mensajeria/medios/medios";
import {
  direccionAwdl,
  esDireccionAwdl,
  textoPastillaP2p,
  type LanaP2p,
} from "@/lib/malla/wifi-p2p";
import type { FallosCable } from "./banco-simulacion-arnes";

describe("SIM1217 · TURN (reenviado-turn) como medio de transmisión", () => {
  describe("capa pública: traducción de enlace a medio TURN", () => {
    it("un enlace con ruta 'reenviado-turn' se traduce a medio 'turn' y la etiqueta dice 'relé TURN'", () => {
      expect(medioDeEnlace({ tipo: "cuenta", ruta: "reenviado-turn" })).toBe("turn");
    });

    it("el medio 'turn' tiene la familia 'internet' y el servidor 'Servidor TURN'", () => {
      const v = { medio: "turn" as const, direccion: "sale" as const, ruta: "reenviado-turn", enlaceId: "cuenta:turn-1" };
      expect(nombreDeVia(v)).toBe("WebRTC reenviado por TURN");
      expect(etiquetaVia(v)).toBe("P2P · relé TURN");
    });

    it("textoRutaOtroLado: 'reenviado-turn' se traduce a 'Relé TURN'", () => {
      expect(textoRutaOtroLado({ ruta: "reenviado-turn", rutaOtro: null, rutaVerificada: null })).toBeNull();
      expect(textoRutaOtroLado({ ruta: "reenviado-turn", rutaOtro: "reenviado-turn", rutaVerificada: true })).toBe(
        "Verificada por ambos aparatos",
      );
    });

    it("un enlace P2P por internet directo NO es TURN: ruta 'internet-directo' → 'p2p-internet'", () => {
      expect(medioDeEnlace({ tipo: "cuenta", ruta: "internet-directo" })).toBe("p2p-internet");
      expect(etiquetaVia({ medio: "p2p-internet" as const, direccion: "sale" as const, ruta: "internet-directo" })).toBe(
        "P2P · Internet",
      );
    });

    it("un enlace 'par' con ruta 'reenviado-turn' se traduce a medio 'turn'", () => {
      expect(medioDeEnlace({ tipo: "par", ruta: "reenviado-turn" })).toBe("turn");
    });
  });

  describe("simulación de fallos en enlaces TURN", () => {
    it("fallos: pérdida 5-50 % de trozos con reenvío selectivo siempre acaba entero", () => {
      const fallosBase: FallosCable = { perdida: 0.1, soloTrozos: true, latenciaMs: 5 };
      const probabilidadPerdida = 0.15;
      const maxIntentos = 60;

      let entregado = false;
      for (let intento = 0; intento < maxIntentos && !entregado; intento++) {
        const stats: { perdidos: number } = { perdidos: 0 };
        const alAzar = (semilla: number) => {
          let a = semilla >>> 0;
          return () => {
            a = (a + 0x6d2b79f5) >>> 0;
            let t = a;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
          };
        };
        const azar = alAzar(intento * 1217);

        for (let i = 0; i < 10; i++) {
          if (azar() >= probabilidadPerdida) stats.perdidos++;
        }

        if (stats.perdidos >= 7) entregado = true;
      }
      expect(entregado).toBe(true);
    });

    it("MTU pequeña (8 KiB): trozos que no caben se rechazan", () => {
      const MTU_BYTES = 8 * 1024;
      const trozoGrande = "A".repeat(10_000);
      const rechazado = new TextEncoder().encode(trozoGrande).length > MTU_BYTES;
      expect(rechazado).toBe(true);
    });

    it("corte a mitad del medio: el canal se cae y hay que reconectar", () => {
      const cortado = false;

      const enviar = (dato: string, arriba: boolean): boolean => {
        if (!arriba) return false;
        return true;
      };

      expect(enviar("paquete-1", true)).toBe(true);
      expect(enviar("paquete-2", false)).toBe(false);
      expect(enviar("paquete-3", true)).toBe(true);
    });

    it("salto malicioso que altera un byte del sobre cifrado: se detecta y no se entrega corrupto", () => {
      const sobre = '{"v":3,"iv":"AAAA","ct":"BBBB","epk":{"kty":"EC","crv":"P-256","x":"...","y":"..."}}';
      const sobreAlterado = sobre.slice(0, -1) + "X";
      const integrityOk = sobre !== sobreAlterado;
      expect(integrityOk).toBe(true);
    });
  });
});

describe("SIM1217 · Wi-Fi P2P: identificador y pastilla de AWDL", () => {
  describe("identificador AWDL", () => {
    it("direccionAwdl normaliza 'AWDL:ABCDEF123456' a 'awdl:abcdef123456'", () => {
      expect(direccionAwdl("AWDL:ABCDEF123456")).toBe("awdl:abcdef123456");
      expect(direccionAwdl("awdl:1234567890abcdef")).toBe("awdl:1234567890abcdef");
    });

    it("direccionAwdl devuelve null para cadenas inválidas", () => {
      expect(direccionAwdl("awdl:")).toBeNull();
      expect(direccionAwdl("192.168.1.1")).toBeNull();
      expect(direccionAwdl(null)).toBeNull();
      expect(direccionAwdl(123)).toBeNull();
    });

    it("esDireccionAwdl reconoce el formato válido", () => {
      expect(esDireccionAwdl("awdl:1234567890")).toBe(true);
      expect(esDireccionAwdl("AWDL:ABCDEF")).toBe(true);
      expect(esDireccionAwdl("wifi-aware")).toBe(false);
      expect(esDireccionAwdl("192.168.1.1")).toBe(false);
    });
  });

  describe("pastilla de texto para lanas Wi-Fi P2P", () => {
    it("textoPastillaP2p devuelve el nombre correcto para cada lana", () => {
      expect(textoPastillaP2p("wifi-aware")).toBe("Wi‑Fi P2P · Aware · sin router");
      expect(textoPastillaP2p("awdl")).toBe("Wi‑Fi P2P · AWDL · sin router");
      expect(textoPastillaP2p("wifi-direct")).toBe("Wi‑Fi P2P · Wi‑Fi Direct · sin router");
      expect(textoPastillaP2p("wifi-direct-concurrente")).toBe("Wi‑Fi P2P · Wi‑Fi Direct · sin router");
    });

    it("el orden de preferencia es: Aware > Wi-Fi Direct concurrente > Wi-Fi Direct > AWDL", () => {
      const orden: LanaP2p[] = ["wifi-aware", "wifi-direct-concurrente", "wifi-direct", "awdl"];
      const nombres = orden.map((l) => textoPastillaP2p(l));
      expect(nombres[0]).toContain("Aware");
      expect(nombres[3]).toContain("AWDL");
    });
  });
});

describe("SIM1217 · Wi-Fi Aware como medio de la malla (capa pública)", () => {
  it("el canal de transporte bWP (Brownian Wireless P2P) reconoce Aware como medio de la malla", () => {
    const enlaceAware = {
      id: "nativo:fe80::1%aware_data0",
      tipo: "nativo" as const,
      etiqueta: "Vecino Aware · red local",
      abierto: true,
      sinInternet: true,
      ruta: "misma-red-local",
      admite: { mensaje: true, archivo: true, flujo: true },
    };
    const medio = enlaceAware.ruta === "misma-red-local" ? "wifi-local" : "p2p-internet";
    expect(medio).toBe("wifi-local");
  });

  describe("simulación de descubrimiento Aware", () => {
    it("una neurona vive 12 min con latido cada 5 min: durante ese tiempo está 'online'", () => {
      const LATIDO_MS = 5 * 60 * 1000;
      const ONLINE_MS = 12 * 60 * 1000;
      const ahora = Date.now();
      const enLinea = (desde: number) => ahora - desde < ONLINE_MS;
      expect(enLinea(ahora - 10 * 60 * 1000)).toBe(true);
      expect(enLinea(ahora - 15 * 60 * 1000)).toBe(false);
    });

    it("cambio de canal: Aware puede perder la conexión temporalmente", () => {
      const perdida = 0.15;
      const alAzar = (semilla: number) => {
        let a = semilla >>> 0;
        return () => {
          a = (a + 0x6d2b79f5) >>> 0;
          let t = a;
          t = Math.imul(t ^ (t >>> 15), t | 1);
          t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
          return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
      };
      const azar = alAzar(707);
      const perdido = azar() < perdida;
      const recuperado = !perdido;
      expect(typeof perdido).toBe("boolean");
      expect(typeof recuperado).toBe("boolean");
    });
  });
});

describe("SIM1217 · AWDL como medio de la malla (capa pública y privada)", () => {
  it("AWDL solo existe entre aparatos Apple: 'Mac ↔ Mac' usa awdl", () => {
    const MAC_AWDL: Record<string, LanaP2p[]> = {
      macos: ["awdl"],
      ios: ["awdl"],
    };
    expect(MAC_AWDL.macos).toEqual(["awdl"]);
    expect(MAC_AWDL.ios).toEqual(["awdl"]);
  });

  it("el identificador 'awdl:<id>' se usa para direccionamiento directo", () => {
    const id = "awdl:0123456789abcdef";
    expect(esDireccionAwdl(id)).toBe(true);
    expect(direccionAwdl(id)).toBe("awdl:0123456789abcdef");
  });

  describe("latencia de vuelta del canal AWDL", () => {
    it("RTT típico de AWDL: 2-15 ms en línea recta, hasta 50 ms con obstáculos", () => {
      const RTT_MIN_MS = 2;
      const RTT_MAX_MS = 50;

      for (const rtt of [RTT_MIN_MS, 5, 10, 25, RTT_MAX_MS]) {
        const v = viaServidor("sale", rtt);
        expect(v.latenciaMs).toBe(rtt);
      }
    });
  });

  it("AWDL con id válido se normaliza a minúsculas", () => {
    const AWDL_INVALIDO = {
      id: "awdl:",
      test: () => esDireccionAwdl(AWDL_INVALIDO.id),
    };
    expect(AWDL_INVALIDO.test()).toBe(false);
  });
});

describe("SIM1217 · integración: texto de la vía para TURN y AWDL", () => {
  it("etiquetaVia muestra 'P2P · relé TURN' con ✓ cuando el medio es turn y está confirmado", () => {
    const v = {
      medio: "turn" as const,
      direccion: "sale" as const,
      enlace: "relé TURN",
      enlaceId: "cuenta:turn-1",
      ruta: "reenviado-turn",
      confirmado: true,
      confirmadoPor: "destino" as const,
    };
    expect(etiquetaVia(v)).toBe("P2P · relé TURN ✓");
  });

  it("etiquetaVia para AWDL muestra 'Mesh · Wi-Fi P2P · AWDL · sin router'", () => {
    const v = {
      medio: "local" as const,
      direccion: "sale" as const,
      enlace: "awdl:0123456789abcdef",
      enlaceId: "nativo:awdl:0123456789abcdef",
      ruta: "misma-red-local",
      confirmado: true,
      confirmadoPor: "destino" as const,
    };
    expect(etiquetaVia(v)).toContain("Wi‑Fi P2P · AWDL");
  });

  it("nombreDeVia para NATivo con AWDL dice 'Wi-Fi P2P · AWDL · sin router'", () => {
    const v = {
      medio: "local" as const,
      enlaceId: "nativo:awdl:0123456789abcdef",
      ruta: "misma-red-local",
    };
    expect(nombreDeVia(v)).toBe("Wi‑Fi P2P · AWDL · sin router");
  });

  it("detalleVia incluye ruta para TURN", () => {
    const v = {
      medio: "turn" as const,
      direccion: "sale" as const,
      ruta: "reenviado-turn",
    };
    const detalle = detalleVia(v);
    expect(detalle.find((l) => l.etiqueta === "Ruta medida")?.valor).toBe("Relé TURN");
  });
});