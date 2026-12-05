// ════════════════════════════════════════════════════════════════════════════
// StarSeed OS — Biblioteca · Tanda del 2026-12-05 (Ola ARS1205 · Arsenal audiovisual: 17 repos)
// ------------------------------------------------------------------------------
// Maggasukha (2026-12-05) pidió instalar 17 repos «en toda MetaGenesis en todos sus medios de
// producción de diseño … que se comience a usar todo para los desarrollos en proceso … y se
// recuerden en toda MetaGenesis». Este módulo convierte
// `config/repos-libreria-1205.json` en fichas con el mismo contrato que las tandas
// 1025–1104: instalar SOLO registra el enlace (`payload.externalUrl` sin `route` ni
// `skillId`); nada se descarga, se ejecuta ni pide una clave. Dónde trabaja cada una
// por defecto en el OS lo fija `architecture/arsenal-audiovisual-1205.md`.
// gaze-correction y MMAudio: `preinstalar: "nunca"` (no activables / CC BY-NC).
//
// Módulo PURO y SIN "use client": lo importan `packages.ts` (cliente) y la ruta
// `/api/library/actualizaciones` (servidor). El JSON entra por importación estática;
// NADA de `node:fs` (metagenesis.md, trampa 11).
// ════════════════════════════════════════════════════════════════════════════

import type { LibraryPackage } from "./packages";
import datos from "../../../config/repos-libreria-1205.json";
import type { FichaTanda1026 } from "./repos-1026";
import { autorDe, resumenRequisitos, tipoDeFicha, versionCorta } from "./repos-1025";

/** Una ficha tal y como la deja `config/repos-libreria-1205.json`: la de la tanda 1026, sin cambios de forma. */
export type FichaTanda1205 = FichaTanda1026;

interface Tanda1205 {
    paquetes: FichaTanda1205[];
    decisiones: string[];
    licencias_verificadas: Record<string, string>;
}

const TANDA = datos as unknown as Tanda1205;

/** Contrato de la tanda: el arsenal audiovisual completo con sus etapas, licencias y nodos. */
export const CONTRATO_1205 = "architecture/arsenal-audiovisual-1205.md";

/** El grupo `audiovisual` es el que trae los 17 repos: apunta al contrato. */
export const CONTRATOS_1205: Readonly<Record<string, string>> = {
    audiovisual: CONTRATO_1205,
};

/** Las 17 fichas del JSON, tal cual. */
export const TANDA_1205_FICHAS: readonly FichaTanda1205[] = TANDA.paquetes;

/** Lo que Maggasukha debe saber o decidir (licencias NC, GPL, no activables, nodos pendientes…). */
export const DECISIONES_1205: readonly string[] = TANDA.decisiones;

/** De dónde sale cada licencia y versión, y qué se leyó para comprobarla el 2026-12-05. */
export const LICENCIAS_VERIFICADAS_1205: Readonly<Record<string, string>> = TANDA.licencias_verificadas;

/** El contrato que le toca a una ficha según su grupo. */
export function contratoDe1205(f: FichaTanda1205): string {
    return CONTRATOS_1205[f.grupo] ?? CONTRATO_1205;
}

function payloadDe(f: FichaTanda1205): Record<string, unknown> {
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
        contrato: contratoDe1205(f),
        corre_aqui: f.corre_aqui,
    };
}

function paqueteDe(f: FichaTanda1205): LibraryPackage {
    return {
        id: f.id,
        // `tool` no es un tipo de la Biblioteca: `tipoDeFicha` lo pinta como `app`
        // (un kind fuera de VALID_KINDS tumbó la Biblioteca el 31-10).
        kind: tipoDeFicha(f.kind),
        name: `${f.nombre} · ${f.titulo}`,
        description: `${f.que_es} En StarSeed OS: ${f.nota}`,
        icon: f.icono,
        tags: [...f.area, f.grupo, "ola-ars1205"],
        version: versionCorta(f.canal, f.version_actual),
        author: autorDe(f.repo),
        sourceRepoId: "starseed-labs",
        free: f.gratis,
        payload: payloadDe(f),
    };
}

/**
 * Las fichas del catálogo. Sin `comingSoon`: instalar registra el enlace y la siembra las incluye.
 * Lo que corre ya aquí se dice en `payload.corre_aqui`; gaze-correction y MMAudio declaran
 * `false` y su aviso explica por qué (no activables / CC BY-NC).
 */
export const FICHAS_REPOS_1205: LibraryPackage[] = TANDA.paquetes.map(paqueteDe);

/** Ids que la siembra instala por defecto (`preinstalar: "siempre"`): 15 de 17; gaze-correction y MMAudio NO se siembran. */
export const IDS_SIEMBRA_1205: string[] = TANDA.paquetes
    .filter((f) => f.preinstalar === "siempre")
    .map((f) => f.id);