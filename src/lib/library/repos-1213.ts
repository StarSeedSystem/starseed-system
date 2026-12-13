// ════════════════════════════════════════════════════════════════════════════
// StarSeed OS — Biblioteca · Tanda 1213 · carga perezosa (Ola LIB1213A)
// ------------------------------------------------------------------------------
// Maggasukha pidió meter en la Librería los repos de su colección
// «programación» de Instagram (354 fichas nuevas verificadas en GitHub).
// Contrato: architecture/repos-libreria-1213.md; datos:
// `config/repos-libreria-1213.json` (~500 KB, 354 fichas).
//
// Este módulo convierte ese JSON en fichas con el MISMO contrato que
// `repos-1104.ts` (instalar SOLO registra el enlace: `payload.externalUrl`
// sin `route` ni `skillId`, cero descarga y cero ejecución), pero SIN
// importarlo de forma estática: prohibido desde `packages.ts` ni desde nada
// que cuelgue del layout raíz (metagenesis.md, «Publicar»). La carga es
// perezosa (`await import(...)` dinámico) y la piden la Librería y la ruta
// de servidor cuando corresponde; los ids de siembra viven en el módulo
// pequeño `repos-1213-ids.ts`.
//
// Módulo PURO y SIN "use client": sin `node:*`. La importación dinámica del
// JSON es la única vía de carga; nada lee el disco a mano.
// ════════════════════════════════════════════════════════════════════════════

import type { LibraryPackage } from "./packages";
import type { FichaTanda1026 } from "./repos-1026";
import { autorDe, resumenRequisitos, tipoDeFicha, versionCorta } from "./repos-1025";
import { CONTRATO_1213 } from "./repos-1213-ids";

export { CONTRATO_1213 };

/** Una ficha tal y como la deja `config/repos-libreria-1213.json`: la de la tanda 1026, sin cambios de forma. */
export type FichaTanda1213 = FichaTanda1026;

/** Las secciones del JSON de la tanda (paquetes y mapas repo → motivo/verificación). */
interface Tanda1213 {
    paquetes: FichaTanda1213[];
    decisiones: string[];
    licencias_verificadas: Record<string, string>;
    excluidas: Record<string, string>;
    revisar: Record<string, string>;
    sin_repo: Record<string, string>;
    duplicadas: Record<string, string>;
}

type Datos1213 = { default: Tanda1213 };

/** Todos los grupos de la tanda apuntan al mismo contrato de la tanda. */
export const CONTRATOS_1213: Readonly<Record<string, string>> = {
    agentes: CONTRATO_1213,
    audiovisual: CONTRATO_1213,
    conocimiento: CONTRATO_1213,
    "ia-local": CONTRATO_1213,
    infra: CONTRATO_1213,
    investigacion: CONTRATO_1213,
    memorias: CONTRATO_1213,
};

/** El contrato que le toca a una ficha según su grupo. */
export function contratoDe1213(f: FichaTanda1213): string {
    return CONTRATOS_1213[f.grupo] ?? CONTRATO_1213;
}

/** Única carga del JSON de la tanda: importación dinámica, nunca estática. */
async function cargarDatos1213(): Promise<Tanda1213> {
    const datos = (await import("../../../config/repos-libreria-1213.json")) as unknown as Datos1213;
    return datos.default;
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
        // `tool`/`link` no son tipos de la Biblioteca: `tipoDeFicha` los pinta
        // como `app` (un kind fuera de VALID_KINDS tumbó la Biblioteca el 31-10).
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

/** Las fichas crudas del JSON, tal cual (carga perezosa). */
export async function cargarTanda1213(): Promise<readonly FichaTanda1213[]> {
    return (await cargarDatos1213()).paquetes;
}

/**
 * Las fichas del catálogo, ya convertidas al contrato de la Biblioteca
 * (carga perezosa: el JSON solo entra cuando se pide).
 * Sin `comingSoon`: instalar registra el enlace y la siembra incluye las
 * `preinstalar: "siempre"`; lo que corre ya aquí se dice en `payload.corre_aqui`.
 */
export async function cargarFichas1213(): Promise<LibraryPackage[]> {
    const datos = await cargarDatos1213();
    return datos.paquetes.map(paqueteDe);
}

/** Lo que Maggasukha debe saber o decidir (excluidos, «revisar», licencias…). Carga perezosa. */
export async function cargarDecisiones1213(): Promise<readonly string[]> {
    return (await cargarDatos1213()).decisiones;
}

/** Repos excluidos de la tanda (malware, piratería…): repo → motivo. Carga perezosa. Nunca son fichas. */
export async function cargarExcluidas1213(): Promise<Readonly<Record<string, string>>> {
    return (await cargarDatos1213()).excluidas;
}

/** Repos de doble uso que no se cablean solos: repo → motivo. Carga perezosa. Nunca son fichas. */
export async function cargarRevisar1213(): Promise<Readonly<Record<string, string>>> {
    return (await cargarDatos1213()).revisar;
}

/** Menciones sin repo fiable en GitHub: repo o nombre → motivo. Carga perezosa. Nunca son fichas. */
export async function cargarSinRepo1213(): Promise<Readonly<Record<string, string>>> {
    return (await cargarDatos1213()).sin_repo;
}

/** Repos ya presentes o mismos que otro (GitHub redirige): repo → motivo. Carga perezosa. */
export async function cargarDuplicadas1213(): Promise<Readonly<Record<string, string>>> {
    return (await cargarDatos1213()).duplicadas;
}

/** De dónde sale cada licencia y versión, y qué se leyó para comprobarla el 2026-12-13. Carga perezosa. */
export async function cargarLicenciasVerificadas1213(): Promise<Readonly<Record<string, string>>> {
    return (await cargarDatos1213()).licencias_verificadas;
}
