/**
 * Destinos para control directo de Astraura (Freefall).
 * Lista de destinos, permisos por función y elección de medio.
 * Puro, sin `node:*`, nunca lanza.
 */

import type { Nivel } from "@/lib/control-remoto/niveles";

export type TipoDestino =
  | "esta-neurona"
  | "neurona-cuenta"
  | "nodo-publico"
  | "nodo-privado"
  | "servidor-publico"
  | "servidor-privado";

export type NivelPermiso = Nivel | "guiar" | "actuar" | "terminal" | "ajustes";

export type MedioTransporte =
  | "bluetooth"
  | "wifi-direct"
  | "red-local"
  | "capa"
  | "servidor";

export interface DestinoControl {
  id: string;
  tipo: TipoDestino;
  nombre: string;
  color: string;
  nivelPermiso: NivelPermiso;
  medioPreferido: MedioTransporte;
  requiereConsentimiento: boolean;
  soloContenedorAislado?: boolean;
}

export interface PermisoDestino {
  destinoId: string;
  nivel: NivelPermiso;
  concedidoPor: string;
  concedidoEn: string;
}

export interface RegistroSesionControl {
  destinoId: string;
  destinoTipo: TipoDestino;
  nivelPermiso: NivelPermiso;
  medioUsado: MedioTransporte;
  colorNeurona: string;
  timestamp: string;
}

const TIPOS_DESTINO: readonly TipoDestino[] = [
  "esta-neurona",
  "neurona-cuenta",
  "nodo-publico",
  "nodo-privado",
  "servidor-publico",
  "servidor-privado",
] as const;

const NIVELES_PERMISO: readonly NivelPermiso[] = [
  "ver",
  "guiar",
  "actuar",
  "terminal",
  "ajustes",
  "controlar",
  "modificar",
  "administrar",
] as const;

const MEDIOS_TRANSPORTE: readonly MedioTransporte[] = [
  "bluetooth",
  "wifi-direct",
  "red-local",
  "capa",
  "servidor",
] as const;

const ORDEN_MEDIOS: readonly MedioTransporte[] = [
  "bluetooth",
  "wifi-direct",
  "red-local",
  "capa",
  "servidor",
] as const;

const ORDEN_NIVELES: readonly NivelPermiso[] = [
  "ver",
  "guiar",
  "actuar",
  "terminal",
  "ajustes",
  "controlar",
  "modificar",
  "administrar",
] as const;

export function validarTipoDestino(tipo: string): TipoDestino | null {
  return TIPOS_DESTINO.includes(tipo as TipoDestino) ? (tipo as TipoDestino) : null;
}

export function validarNivelPermiso(nivel: string): NivelPermiso | null {
  return NIVELES_PERMISO.includes(nivel as NivelPermiso) ? (nivel as NivelPermiso) : null;
}

export function validarMedioTransporte(medio: string): MedioTransporte | null {
  return MEDIOS_TRANSPORTE.includes(medio as MedioTransporte) ? (medio as MedioTransporte) : null;
}

export function filtrarDestinosDisponibles(
  destinos: DestinoControl[],
  filtros: {
    tipo?: TipoDestino;
    nivelMinimo?: NivelPermiso;
    mediosDisponibles?: MedioTransporte[];
  } = {}
): DestinoControl[] {
  return destinos.filter((destino) => {
    if (filtros.tipo && destino.tipo !== filtros.tipo) return false;

    if (filtros.nivelMinimo) {
      const idxDestino = ORDEN_NIVELES.indexOf(destino.nivelPermiso);
      const idxMinimo = ORDEN_NIVELES.indexOf(filtros.nivelMinimo);
      if (idxDestino < idxMinimo) return false;
    }

    if (filtros.mediosDisponibles && filtros.mediosDisponibles.length > 0) {
      if (!filtros.mediosDisponibles.includes(destino.medioPreferido)) return false;
    }

    return true;
  });
}

export function elegirMedioMasDirecto(
  mediosSoportadosOrigen: MedioTransporte[],
  mediosSoportadosDestino: MedioTransporte[],
  medioFijado?: MedioTransporte
): MedioTransporte | null {
  if (medioFijado) {
    const comun = mediosSoportadosOrigen.includes(medioFijado) && mediosSoportadosDestino.includes(medioFijado);
    return comun ? medioFijado : null;
  }

  for (const medio of ORDEN_MEDIOS) {
    if (mediosSoportadosOrigen.includes(medio) && mediosSoportadosDestino.includes(medio)) {
      return medio;
    }
  }

  return null;
}

function indiceNivel(nivel: NivelPermiso): number {
  return ORDEN_NIVELES.indexOf(nivel);
}

export function permisoPermiteAccion(nivelDestino: NivelPermiso, accionRequerida: NivelPermiso): boolean {
  return indiceNivel(nivelDestino) >= indiceNivel(accionRequerida);
}

export function nodoPublicoSoloContenedorAislado(destino: DestinoControl): boolean {
  return destino.tipo === "nodo-publico" && destino.soloContenedorAislado === true;
}

export function votoComunidadNoAnulaPermisoPersonal(destino: DestinoControl, accion: NivelPermiso): boolean {
  if (destino.tipo !== "nodo-publico") return true;
  return permisoPermiteAccion(destino.nivelPermiso, accion);
}

export function colorNeuronaActuante(destino: DestinoControl): string {
  return destino.color;
}

export function registrarSesionControl(
  destino: DestinoControl,
  nivelUsado: NivelPermiso,
  medioUsado: MedioTransporte
): RegistroSesionControl {
  return {
    destinoId: destino.id,
    destinoTipo: destino.tipo,
    nivelPermiso: nivelUsado,
    medioUsado,
    colorNeurona: destino.color,
    timestamp: new Date().toISOString(),
  };
}