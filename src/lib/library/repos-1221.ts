// ════════════════════════════════════════════════════════════════════════════
// StarSeed OS — Biblioteca · Tanda 1221 · Freefall original (FOR1221A · FFS1221-25)
// ------------------------------------------------------------------------------
// Ficha de walidboulanouar/freefall (MIT) en el catálogo: preinstalada como módulo
// de Astraura y de la Protomolécula, con actualización automática por releases
// (etiquetas v*). La integración principal es el control directo nativo
// (src/lib/control-directo, adaptado de Freefall); la app original queda como motor
// alternativo en Mac/Linux y como servidor MCP para los directores de MetaGenesis.
// Datos: `config/repos-libreria-1221.json`. Contrato: architecture/matriz-cobertura-freefall.md.
//
// Mismo patrón que `repos-1217.ts`. Módulo PURO y SIN "use client": lo importan
// `packages.ts` (cliente), `defaults-seed.ts` y `/api/library/actualizaciones`
// (servidor). NADA de `node:fs`.
// ════════════════════════════════════════════════════════════════════════════

import type { LibraryPackage } from "./packages";
import datos from "../../../config/repos-libreria-1221.json";
import type { FichaTanda1026 } from "./repos-1026";
import { autorDe, resumenRequisitos, tipoDeFicha, versionCorta } from "./repos-1025";

/** Una ficha tal y como la deja `config/repos-libreria-1221.json`: la de la tanda 1026, sin cambios de forma. */
export type FichaTanda1221 = FichaTanda1026;

interface Tanda1221 {
    paquetes: FichaTanda1221[];
    decisiones: string[];
    licencias_verificadas: Record<string, string>;
}

const TANDA = datos as unknown as Tanda1221;

/** Contrato de la tanda: la matriz de cobertura de Freefall. */
export const CONTRATO_1221 = "architecture/matriz-cobertura-freefall.md";

/** Las fichas del JSON, tal cual. */
export const TANDA_1221_FICHAS: readonly FichaTanda1221[] = TANDA.paquetes;

/** Lo que hay que saber o decidir. */
export const DECISIONES_1221: readonly string[] = TANDA.decisiones;

/** De dónde sale cada licencia y versión. */
export const LICENCIAS_VERIFICADAS_1221: Readonly<Record<string, string>> = TANDA.licencias_verificadas;

function payloadDe(f: FichaTanda1221): Record<string, unknown> {
    const url = `https://github.com/${f.repo}`;
    return {
        upstream: url,
        externalUrl: url,
        canal: f.canal,
        ...(f.patron_tag ? { patronTag: f.patron_tag } : {}),
        licencia: f.licencia,
        estado: f.estado,
        efecto: f.efecto,
        preinstalar: f.preinstalar,
        claude: f.claude,
        grupo: f.grupo,
        versionPublicada: f.version_actual,
        fechaVersion: f.fecha_version,
        actividad: f.actividad,
        gratis: f.gratis,
        gratisMotivo: f.gratis_motivo,
        requisitos: resumenRequisitos(f.requisitos),
        note: f.nota,
        aviso: f.aviso,
        contrato: CONTRATO_1221,
        corre_aqui: f.corre_aqui,
        // Módulo de Astraura y de la Protomolécula; la integración principal es la nativa.
        moduloDe: ["astraura", "protomolecula"],
        integracionNativa: "control-directo",
    };
}

function paqueteDe(f: FichaTanda1221): LibraryPackage {
    return {
        id: f.id,
        kind: tipoDeFicha(f.kind),
        name: `${f.nombre} · ${f.titulo}`,
        description: `${f.que_es} En StarSeed OS: ${f.nota}`,
        icon: f.icono,
        tags: [...f.area, f.grupo, "ola-1221"],
        version: versionCorta(f.canal, f.version_actual),
        author: autorDe(f.repo),
        sourceRepoId: "starseed-labs",
        free: f.gratis,
        payload: payloadDe(f),
    };
}

/** Las fichas del catálogo. Sin `comingSoon`: instalar registra el enlace y la siembra las incluye. */
export const FICHAS_REPOS_1221: LibraryPackage[] = TANDA.paquetes.map(paqueteDe);

/** Ids que la siembra instala por defecto (`preinstalar: "siempre"`). */
export const IDS_SIEMBRA_1221: string[] = TANDA.paquetes.filter((f) => f.preinstalar === "siempre").map((f) => f.id);
