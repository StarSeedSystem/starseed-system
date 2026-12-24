/**
 * Dónde vive cada cerebro, neurona o nodo (SEM1224 · architecture/nodos-starseed-1224.md §7). Lo elegido viaja con la cuenta;
 * lo que pasó en la última sincronía se queda en cada aparato.
 */
import { safeGet, safeSet } from "@/lib/safe-storage";
import { ajusteDeCuenta, esObjeto } from "./guardado";

export type Papel = "respaldo" | "principal";
/** Un nodo de la red es un cerebro con sus servidores: usa «cerebro». */
export type TipoLugar = "cerebro" | "neurona";
export interface Lugar {
  nodoId: string; papel: Papel;
  /** Neurona virtual que lo lleva en el servidor. */
  recursoId?: string;
  /** Hay un enlace de lectura abierto a quien lo tenga (solo cerebros). */
  publico?: boolean;
}
export type Lugares = Record<string, Lugar>;
export const claveLugar = (tipo: TipoLugar, id: string): string => `${tipo}:${id}`;

/** PURA. */
export function normalizarLugares(x: unknown): Lugares {
  const r: Lugares = {};
  if (!esObjeto(x)) return r;
  for (const [k, v] of Object.entries(x)) {
    if (!/^(cerebro|neurona):.+/.test(k) || !esObjeto(v) || typeof v.nodoId !== "string" || (v.papel !== "respaldo" && v.papel !== "principal")) continue;
    r[k] = { nodoId: v.nodoId, papel: v.papel, ...(typeof v.recursoId === "string" ? { recursoId: v.recursoId } : {}), ...(v.publico === true ? { publico: true } : {}) };
  }
  return r;
}
const guardado = ajusteDeCuenta("starseed.servidores.lugares.v1", "starseed:servidores-lugares", normalizarLugares);
export const useLugares = guardado.useValor;
export const leerLugares = guardado.leer;
export function ponerLugar(clave: string, l: Lugar | null): void {
  const { [clave]: _antes, ...resto } = guardado.leer();
  guardado.guardar(l ? { ...resto, [clave]: l } : resto);
}

/* ── Última sincronía, solo de este aparato ── */
export interface Ultima { t: number; ok: boolean; texto: string }
const ULTIMAS = "starseed.servidores.ultimas.v1";
const objeto = <T,>(clave: string): Record<string, T> => { try { const x: unknown = JSON.parse(safeGet(clave) ?? "{}"); return esObjeto(x) ? (x as Record<string, T>) : {}; } catch { return {}; } };
export const ultimaDe = (clave: string): Ultima | null => objeto<Ultima>(ULTIMAS)[clave] ?? null;
export function anotarUltima(clave: string, u: Ultima | null): void {
  const { [clave]: _antes, ...resto } = objeto<Ultima>(ULTIMAS);
  safeSet(ULTIMAS, JSON.stringify(u ? { ...resto, [clave]: u } : resto));
  if (typeof window !== "undefined") window.dispatchEvent(new Event("starseed:servidores-ultimas"));
}
/** Cómo estaba cada memoria la última vez que este aparato y el servidor quedaron iguales: huella y fecha de aquí. */
export type Bases = Record<string, { h: string; t: string }>;
const BASES = "starseed.servidores.bases.v1";
export const basesDe = (cerebroId: string): Bases => objeto<Bases>(BASES)[cerebroId] ?? {};
export function guardarBases(cerebroId: string, b: Bases | null): void {
  const { [cerebroId]: _antes, ...resto } = objeto<Bases>(BASES);
  safeSet(BASES, JSON.stringify(b ? { ...resto, [cerebroId]: b } : resto));
}
/** Qué memorias enseñaba el enlace de lectura la última vez que este aparato lo puso al día. */
const FIRMAS = "starseed.servidores.enlaces.v1";
export const firmaDe = (cerebroId: string): string => objeto<string>(FIRMAS)[cerebroId] ?? "";
export function guardarFirma(cerebroId: string, f: string | null): void {
  const { [cerebroId]: _antes, ...resto } = objeto<string>(FIRMAS);
  safeSet(FIRMAS, JSON.stringify(f ? { ...resto, [cerebroId]: f } : resto));
}

const DIA = 86_400_000;
/** PURA. El principal se revisa cada dos minutos; el respaldo, una vez al día. Tras un fallo se espera un cuarto de hora. */
export function toca(papel: Papel, u: Ultima | null, ahora: number): boolean {
  if (!u) return true;
  const espera = !u.ok ? 900_000 : papel === "principal" ? 110_000 : DIA;
  return ahora - u.t >= espera || u.t > ahora;
}

export type Accion = "igual" | "subir" | "bajar" | "conflicto";
/**
 * PURA. Quién cambió desde la última vez que estaban iguales. Solo un principal trae cambios del servidor, y solo si lo de
 * aquí sigue como estaba; si cambiaron los dos, gana lo de aquí y lo del servidor se guarda como versión.
 */
export function decidir(papel: Papel, local: string, remota: string | undefined, base: string | undefined): Accion {
  if (remota === undefined) return "subir";
  if (local === remota) return "igual";
  if (papel === "respaldo" || base === remota) return "subir";
  return base === local ? "bajar" : "conflicto";
}
