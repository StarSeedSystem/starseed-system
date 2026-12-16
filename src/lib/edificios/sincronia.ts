/**
 * sincronia — Fusión de edificios entre dispositivos y nube (fase E5).
 * Módulo PURO: sin `node:*`, sin red, sin React.
 *
 * Limitación: PiezaEjecutable solo tiene `creadoEn` (no `actualizadoEn`),
 * por lo que la comparación de frescura de piezas usa `creadoEn`.
 */

import type { Edificio, Piso, PiezaEjecutable } from "./tipos";
import { validarEdificio } from "./modelo";

type Conflicto = {
  id: string;
  tipo: "piso" | "pieza";
  eligio: "local" | "remoto";
};

function clavesOrdenadas(obj: unknown): string {
  if (obj === null || typeof obj !== "object") {
    return JSON.stringify(obj);
  }
  if (Array.isArray(obj)) {
    return "[" + obj.map(clavesOrdenadas).join(",") + "]";
  }
  const record = obj as Record<string, unknown>;
  return (
    "{" +
    Object.keys(record)
      .sort()
      .map((k) => JSON.stringify(k) + ":" + clavesOrdenadas(record[k]))
      .join(",") +
    "}"
  );
}

function contenidoPiso(p: Piso): string {
  const { creadoEn, actualizadoEn, ...resto } = p;
  return clavesOrdenadas(resto);
}

function contenidoPieza(p: PiezaEjecutable): string {
  const { creadoEn, ...resto } = p;
  return clavesOrdenadas(resto);
}

function pisoMasReciente(local: Piso, remoto: Piso): "local" | "remoto" {
  if (local.actualizadoEn > remoto.actualizadoEn) return "local";
  if (remoto.actualizadoEn > local.actualizadoEn) return "remoto";
  return "local";
}

function piezaMasReciente(local: PiezaEjecutable, remoto: PiezaEjecutable): "local" | "remoto" {
  if (local.creadoEn > remoto.creadoEn) return "local";
  if (remoto.creadoEn > local.creadoEn) return "remoto";
  return "local";
}

function fusionarPisos(
  locales: Piso[],
  remotos: Piso[]
): { pisos: Piso[]; conflictos: Conflicto[] } {
  const mapaLocales = new Map(locales.map((p) => [p.id, p]));
  const mapaRemotos = new Map(remotos.map((p) => [p.id, p]));
  const idsLocales = Array.from(mapaLocales.keys());
  const idsRemotos = Array.from(mapaRemotos.keys());
  const todosIds = Array.from(new Set([...idsLocales, ...idsRemotos])).sort();
  const conflictos: Conflicto[] = [];
  const pisosFusionados: Piso[] = [];

  for (const id of todosIds) {
    const local = mapaLocales.get(id);
    const remoto = mapaRemotos.get(id);

    if (local && remoto) {
      const gana = pisoMasReciente(local, remoto);
      const elegido = gana === "local" ? local : remoto;
      if (contenidoPiso(local) !== contenidoPiso(remoto)) {
        conflictos.push({ id, tipo: "piso", eligio: gana });
      }
      pisosFusionados.push({ ...elegido });
    } else if (local) {
      pisosFusionados.push({ ...local });
    } else {
      pisosFusionados.push({ ...remoto! });
    }
  }

  return { pisos: pisosFusionados, conflictos };
}

function fusionarPiezas(
  pisoId: string,
  locales: PiezaEjecutable[],
  remotas: PiezaEjecutable[]
): { piezas: PiezaEjecutable[]; conflictos: Conflicto[] } {
  const mapaLocales = new Map(locales.map((p) => [p.id, p]));
  const mapaRemotas = new Map(remotas.map((p) => [p.id, p]));
  const idsLocales = Array.from(mapaLocales.keys());
  const idsRemotas = Array.from(mapaRemotas.keys());
  const todosIds = Array.from(new Set([...idsLocales, ...idsRemotas])).sort();
  const conflictos: Conflicto[] = [];
  const piezasFusionadas: PiezaEjecutable[] = [];

  for (const id of todosIds) {
    const local = mapaLocales.get(id);
    const remota = mapaRemotas.get(id);

    if (local && remota) {
      const gana = piezaMasReciente(local, remota);
      const elegida = gana === "local" ? local : remota;
      if (contenidoPieza(local) !== contenidoPieza(remota)) {
        conflictos.push({ id, tipo: "pieza", eligio: gana });
      }
      piezasFusionadas.push({ ...elegida, pisoId });
    } else if (local) {
      piezasFusionadas.push({ ...local, pisoId });
    } else {
      piezasFusionadas.push({ ...remota!, pisoId });
    }
  }

  return { piezas: piezasFusionadas, conflictos };
}

export function fusionarEdificios(
  local: Edificio,
  remoto: Edificio
): { edificio: Edificio; conflictos: Conflicto[] } {
  if (local.id !== remoto.id) {
    throw new Error("No son el mismo edificio.");
  }

  const { pisos: pisosFusionados, conflictos: conflictosPisos } = fusionarPisos(
    local.pisos,
    remoto.pisos
  );

  const pisosIdsFinales = new Set(pisosFusionados.map((p) => p.id));
  const conflictosPiezas: Conflicto[] = [];

  const pisosConPiezasFusionadas = pisosFusionados.map((piso) => {
    const localPiso = local.pisos.find((p) => p.id === piso.id);
    const remotoPiso = remoto.pisos.find((p) => p.id === piso.id);
    const piezasLocales = (localPiso?.piezas ?? []).filter((p) => p.pisoId === piso.id);
    const piezasRemotas = (remotoPiso?.piezas ?? []).filter((p) => p.pisoId === piso.id);

    const { piezas, conflictos } = fusionarPiezas(piso.id, piezasLocales, piezasRemotas);
    conflictosPiezas.push(...conflictos);
    return { ...piso, piezas };
  });

  const pisosFiltrados = pisosConPiezasFusionadas.filter((p) => pisosIdsFinales.has(p.id));

  const edificioFusionado: Edificio = {
    ...local,
    pisos: pisosFiltrados,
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