/**
 * Canal por espejo (PURO · CHT1205A/CHT1206Ab)
 * ─────────────────────────────────────────────────────────────────────────────
 * Dado un canal de MetaGenesis (principal, general, audiovisual, contactos) devuelve la
 * fuente del espejo que le toca y convierte RegistroEspejo[] al formato de
 * mensaje que ya pintan chat-director y panel-chat-especializado, sin duplicar
 * los que ya llegaron por la Mac (misma id o mismo t+de+texto).
 */

import type { MensajeDirector, CanalId } from "./chat-director-tipos";
import type { RegistroEspejo, FuenteEspejo } from "@/lib/chats-genesis/tipos";
import type { IdCanalEspecializado } from "./canales-especializados";

// ── Estructura antigua (compatibilidad) ───────────────────────────────────────

export interface CanalEspejo {
    id: IdCanalEspecializado;
    archivo: readonly string[];
    fuente: FuenteEspejo;
}

export const CANALES_ESPEJO: readonly CanalEspejo[] = [
    { id: "general", archivo: ["mando", "director", "general.jsonl"], fuente: "puente:hermes-avisos" },
    { id: "audiovisual", archivo: ["mando", "director", "audiovisual.jsonl"], fuente: "direccion:audiovisual" },
    { id: "contactos", archivo: ["mando", "director", "contactos.jsonl"], fuente: "direccion:contactos" },
] as const;

export const FUENTES_ESPEJO_POR_CANAL: Readonly<Record<IdCanalEspecializado, FuenteEspejo>> = {
    principal: "direccion",
    general: "puente:hermes-avisos",
    audiovisual: "direccion:audiovisual",
    contactos: "direccion:contactos",
} as const;

export function fuenteEspejoDeCanal(canal: IdCanalEspecializado): FuenteEspejo {
    return FUENTES_ESPEJO_POR_CANAL[canal];
}

export function canalDeFuenteEspejo(fuente: FuenteEspejo): IdCanalEspecializado | null {
    for (const [canal, f] of Object.entries(FUENTES_ESPEJO_POR_CANAL)) {
        if (f === fuente) return canal as IdCanalEspecializado;
    }
    return null;
}

export function archivoJsonlDeCanal(
    canal: IdCanalEspecializado,
    raizMemoria: string,
): string {
    const entrada = CANALES_ESPEJO.find((c) => c.id === canal);
    if (!entrada) throw new Error(`Canal de espejo desconocido: ${canal}`);
    return `${raizMemoria}/${entrada.archivo.join("/")}`;
}

export const MAX_VISTOS_CANAL = 600;

// ── Nueva estructura para el espejo del A1 (CHT1205A) ──────────────────────────

/** Mapa canónico: canal de MetaGenesis → fuente(s) del espejo en el A1. */
export const MAPA_CANAL_FUENTE: Readonly<Record<IdCanalEspecializado, readonly FuenteEspejo[]>> = {
    principal: ["direccion"],
    general: ["puente:hermes-avisos"],
    audiovisual: ["puente:peticiones", "direccion:audiovisual"],
    contactos: ["puente:peticiones", "direccion:contactos"],
} as const;

/** Fuente principal (la primera) para un canal. */
export function fuentePrincipal(canal: IdCanalEspecializado): FuenteEspejo {
    return MAPA_CANAL_FUENTE[canal][0];
}

/** Todas las fuentes que pueden tener mensajes para un canal. */
export function fuentesDelCanal(canal: IdCanalEspecializado): readonly FuenteEspejo[] {
    return MAPA_CANAL_FUENTE[canal];
}

/** Clave de deduplicación: id si existe, si no t|de|texto. */
function claveDeduplicacion(m: Pick<MensajeDirector, "id" | "t" | "de" | "texto">): string {
    if (m.id && m.id.trim() !== "") return m.id;
    return `${m.t}|${m.de}|${m.texto}`;
}

/**
 * Convierte RegistroEspejo[] a MensajeDirector[] listos para pintar,
 * eliminando duplicados contra los mensajes que ya llegaron por la Mac.
 * Ordena por tiempo ascendente (estable). Timestamps inválidos van al final.
 */
export function espejoAMensajes(
    registros: readonly RegistroEspejo[],
    yaLlegaron: readonly MensajeDirector[],
): MensajeDirector[] {
    const vistos = new Set<string>();
    for (const m of yaLlegaron) {
        vistos.add(claveDeduplicacion(m));
    }

    const salida: MensajeDirector[] = [];
    for (const r of registros) {
        const clave = claveDeduplicacion(r);
        if (vistos.has(clave)) continue;
        vistos.add(clave);

        const { fuente, cursor, entregas, ...resto } = r;
        salida.push(resto as MensajeDirector);
    }

    return salida
        .map((m, i) => ({ m, i }))
        .sort((a, b) => {
            const ta = Date.parse(a.m.t);
            const tb = Date.parse(b.m.t);
            const aValido = Number.isFinite(ta);
            const bValido = Number.isFinite(tb);
            if (aValido && bValido) {
                const d = ta - tb;
                return d !== 0 ? d : a.i - b.i;
            }
            if (aValido) return -1; // a válido antes que b inválido
            if (bValido) return 1;  // b válido antes que a inválido
            return a.i - b.i; // ambos inválidos: orden original
        })
        .map(({ m }) => m);
}

