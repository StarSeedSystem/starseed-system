// ═══════════════════════════════════════════════════════════════════════════
// StarSeed OS — Biblioteca · Tanda 1217B · carga perezosa (Ola LIB1217B)
// ------------------------------------------------------------------------------
// Maggasukha pidió meter en la Librería a Freefall (walidboulanouar/freefall):
// MIT, preinstalado como módulo de Astraura y de la Protomolécula, autoactualizable
// por releases. Plataformas reales: app macOS 14+, Linux x86_64 en vista previa,
// cerebro en Python 3.11+, servidor MCP. Uso en StarSeed: motor alternativo en
// Mac/Linux y MCP para directores; el control directo nativo es la integración principal.
// Contrato: architecture/control-directo-freefall-1217.md; datos:
// `config/repos-libreria-1217b.json`.
//
// Este módulo convierte ese JSON en fichas con el MISMO contrato que
// `repos-1213.ts` (instalar SOLO registra el enlace: `payload.externalUrl`
// sin `route` ni `skillId`, cero descarga y cero ejecución), pero SIN
// importarlo de forma estática: prohibido desde `packages.ts` ni desde nada
// que cuelgue del layout raíz (metagenesis.md, «Publicar»). La carga es
// perezosa (`await import(...)` dinámico) y la piden la Librería y la ruta
// de servidor cuando corresponde; los ids de siembra viven en el módulo
// pequeño `repos-1217b-ids.ts`.
//
// Módulo PURO y SIN "use client": sin `node:*`. La importación dinámica del
// JSON es la única vía de carga; nada lee el disco a mano.
// ════════════════════════════════════════════════════════════════════════════

import type { LibraryPackage } from "./packages";
import type { FichaTanda1026 } from "./repos-1026";
import { autorDe, resumenRequisitos, tipoDeFicha, versionCorta } from "./repos-1025";
import { CONTRATO_1217B } from "./repos-1217b-ids";

export { CONTRATO_1217B };

/** Una ficha tal y como la deja `config/repos-libreria-1217b.json`: la de la tanda 1026, sin cambios de forma. */
export type FichaTanda1217B = FichaTanda1026;

/** Las secciones del JSON de la tanda (paquetes y mapas repo → motivo/verificación). */
interface Tanda1217B {
    paquetes: FichaTanda1217B[];
    decisiones: string[];
    licencias_verificadas: Record<string, string>;
}

type Datos1217B = { default: Tanda1217B };

/** El contrato que le toca a una ficha. */
export const CONTRATOS_1217B: Readonly<Record<string, string>> = {
    agentes: CONTRATO_1217B,
};

/** El contrato que le toca a una ficha según su grupo. */
export function contratoDe1217B(f: FichaTanda1217B): string {
    return CONTRATOS_1217B[f.grupo] ?? CONTRATO_1217B;
}

/** Única carga del JSON de la tanda: importación dinámica, nunca estática. */
async function cargarDatos1217B(): Promise<Tanda1217B> {
    const datos = (await import("../../../config/repos-libreria-1217b.json")) as unknown as Datos1217B;
    return datos.default;
}

function payloadDe(f: FichaTanda1217B): Record<string, unknown> {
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

/** Las fichas crudas del JSON, tal cual (carga perezosa). */
export async function cargarTanda1217B(): Promise<readonly FichaTanda1217B[]> {
    return (await cargarDatos1217B()).paquetes;
}

/**
 * Las fichas del catálogo, ya convertidas al contrato de la Biblioteca
 * (carga perezosa: el JSON solo entra cuando se pide).
 * Sin `comingSoon`: instalar registra el enlace y la siembra incluye las
 * `preinstalar: "siempre"`; lo que corre ya aquí se dice en `payload.corre_aqui`.
 */
export async function cargarFichas1217B(): Promise<LibraryPackage[]> {
    const datos = await cargarDatos1217B();
    return datos.paquetes.map(paqueteDe);
}

/** Lo que Maggasukha debe saber o decidir. Carga perezosa. */
export async function cargarDecisiones1217B(): Promise<readonly string[]> {
    return (await cargarDatos1217B()).decisiones;
}

/** De dónde sale cada licencia y versión, y qué se leyó para comprobarla. Carga perezosa. */
export async function cargarLicenciasVerificadas1217B(): Promise<Readonly<Record<string, string>>> {
    return (await cargarDatos1217B()).licencias_verificadas;
}