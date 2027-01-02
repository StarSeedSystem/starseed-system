import { describe, it, expect } from "vitest";
import { isFreeModel } from "../openrouter-gratis";

describe("isFreeModel", () => {
  describe("modelos :free válidos", () => {
    it("acepta el enrutador openrouter/free", () => {
      expect(isFreeModel("openrouter/free")).toBe(true);
    });

    it("acepta modelos que terminan en :free", () => {
      expect(isFreeModel("meta-llama/llama-3.2-3b-instruct:free")).toBe(true);
      expect(isFreeModel("google/gemma-2-9b-it:free")).toBe(true);
      expect(isFreeModel("mistralai/mistral-7b-instruct:free")).toBe(true);
    });

    it("acepta :free con prefijos variados", () => {
      expect(isFreeModel("provider/model-name:free")).toBe(true);
      expect(isFreeModel("a:b:free")).toBe(true);
    });
  });

  describe("modelos de pago (deben rechazarse)", () => {
    it("rechaza modelos sin sufijo :free", () => {
      expect(isFreeModel("openai/gpt-4")).toBe(false);
      expect(isFreeModel("anthropic/claude-3.5-sonnet")).toBe(false);
      expect(isFreeModel("meta-llama/llama-3.1-405b")).toBe(false);
    });

    it("rechaza modelos con :free en medio pero no al final", () => {
      expect(isFreeModel("model:free:extra")).toBe(false);
      expect(isFreeModel("free:model")).toBe(false);
      expect(isFreeModel(":free:something")).toBe(false);
    });

    it("rechaza modelos que contienen free pero no como sufijo", () => {
      expect(isFreeModel("free-model")).toBe(false);
      expect(isFreeModel("model-free")).toBe(false);
      expect(isFreeModel("freemium")).toBe(false);
    });
  });

  describe("casos edge y valores no string", () => {
    it("rechaza string vacío", () => {
      expect(isFreeModel("")).toBe(false);
    });

    it("rechaza solo dos puntos", () => {
      expect(isFreeModel(":")).toBe(false);
    });

    it("rechaza solo :free sin prefijo", () => {
      expect(isFreeModel(":free")).toBe(false);
    });

    it("rechaza mayúsculas (case-sensitive)", () => {
      expect(isFreeModel("MODEL:FREE")).toBe(false);
      expect(isFreeModel("Model:Free")).toBe(false);
      expect(isFreeModel("OPENROUTER/FREE")).toBe(false);
    });

    it("rechaza null", () => {
      expect(isFreeModel(null)).toBe(false);
    });

    it("rechaza undefined", () => {
      expect(isFreeModel(undefined)).toBe(false);
    });

    it("rechaza números", () => {
      expect(isFreeModel(123)).toBe(false);
      expect(isFreeModel(0)).toBe(false);
    });

    it("rechaza booleanos", () => {
      expect(isFreeModel(true)).toBe(false);
      expect(isFreeModel(false)).toBe(false);
    });

    it("rechaza arrays", () => {
      expect(isFreeModel(["model:free"])).toBe(false);
      expect(isFreeModel([])).toBe(false);
    });

    it("rechaza objetos", () => {
      expect(isFreeModel({ model: "test:free" })).toBe(false);
      expect(isFreeModel({})).toBe(false);
    });
  });
});
