/**
 * ejecucion — Módulo puro para el plan de ejecución de piezas en edificios (EDI1214C).
 * Módulo PURO: sin `node:*`, sin red, sin React.
 */

import type { Edificio, Piso, PiezaEjecutable } from "./tipos";
import { puedeEjecutarPiso, type ContextoPermisos } from "./permisos";

export type ResultadoPlanEjecucion =
  | {
      ok: true;
      orden: {
        piezaId: string;
        pisoId: string;
        tipo: PiezaEjecutable["tipo"];
        titulo: string;
        comando: string;
      };
      pideConfirmar: boolean;
    }
  | {
      ok: false;
      motivo: string;
    };

/**
 * Comprueba si un comando contiene caracteres de control no permitidos.
 */
function tieneCaracteresDeControl(comando: string): boolean {
  for (let i = 0; i < comando.length; i++) {
    const code = comando.charCodeAt(i);
    // Caracteres de control ASCII (0-31 y 127), excepto tabulador (9) o salto de línea (10, 13) si aplica
    if (code < 32 && code !== 9 && code !== 10 && code !== 13) {
      return true;
    }
    if (code === 127) {
      return true;
    }
  }
  return false;
}

/**
 * Genera el plan de ejecución para una pieza ejecutable en un edificio bajo el contexto de permisos dado.
 */
export function planEjecucionPieza(
  edificio: Edificio,
  piezaId: string,
  ctx: ContextoPermisos,
): ResultadoPlanEjecucion {
  let pisoEncontrado: Piso | undefined;
  let piezaEncontrada: PiezaEjecutable | undefined;

  for (const piso of edificio.pisos || []) {
    const pieza = (piso.piezas || []).find((p) => p.id === piezaId);
    if (pieza) {
      pisoEncontrado = piso;
      piezaEncontrada = pieza;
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

  const comando = piezaEncontrada.comando;
  if (!comando || comando.trim() === "") {
    return { ok: false, motivo: "La pieza no tiene comando." };
  }

  if (comando.length > 500) {
    return { ok: false, motivo: "El comando excede los 500 caracteres permitidos." };
  }

  if (tieneCaracteresDeControl(comando)) {
    return { ok: false, motivo: "El comando contiene caracteres de control no permitidos." };
  }

  const tipo = piezaEncontrada.tipo;
  const cmdLower = comando.toLowerCase();

  let pideConfirmar = false;
  if (tipo === "comando" || tipo === "programa") {
    pideConfirmar = true;
  } else if (
    cmdLower.includes("sudo") ||
    cmdLower.includes("rm ") ||
    cmdLower.includes("curl") ||
    cmdLower.includes("|")
  ) {
    pideConfirmar = true;
  }

  const titulo = `Ejecutar ${piezaEncontrada.nombre} (${pisoEncontrado.nombre})`;

  return {
    ok: true,
    orden: {
      piezaId: piezaEncontrada.id,
      pisoId: pisoEncontrado.id,
      tipo,
      titulo,
      comando,
    },
    pideConfirmar,
  };
}
