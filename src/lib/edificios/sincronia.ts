/**
 * sincronia — Fusiona dos copias de un edificio (local y remoto).
 * Módulo PURO: sin `node:*`, sin red, sin React.
 */

import type { Edificio, Piso, PiezaEjecutable } from "./tipos";
import { validarEdificio } from "./modelo";

function compararEstructura(json1: unknown, json2: unknown): boolean {
  try {
    const s1 = JSON.stringify(json1);
    const s2 = JSON.stringify(json2);
    return s1 === s2;
  } catch {
    return false;
  }
}

function fusionarPisos(
  local: Edificio,
  remoto: Edificio
): {
  pisos: Piso[];
  conflictosPiso: { id: string; tipo: "piso"; eligio: "local" | "remoto" }[];
} {
  const pisosLocal: Map<string, Piso> = new Map(local.pisos.map((p) => [p.id, p]));
  const pisosRemoto: Map<string, Piso> = new Map(remoto.pisos.map((p) => [p.id, p]));
  const allIds = new Set([...pisosLocal.keys(), ...pisosRemoto.keys()]);
  const resultadoPisos: Piso[] = [];
  const conflictosPiso: { id: string; tipo: "piso"; eligio: "local" | "remoto" }[] = [];

  for (const id of allIds) {
    const localPiso = pisosLocal.get(id);
    const remotoPiso = pisosRemoto.get(id);

    if (!localPiso) {
      resultadoPisos.push(remotoPiso!);
    } else if (!remotoPiso) {
      resultadoPisos.push(localPiso);
    } else {
      const localActualizado = localPiso.actualizadoEn ?? localPiso.creadoEn;
      const remotoActualizado = remotoPiso.actualizadoEn ?? remotoPiso.creadoEn;

      if (remotoActualizado > localActualizado) {
        resultadoPisos.push(remotoPiso!);
        conflictosPiso.push({ id, tipo: "piso", eligio: "remoto" });
      } else if (localActualizado > remotoActualizado) {
        resultadoPisos.push(localPiso);
        if (!compararEstructura(localPiso, remotoPiso)) {
          conflictosPiso.push({ id, tipo: "piso", eligio: "local" });
        }
      } else {
        resultadoPisos.push(localPiso);
        if (!compararEstructura(localPiso, remotoPiso)) {
          conflictosPiso.push({ id, tipo: "piso", eligio: "local" });
        }
      }
    }
  }

  resultadoPisos.sort((a, b) => a.id.localeCompare(b.id));

  return { pisos: resultadoPisos, conflictosPiso };
}

function obtenerPiezasPorId(pisos: Piso[]): Map<string, PiezaEjecutable> {
  const mapa = new Map<string, PiezaEjecutable>();
  for (const piso of pisos) {
    for (const pieza of piso.piezas) {
      mapa.set(pieza.id, pieza);
    }
  }
  return mapa;
}

function fusionarPiezas(
  pisosMerged: Map<string, Piso>,
  local: Edificio,
  remoto: Edificio
): { piezas: PiezaEjecutable[]; conflictosPieza: { id: string; tipo: "pieza"; eligio: "local" | "remoto" }[] } {
  const localPiezas = obtenerPiezasPorId(local.pisos);
  const remotoPiezas = obtenerPiezasPorId(remoto.pisos);

  const allPieceIds = new Set([...localPiezas.keys(), ...remotoPiezas.keys()]);
  const resultadoPiezas: PiezaEjecutable[] = [];
  const conflictosPieza: { id: string; tipo: "pieza"; eligio: "local" | "remoto" }[] = [];

  for (const pieceId of allPieceIds) {
    const localPieza = localPiezas.get(pieceId);
    const remotoPieza = remotoPiezas.get(pieceId);

    if (!localPieza && !remotoPieza) continue;

    if (!localPieza) {
      const pisoRemoto = remoto.pisos.find((p) => p.id === remotoPieza!.pisoId);
      if (pisoRemoto && pisosMerged.has(pisoRemoto.id)) {
        resultadoPiezas.push(remotoPieza!);
      }
    } else if (!remotoPieza) {
      const pisoLocal = local.pisos.find((p) => p.id === localPieza.pisoId);
      if (pisoLocal && pisosMerged.has(pisoLocal.id)) {
        resultadoPiezas.push(localPieza);
      }
    } else {
      const localCreated = localPieza.creadoEn;
      const remotoCreated = remotoPieza.creadoEn;

      if (remotoCreated > localCreated) {
        const floorId = remotoPieza.pisoId;
        if (pisosMerged.has(floorId)) {
          resultadoPiezas.push(remotoPieza!);
          conflictosPieza.push({ id: pieceId, tipo: "pieza", eligio: "remoto" });
        }
      } else if (localCreated > remotoCreated) {
        const floorId = localPieza.pisoId;
        if (pisosMerged.has(floorId)) {
          resultadoPiezas.push(localPieza);
          if (!compararEstructura(localPieza, remotoPieza)) {
            conflictosPieza.push({ id: pieceId, tipo: "pieza", eligio: "local" });
          }
        }
      } else {
        const floorId = localPieza.pisoId;
        if (pisosMerged.has(floorId)) {
          resultadoPiezas.push(localPieza);
          if (!compararEstructura(localPieza, remotoPieza)) {
            conflictosPieza.push({ id: pieceId, tipo: "pieza", eligio: "local" });
          }
        }
      }
    }
  }

  resultadoPiezas.sort((a, b) => a.id.localeCompare(b.id));

  return { piezas: resultadoPiezas, conflictosPieza };
}

export function fusionarEdificios(
  local: Edificio,
  remoto: Edificio
): { edificio: Edificio; conflictos: { id: string; tipo: "piso" | "pieza"; eligio: "local" | "remoto" }[] } {
  if (local.id !== remoto.id) {
    throw new Error("No son el mismo edificio.");
  }

  const { pisos, conflictosPiso } = fusionarPisos(local, remoto);
  const pisosMap = new Map(pisos.map((p) => [p.id, p]));

  const { piezas, conflictosPieza } = fusionarPiezas(pisosMap, local, remoto);

  const edificio: Edificio = {
    id: local.id,
    nombre: local.nombre,
    descripcion: local.descripcion,
    dueno: local.dueno,
    ambito: local.ambito,
    pisos,
    vinculos: [...local.vinculos, ...remoto.vinculos],
    creadoEn: local.creadoEn,
    actualizadoEn: Date.now(),
  };

  const erroresValidacion = validarEdificio(edificio);
  if (erroresValidacion.length > 0) {
    throw new Error(`Edificio resultante falla validación: ${erroresValidacion.join(", ")}`);
  }

  const conflictos: { id: string; tipo: "piso" | "pieza"; eligio: "local" | "remoto" }[] = [
    ...conflictosPiso,
    ...conflictosPieza,
  ];

  return { edificio, conflictos };
}