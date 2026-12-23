/*
 * Biblioteca · Tanda 1223 · motores para abrir programas de otros sistemas (CMP1223A). Ninguno se preinstala.
 * Datos: `config/repos-libreria-1223.json`. Mismo patrón que `repos-1222.ts`. Puro: nada de `node:*`.
 */

import type { LibraryPackage } from "./packages";
import datos from "../../../config/repos-libreria-1223.json";
import type { FichaTanda1026 } from "./repos-1026";
import { autorDe, resumenRequisitos, tipoDeFicha, versionCorta } from "./repos-1025";

/** Una ficha tal y como la deja `config/repos-libreria-1223.json`: la de la tanda 1026, sin cambios de forma. */
export type FichaTanda1223 = FichaTanda1026;

interface Tanda1223 {
    paquetes: FichaTanda1223[];
    decisiones: string[];
    licencias_verificadas: Record<string, string>;
}

const TANDA = datos as unknown as Tanda1223;

/** Contrato de la tanda. */
export const CONTRATO_1223 = "architecture/programas-de-otros-sistemas-1223.md";

/** Las fichas del JSON, tal cual. */
export const TANDA_1223_FICHAS: readonly FichaTanda1223[] = TANDA.paquetes;

/** Lo que hay que saber o decidir. */
export const DECISIONES_1223: readonly string[] = TANDA.decisiones;

/** De dónde sale cada licencia y versión. */
export const LICENCIAS_VERIFICADAS_1223: Readonly<Record<string, string>> = TANDA.licencias_verificadas;

function payloadDe(f: FichaTanda1223): Record<string, unknown> {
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
        contrato: CONTRATO_1223,
        corre_aqui: f.corre_aqui,
        moduloDe: ["compatibilidad"],
    };
}

function paqueteDe(f: FichaTanda1223): LibraryPackage {
    return {
        id: f.id,
        kind: tipoDeFicha(f.kind),
        name: `${f.nombre} · ${f.titulo}`,
        description: `${f.que_es} En StarSeed OS: ${f.nota}`,
        icon: f.icono,
        tags: [...f.area, f.grupo, "ola-1223"],
        version: versionCorta(f.canal, f.version_actual),
        author: autorDe(f.repo),
        sourceRepoId: "starseed-labs",
        free: f.gratis,
        payload: payloadDe(f),
    };
}

/** Las fichas del catálogo. Instalar registra el enlace. */
export const FICHAS_REPOS_1223: LibraryPackage[] = TANDA.paquetes.map(paqueteDe);
