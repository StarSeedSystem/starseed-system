/**
 * permisos — Control de permisos puro para Edificios (EDI1205A).
 * Módulo PURO: sin `node:*`, sin red, sin React.
 */

import type { Edificio, Piso, PiezaEjecutable, NivelPermiso, PermisoPiso } from "./tipos";

export interface ContextoPermisos {
  usuarioId?: string;
  esDueno?: boolean;
  gruposUsuario?: string[];
}

/**
 * Comprueba si un usuario puede ver un piso.
 * Por defecto: privado (solo el dueño).
 */
export function puedeVerPiso(edificio: Edificio, piso: Piso, ctx: ContextoPermisos): boolean {
  if (ctx.esDueno || edificio.dueno === ctx.usuarioId) return true;
  switch (piso.permisos.ver) {
    case "publico":
      return true;
    case "privado":
      return false;
    case "grupo":
      // Si hay grupos asignados (o comprobación básica), por simplicidad de permisos puros
      return (ctx.gruposUsuario && ctx.gruposUsuario.length > 0) ?? false;
    default:
      return false;
  }
}

/**
 * Comprueba si un usuario puede editar un piso.
 */
export function puedeEditarPiso(edificio: Edificio, piso: Piso, ctx: ContextoPermisos): boolean {
  if (ctx.esDueno || edificio.dueno === ctx.usuarioId) return true;
  switch (piso.permisos.editar) {
    case "publico":
      return true;
    case "privado":
      return false;
    case "grupo":
      return (ctx.gruposUsuario && ctx.gruposUsuario.length > 0) ?? false;
    default:
      return false;
  }
}

/**
 * Comprueba si un usuario puede ejecutar un piso.
 */
export function puedeEjecutarPiso(edificio: Edificio, piso: Piso, ctx: ContextoPermisos): boolean {
  if (ctx.esDueno || edificio.dueno === ctx.usuarioId) return true;
  switch (piso.permisos.ejecutar) {
    case "publico":
      return true;
    case "privado":
      return false;
    case "grupo":
      return (ctx.gruposUsuario && ctx.gruposUsuario.length > 0) ?? false;
    default:
      return false;
  }
}

/**
 * Valida o restringe el permiso de una pieza ejecutable.
 * Regla del contrato: una pieza ejecutable nunca hereda más permiso que su piso.
 * Es decir, si el piso es privado, la pieza no puede ser pública.
 */
export function nivelPermisoPermitido(nivelPieza: NivelPermiso, nivelPiso: NivelPermiso): NivelPermiso {
  const jerarquia: Record<NivelPermiso, number> = {
    privado: 0,
    grupo: 1,
    publico: 2,
  };

  const valPieza = jerarquia[nivelPieza] ?? 0;
  const valPiso = jerarquia[nivelPiso] ?? 0;

  // Si la pieza pide más permiso que el piso, se acota al permiso del piso
  if (valPieza > valPiso) {
    return nivelPiso;
  }
  return nivelPieza;
}

/**
 * Valida si una pieza cumple con la regla de no tener un permiso más amplio que el piso.
 */
export function validarPermisosPieza(piso: Piso, pieza: PiezaEjecutable): boolean {
  const permitida = nivelPermisoPermitido(pieza.permiso, piso.permisos.ejecutar);
  return pieza.permiso === permitida;
}

/**
 * Ajusta o crea una pieza asegurando que no supere el permiso de ejecución del piso.
 */
export function sanitizarPermisoPieza(piso: Piso, pieza: PiezaEjecutable): PiezaEjecutable {
  const permisoAjustado = nivelPermisoPermitido(pieza.permiso, piso.permisos.ejecutar);
  if (permisoAjustado === pieza.permiso) return pieza;
  return {
    ...pieza,
    permiso: permisoAjustado,
  };
}
