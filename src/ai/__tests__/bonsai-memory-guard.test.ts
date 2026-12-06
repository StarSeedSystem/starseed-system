import { describe, it, expect } from "vitest";
import {
  getRecommendedBonsaiModel,
  BONSAI_MODEL_RANGES,
} from "../bonsai-memory-guard";
import { BonsaiModel } from "../../lib/memory-utils";

describe("Bonsai memory guard", () => {
  describe("BONSAI_MODEL_RANGES constant", () => {
    it("debe definir todos los rangos de memoria", () => {
      expect(BONSAI_MODEL_RANGES).toBeDefined();
      expect(BONSAI_MODEL_RANGES.length).toBeGreaterThan(0);
    });

    it("debe tener rangos ordenados por memoria mínima", () => {
      for (let i = 1; i < BONSAI_MODEL_RANGES.length; i++) {
        expect(BONSAI_MODEL_RANGES[i].minMemoryMB).toBeGreaterThanOrEqual(
          BONSAI_MODEL_RANGES[i - 1].maxMemoryMB
        );
      }
    });
  });

  describe("getRecommendedBonsaiModel", () => {
    it("debe recomendar 1.7B ONNX para < 500MB libres", () => {
      const result = getRecommendedBonsaiModel(499);
      expect(result.name).toBe("1.7B ONNX");
    });

    it("debe recomendar 1.7B ONNX exactamente en 0MB", () => {
      const result = getRecommendedBonsaiModel(0);
      expect(result.name).toBe("1.7B ONNX");
    });

    it("debe recomendar 2B para 500MB-1500MB", () => {
      const result = getRecommendedBonsaiModel(500);
      expect(result.name).toBe("2B");

      const result2 = getRecommendedBonsaiModel(1000);
      expect(result2.name).toBe("2B");

      const result3 = getRecommendedBonsaiModel(1499);
      expect(result3.name).toBe("2B");
    });

    it("debe recomendar 4B para 1500-4000MB", () => {
      const result = getRecommendedBonsaiModel(1500);
      expect(result.name).toBe("4B");

      const result2 = getRecommendedBonsaiModel(2750);
      expect(result2.name).toBe("4B");

      const result3 = getRecommendedBonsaiModel(3999);
      expect(result3.name).toBe("4B");
    });

    it("debe recomendar 9B para 4000-10000MB", () => {
      const result = getRecommendedBonsaiModel(4000);
      expect(result.name).toBe("9B");

      const result2 = getRecommendedBonsaiModel(7000);
      expect(result2.name).toBe("9B");

      const result3 = getRecommendedBonsaiModel(9999);
      expect(result3.name).toBe("9B");
    });

    it("debe recomendar 27B para > 10000MB", () => {
      const result = getRecommendedBonsaiModel(10000);
      expect(result.name).toBe("27B");

      const result2 = getRecommendedBonsaiModel(15000);
      expect(result2.name).toBe("27B");

      const result3 = getRecommendedBonsaiModel(100000);
      expect(result3.name).toBe("27B");
    });

    it("debe incluir el nombre del archivo ONNX en la propiedad", () => {
      const result = getRecommendedBonsaiModel(1000);
      expect(result).toHaveProperty("name");
      expect(result).toHaveProperty("minMemoryMB");
      expect(result).toHaveProperty("maxMemoryMB");
    });
  });
});