/**
 * Convierte RegistroEspejo[] a MensajeDirector[] para el hilo de dirección (chat-director).
 * Elimina duplicados por id y por t|de|texto. Ordena por tiempo ascendente.
 * Devuelve objetos RegistroEspejo (compatibles con MensajeDirector) manteniendo campos espejo.
 */
export function registrosEspejoAMensajesDirector(
    registros: readonly RegistroEspejo[],
): MensajeDirector[] {
    const vistosId = new Set<string>();
    const vistosClave = new Set<string>();
    const salida: MensajeDirector[] = [];

    for (const r of registros) {
        if (!r || typeof r.id !== "string") continue;
        if (vistosId.has(r.id)) continue;
        
        // Clave de duplicado por tiempo+de+texto (siempre, independientemente del id)
        const epochMs = Date.parse(r.t);
        const tNormalizado = Number.isFinite(epochMs) ? epochMs : 0;
        const claveDup = `${tNormalizado}|${r.de}|${r.texto}`;
        if (vistosClave.has(claveDup)) continue;

        vistosId.add(r.id);
        vistosClave.add(claveDup);
        // Mantenemos todos los campos (RegistroEspejo extiende MensajeDirector)
        salida.push(r);
    }

    return salida.sort((a, b) => {
        const ta = Date.parse(a.t);
        const tb = Date.parse(b.t);
        const aValido = Number.isFinite(ta);
        const bValido = Number.isFinite(tb);
        if (aValido && bValido) return ta - tb;
        if (aValido) return -1;
        if (bValido) return 1;
        return 0;
    });
}

export interface MensajeHilo {
    id: string;
    t?: number;
    de: string;
    rol: string;
    tipo?: string;
    canal?: string;
    texto: string;
}

/**
 * Convierte RegistroEspejo[] a MensajeHilo[] para panel-chat-especializado.
 * t en segundos (epoch). Elimina duplicados por id y por t|de|texto. Ordena por tiempo.
 */
export function registrosEspejoAMensajesHilo(
    registros: readonly RegistroEspejo[],
): MensajeHilo[] {
    const vistosId = new Set<string>();
    const vistosClave = new Set<string>();
    const salida: MensajeHilo[] = [];

    for (const r of registros) {
        if (!r || typeof r.id !== "string") continue;
        if (vistosId.has(r.id)) continue;

        // Clave de duplicado por tiempo+de+texto (siempre, independientemente del id)
        const epochMs = Date.parse(r.t);
        const tNormalizado = Number.isFinite(epochMs) ? epochMs : 0;
        const claveDup = `${tNormalizado}|${r.de}|${r.texto}`;
        if (vistosClave.has(claveDup)) continue;

        vistosId.add(r.id);
        vistosClave.add(claveDup);

        const tSegundos = Number.isFinite(epochMs) ? Math.floor(epochMs / 1000) : undefined;

        const m: MensajeHilo = {
            id: r.id,
            t: tSegundos,
            de: r.de,
            rol: r.rol,
            tipo: r.tipo,
            canal: r.canal,
            texto: r.texto,
        };
        salida.push(m);
    }

    return salida.sort((a, b) => (a.t ?? 0) - (b.t ?? 0));
}

/**
 * Texto de aviso cuando se muestran mensajes del espejo porque la Mac no responde.
 * `ultimoLatido` es ISO string del último latido conocido de la Mac (o del A1).
 */
export function avisoEspejo(ultimoLatido: string | null): string {
    if (!ultimoLatido) return "Mensajes por el A1 (espejo). La Mac no responde; sin latido reciente.";
    const ms = Date.now() - Date.parse(ultimoLatido);
    if (Number.isNaN(ms)) return "Mensajes por el A1 (espejo). La Mac no responde; último latido inválido.";
    const seg = Math.round(ms / 1000);
    if (seg < 60) return `Mensajes por el A1 (espejo). La Mac no responde; último latido hace ${seg} s.`;
    const min = Math.round(seg / 60);
    if (min < 60) return `Mensajes por el A1 (espejo). La Mac no responde; último latido hace ${min} min.`;
    const hor = Math.round(min / 60);
    return `Mensajes por el A1 (espejo). La Mac no responde; último latido hace ${hor} h.`;
}

/**
 * Texto cuando ni la Mac ni el A1 responden.
 */
export function avisoDosMedios(ultimoMac: string | null, ultimoA1: string | null): string {
    const partes: string[] = [];
    if (ultimoMac) {
        const ms = Date.now() - Date.parse(ultimoMac);
        if (!Number.isNaN(ms)) {
            const min = Math.round(ms / 60000);
            partes.push(`Mac (último latido hace ${min} min)`);
        } else partes.push("Mac");
    } else partes.push("Mac");
    if (ultimoA1) {
        const ms = Date.now() - Date.parse(ultimoA1);
        if (!Number.isNaN(ms)) {
            const min = Math.round(ms / 60000);
            partes.push(`A1 (último latido hace ${min} min)`);
        } else partes.push("A1");
    } else partes.push("A1");
    return `Ni la Mac ni el A1 responden. Medios probados: ${partes.join(" y ")}.`;
}