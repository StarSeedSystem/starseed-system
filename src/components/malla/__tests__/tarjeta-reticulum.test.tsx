import { describe, it, expect } from "vitest";
import {
  formatearEstadoNodo,
  validarUrlNodo,
  generarTextoQr,
  formatearTiempoEspera,
  MAX_NODOS,
} from "../tarjeta-reticulum-helpers";

describe("tarjeta-reticulum helpers (DSM1222E)", () => {
  describe("formatearEstadoNodo", () => {
    it("devuelve 'Conectado' para nodo conectado", () => {
      expect(formatearEstadoNodo({ url: "wss://nodo.com", conectado: true, fallos: 0 })).toBe("Conectado");
    });

    it("devuelve 'Intentando…' para nodo con fallos pero no apagado", () => {
      expect(formatearEstadoNodo({ url: "wss://nodo.com", conectado: false, fallos: 1 })).toBe("Intentando…");
      expect(formatearEstadoNodo({ url: "wss://nodo.com", conectado: false, fallos: 2 })).toBe("Intentando…");
    });

    it("devuelve el motivo para nodo apagado", () => {
      const motivo = "falló 3 veces seguidas (ConnectionFailed)";
      expect(formatearEstadoNodo({ url: "wss://nodo.com", conectado: false, fallos: 3, apagadoPor: motivo })).toBe(
        `Apagado: ${motivo}`,
      );
    });

    it("devuelve 'Apagado: motivo desconocido' si no hay motivo", () => {
      expect(formatearEstadoNodo({ url: "wss://nodo.com", conectado: false, fallos: 3 })).toBe(
        "Apagado: motivo desconocido",
      );
    });
  });

  describe("validarUrlNodo", () => {
    it("acepta wss:// válidas", () => {
      expect(validarUrlNodo("wss://nodo.ejemplo.com")).toBe(true);
      expect(validarUrlNodo("wss://nodo.ejemplo.com:443")).toBe(true);
    });

    it("acepta ws:// para IPs privadas", () => {
      expect(validarUrlNodo("ws://127.0.0.1:8080")).toBe(true);
      expect(validarUrlNodo("ws://10.0.0.1:8080")).toBe(true);
      expect(validarUrlNodo("ws://172.16.0.1:8080")).toBe(true);
      expect(validarUrlNodo("ws://192.168.1.1:8080")).toBe(true);
      expect(validarUrlNodo("ws://mi-nodo.local:8080")).toBe(true);
    });

    it("rechaza ws:// para IPs públicas", () => {
      expect(validarUrlNodo("ws://8.8.8.8:8080")).toBe(false);
      expect(validarUrlNodo("ws://1.1.1.1")).toBe(false);
    });

    it("rechaza protocolos no válidos", () => {
      expect(validarUrlNodo("http://nodo.com")).toBe(false);
      expect(validarUrlNodo("https://nodo.com")).toBe(false);
      expect(validarUrlNodo("tcp://nodo.com")).toBe(false);
      expect(validarUrlNodo("")).toBe(false);
      expect(validarUrlNodo("no-es-url")).toBe(false);
    });
  });

  describe("generarTextoQr", () => {
    it("genera el texto QR con prefijo y dirección en minúscula", () => {
      const dir = "00112233445566778899AABBCCDDEEFF";
      expect(generarTextoQr(dir)).toBe("starseed-rns:1:00112233445566778899aabbccddeeff");
    });

    it("devuelve null si la dirección no es hex de 32 chars", () => {
      expect(generarTextoQr("no-es-hex")).toBeNull();
      expect(generarTextoQr("00112233445566778899aabbccddeeff0")).toBeNull();
      expect(generarTextoQr("")).toBeNull();
    });
  });

  describe("formatearTiempoEspera", () => {
    it("formatea segundos", () => {
      expect(formatearTiempoEspera(5000)).toBe("5 s");
      expect(formatearTiempoEspera(30000)).toBe("30 s");
    });

    it("formatea minutos", () => {
      expect(formatearTiempoEspera(60000)).toBe("1 min");
      expect(formatearTiempoEspera(300000)).toBe("5 min");
    });

    it("formatea horas", () => {
      expect(formatearTiempoEspera(3600000)).toBe("1 h");
      expect(formatearTiempoEspera(7200000)).toBe("2 h");
    });
  });

  describe("MAX_NODOS", () => {
    it("es 8", () => {
      expect(MAX_NODOS).toBe(8);
    });
  });
});