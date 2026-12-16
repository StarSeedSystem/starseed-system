/**
 * ejecucion — Planificación de ejecución de piezas ejecutables (BKL1214 / EDF1214C).
 * Módulo PURO: sin `node:*`, sin red, sin React.
 */

import type { Edificio, Piso, PiezaEjecutable, ContextoPermisos } from "./tipos";
import { puedeEjecutarPiso } from "./permisos";

export interface OrdenEjecucion {
  piezaId: string;
  pisoId: string;
  tipo: PiezaEjecutable["tipo"];
  titulo: string;
  comando: string;
}

export type ResultadoPlanEjecucion =
  | { ok: true; orden: OrdenEjecucion; pideConfirmar: boolean }
  | { ok: false; motivo: string };

const CARACTERES_CONTROL_REGEX = /[\x00-\x1F\x7F]/;
const MAX_LONGITUD_COMANDO = 500;
const PALABRAS_PELIGROSAS = ["sudo", "rm ", "curl", "|"] as const;

function tieneCaracteresControl(texto: string): boolean {
  return CARACTERES_CONTROL_REGEX.test(texto);
}

function contienePalabrasPeligrosas(comando: string): boolean {
  const lower = comando.toLowerCase();
  return PALABRAS_PELIGROSAS.some((p) => lower.includes(p));
}

function requiereConfirmacion(tipo: PiezaEjecutable["tipo"], comando: string): boolean {
  if (tipo === "comando" || tipo === "programa") return true;
  return contienePalabrasPeligrosas(comando);
}

export function planEjecucionPieza(
  edificio: Edificio,
  piezaId: string,
  ctx: ContextoPermisos
): ResultadoPlanEjecucion {
  // Buscar la pieza en todos los pisos
  let pieza: PiezaEjecutable | undefined;
  let pisoDeLaPieza: Piso | undefined;

  for (const p of edificio.pisos) {
    const encontrada = p.piezas.find((pz) => pz.id === piezaId);
    if (encontrada) {
      pieza = encontrada;
      pisoDeLaPieza = p;
      break;
    }
  }

  if (!pieza) {
    return { ok: false, motivo: "Esa pieza no existe." };
  }

  // Verificar que el piso de la pieza existe en el edificio
  const piso = edificio.pisos.find((p) => p.id === pieza.pisoId);
  if (!piso) {
    return { ok: false, motivo: "Su piso ya no existe." };
  }

  if (!puedeEjecutarPiso(edificio, piso, ctx)) {
    return { ok: false, motivo: "No tienes permiso para ejecutar esto." };
  }

  const comandoTrim = pieza.comando.trim();
  if (!comandoTrim) {
    return { ok: false, motivo: "La pieza no tiene comando." };
  }

  if (tieneCaracteresControl(pieza.comando)) {
    return { ok: false, motivo: "El comando contiene caracteres de control no permitidos." };
  }

  if (pieza.comando.length > MAX_LONGITUD_COMANDO) {
    return { ok: false, motivo: `El comando supera los ${MAX_LONGITUD_COMANDO} caracteres permitidos.` };
  }

  const pideConfirmar = requiereConfirmacion(pieza.tipo, pieza.comando);
  const titulo = `Ejecutar ${pieza.nombre} (${piso.nombre})`;

  return {
    ok: true,
    orden: {
      piezaId: pieza.id,
      pisoId: piso.id,
      tipo: pieza.tipo,
      titulo,
      comando: pieza.comando,
    },
    pideConfirmar,
  };
}