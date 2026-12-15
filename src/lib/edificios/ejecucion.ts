/**
 * ejecucion — Módulo puro para la ejecución segura de piezas en Edificios (EDI1205A).
 * Módulo PURO: sin `node:*`, sin red, sin React.
 */

import type { Edificio, PiezaEjecutable } from "./tipos";
import type { ContextoPermisos } from "./permisos";
import { puedeEjecutarPiso } from "./permisos";

export interface OrdenEjecucion {
  piezaId: string;
  pisoId: string;
  tipo: PiezaEjecutable["tipo"];
  titulo: string;
  comando: string;
}

export type ResultadoEjecucion =
  | { ok: true; orden: OrdenEjecucion; pideConfirmar: boolean }
  | { ok: false; motivo: string };

export function planEjecucionPieza(
  edificio: Edificio,
  piezaId: string,
  ctx: ContextoPermisos
): ResultadoEjecucion {
  let piezaEncontrada: PiezaEjecutable | undefined;
  let pisoEncontrado: any | undefined;

  for (const piso of edificio.pisos) {
    const p = piso.piezas.find((pz) => pz.id === piezaId);
    if (p) {
      piezaEncontrada = p;
      pisoEncontrado = piso;
      break;
    }
  }

  if (!piezaEncontrada) {
    return { ok: false, motivo: "Esa pieza no existe." };
  }

  if (!pisoEncontrado) {
    return { ok: false, motivo: "Su piso ya no existe." };
  }

  if (!puedeEjecutarPiso(edificio, pisoEncontrado, ctx)) {
    return { ok: false, motivo: "No tienes permiso para ejecutar esto." };
  }

  const cmd = piezaEncontrada.comando.trim();
  if (cmd === "") {
    return { ok: false, motivo: "La pieza no tiene comando." };
  }

  // Validación: sin caracteres de control o más de 500 caracteres
  // Caracteres de control: permitimos solo imprimibles y espacios en blanco
  if (cmd.length > 500 || /[^\x20-\x7E\s]/.test(cmd)) {
    return { ok: false, motivo: "Comando inválido o demasiado largo." };
  }

  let pideConfirmar = false;
  if (
    piezaEncontrada.tipo === "comando" ||
    piezaEncontrada.tipo === "programa"
  ) {
    pideConfirmar = true;
  }
  
  const comandosPeligrosos = ["sudo ", "rm ", "curl ", "|"];
  if (comandosPeligrosos.some((c) => cmd.includes(c))) {
    pideConfirmar = true;
  }

  return {
    ok: true,
    orden: {
      piezaId: piezaEncontrada.id,
      pisoId: piezaEncontrada.pisoId,
      tipo: piezaEncontrada.tipo,
      titulo: `Ejecutar ${piezaEncontrada.nombre} (${pisoEncontrado.nombre})`,
      comando: cmd,
    },
    pideConfirmar,
  };
}
