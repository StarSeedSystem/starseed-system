"use client";

import type { Brain } from "@/lib/brains/brains";

/**
 * Telepatía del cerebro: vínculos purificados y normalizados.
 * Módulo puro, sin disco ni red. Contrato: architecture/cerebros-fusion-telepatia.md §5.
 */

export type DestinoTelepatia =
  | { tipo: "cerebro"; id: string }
  | { tipo: "grupo" | "comunidad" | "pagina"; id: string }
  | { tipo: "cuenta"; id: string };

export interface VinculoTelepatico {
  id: string;
  destino: DestinoTelepatia;
  alcance: { completo: boolean; memorias: string[]; carpetas: string[]; configuraciones: string[] };
  direccion: "enviar" | "recibir" | "ambas";
  acceso: "leer" | "escribir";
  auto: boolean;
  estado: "activo" | "pausado" | "pendiente";
  creadoEn: string;
  expiraEn?: string | null;
  ultimaSync?: string | null;
}

export const CONFIGURACIONES_TELEPATIA = ['servers','runtimes','skills','storage','apps','moa','channels','conectores','includes.personalities'] as const;

export function obtenerVinculos(cerebro: Brain): VinculoTelepatico[] {
  const raw = ((cerebro?.config as Record<string, unknown>)?.telepatia as unknown[]);
  if (!Array.isArray(raw)) return [];
  return normalizarVinculos(raw);
}

export function normalizarVinculo(v: unknown): VinculoTelepatico | null {
  if (!v || typeof v !== "object") return null;
  const vo = v as Record<string, unknown>;
  const id = String(vo.id || "");
  if (!id) return null;
  const destino = vo.destino as DestinoTelepatia;
  if (!destino || !["cerebro", "grupo", "comunidad", "pagina", "cuenta"].includes(destino.tipo)) return null;
  const alcance = vo.alcance as Partial<{ completo: boolean; memorias: string[]; carpetas: string[]; configuraciones: string[] }>;
  return {
    id,
    destino,
    alcance: {
      completo: !!alcance?.completo,
      memorias: Array.isArray(alcance?.memorias) ? alcance.memorias : [],
      carpetas: Array.isArray(alcance?.carpetas) ? alcance.carpetas : [],
      configuraciones: Array.isArray(alcance?.configuraciones) ? alcance.configuraciones : [],
    },
    direccion: ["enviar", "recibir", "ambas"].includes(String(vo.direccion)) ? (vo.direccion as "enviar" | "recibir" | "ambas") : "ambas",
    acceso: ["leer", "escribir"].includes(String(vo.acceso)) ? (vo.acceso as "leer" | "escribir") : "leer",
    auto: !!vo.auto,
    estado: ["activo", "pausado", "pendiente"].includes(String(vo.estado)) ? (vo.estado as "activo" | "pausado" | "pendiente") : "activo",
    creadoEn: String(vo.creadoEn || new Date().toISOString()),
    expiraEn: typeof vo.expiraEn === "string" ? vo.expiraEn : null,
    ultimaSync: typeof vo.ultimaSync === "string" ? vo.ultimaSync : null,
  };
}

export function normalizarVinculos(lista: unknown[]): VinculoTelepatico[] {
  return lista.map(normalizarVinculo).filter((v): v is VinculoTelepatico => v !== null);
}

export function destinoEnPalabras(
  v: VinculoTelepatico,
  cerebros: Array<{ id: string; name: string }> = [],
  entidades: { id: string; tipo: string; nombre: string }[] = [],
): string {
  const { destino } = v;
  if (destino.tipo === "cerebro") {
    const otro = cerebros.find((c) => c.id === destino.id);
    return otro ? otro.name : `Cerebro (${destino.id.slice(0, 8)})`;
  }
  if (destino.tipo === "cuenta") return `Cuenta externa «${destino.id}»`;
  const entidad = entidades.find((e) => e.id === destino.id && e.tipo === destino.tipo);
  const etiquetas: Record<string, string> = { grupo: "Grupo", comunidad: "Comunidad", pagina: "Página" };
  const etiqueta = etiquetas[destino.tipo] || "Entidad";
  return entidad ? `${etiqueta} «${entidad.nombre}»` : `${etiqueta} (${destino.id.slice(0, 8)})`;
}

export function alcanceResumido(alcance: VinculoTelepatico["alcance"]): string {
  if (alcance.completo) return "Cerebro completo";
  const partes: string[] = [];
  const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
  if (alcance.memorias.length) partes.push(plural(alcance.memorias.length, "memoria", "memorias"));
  if (alcance.carpetas.length) partes.push(plural(alcance.carpetas.length, "carpeta", "carpetas"));
  if (alcance.configuraciones.length) partes.push(plural(alcance.configuraciones.length, "configuración", "configuraciones"));
  return partes.length ? partes.join(", ") : "Nada seleccionado";
}

export function estadoConMotivo(v: VinculoTelepatico, ahora: number = Date.now()): { estado: string; motivo: string } {
  if (v.expiraEn && Date.parse(v.expiraEn) < ahora) return { estado: "caducado", motivo: "Expiró" };
  if (v.estado === "pausado") return { estado: "pausado", motivo: "Sincronización pausada" };
  if (v.estado === "pendiente") return { estado: "pendiente", motivo: "Esperando aceptación" };
  return { estado: "activo", motivo: v.ultimaSync ? `Última sincronización: ${new Date(v.ultimaSync).toLocaleDateString()}` : "Activo" };
}
