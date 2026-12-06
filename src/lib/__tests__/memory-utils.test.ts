import { describe, it, expect } from "vitest";
import {
  MemoryRange,
  BonsaiModel,
} from "../memory-utils";

describe("memory-utils", () => {
  describe("types", () => {
    it("debe definir BonsaiModel como tipo exportado", () => {
      const model: BonsaiModel = {
        name: "test",
        minMemoryMB: 0,
        maxMemoryMB: 100,
      };
      expect(model.name).toBe("test");
      expect(model.minMemoryMB).toBe(0);
      expect(model.maxMemoryMB).toBe(100);
    });

    it("debe permitir crear MemoryRange", () => {
      const range: MemoryRange = {
        min: 0,
        max: 500,
        inclusive: true,
      };
      expect(range.min).toBe(0);
      expect(range.max).toBe(500);
      expect(range.inclusive).toBe(true);
    });
  });
});