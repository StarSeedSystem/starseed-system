/**
 * Detector de capacidad del sistema (DET1002).
 * Módulo puro: sin React, sin red. Usa solo node:os y node:fs.
 * Acepta módulos opcionales para testing (inyección de dependencias).
 */

import type { CapacidadSistema, OpcionesDetector, ResultadoDetector, SistemaOperativo, FamiliaGpu, InfoGpu } from "./detector-capacidad-types";

interface ModulosSistema {
  os?: { platform: () => string; totalmem: () => number; cpus: () => { model: string }[] };
  fs?: { statfsSync: (path: string) => { bsize: number; blocks: number; bfree: number } };
}

function mapearPlataforma(platform: string): SistemaOperativo {
  switch (platform) {
    case "darwin": return "macos";
    case "linux": return "linux";
    case "win32": return "windows";
    case "android": return "android";
    case "ios": return "ios";
    default: return "desconocido";
  }
}

function detectarGpu(sistema: SistemaOperativo, cpus: { model: string }[]): InfoGpu {
  const modeloCpu = cpus[0]?.model?.toLowerCase() ?? "";

  if (sistema === "macos" && (modeloCpu.includes("apple") || modeloCpu.includes("m1") || modeloCpu.includes("m2") || modeloCpu.includes("m3"))) {
    return { familia: "apple", disponible: true };
  }

  if (sistema === "linux" || sistema === "windows") {
    if (modeloCpu.includes("nvidia")) {
      return { familia: "nvidia", disponible: true };
    }
    if (modeloCpu.includes("amd") || modeloCpu.includes("radeon")) {
      return { familia: "amd", disponible: true };
    }
    if (modeloCpu.includes("intel")) {
      return { familia: "intel", disponible: true };
    }
  }

  if (sistema === "android") {
    return { familia: "qualcomm", disponible: true };
  }

  return { familia: "desconocida", disponible: false };
}

function calcularUmbrales(sistema: SistemaOperativo, gpu: InfoGpu, ramGb: number): { arranque: number; recomendado: number } {
  const baseArranque = sistema === "android" || sistema === "ios" || sistema === "ipados" ? 2 : 4;
  const baseRecomendado = sistema === "android" || sistema === "ios" || sistema === "ipados" ? 4 : 8;

  if (gpu.disponible && (gpu.familia === "apple" || gpu.familia === "nvidia" || gpu.familia === "amd")) {
    return { arranque: baseArranque, recomendado: baseRecomendado };
  }

  return { arranque: baseArranque + 2, recomendado: baseRecomendado + 4 };
}

function sugerirModelo(sistema: SistemaOperativo, gpu: InfoGpu, ramGb: number): string {
  const { arranque, recomendado } = calcularUmbrales(sistema, gpu, ramGb);

  if (gpu.disponible) {
    switch (gpu.familia) {
      case "apple": return `Metal (${recomendado} GB RAM recomendados)`;
      case "nvidia": return `CUDA (${recomendado} GB RAM recomendados)`;
      case "amd": return `ROCm/Vulkan (${recomendado} GB RAM recomendados)`;
      case "qualcomm": return `NN API (${recomendado} GB RAM recomendados)`;
      case "intel": return `OpenVINO (${recomendado} GB RAM recomendados)`;
    }
  }

  return `CPU (${recomendado} GB RAM recomendados)`;
}

function obtenerModulos(modulos?: ModulosSistema) {
  if (modulos?.os && modulos?.fs) {
    return modulos;
  }
  // Importación dinámica solo en runtime real
  return {
    os: require("node:os"),
    fs: require("node:fs"),
  };
}

export function detectarCapacidad(opciones: OpcionesDetector = {}, modulos?: ModulosSistema): ResultadoDetector {
  try {
    const { os, fs } = obtenerModulos(modulos);

    const sistema = opciones.forzarSistema ?? mapearPlataforma(os.platform());

    if (sistema === "desconocido") {
      return { ok: false, error: "Sistema operativo no reconocido", codigo: "SISTEMA_DESCONOCIDO" };
    }

    const ramBytes = opciones.forzarRamGb !== undefined
      ? opciones.forzarRamGb * 1024 * 1024 * 1024
      : os.totalmem();

    if (ramBytes === 0) {
      return { ok: false, error: "No se pudo detectar la RAM del sistema", codigo: "RAM_NO_DETECTADA" };
    }

    const ramGb = Math.round(ramBytes / (1024 * 1024 * 1024));

    let discoGb: number;
    try {
      if (opciones.forzarDiscoGb !== undefined) {
        discoGb = opciones.forzarDiscoGb;
      } else {
        const stats = fs.statfsSync("/");
        const libreBytes = stats.bfree * stats.bsize;
        discoGb = Math.round(libreBytes / (1024 * 1024 * 1024));
      }
    } catch {
      return { ok: false, error: "No se pudo detectar el espacio en disco", codigo: "DISCO_NO_DETECTADO" };
    }

    const cpus = os.cpus();
    const nucleosCpu = opciones.forzarNucleos ?? cpus.length;

    const gpu = opciones.forzarGpu ?? detectarGpu(sistema, cpus);

    const gpuDisponible = gpu.disponible;
    const soporteMl = gpuDisponible || ramGb >= 8;
    const modeloSugerido = sugerirModelo(sistema, gpu, ramGb);
    const { arranque: umbralArranqueGb, recomendado: umbralRecomendadoGb } = calcularUmbrales(sistema, gpu, ramGb);

    const capacidad: CapacidadSistema = {
      ramGb,
      discoGb,
      gpuDisponible,
      soporteMl,
      modeloSugerido,
      umbralArranqueGb,
      umbralRecomendadoGb,
      sistemaOperativo: sistema,
      gpu,
      nucleosCpu,
    };

    return { ok: true, valor: capacidad };
  } catch (error) {
    return {
      ok: false,
      error: `Error interno: ${error instanceof Error ? error.message : "desconocido"}`,
      codigo: "ERROR_INTERNO",
    };
  }
}