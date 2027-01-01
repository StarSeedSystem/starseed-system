/*
 * Biblioteca · repositorios aprobados uno a uno por Maggasukha (REP0101).
 * Datos: `config/repos-libreria-aprobadas.json`, que solo crece (lo escribe `scripts/puente/repos_nuevos.py`). Puro: nada de `node:*`.
 */

import type { LibraryPackage } from "./packages";
import datos from "../../../config/repos-libreria-aprobadas.json";
import type { FichaTanda1026 } from "./repos-1026";
import { autorDe, resumenRequisitos, tipoDeFicha, versionCorta } from "./repos-1025";

/** Las fichas aprobadas, en el orden en que se aprobaron. */
export const APROBADAS_FICHAS = (datos as unknown as { paquetes: FichaTanda1026[] }).paquetes;

/** Contrato de la revisión diaria. */
export const CONTRATO_APROBADAS = "architecture/repos-nuevos-diarios.md";

/** Una ficha aprobada como paquete de la Biblioteca. Instalarla registra el enlace. */
export function paqueteAprobado(f: FichaTanda1026): LibraryPackage {
    const url = `https://github.com/${f.repo}`;
    return {
        id: f.id,
        kind: tipoDeFicha(f.kind),
        name: `${f.nombre} · ${f.titulo}`,
        description: `${f.que_es} En StarSeed OS: ${f.nota}`,
        icon: f.icono,
        tags: [...f.area, f.grupo, "aprobados"],
        version: versionCorta(f.canal, f.version_actual),
        author: autorDe(f.repo),
        sourceRepoId: "starseed-labs",
        free: f.gratis,
        payload: {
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
            contrato: CONTRATO_APROBADAS,
            corre_aqui: f.corre_aqui,
        },
    };
}

export const FICHAS_REPOS_APROBADAS: LibraryPackage[] = APROBADAS_FICHAS.map(paqueteAprobado);

/** Aprobar es pedir que venga de serie: todas se ofrecen a todas las cuentas. */
export const IDS_SIEMBRA_APROBADAS: string[] = APROBADAS_FICHAS.map((f) => f.id);
