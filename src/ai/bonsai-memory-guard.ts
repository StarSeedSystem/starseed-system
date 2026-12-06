import { BonsaiModel } from "../lib/memory-utils";

export const BONSAI_MODEL_RANGES: Array<BonsaiModel & { minMemoryMB: number; maxMemoryMB: number }> = [
  { name: "1.7B ONNX", minMemoryMB: 0, maxMemoryMB: 500 },
  { name: "2B", minMemoryMB: 500, maxMemoryMB: 1500 },
  { name: "4B", minMemoryMB: 1500, maxMemoryMB: 4000 },
  { name: "9B", minMemoryMB: 4000, maxMemoryMB: 10000 },
  { name: "27B", minMemoryMB: 10000, maxMemoryMB: Infinity },
];

export function getRecommendedBonsaiModel(freeMemoryMB: number): BonsaiModel {
  const model = BONSAI_MODEL_RANGES.find(
    (range) =>
      freeMemoryMB >= range.minMemoryMB && freeMemoryMB < range.maxMemoryMB
  );
  if (!model) {
    return BONSAI_MODEL_RANGES[BONSAI_MODEL_RANGES.length - 1];
  }
  return model;
}