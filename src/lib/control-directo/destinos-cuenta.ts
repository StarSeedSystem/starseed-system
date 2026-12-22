/**
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * No hay equivalente en Freefall (un solo equipo).
 *
 * Destinos de la cuenta: convierte los dispositivos del registro en destinos de control.
 * Puro, sin `node:*`, nunca lanza.
 */

import type { DestinoControl, TipoDestino, NivelPermiso, MedioTransporte } from "./destinos";
import type { DeviceInfo } from "@/lib/network/device-registry";
import { colorDe } from "@/lib/neurons/color-publico";
import { nodoPublicoSoloContenedorAislado } from "./destinos";

export type FuenteDispositivos = () => DeviceInfo[] | Promise<DeviceInfo[]>;

export interface OpcionesDestinosCuenta {
  /** Id de la neurona actual (inyectable para pruebas; por defecto se lee de localStorage). */
  idNeuronaActual?: string | null;
}

function obtenerIdNeuronaActual(opciones?: OpcionesDestinosCuenta): string | null {
  if (opciones?.idNeuronaActual !== undefined) return opciones.idNeuronaActual;
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage?.getItem("starseed.device.id") ?? null;
  } catch {
    return null;
  }
}

function tipoDesdeEtiqueta(label: string): TipoDestino {
  const l = label.toLowerCase();
  if (l.includes("nodo público") || l.includes("nodo publico") || l.includes("public node")) return "nodo-publico";
  if (l.includes("nodo privado") || l.includes("private node")) return "nodo-privado";
  if (l.includes("nodo")) return "nodo-privado";
  if (l.includes("servidor público") || l.includes("servidor publico") || l.includes("public server")) return "servidor-publico";
  if (l.includes("servidor privado") || l.includes("private server")) return "servidor-privado";
  if (l.includes("servidor")) return "servidor-privado";
  return "neurona-cuenta";
}

function medioPreferidoPara(tipo: TipoDestino, publicIp: string | null): MedioTransporte {
  if (tipo === "esta-neurona") return "capa";
  if (tipo === "neurona-cuenta") return publicIp ? "wifi-direct" : "capa";
  if (tipo === "nodo-privado") return publicIp ? "red-local" : "servidor";
  if (tipo === "nodo-publico") return "servidor";
  if (tipo === "servidor-privado") return publicIp ? "red-local" : "servidor";
  return "servidor";
}

function nivelPermisoPorDefecto(tipo: TipoDestino): NivelPermiso {
  if (tipo === "esta-neurona") return "controlar";
  if (tipo === "neurona-cuenta") return "controlar";
  if (tipo === "nodo-privado") return "ver";
  if (tipo === "nodo-publico") return "ver";
  if (tipo === "servidor-privado") return "ver";
  return "ver";
}

function requiereConsentimientoPorTipo(tipo: TipoDestino): boolean {
  return tipo !== "esta-neurona";
}

function mapearDispositivoADestino(
  device: DeviceInfo,
  indice: number,
  total: number,
  idNeuronaActual: string | null
): DestinoControl {
  const esEstaNeurona = idNeuronaActual !== null && device.id === idNeuronaActual;
  const tipo: TipoDestino = esEstaNeurona ? "esta-neurona" : (indice === 0 && idNeuronaActual === null ? "esta-neurona" : tipoDesdeEtiqueta(device.label));
  const color = colorDe(device.id);
  const publicIp = device.publicIp;
  const nivelPermiso = nivelPermisoPorDefecto(tipo);
  const medioPreferido = medioPreferidoPara(tipo, publicIp);
  const requiereConsentimiento = requiereConsentimientoPorTipo(tipo);
  const soloContenedorAislado = tipo === "nodo-publico" && !publicIp;

  return {
    id: device.id,
    tipo,
    nombre: device.label || (esEstaNeurona ? "Esta neurona" : `Dispositivo ${indice + 1}`),
    color,
    nivelPermiso,
    medioPreferido,
    requiereConsentimiento,
    ...(soloContenedorAislado ? { soloContenedorAislado: true } : {}),
  };
}

function ordenarDestinos(destinos: DestinoControl[]): DestinoControl[] {
  const ordenTipo: Record<TipoDestino, number> = {
    "esta-neurona": 0,
    "neurona-cuenta": 1,
    "nodo-privado": 2,
    "nodo-publico": 3,
    "servidor-privado": 4,
    "servidor-publico": 5,
  };
  return [...destinos].sort((a, b) => ordenTipo[a.tipo] - ordenTipo[b.tipo]);
}

async function fuentePorDefecto(): Promise<DeviceInfo[]> {
  const { readMirrorDevices } = await import("@/lib/network/device-registry");
  return readMirrorDevices();
}

export async function destinosDeLaCuenta(
  fuente: FuenteDispositivos = fuentePorDefecto,
  opciones?: OpcionesDestinosCuenta
): Promise<DestinoControl[]> {
  const idNeuronaActual = obtenerIdNeuronaActual(opciones);
  const dispositivos = await fuente();
  const destinos = dispositivos.map((device, index) =>
    mapearDispositivoADestino(device, index, dispositivos.length, idNeuronaActual)
  );
  return ordenarDestinos(destinos);
}

export type AjustesDestino = Record<TipoDestino, "ninguno" | "ver" | "controlar" | "modificar" | "administrar">;

function nivelPermitido(nivel: "ninguno" | "ver" | "controlar" | "modificar" | "administrar"): boolean {
  return nivel !== "ninguno";
}

export function destinoPorDefecto(
  lista: DestinoControl[],
  ajustes: AjustesDestino
): DestinoControl | null {
  if (lista.length === 0) return null;

  const candidatos = lista.filter((destino) => {
    const nivelAjuste = ajustes[destino.tipo];
    if (!nivelPermitido(nivelAjuste)) return false;
    if (nodoPublicoSoloContenedorAislado(destino)) return false;
    return true;
  });

  if (candidatos.length === 0) return null;

  return candidatos[0];
}
