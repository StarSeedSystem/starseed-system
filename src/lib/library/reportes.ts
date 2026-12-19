// src/lib/library/reportes.ts
// -----------------------------------------------------------------------------
// Reportes privados de fallo o mal uso (Ola LIB1218C · §3 "Reportes privados").
// -----------------------------------------------------------------------------

import type { NextRequest } from "next/server";

/** Identificador del paquete que reportan. */
export type PaqueteId = string;

/** Versión del paquete que se reporta. */
export type Version = string;

/** Tipo de reporte: fallo o mal uso. */
export type TipoReporte = "fallo" | "mal-uso";

/** Plataforma donde ocurrió el reporte. */
export type Plataforma = "starseed-os" | "astraura" | "web" | "mobile" | "desktop" | string;

/** Descripción libre del problema. */
export type Descripcion = string;

/** Pasos opcionales para reproducir. */
export type Pasos = string | null;

/** Datos de registro opcionales. */
export type Registros = Record<string, unknown> | null;

/** Contacto opcional. */
export type Contacto = string | null;

/** Un reporte privado. */
export interface Reporte {
    paqueteId: PaqueteId;
    version: Version;
    tipo: TipoReporte;
    plataforma: Plataforma;
    descripcion: Descripcion;
    pasos?: Pasos;
    registros?: Registros;
    contacto?: Contacto;
}

/** Tamaño máximo por campo en bytes (10 KB). */
const TAMANIO_MAX = 10 * 1024;

/** Recorta y limpia una cadena. */
function limpiarCampo(texto: string): string {
    if (typeof texto !== "string") return "";
    const truncado = texto.length > TAMANIO_MAX
        ? texto.slice(0, TAMANIO_MAX) + "..."
        : texto;
    const sinEmail = truncado.replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, "[email censurado]");
    const sinSecrets = sinEmail.replace(/(?:(?:sk|pk)_[A-Za-z0-9]{20,}|[A-Za-z0-9]{32,})=?["']?[^"',\s]+/g, "[secreto censurado]");
    return sinSecrets;
}

/** Valida un reporte. */
function validarReporte(reporte: unknown): reporte is Reporte {
    if (!reporte || typeof reporte !== "object") return false;
    const r = reporte as Partial<Reporte>;
    if (typeof r.paqueteId !== "string" || r.paqueteId.trim().length === 0) return false;
    if (typeof r.version !== "string" || r.version.trim().length === 0) return false;
    if (r.tipo && !["fallo", "mal-uso"].includes(r.tipo)) return false;
    if (typeof r.plataforma !== "string" || r.plataforma.trim().length === 0) return false;
    if (typeof r.descripcion !== "string" || r.descripcion.trim().length === 0) return false;
    if (r.pasos !== undefined && r.pasos !== null && typeof r.pasos !== "string") return false;
    if (r.registros !== undefined) {
        if (Array.isArray(r.registros)) return false;
        if (r.registros !== null && typeof r.registros !== "object") return false;
        if (r.registros !== null) {
            const entries = Object.entries(r.registros as Record<string, unknown>);
            for (const [key, value] of entries) {
                if (typeof key !== "string") return false;
                if (value !== null && typeof value === "string" && value.length > TAMANIO_MAX) {
                    // valor mayor al máximo permitidos se puede ignorar o registrar
                }
            }
        }
    }
    if (r.contacto !== undefined && r.contacto !== null && typeof r.contacto !== "string") return false;
    return true;
}

/** Formatea un reporte para entrega. */
const formatearParaEntregaInterno = (reporte: Reporte): { reporteLimpio: Reporte; camposOcultos: string[] } => {
    const ocultos: string[] = [];
    const limpiarValor = (valor: string): string => {
        if (valor.length > TAMANIO_MAX) {
            ocultos.push("valor_recortado");
            return valor.slice(0, TAMANIO_MAX) + "...";
        }
        const tieneEmail = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g.test(valor);
        if (tieneEmail) ocultos.push("email");
        const sinEmail = valor.replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, "[email censurado]");
        const tieneSecrets = /(?:(?:sk|pk)_[A-Za-z0-9]{20,}|[A-Za-z0-9]{32,})=?["']?[^"',\s]+/g.test(valor);
        if (tieneSecrets) ocultos.push("secreto");
        const sinSecrets = sinEmail.replace(/-(?:(?:sk|pk)_[A-Za-z0-9]{20,}|[A-Za-z0-9]{32,})=?["']?[^"',\s]+/g, "[secreto censurado]");
        return sinSecrets;
    };
    const reporteLimpio: Reporte = {
        paqueteId: limpiarCampo(reporte.paqueteId),
        version: limpiarCampo(reporte.version),
        tipo: reporte.tipo,
        plataforma: limpiarCampo(reporte.plataforma),
        descripcion: limpiarCampo(reporte.descripcion),
        pasos: reporte.pasos ? limpiarCampo(reporte.pasos) : undefined,
        registros: reporte.registros
            ? (typeof reporte.registros === "object" && !Array.isArray(reporte.registros)
                ? Object.fromEntries(
                    Object.entries(reporte.registros).map(([k, v]) => [k, typeof v === "string" ? limpiarValor(v) : v])
                )
                : null)
            : undefined,
        contacto: reporte.contacto ? limpiarCampo(reporte.contacto) : undefined,
    };
    return { reporteLimpio, camposOcultos: ocultos };
};

/** Construye línea JSONL para biblioteca. */
const construirLineaReporteBibliotecaInterno = (reporte: Reporte): string => {
    const { paqueteId, version, tipo, plataforma, descripcion, pasos, registros, contacto } = reporte;
    const partes = [
        `"${paqueteId.replace(/"/g, '\\"')}"`,
        `"${version.replace(/"/g, '\\"')}"`,
        `"${tipo}"`,
        `"${plataforma.replace(/"/g, '\\"')}"`,
        `"${descripcion.replace(/"/g, '\\"')}"`,
    ];
    if (pasos) {
        partes.push(`"${pasos.replace(/"/g, '\\"')}"`);
    } else {
        partes.push("null");
    }
    if (registros !== null && registros !== undefined) {
        const registrosStr = JSON.stringify(registros).replace(/"/g, '\\"');
        partes.push(`"${registrosStr}"`);
    } else {
        partes.push("null");
    }
    if (contacto) {
        partes.push(`"${contacto.replace(/"/g, '\\"')}"`);
    } else {
        partes.push("null");
    }
    return partes.join(", ");
};

export { validarReporte, formatearParaEntregaInterno as formatearParaEntrega, construirLineaReporteBibliotecaInterno as construirLineaReporteBiblioteca };
