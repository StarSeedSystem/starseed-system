// ════════════════════════════════════════════════════════════════════════════
// StarSeed OS — Biblioteca · Tanda del 2026-12-13 (Ola LIB1213 · 354 repos de la colección «programación» de Instagram)
// ------------------------------------------------------------------------------
// Maggasukha (2026-12-12) pidió instalar 445 repos únicos (318 posts) de su colección «programación» de Instagram
// en toda MetaGenesis y StarSeed OS. Este módulo convierte `config/repos-libreria-1213.json` en fichas con el
// mismo contrato que las tandas 1025–1205: instalar SOLO registra el enlace (`payload.externalUrl` sin `route`
// ni `skillId`); nada se descarga, se ejecuta ni pide una clave. Dónde trabaja cada una por defecto en el OS
// lo fija `architecture/repos-libreria-1213.md`.
// 75 repos sin licencia declarada o con licencia propia: ficha sí; uso en producción solo tras leer la licencia.
// 24 excluidos (malware, intrusión, eludir límites, piratería): no se instalan ni cablean.
// 14 en «revisar» (seguridad/ingeniería inversa de doble uso): no se cablean solas; decide Maggasukha.
// 46 ya estaban en la Librería: siguen con su ficha.
// Mismo repo dos veces (3 casos): se usa el nombre canónico.
//
// Módulo PURO y SIN "use client": lo importan `packages.ts` (cliente) y la ruta
// `/api/library/actualizaciones` (servidor). El JSON entra por importación estática;
// NADA de `node:fs` (metagenesis.md, trampa 11).
// ════════════════════════════════════════════════════════════════════════════

import type { LibraryPackage } from "./packages";
import datos from "../../../config/repos-libreria-1213.json";
import type { FichaTanda1026 } from "./repos-1026";
import { autorDe, resumenRequisitos, tipoDeFicha, versionCorta } from "./repos-1025";

/** Una ficha tal y como la deja `config/repos-libreria-1213.json`: la de la tanda 1026, sin cambios de forma. */
export type FichaTanda1213 = FichaTanda1026;

interface Tanda1213 {
    paquetes: FichaTanda1213[];
    duplicadas: Record<string, string>;
    excluidas: Record<string, string>;
    revisar: Record<string, string>;
    sin_repo: Record<string, string>;
    decisiones: string[];
    licencias_verificadas: Record<string, string>;
}

const TANDA = datos as unknown as Tanda1213;

/** Contrato de la tanda: dónde trabaja cada repo por defecto en el OS y qué no se hace. */
export const CONTRATO_1213 = "architecture/repos-libreria-1213.md";

/** Los grupos de la tanda apuntan al mismo contrato, cada uno a su sección. */
export const CONTRATOS_1213: Readonly<Record<string, string>> = {
    agentes: CONTRATO_1213,
    "audiovisual": CONTRATO_1213,
    "conocimiento": CONTRATO_1213,
    "ia-local": CONTRATO_1213,
    "infra": CONTRATO_1213,
    "investigacion": CONTRATO_1213,
    "libreria": CONTRATO_1213,
    "memorias": CONTRATO_1213,
};

/** Las 354 fichas del JSON, tal cual (sin las duplicadas, excluidas, revisar, sin_repo). */
export const TANDA_1213_FICHAS: readonly FichaTanda1213[] = TANDA.paquetes;

/** Lo que Maggasukha debe saber o decidir. */
export const DECISIONES_1213: readonly string[] = TANDA.decisiones;

/** De dónde sale cada licencia y versión, y qué se leyó para comprobarla el 2026-12-13. */
export const LICENCIAS_VERIFICADAS_1213: Readonly<Record<string, string>> = TANDA.licencias_verificadas;

/** Datos crudos del JSON para tests: excluidas, duplicadas, revisar, sin_repo. */
export const TANDA_1213_RAW = {
    duplicadas: TANDA.duplicadas,
    excluidas: TANDA.excluidas,
    revisar: TANDA.revisar,
    sin_repo: TANDA.sin_repo,
} as const;

/** El contrato que le toca a una ficha según su grupo. */
export function contratoDe1213(f: FichaTanda1213): string {
    return CONTRATOS_1213[f.grupo] ?? CONTRATO_1213;
}

function payloadDe(f: FichaTanda1213): Record<string, unknown> {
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
        contrato: contratoDe1213(f),
        corre_aqui: f.corre_aqui,
    };
}

function paqueteDe(f: FichaTanda1213): LibraryPackage {
    return {
        id: f.id,
        kind: tipoDeFicha(f.kind),
        name: `${f.nombre} · ${f.titulo}`,
        description: `${f.que_es} En StarSeed OS: ${f.nota}`,
        icon: f.icono,
        tags: [...f.area, f.grupo, "ola-1213"],
        version: versionCorta(f.canal, f.version_actual),
        author: autorDe(f.repo),
        sourceRepoId: "starseed-labs",
        free: f.gratis,
        payload: payloadDe(f),
    };
}

/**
 * Las fichas del catálogo: 354. Sin `comingSoon`: instalar registra el enlace y la siembra las incluye.
 * Lo que corre ya aquí se dice en `payload.corre_aqui`; lo que no, declara `false` y su aviso explica por qué.
 */
export const FICHAS_REPOS_1213: LibraryPackage[] = TANDA.paquetes.map(paqueteDe);

/** Ids que la siembra instala por defecto (`preinstalar: "siempre"`): 63 skills/catálogos ligeros. */
export const IDS_SIEMBRA_1213: string[] = TANDA.paquetes
    .filter((f) => f.preinstalar === "siempre")
    .map((f) => f.id);