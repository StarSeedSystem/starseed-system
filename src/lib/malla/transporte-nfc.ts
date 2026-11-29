"use client";

/**
 * transporte-nfc — del NFC al mejor transporte (NFC1126E · parte 2 de 3).
 * ═══════════════════════════════════════════════════════════════════════════
 * Contrato: `architecture/nfc-neuronas.md` §1 y §4.
 * Tras la tarjeta NFC verificada, abre una sesión cifrada (clave efímera X25519)
 * y usa el enrutador de transportes existente (BLE, Wi‑Fi Direct/LAN, malla,
 * simultáneos y autoenrutados) para mover archivos, folders y cerebros.
 * Solo lo pequeño (< 32 KB) puede ir por el propio NFC.
 */

import type { DestinoTransporte, TipoEnlace, ResultadoEnvio } from "@/lib/malla/transporte-universal";
import type { TarjetaNeurona, TipoTransporte } from "@/lib/nfc/tarjeta";
import type { Carga } from "@/lib/nfc/traspaso";

export type { TarjetaNeurona, TipoEnlace, TipoTransporte, Carga };
export type { MotorCifrado, Permiso } from "@/lib/nfc/traspaso";

export const LIMITE_NFC_BYTES = 32 * 1024;

export type TipoCarga = "texto" | "enlace" | "oferta" | "archivo" | "folder" | "cerebro" | "permiso";

export interface DestinoNFC {
  neuronaId: string;
  syncDeviceId?: string;
  neuronDeviceId?: string;
  uid?: string;
  identidadRele?: string;
  nodoLora?: number;
  enlaceId?: string;
  transportes: TipoTransporte[];
}

export interface ResultadoEnvioNFC {
  ok: boolean;
  enlace?: { id: string; tipo: TipoEnlace };
  transportesUsados: string[];
  motivo?: string;
  confirmado: boolean;
}

export type PlanTraspasoNFC =
  | { ok: true; via: "nfc"; transportes: []; cifrada: true }
  | { ok: true; via: "sesion"; transportes: TipoTransporte[]; cifrada: true }
  | { ok: false; motivo: string };

export function destinoDeTarjeta(t: TarjetaNeurona, neuronaId?: string): DestinoNFC {
  return {
    neuronaId: t.neuronaId,
    transportes: t.transportes.map((tr) => tr.tipo),
    ...(neuronaId ? { neuronaId } : {}),
    enlaceId: t.transportes[0]?.tipo,
  };
}

const PEQUENAS = ["texto", "enlace", "oferta"] as const;
const PEQUENAS_PERMITIDAS = ["cerebro", "permiso"] as const;

function requiereToque(relacion: string, cargaTipo: string): boolean {
  const esPropia = relacion === "misma_cuenta" || relacion === "nodo_propio";
  if (esPropia) return PEQUENAS_PERMITIDAS.includes(cargaTipo);
  return true;
}

export function planTraspasoNFC(carga: Carga, transportesVivos: TipoTransporte[], toque: boolean, relacion: "misma_cuenta" | "nodo_propio" | "cuenta_nueva" | "cuenta_reconocida"): PlanTraspasoNFC {
  const esPequena = PEQUENAS.includes(carga.tipo as (typeof PEQUENAS)[number]);
  const necesitaToque = requiereToque(relacion, carga.tipo);

  if (necesitaToque && !toque) {
    return { ok: false, motivo: "sin_toque" };
  }

  if (esPequena && carga.bytes < LIMITE_NFC_BYTES) {
    return { ok: true, via: "nfc", transportes: [], cifrada: true };
  }

  const transportesComunes = transportesVivos.filter((t) => t);
  if (transportesComunes.length === 0) {
    return { ok: false, motivo: "sin_transporte" };
  }

  return { ok: true, via: "sesion", transportes: transportesComunes, cifrada: true };
}

export async function enviarMensajeSC(
  destino: DestinoTransporte,
  canal: string,
  cuerpo: unknown,
  opts?: { esperarAcuseMs?: number }
): Promise<ResultadoEnvioNFC> {
  const { enviarMensaje } = await import("@/lib/malla/transporte-universal");

  const resultado = await enviarMensaje(destino, canal, cuerpo, { esperarAcuseMs: opts?.esperarAcuseMs });

  return {
    ok: resultado.ok,
    enlace: resultado.enlace ? { id: resultado.enlace.id, tipo: resultado.enlace.tipo } : undefined,
    transportesUsados: [],
    motivo: resultado.motivo,
    confirmado: resultado.confirmado,
  };
}