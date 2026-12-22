// ════════════════════════════════════════════════════════════════════════════
// StarSeed OS — Biblioteca · Tanda 1222 · Magnitude (REP1222A)
// ------------------------------------------------------------------------------
// Ficha de magnitudedev/magnitude (Apache-2.0): motor local que reparte un modelo entre
// memoria de vídeo, RAM y SSD de una máquina. llama.cpp (reparto entre máquinas) ya tiene la
// suya en la tanda 1213. Datos: `config/repos-libreria-1222b.json`.
// Contrato: architecture/reparto-modelos-malla-1222.md.
//
// Mismo patrón que `repos-1221.ts`. Módulo PURO y SIN "use client". NADA de `node:fs`.
// ════════════════════════════════════════════════════════════════════════════

import type { LibraryPackage } from "./packages";
import datos from "../../../config/repos-libreria-1222b.json";
import type { FichaTanda1026 } from "./repos-1026";
import { autorDe, resumenRequisitos, tipoDeFicha, versionCorta } from "./repos-1025";

/** Una ficha tal y como la deja `config/repos-libreria-1222b.json`: la de la tanda 1026, sin cambios de forma. */
export type FichaTanda1222B = FichaTanda1026;

interface Tanda1222B {
    paquetes: FichaTanda1222B[];
    decisiones: string[];
    licencias_verificadas: Record<string, string>;
}

const TANDA = datos as unknown as Tanda1222B;

/** Contrato de la tanda: el reparto de modelos por la malla. */
export const CONTRATO_1222B = "architecture/reparto-modelos-malla-1222.md";

/** Las fichas del JSON, tal cual. */
export const TANDA_1222B_FICHAS: readonly FichaTanda1222B[] = TANDA.paquetes;

/** Lo que hay que saber o decidir. */
export const DECISIONES_1222B: readonly string[] = TANDA.decisiones;

/** De dónde sale cada licencia y versión. */
export const LICENCIAS_VERIFICADAS_1222B: Readonly<Record<string, string>> = TANDA.licencias_verificadas;

function payloadDe(f: FichaTanda1222B): Record<string, unknown> {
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
        contrato: CONTRATO_1222B,
        corre_aqui: f.corre_aqui,
        moduloDe: ["astraura"],
        integracionNativa: "recursos-ia",
    };
}

function paqueteDe(f: FichaTanda1222B): LibraryPackage {
    return {
        id: f.id,
        kind: tipoDeFicha(f.kind),
        name: `${f.nombre} · ${f.titulo}`,
        description: `${f.que_es} En StarSeed OS: ${f.nota}`,
        icon: f.icono,
        tags: [...f.area, f.grupo, "ola-1222b"],
        version: versionCorta(f.canal, f.version_actual),
        author: autorDe(f.repo),
        sourceRepoId: "starseed-labs",
        free: f.gratis,
        payload: payloadDe(f),
    };
}

/** Las fichas del catálogo. Sin `comingSoon`: instalar registra el enlace y la siembra las incluye. */
export const FICHAS_REPOS_1222B: LibraryPackage[] = TANDA.paquetes.map(paqueteDe);

/** Ids que la siembra instala por defecto (`preinstalar: "siempre"`). */
export const IDS_SIEMBRA_1222B: string[] = TANDA.paquetes.filter((f) => f.preinstalar === "siempre").map((f) => f.id);
