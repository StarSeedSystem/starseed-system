/**
 * ═══════════════════════════════════════════════════════════════════════════
 * Mensajes de actualización para la persona (MAN1130P · 2026-12-01)
 * Módulo PURO: sin React, sin node:*, sin process.cwd().
 *
 * Traduce errores técnicos del actualizador a frases llanas en español,
 * con el detalle técnico plegado. Nada de texto en inglés en la ventana.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { describirError, formatearErrorActualizacion, type ErrorActualizacion } from "@/lib/actualizaciones/errores";
import { analizarVersion } from "@/lib/capas/comparar-versiones";

/** Nivel de detalle del mensaje para la UI. */
export type NivelDetalle = "llano" | "técnico";

/** Resultado de formatear un error de actualización para mostrar. */
export interface MensajeActualizacion {
  /** Texto principal que se muestra a la persona (en español, sin jerga). */
  texto: string;
  /** Si hay un detalle técnico plegable (null = no hay). */
  detalleTecnico: string | null;
  /** Tipo visual: "ámbar" = aviso suave (p.ej. falta plataforma), "rojo" = error. */
  tipo: "ámbar" | "rojo";
  /** Si tiene sentido que la app reintente sola. */
  reintentable: boolean;
}

/**
 * Convierte un error crudo (lo que venga de Rust, Kotlin, fetch, Tauri…) en un
 * mensaje listo para pintar en la UI.
 *
 * @param crudo - El error tal como llega (string, Error, objeto con message, null…)
 * @param versionInstalada - Versión que tiene la persona ahora (p.ej. "0.5.1-prueba.22")
 * @returns MensajeActualizacion con texto llano, detalle técnico opcional y tipo visual.
 *
 * Ejemplos:
 *   - crudo: "were found in the response platforms object…", versionInstalada: "0.5.1-prueba.22"
 *     → { texto: "Esta versión de prueba aún no tiene paquete para tu sistema; sigues en la 0.5.1-prueba.22, que funciona. Se volverá a mirar sola.", detalleTecnico: "were found in the response platforms object…", tipo: "ámbar", reintentable: true }
 *   - crudo: "HTTP 504", versionInstalada: "0.5.0"
 *     → { texto: "GitHub no respondió (504). Reintenta en unos minutos; probé también por otra ruta.", detalleTecnico: "HTTP 504", tipo: "rojo", reintentable: true }
 */
export function mensajeDeError(crudo: unknown, versionInstalada: string): MensajeActualizacion {
  const base = formatearErrorActualizacion(crudo, versionInstalada);
  if (!base) {
    return { texto: "", detalleTecnico: null, tipo: "rojo", reintentable: false };
  }

  const tecnico = textoDe(crudo).trim();
  const esSinPlataforma = base.tipo === "ámbar";

  // Detalle técnico siempre plegado (máx 300 chars) para no saturar la UI
  const detalle = tecnico ? tecnico.slice(0, 300) : null;

  return {
    texto: base.texto,
    detalleTecnico: detalle,
    tipo: base.tipo,
    reintentable: esSinPlataforma || base.texto.includes("Reintenta") || base.texto.includes("intentaré"),
  };
}

/**
 * Mensaje específico para cuando el manifiesto de prueba no trae la plataforma
 * de la persona (caso "sin-plataforma"). Incluye la versión instalada y dice
 * que se reintentará solo.
 */
export function mensajeFaltaPlataforma(versionInstalada: string, detalle?: string): MensajeActualizacion {
  return {
    texto: `Esta versión todavía no tiene archivo para tu sistema; sigues en la ${versionInstalada}, que funciona. Se volverá a mirar sola.`,
    detalleTecnico: detalle ?? null,
    tipo: "ámbar",
    reintentable: true,
  };
}

/**
 * Mensaje para publicación parcial (el director detectó que faltan plataformas
 * porque GitHub no dio máquina). Se muestra en la vista del director/estado.
 */
export function mensajePublicacionParcial(version: string, plataformasFaltantes: string[]): string {
  const lista = plataformasFaltantes.join(", ");
  return `La versión ${version} se publicó A MEDIAS en el canal de pruebas. Falta ${lista} (GitHub no asignó máquina). La dirección reintentará la pierna faltante una vez.`;
}

/**
 * Mensaje cuando la versión de prueba se basa en la última PUBLICADA + 1
 * (no en el número de ejecución de GitHub). Para notas/registro.
 * La base de la prueba es la versión oficial + 1 parche (igual que baseDePrueba en canal-pruebas.mjs).
 */
export function notaVersionPrueba(versionOficial: string, ultimaPublicada: string | null, numeroEjecucion: number): string {
  const vOficial = analizarVersion(versionOficial);
  const base = vOficial ? `${vOficial.mayor}.${vOficial.menor}.${vOficial.parche + 1}` : versionOficial.replace(/^v/i, "");

  if (ultimaPublicada) {
    const vPublicada = analizarVersion(ultimaPublicada);
    const siguiente = vPublicada && vPublicada.numeroEtiqueta !== null ? vPublicada.numeroEtiqueta + 1 : numeroEjecucion;
    return `Versión de prueba ${base}-prueba.${siguiente}: basada en la última publicada (${ultimaPublicada}) + 1.`;
  }
  return `Versión de prueba ${base}-prueba.${numeroEjecucion}: no hay última publicada, se usa el n.º de ejecución de GitHub (${numeroEjecucion}).`;
}

/* ─────────────────────────── Helpers internos ─────────────────────────── */

function textoDe(x: unknown): string {
  if (typeof x === "string") return x;
  if (x && typeof x === "object" && typeof (x as { message?: unknown }).message === "string") return (x as { message: string }).message;
  return "";
}

/* ─────────────────────────── Re-exports para compatibilidad ─────────────────────────── */

export type { ErrorActualizacion };
export { describirError, formatearErrorActualizacion };