// ════════════════════════════════════════════════════════════════════════════
// StarSeed OS — Biblioteca · Tanda 1217 · RSCode y Archify preinstalados
// ------------------------------------------------------------------------------
// Maggasukha pidió meter en la Librería RSCode (editor) y Archify (habilidad
// de agentes y diagramas), ambos Apache-2.0, marcados como preinstalados.
// Contrato: architecture/repos-libreria-1217.md; datos:
// `config/repos-libreria-1217.json` (2 fichas).
//
// Mismo patrón que `repos-1205.ts`: importación estática del JSON (poco peso),
// conversión a `LibraryPackage` con `tipoDeFicha` (tool → app), y exportación
// de `FICHAS_REPOS_1217` e `IDS_SIEMBRA_1217` para la siembra y actualizaciones.
//
// Módulo PURO y SIN "use client": lo importan `packages.ts` (cliente) y la ruta
// `/api/library/actualizaciones` (servidor). NADA de `node:fs`.
// ════════════════════════════════════════════════════════════════════════════

import type { LibraryPackage } from "./packages";
import datos from "../../../config/repos-libreria-1217.json";
import type { FichaTanda1026 } from "./repos-1026";
import { autorDe, resumenRequisitos, tipoDeFicha, versionCorta } from "./repos-1025";

/** Una ficha tal y como la deja `config/repos-libreria-1217.json`: la de la tanda 1026, sin cambios de forma. */
export type FichaTanda1217 = FichaTanda1026;

interface Tanda1217 {
    paquetes: FichaTanda1217[];
    decisiones: string[];
    licencias_verificadas: Record<string, string>;
}

const TANDA = datos as unknown as Tanda1217;

/** Contrato de la tanda. */
export const CONTRATO_1217 = "architecture/repos-libreria-1217.md";

/** Los grupos `infra` y `agentes` apuntan al contrato. */
export const CONTRATOS_1217: Readonly<Record<string, string>> = {
    infra: CONTRATO_1217,
    agentes: CONTRATO_1217,
};

/** Las 2 fichas del JSON, tal cual. */
export const TANDA_1217_FICHAS: readonly FichaTanda1217[] = TANDA.paquetes;

/** Lo que Maggasukha debe saber o decidir. */
export const DECISIONES_1217: readonly string[] = TANDA.decisiones;

/** De dónde sale cada licencia y versión, y qué se leyó para comprobarla el 2026-12-17. */
export const LICENCIAS_VERIFICADAS_1217: Readonly<Record<string, string>> = TANDA.licencias_verificadas;

/** El contrato que le toca a una ficha según su grupo. */
export function contratoDe1217(f: FichaTanda1217): string {
    return CONTRATOS_1217[f.grupo] ?? CONTRATO_1217;
}

function payloadDe(f: FichaTanda1217): Record<string, unknown> {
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
        contrato: contratoDe1217(f),
        corre_aqui: f.corre_aqui,
    };
}

function paqueteDe(f: FichaTanda1217): LibraryPackage {
    return {
        id: f.id,
        kind: tipoDeFicha(f.kind),
        name: `${f.nombre} · ${f.titulo}`,
        description: `${f.que_es} En StarSeed OS: ${f.nota}`,
        icon: f.icono,
        tags: [...f.area, f.grupo, "ola-1217"],
        version: versionCorta(f.canal, f.version_actual),
        author: autorDe(f.repo),
        sourceRepoId: "starseed-labs",
        free: f.gratis,
        payload: payloadDe(f),
    };
}

/**
 * Las fichas del catálogo. Sin `comingSoon`: instalar registra el enlace y la siembra las incluye.
 * Lo que corre ya aquí se dice en `payload.corre_aqui`.
 */
export const FICHAS_REPOS_1217: LibraryPackage[] = TANDA.paquetes.map(paqueteDe);

/** Ids que la siembra instala por defecto (`preinstalar: "siempre"`): las 2 fichas. */
export const IDS_SIEMBRA_1217: string[] = TANDA.paquetes
    .filter((f) => f.preinstalar === "siempre")
    .map((f) => f.id);

/** Las fichas crudas del JSON, tal cual (para tests y siembra). */
export function cargarTanda1217(): readonly FichaTanda1217[] {
    return TANDA.paquetes;
}