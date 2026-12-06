import { describe, it, expect } from "vitest";
import { getModelRequirements, detectAvailableModels, updateCapacityMatrix, getDeviceInfo } from "../services/model-layer-detector";

describe("model-layer-detector", () => {
  const matrix = {
    "Bonsai-27B": { ramGb: 32, priority: 1 },
    "Bonsai-9B": { ramGb: 16, priority: 2 },
    "Laya": { ramGb: 8, priority: 3 }
  };

  it("should get device info", () => {
    const mockOs = {
      hostname: () => "test-host",
      totalmem: () => 16 * 1024 * 1024 * 1024,
    } as any;
    expect(getDeviceInfo(mockOs)).toEqual({ hostname: "test-host", totalRamGb: 16 });
  });

  it("should get model requirements", () => {
    expect(getModelRequirements(matrix, "Bonsai-9B")).toEqual({ ramGb: 16, priority: 2 });
  });

  it("should filter models by available ram", () => {
    expect(detectAvailableModels(matrix, 20)).toEqual(["Bonsai-9B", "Laya"]);
  });

  it("should update capacity matrix", () => {
    const updated = updateCapacityMatrix(matrix, { "NewModel": { ramGb: 4, priority: 0 } });
    expect(updated["NewModel"]).toEqual({ ramGb: 4, priority: 0 });
  });
});

