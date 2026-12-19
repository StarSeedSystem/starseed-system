// ════════════════════════════════════════════════════════════════════════════
// StarSeed OS — Biblioteca · Visor de versiones (cola 1218b)
// ------------------------------------------------------------------------------
// Gestión pura de etiquetas y tipos de versiones: oficial, prueba, réplica, rama.
// ════════════════════════════════════════════════════════════════════════════

export type TipoVersion = "oficial" | "prueba-publica" | "replica-publica" | "rama";

export interface VersionInfo {
    id: string;
    paqueteId: string;
    etiqueta: TipoVersion;
    fecha: string; // ISO 8601
    autor: string;
    instalable: boolean;
}

export function obtenerEtiquetaTexto(tipo: TipoVersion): string {
    switch (tipo) {
        case "oficial": return "Oficial · beta";
        case "prueba-publica": return "Prueba pública";
        case "replica-publica": return "Réplica pública";
        case "rama": return "Rama";
    }
}

export function filtrarVersiones(versiones: VersionInfo[], tipo?: TipoVersion): VersionInfo[] {
    if (!tipo) return versiones;
    return versiones.filter(v => v.etiqueta === tipo);
}
