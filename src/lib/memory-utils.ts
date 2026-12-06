export interface MemoryRange {
  min: number;
  max: number;
  inclusive: boolean;
}

export interface BonsaiModel {
  name: string;
  minMemoryMB: number;
  maxMemoryMB: number;
}