/**
 * Tipos para el detector de capacidad del sistema (DET1002).
 * Módulo puro: sin React, sin red, sin `node:*` en los tipos.
 */

export type SistemaOperativo = "macos" | "linux" | "android" | "windows" | "ios" | "ipados" | "desconocido";

export type FamiliaGpu = "apple" | "nvidia" | "amd" | "intel" | "qualcomm" | "desconocida";

export interface InfoGpu {
  familia: FamiliaGpu;
  modelo?: string;
  vramMb?: number;
  disponible: boolean;
}

export interface CapacidadSistema {
  ramGb: number;
  discoGb: number;
  gpuDisponible: boolean;
  soporteMl: boolean;
  modeloSugerido: string;
  umbralArranqueGb: number;
  umbralRecomendadoGb: number;
  sistemaOperativo: SistemaOperativo;
  gpu: InfoGpu;
  nucleosCpu: number;
}

export interface OpcionesDetector {
  forzarSistema?: SistemaOperativo;
  forzarRamGb?: number;
  forzarDiscoGb?: number;
  forzarGpu?: InfoGpu;
  forzarNucleos?: number;
}

export type ResultadoDetector =
  | { ok: true; valor: CapacidadSistema }
  | { ok: false; error: string; codigo: "RAM_NO_DETECTADA" | "DISCO_NO_DETECTADO" | "GPU_NO_DETECTADA" | "SISTEMA_DESCONOCIDO" | "ERROR_INTERNO" };