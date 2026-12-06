import os from "node:os";

export interface ModelRequirements {
  ramGb: number;
  priority: number;
}

export interface CapacityMatrix {
  [modelName: string]: ModelRequirements;
}

export interface DeviceInfo {
  hostname: string;
  totalRamGb: number;
}

// Inyectar dependencias para facilitar los tests
export function getDeviceInfo(osModule = os): DeviceInfo {
  return {
    hostname: osModule.hostname(),
    totalRamGb: Math.round(osModule.totalmem() / 1024 / 1024 / 1024),
  };
}

export function getModelRequirements(matrix: CapacityMatrix, modelName: string): ModelRequirements | undefined {
  return matrix[modelName];
}

export function detectAvailableModels(matrix: CapacityMatrix, freeRamGb: number): string[] {
  return Object.entries(matrix)
    .filter(([_, req]) => req.ramGb <= freeRamGb)
    .sort((a, b) => a[1].priority - b[1].priority)
    .map(([name]) => name);
}

export function updateCapacityMatrix(matrix: CapacityMatrix, newMatrix: CapacityMatrix): CapacityMatrix {
  return { ...matrix, ...newMatrix };
}

