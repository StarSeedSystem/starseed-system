import type { LibraryPackage } from "./packages";
import type { FichaTanda1026 } from "./repos-1026";
import { autorDe, resumenRequisitos, tipoDeFicha, versionCorta } from "./repos-1025";
import { CONTRATO_1213 } from "./repos-1213-ids";

export { CONTRATO_1213 };

export type FichaTanda1213 = FichaTanda1026;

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

export const CONTRATOS_1213: Readonly<Record<string, string>> = {
    agentes: CONTRATO_1213,
    audiovisual: CONTRATO_1213,
    conocimiento: CONTRATO_1213,
    "ia-local": CONTRATO_1213,
    infra: CONTRATO_1213,
    investigacion: CONTRATO_1213,
    memorias: CONTRATO_1213,
};

export function contratoDe1213(f: FichaTanda1213): string {
    return CONTRATOS_1213[f.grupo] ?? CONTRATO_1213;
}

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

export async function cargarTanda1213(): Promise<readonly FichaTanda1213[]> {
    return (await cargarDatos1213()).paquetes;
}

export async function cargarFichas1213(): Promise<LibraryPackage[]> {
    const datos = await cargarDatos1213();
    return datos.paquetes.map(paqueteDe);
}

export async function cargarDecisiones1213(): Promise<readonly string[]> {
    return (await cargarDatos1213()).decisiones;
}

export async function cargarExcluidas1213(): Promise<Readonly<Record<string, string>>> {
    return (await cargarDatos1213()).excluidas;
}

export async function cargarRevisar1213(): Promise<Readonly<Record<string, string>>> {
    return (await cargarDatos1213()).revisar;
}

export async function cargarSinRepo1213(): Promise<Readonly<Record<string, string>>> {
    return (await cargarDatos1213()).sin_repo;
}

export async function cargarDuplicadas1213(): Promise<Readonly<Record<string, string>>> {
    return (await cargarDatos1213()).duplicadas;
}

export async function cargarLicenciasVerificadas1213(): Promise<Readonly<Record<string, string>>> {
    return (await cargarDatos1213()).licencias_verificadas;
}
