/**
 * sincronia — Fusión de edificios para sincronización entre dispositivos y con la nube (Fase E5).
 * Módulo PURO: sin `node:*`, sin red, sin React.
 *
 * Limitación: si un Piso no tiene campo `actualizadoEn`, se usa `creadoEn`.
 */

import type { Edificio, Piso, Vinculo } from "./tipos";
import { validarEdificio } from "./modelo";

export interface ConflictoFusión {
  id: string;
  tipo: "piso" | "pieza";
  eligio: "local" | "remoto";
}

export interface ResultadoFusiónEdificio {
  edificio: Edificio;
  conflictos: ConflictoFusión[];
}

function estructuralmenteIguales(local: unknown, remoto: unknown): boolean {
  return JSON.stringify(local) === JSON.stringify(remoto);
}

function obtenerFecha(piso: Piso): number {
  return (piso as Record<string, unknown>).actualizadoEn as number ?? piso.creadoEn;
}

function compararPisoParaFusión(piso: Piso): Record<string, unknown> {
  const { actualizadoEn, creadoEn, ...rest } = piso as Record<string, unknown>;
  return rest;
}

function fusionarPiezas(
  piezasLocales: typeof Piso.prototype.piezas,
  piezasRemotas: typeof Piso.prototype.piezas,
  pisoId: string,
  conflictos: ConflictoFusión[]
): typeof Piso.prototype.piezas {
  const piezasPorIdLocal = new Map(piezasLocales.map((pz) => [pz.id, pz]));
  const piezasPorIdRemoto = new Map(piezasRemotas.map((pz) => [pz.id, pz]));
  const piezasIdsSet = new Set([...piezasPorIdLocal.keys(), ...piezasPorIdRemoto.keys()]);

  const piezasResultado: typeof piezasLocales = [];

  for (const piezaId of piezasIdsSet) {
    const piezaLocal = piezasPorIdLocal.get(piezaId);
    const piezaRemota = piezasPorIdRemoto.get(piezaId);

    if (!piezaLocal && piezaRemota) {
      if (piezaRemota.pisoId === pisoId) {
        piezasResultado.push(piezaRemota);
      }
      continue;
    }

    if (piezaLocal && !piezaRemota) {
      if (piezaLocal.pisoId === pisoId) {
        piezasResultado.push(piezaLocal);
      }
      continue;
    }

    const fLocal = obtenerFecha(piezaLocal!);
    const fRemota = obtenerFecha(piezaRemota!);

    const localSinMetadata = { ...piezaLocal!, actualizadoEn: undefined, creadoEn: undefined };
    const remotoSinMetadata = { ...piezaRemota!, actualizadoEn: undefined, creadoEn: undefined };

    if (piezaLocal!.pisoId !== pisoId || piezaRemota!.pisoId !== pisoId) {
      continue;
    }

    if (!estructuralmenteIguales(localSinMetadata, remotoSinMetadata)) {
      if (fLocal >= fRemota) {
        conflictos.push({ id: piezaId, tipo: "pieza", eligio: "local" });
        piezasResultado.push(piezaLocal!);
      } else {
        conflictos.push({ id: piezaId, tipo: "pieza", eligio: "remoto" });
        piezasResultado.push(piezaRemota!);
      }
    } else {
      piezasResultado.push(piezaLocal!);
    }
  }

  return piezasResultado;
}

export function fusionarEdificios(
  local: Edificio,
  remoto: Edificio
): ResultadoFusiónEdificio {
  if (local.id !== remoto.id) {
    throw new Error("No son el mismo edificio.");
  }

  const ahora = Date.now();
  const conflictos: ConflictoFusión[] = [];

  const pisosPorIdLocal = new Map(local.pisos.map((p) => [p.id, p]));
  const pisosPorIdRemoto = new Map(remoto.pisos.map((p) => [p.id, p]));
  const pisosIds = new Set([...pisosPorIdLocal.keys(), ...pisosPorIdRemoto.keys()]);

  const pisosFusionados: Piso[] = [];

  for (const pisoId of Array.from(pisosIds).sort()) {
    const pisoLocal = pisosPorIdLocal.get(pisoId);
    const pisoRemoto = pisosPorIdRemoto.get(pisoId);

    let pisoResultado: Piso;

    if (!pisoLocal && pisoRemoto) {
      pisoResultado = { ...pisoRemoto, piezas: [], actualizadoEn: ahora };
    } else if (pisoLocal && !pisoRemoto) {
      pisoResultado = { ...pisoLocal, piezas: [], actualizadoEn: ahora };
    } else {
      const fLocal = obtenerFecha(pisoLocal!);
      const fRemota = obtenerFecha(pisoRemoto!);

      const localSinMetadata = compararPisoParaFusión(pisoLocal!);
      const remotoSinMetadata = compararPisoParaFusión(pisoRemoto!);

      if (fLocal >= fRemota) {
        if (!estructuralmenteIguales(localSinMetadata, remotoSinMetadata)) {
          conflictos.push({ id: pisoId, tipo: "piso", eligio: "local" });
        }
        pisoResultado = { ...pisoLocal, actualizadoEn: ahora };
      } else {
        if (!estructuralmenteIguales(localSinMetadata, remotoSinMetadata)) {
          conflictos.push({ id: pisoId, tipo: "piso", eligio: "remoto" });
        }
        pisoResultado = { ...pisoRemoto, actualizadoEn: ahora };
      }
    }

    pisoResultado.piezas = fusionarPiezas(
      pisoLocal?.piezas ?? [],
      pisoRemoto?.piezas ?? [],
      pisoResultado.id,
      conflictos
    );

    pisosFusionados.push(pisoResultado);
  }

  const vinculosValidos = pisosFusionados.map((p) => p.id);
  const vinculosFusionados: Vinculo[] = remoto.vinculos.filter((v) =>
    vinculosValidos.includes(v.origen.id) && vinculosValidos.includes(v.destino.id)
  );

  for (const v of local.vinculos) {
    if (!vinculosFusionados.some((v2) =>
      v2.id === v.id ||
      (v2.origen.id === v.origen.id && v2.destino.id === v.destino.id)
    )) {
      if (vinculosValidos.includes(v.origen.id) && vinculosValidos.includes(v.destino.id)) {
        vinculosFusionados.push(v);
      }
    }
  }

  const edificioFusionado: Edificio = {
    ...local,
    pisos: pisosFusionados,
    vinculos: vinculosFusionados,
    actualizadoEn: ahora,
  };

  const errores = validarEdificio(edificioFusionado);
  if (errores.length > 0) {
    console.warn("Edificio fusionado tiene errores de validación:", errores);
  }

  return { edificio: edificioFusionado, conflictos };
}