// ════════════════════════════════════════════════════════════════════════════
// StarSeed OS — Biblioteca · Tanda 1217B · freefall preinstalado y autoactualizable
// ------------------------------------------------------------------------------
// Maggasukha pidió meter en la Librería freefall (walidboulanouar/freefall), licencia MIT,
// preinstalado como módulo de Astraura y de la Protomolécula, autoactualizable por releases.
// Contrato: architecture/repos-libreria-1217b.md; datos:
// `config/repos-libreria-1217b.json` (1 ficha).
//
// Mismo patrón que `repos-1217.ts`: importación estática del JSON (poco peso),
// conversión a `LibraryPackage` con `tipoDeFicha` (tool → app), y exportación
// de `FICHAS_REPOS_1217B` e `IDS_SIEMBRA_1217B` para la siembra y actualizaciones.
//
// Módulo PURO y SIN "use client": lo importan `packages.ts` (cliente) y la ruta
// `/api/library/actualizaciones` (servidor). NADA de `node:fs`.
// ════════════════════════════════════════════════════════════════════════════

import type { LibraryPackage } from "./packages";
import datos from "../../../config/repos-libreria-1217b.json";
import type { FichaTanda1217 } from "./repos-1217";
import { autorDe, resumenRequisitos, tipoDeFicha, versionCorta } from "./repos-1025";

/** Una ficha tal y como la deja `config/repos-libreria-1217b.json`: la de la tanda 1217b, sin cambios de forma. */
export type FichaTanda1217B = FichaTanda1217;

/** Una ficha de la tanda 1217 (para compatibilidad con tipos compartidos). */
interface Tanda1217B {
    paquetes: FichaTanda1217B[];
    decisiones: string[];
    licencias_verificadas: Record<string, string>;
}

/** Contrato de la tanda. */
export const CONTRATO_1217B = "architecture/repos-libreria-1217b.md";

/** Los grupos `agentes` apuntan al contrato. */
export const CONTRATOS_1217B: Readonly<Record<string, string>> = {
    agentes: CONTRATO_1217B,
};

/** Las 1 ficha del JSON, tal cual. */
export const TANDA_1217B_FICHAS: readonly FichaTanda1217B[] = datos.paquetes;

/** Lo que Maggasukha debe saber o decidir. */
export const DECISIONES_1217B: readonly string[] = datos.decisiones;

/** De dónde sale cada licencia y versión, y qué se leyó para comprobarla el 2026-12-19. */
export const LICENCIAS_VERIFICADAS_1217B: Readonly<Record<string, string>> = datos.licencias_verificadas;

/** El contrato que le toca a una ficha según su grupo. */
export function contratoDe1217B(f: FichaTanda1217B): string {
    return CONTRATOS_1217B[f.grupo] ?? CONTRATO_1217B;
}

function payloadDe(f: FichaTanda1217B): Record<string, unknown> {
    const url = `https://github.com/${f.repo}`;
    return {
        upstream: url,
        externalUrl: url,
        canal: f.canal,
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
        contrato: contratoDe1217B(f),
        corre_aqui: f.corre_aqui,
    };
}

function paqueteDe(f: FichaTanda1217B): LibraryPackage {
    return {
        id: f.id,
        kind: tipoDeFicha(f.kind),
        name: `${f.nombre} · ${f.titulo}`,
        description: `${f.que_es} En StarSeed OS: ${f.nota}`,
        icon: f.icono,
        tags: [...f.area, f.grupo, "ola-1217b"],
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
export const FICHAS_REPOS_1217B: LibraryPackage[] = datos.paquetes.map(paqueteDe);

/** Ids que la siembra instala por defecto (`preinstalar: "siempre"`): la 1 ficha. */
export const IDS_SIEMBRA_1217B: string[] = datos.paquetes
    .filter((f) => f.preinstalar === "siempre")
    .map((f) => f.id);

/** Las fichas crudas del JSON, tal cual (para tests y siembra). */
export function cargarTanda1217B(): readonly FichaTanda1217B[] {
    return datos.paquetes;
}
