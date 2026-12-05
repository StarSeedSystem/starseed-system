/* StarSeed XR · SPLATS GAUSSIANOS. Módulo PURO: entrada → salida, sin red, sin disco,
   sin procesos lanzados. Perfiles de nivel, validación de URLs y cargador seguro. */
import type { NivelCalidad } from "./tipos";

export function puedeUsarSplat(nivel: NivelCalidad): boolean {
    return nivel === "alta" || nivel === "maxima";
}

export const URL_OK = "https://biblioteca.starseed.os/splats/jardin.spz";
export const PRESUPUESTO_SPLAT = {
    minima: 0,
    baja: 0,
    media: 0,
    alta: 1_500_000,
    maxima: 3_000_000,
} as const;

export interface SplatMeshOptions {
    url: string;
    maxSplats: number;
}

export interface ClaseSplat<T = unknown> {
    initialized: Promise<unknown>;
    new (opciones: SplatMeshOptions): T;
}

export interface MallaSplat {
    initialized: Promise<unknown>;
    url: string;
    maxSplats: number;
}

export function urlSplatSegura(url: string | URL): boolean {
    if (typeof url === "string") {
        if (!url) return false;
        try {
            const parsed = new URL(url);
            if (parsed.protocol !== "https:") return false;
            if (parsed.username) return false;
            return true;
        } catch {
            return false;
        }
    }
    if (url instanceof URL) {
        return url.protocol === "https:" && !url.username;
    }
    return false;
}

export function marcadorSplat(nivel: NivelCalidad, url?: string): string | null {
    if (nivel === "baja" || nivel === "media") {
        return "Este objeto necesita un aparato más potente.";
    }
    if (nivel === "alta" && !url) {
        return "Este splat de la Biblioteca todavía no tiene enlace de descarga.";
    }
    if (nivel === "maxima" && url) {
        return null;
    }
    return null;
}

export async function cargarSplat(
    url: string | URL,
    opciones: {
        bytes?: number;
        SplatMesh: ClaseSplat;
        nivel?: NivelCalidad;
        pedir?: typeof fetch;
    } = {},
): Promise<{ ok: boolean; motivo?: string }> {
    if (opciones.pedir) {
        const targetUrl = typeof url === "string" ? url : String(url);
        const respuesta = await opciones.pedir(targetUrl);
        if (!respuesta.ok) {
            return { ok: false, motivo: "URL no accesible" };
        }
        const contentLength = respuesta.headers.get("Content-Length");
        if (contentLength && parseInt(contentLength) > PRESUPUESTO_SPLAT.maxima) {
            return { ok: false, motivo: `Excede el límite de ${PRESUPUESTO_SPLAT.maxima} bytes` };
        }
    } else if (!urlSplatSegura(url)) {
        return { ok: false, motivo: "URL debe ser https segura" };
    }

    const { bytes, SplatMesh, nivel } = opciones;

    let presupuesto: number | undefined;
    let maxSplatsParaOpciones: number | undefined;

    if (nivel) {
        if (!puedeUsarSplat(nivel)) {
            return { ok: false, motivo: `Nivel ${nivel} no admitido` };
        }
        presupuesto = PRESUPUESTO_SPLAT[nivel];
        maxSplatsParaOpciones = presupuesto;
    } else {
        if (bytes && bytes > PRESUPUESTO_SPLAT.maxima) {
            return { ok: false, motivo: `Excede el límite de 60 MB` };
        }
    }

    try {
        const opcionesMalla: SplatMeshOptions = { url: String(url) };
        if (maxSplatsParaOpciones !== undefined) {
            opcionesMalla.maxSplats = maxSplatsParaOpciones;
        }
        const malla = new SplatMesh(opcionesMalla);
        if (typeof malla.initialized !== "undefined" && malla.initialized instanceof Promise) {
            await malla.initialized;
        }
        return { ok: true };
    } catch (error: unknown) {
        const motivo = error instanceof Error && error.message.length > 0 ? error.message : "Error desconocido";
        return { ok: false, motivo };
    }
}