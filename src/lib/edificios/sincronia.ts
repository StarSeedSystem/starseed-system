/**
 * sincronia — Fusión de dos copias de un edificio (BKL1214, fase E5).
 * Módulo PURO: sin `node:*`, sin red, sin React.
 */

import type { Edificio, Piso, PiezaEjecutable, Vinculo } from "./tipos";
import { validarEdificio } from "./modelo";

export interface ConflictoFusion {
  id: string;
  tipo: "piso" | "pieza";
  eligio: "local" | "remoto";
}

export interface ResultadoFusion {
  edificio: Edificio;
  conflictos: ConflictoFusion[];
}

const CAMPOS_IGNORADOS_COMPARACION = new Set(["actualizadoEn", "creadoEn"]);

function jsonEstable(valor: unknown): string {
  const vistos = new WeakSet();
  function limpiar(obj: unknown): unknown {
    if (obj === null || typeof obj !== "object") return obj;
    if (vistos.has(obj)) return "[Circular]";
    vistos.add(obj);

    if (Array.isArray(obj)) {
      return obj.map(limpiar);
    }

    const resultado: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b))) {
      if (!CAMPOS_IGNORADOS_COMPARACION.has(k)) {
        resultado[k] = limpiar(v);
      }
    }
    return resultado;
  }
  return JSON.stringify(limpiar(valor));
}

function sonIgualesEstructuralmente(a: unknown, b: unknown): boolean {
  return jsonEstable(a) === jsonEstable(b);
}

function elegirMasReciente<T extends { actualizadoEn?: number; creadoEn: number }>(
  local: T,
  remoto: T,
  empateLocal: boolean = true
): { elegido: T; eligio: "local" | "remoto" } {
  const fechaLocal = local.actualizadoEn ?? local.creadoEn;
  const fechaRemota = remoto.actualizadoEn ?? remoto.creadoEn;

  if (fechaLocal > fechaRemota) return { elegido: local, eligio: "local" };
  if (fechaRemota > fechaLocal) return { elegido: remoto, eligio: "remoto" };
  return empateLocal ? { elegido: local, eligio: "local" } : { elegido: remoto, eligio: "remoto" };
}

function fusionarPisos(
  pisosLocal: Piso[],
  pisosRemotos: Piso[]
): { pisos: Piso[]; conflictos: ConflictoFusion[] } {
  const mapaLocal = new Map(pisosLocal.map((p) => [p.id, p]));
  const mapaRemoto = new Map(pisosRemotos.map((p) => [p.id, p]));
  const todosIds = new Set([...mapaLocal.keys(), ...mapaRemoto.keys()]);

  const pisosFusionados: Piso[] = [];
  const conflictos: ConflictoFusion[] = [];

  for (const id of Array.from(todosIds).sort()) {
    const local = mapaLocal.get(id);
    const remoto = mapaRemoto.get(id);

    if (local && remoto) {
      const { elegido, eligio } = elegirMasReciente(local, remoto);
      if (!sonIgualesEstructuralmente(local, remoto)) {
        conflictos.push({ id, tipo: "piso", eligio });
      }
      pisosFusionados.push(elegido);
    } else if (local) {
      pisosFusionados.push(local);
    } else {
      pisosFusionados.push(remoto!);
    }
  }

  return { pisos: pisosFusionados, conflictos };
}

function fusionarPiezas(
  piezasLocal: PiezaEjecutable[],
  piezasRemotas: PiezaEjecutable[],
  pisosExistentes: Set<string>
): { piezas: PiezaEjecutable[]; conflictos: ConflictoFusion[] } {
  const mapaLocal = new Map(piezasLocal.map((p) => [p.id, p]));
  const mapaRemoto = new Map(piezasRemotas.map((p) => [p.id, p]));
  const todosIds = new Set([...mapaLocal.keys(), ...mapaRemoto.keys()]);

  const piezasFusionadas: PiezaEjecutable[] = [];
  const conflictos: ConflictoFusion[] = [];

  for (const id of Array.from(todosIds).sort()) {
    const local = mapaLocal.get(id);
    const remoto = mapaRemoto.get(id);

    if (local && remoto) {
      const pisoExiste = pisosExistentes.has(local.pisoId) || pisosExistentes.has(remoto.pisoId);
      if (!pisoExiste) continue;

      const { elegido, eligio } = elegirMasReciente(local, remoto);
      if (!sonIgualesEstructuralmente(local, remoto)) {
        conflictos.push({ id, tipo: "pieza", eligio });
      }
      piezasFusionadas.push(elegido);
    } else if (local) {
      if (pisosExistentes.has(local.pisoId)) {
        piezasFusionadas.push(local);
      }
    } else if (remoto) {
      if (pisosExistentes.has(remoto.pisoId)) {
        piezasFusionadas.push(remoto);
      }
    }
  }

  return { piezas: piezasFusionadas, conflictos };
}

function fusionarVinculos(vinculosLocal: Vinculo[], vinculosRemotos: Vinculo[]): Vinculo[] {
  const mapaLocal = new Map(vinculosLocal.map((v) => [v.id, v]));
  const mapaRemoto = new Map(vinculosRemotos.map((v) => [v.id, v]));
  const todosIds = new Set([...mapaLocal.keys(), ...mapaRemoto.keys()]);

  const vinculosFusionados: Vinculo[] = [];

  for (const id of Array.from(todosIds).sort()) {
    const local = mapaLocal.get(id);
    const remoto = mapaRemoto.get(id);

    if (local && remoto) {
      if (!sonIgualesEstructuralmente(local, remoto)) {
        vinculosFusionados.push(local);
      } else {
        vinculosFusionados.push(local);
      }
    } else if (local) {
      vinculosFusionados.push(local);
    } else {
      vinculosFusionados.push(remoto!);
    }
  }

  return vinculosFusionados;
}

export function fusionarEdificios(local: Edificio, remoto: Edificio): ResultadoFusion {
  if (local.id !== remoto.id) {
    throw new Error("No son el mismo edificio.");
  }

  const { pisos: pisosFusionados, conflictos: conflictosPisos } = fusionarPisos(local.pisos, remoto.pisos);

  const pisosIds = new Set(pisosFusionados.map((p) => p.id));

  const piezasLocal = local.pisos.flatMap((p) => p.piezas);
  const piezasRemotas = remoto.pisos.flatMap((p) => p.piezas);
  const { piezas: piezasFusionadas, conflictos: conflictosPiezas } = fusionarPiezas(piezasLocal, piezasRemotas, pisosIds);

  const vinculosFusionados = fusionarVinculos(local.vinculos, remoto.vinculos);

  const edificioFusionado: Edificio = {
    ...local,
    nombre: local.nombre,
    descripcion: local.descripcion,
    dueno: local.dueno,
    ambito: local.ambito,
    pisos: pisosFusionados.map((piso) => ({
      ...piso,
      piezas: piezasFusionadas.filter((pz) => pz.pisoId === piso.id),
    })),
    vinculos: vinculosFusionados,
    actualizadoEn: Math.max(local.actualizadoEn, remoto.actualizadoEn),
  };

  const errores = validarEdificio(edificioFusionado);
  if (errores.length > 0) {
    throw new Error(`Edificio fusionado inválido: ${errores.join("; ")}`);
  }

  return {
    edificio: edificioFusionado,
    conflictos: [...conflictosPisos, ...conflictosPiezas],
  };
}
