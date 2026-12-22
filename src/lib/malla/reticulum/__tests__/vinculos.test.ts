import { describe, expect, it, beforeEach } from "vitest";
import { vinculos, leerQrReticulum, agregarVinculo, quitarVinculo, type VinculosStore } from "../vinculos";

describe("vinculos (DSM1222C)", () => {
  let store: VinculosStore;

  beforeEach(() => {
    store = vinculos();
  });

  describe("leerQrReticulum", () => {
    it("devuelve la dirección de 32 hex para un QR válido", () => {
      const dir = "a".repeat(32);
      const qr = `starseed-rns:1:${dir}`;
      expect(leerQrReticulum(qr)).toBe(dir);
    });

    it("devuelve null si el prefijo no coincide", () => {
      expect(leerQrReticulum("otro:1:" + "a".repeat(32))).toBeNull();
      expect(leerQrReticulum("starseed-rns:2:" + "a".repeat(32))).toBeNull();
    });

    it("devuelve null si la dirección no es 32 hex válidos", () => {
      expect(leerQrReticulum("starseed-rns:1:" + "a".repeat(31))).toBeNull();
      expect(leerQrReticulum("starseed-rns:1:" + "a".repeat(33))).toBeNull();
      expect(leerQrReticulum("starseed-rns:1:" + "g".repeat(32))).toBeNull();
      expect(leerQrReticulum("starseed-rns:1:" + "A".repeat(32))).toBeNull();
    });

    it("devuelve null para cualquier otra cosa", () => {
      expect(leerQrReticulum("")).toBeNull();
      expect(leerQrReticulum("starseed-rns:1:")).toBeNull();
      expect(leerQrReticulum("no-es-qr")).toBeNull();
    });
  });

  describe("agregarVinculo", () => {
    it("agrega un vínculo con dirección válida y AlcanceEnlace", () => {
      const dir = "a".repeat(32);
      const alcance = { neuronDeviceId: "neurona-1" };
      expect(agregarVinculo(store, dir, alcance)).toBe(true);
      expect(store[dir]).toEqual(alcance);
    });

    it("devuelve false si la dirección no es 32 hex válidos", () => {
      expect(agregarVinculo(store, "a".repeat(31), {})).toBe(false);
      expect(agregarVinculo(store, "g".repeat(32), {})).toBe(false);
    });

    it("no permite sobrescribir un vínculo existente", () => {
      const dir = "a".repeat(32);
      agregarVinculo(store, dir, { neuronDeviceId: "neurona-1" });
      expect(agregarVinculo(store, dir, { neuronDeviceId: "neurona-2" })).toBe(false);
      expect(store[dir]).toEqual({ neuronDeviceId: "neurona-1" });
    });
  });

  describe("quitarVinculo", () => {
    it("elimina un vínculo existente y devuelve true", () => {
      const dir = "a".repeat(32);
      agregarVinculo(store, dir, { neuronDeviceId: "neurona-1" });
      expect(quitarVinculo(store, dir)).toBe(true);
      expect(store[dir]).toBeUndefined();
    });

    it("devuelve false si el vínculo no existe", () => {
      expect(quitarVinculo(store, "a".repeat(32))).toBe(false);
    });

    it("devuelve false si la dirección no es válida", () => {
      expect(quitarVinculo(store, "a".repeat(31))).toBe(false);
    });
  });

  describe("integración con QR", () => {
    it("permite agregar vínculo tras leer QR válido", () => {
      const dir = "b".repeat(32);
      const qr = `starseed-rns:1:${dir}`;
      const leido = leerQrReticulum(qr);
      expect(leido).toBe(dir);
      expect(agregarVinculo(store, leido!, { uid: "user-1" })).toBe(true);
    });

    it("no permite agregar vínculo si el QR es inválido", () => {
      const qr = "starseed-rns:1:" + "g".repeat(32);
      const leido = leerQrReticulum(qr);
      expect(leido).toBeNull();
      if (leido) expect(agregarVinculo(store, leido, {})).toBe(false);
    });
  });
});
