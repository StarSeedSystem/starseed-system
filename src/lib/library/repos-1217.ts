// ════════════════════════════════════════════════════════════════════════════
// StarSeed OS — Biblioteca · Tanda 1217 · Freefall, RSCode y Archify preinstalados
// ------------------------------------------------------------------------------
// Maggasukha pidió meter en la Librería Freefall (motor de control directo de
// Astraura), RSCode (editor) y Archify (habilidad de agentes para diagramas),
// todos con licencia libre, marcados como preinstalados.
// Contrato: architecture/repos-libreria-1217.md; datos:
// `config/repos-libreria-1217.json` (3 fichas).
//
// Mismo patrón que `repos-1213.ts`: carga perezosa del JSON con import() dinámico
// en `cargarFichas1217()`, conversión a `LibraryPackage` con `tipoDeFicha`, y exportación
// de `FICHAS_REPOS_1217` e `IDS_SIEMBRA_1217` para la siembra y actualizaciones.
//
// Módulo PURO y SIN "use client": lo importan `packages.ts` (cliente) y la ruta
// `/api/library/actualizaciones` (servidor). NADA de `node:fs`.
// ════════════════════════════════════════════════════════════════════════════

import type { LibraryPackage } from "./packages";
import type { FichaTanda1217 } from "./repos-1217-ids";
import { autorDe, resumenRequisitos, tipoDeFicha, versionCorta } from "./repos-1025";

interface Tanda1217 {
    paquetes: FichaTanda1217[];
    decisiones: string[];
    licencias_verificadas: Record<string, string>;
}

/** Contrato de la tanda. */
export const CONTRATO_1217 = "architecture/repos-libreria-1217.md";

/** Los grupos `infra` y `agentes` apuntan al contrato. */
export const CONTRATOS_1217: Readonly<Record<string, string>> = {
    infra: CONTRATO_1217,
    agentes: CONTRATO_1217,
};

function payloadDe(f: FichaTanda1217): Record<string, unknown> {
    const url = `https://github.com/${f.repo}`;
    const skillId = f.claude === "skill" ? f.id.replace(/^lib-/i, "") : undefined;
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
        contrato: CONTRATO_1217,
        ...(skillId ? { skillId } : {}),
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

/** Carga perezosa del JSON de la tanda 1217. */
export async function cargarFichas1217(): Promise<LibraryPackage[]> {
    const datos = await import("../../../config/repos-libreria-1217.json");
    const TANDA = datos as unknown as Tanda1217;
    return TANDA.paquetes.map(paqueteDe);
}

/** Carga tanda cruda del JSON. */
export async function cargarTanda1217(): Promise<readonly FichaTanda1217[]> {
    const datos = await import("../../../config/repos-libreria-1217.json");
    return (datos as unknown as Tanda1217).paquetes;
}

/** Lo que Maggasukha debe saber o decidir. */
export async function cargarDecisiones1217(): Promise<readonly string[]> {
    const datos = await import("../../../config/repos-libreria-1217.json");
    return (datos as unknown as Tanda1217).decisiones;
}

/** De dónde sale cada licencia y versión, y qué se leyó para comprobarla. */
export async function cargarLicenciasVerificadas1217(): Promise<Readonly<Record<string, string>>> {
    const datos = await import("../../../config/repos-libreria-1217.json");
    return (datos as unknown as Tanda1217).licencias_verificadas;
}

/** Las fichas del catálogo. Sin `comingSoon`: instalar registra el enlace y la siembra las incluye. */
export const FICHAS_REPOS_1217: LibraryPackage[] = [];

/** Ids que la siembra instala por defecto. */
export const IDS_SIEMBRA_1217: string[] = [];