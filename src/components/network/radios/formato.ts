/** Formato de números y textos de las radios (RADUI1216). Puro; coma decimal española. */

import type { CanalRadio, ClaseAntena } from "@/lib/network/radios";
import type { AptitudUso } from "./tipos-ui";

const coma = (n: string) => n.replace(".", ",");
/** Quita ceros finales SOLO de la parte decimal («2,500» → «2,5»; «40» se queda en «40»). */
const sinCeros = (t: string) => (t.includes(".") ? t.replace(/\.?0+$/, "") : t);

export function fMhz(khz: number | null | undefined, dec = 3): string {
  if (khz === null || khz === undefined || !Number.isFinite(khz)) return "—";
  const mhz = khz / 1000;
  const t = mhz >= 1000 ? mhz.toFixed(0) : sinCeros(mhz.toFixed(dec));
  return `${coma(t)} MHz`;
}

export function fAncho(khz: number | null | undefined): string {
  if (khz === null || khz === undefined || !Number.isFinite(khz)) return "—";
  return khz >= 1000 ? `${coma(sinCeros((khz / 1000).toFixed(khz % 1000 === 0 ? 0 : 3)))} MHz` : `${coma(String(khz))} kHz`;
}

export function fKbps(kbps: number | null | undefined): string {
  if (kbps === null || kbps === undefined || !Number.isFinite(kbps)) return "—";
  if (kbps >= 1000) return `${coma((kbps / 1000).toFixed(kbps >= 10000 ? 0 : 1))} Mbit/s`;
  return `${coma(sinCeros(kbps >= 10 ? kbps.toFixed(0) : kbps.toFixed(2)))} kbit/s`;
}

export function fDbm(d: number | null | undefined): string {
  return d === null || d === undefined || !Number.isFinite(d) ? "—" : `${coma(String(Math.round(d * 10) / 10)).replace("-", "−")} dBm`;
}

export function etiquetaCanal(clase: ClaseAntena, c: CanalRadio | null): string {
  if (!c) return clase === "ble" ? "salto de frecuencia automático (no fija canal)" : "—";
  const n = c.numero !== null ? (clase.startsWith("lora") ? `ranura ${c.numero}` : clase.startsWith("wifi") || clase === "ble" ? `canal ${c.numero}` : c.id) : c.id;
  return `${n} · ${fMhz(c.frecuenciaKhz)}`;
}

export const ETIQUETA_APTITUD: Record<AptitudUso, string> = { optima: "Óptima", apta: "Apta", limitada: "Limitada", "no-apta": "No apta" };
