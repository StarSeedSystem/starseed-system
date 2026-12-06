/**
 * Canal por espejo (PURO) — Ola CHT1205A-d1 parte 1
 * ─────────────────────────────────────────────────────────────────────────────
 * Dado un canal de MetaGenesis (principal, general, audiovisual) devuelve la
 * fuente del espejo que le toca y convierte RegistroEspejo[] al formato de
 * MensajeDirector que ya pintan chat-director y panel-chat-especializado,
 * sin duplicar los que ya llegaron por la Mac (misma id o mismo t+de+texto).
 */

import type { MensajeDirector, CanalId } from "./chat-director-tipos";
import type { RegistroEspejo, FuenteEspejo } from "@/lib/chats-genesis/tipos";
import type { RespuestaFeed } from "@/lib/chats-genesis/puerta-chats";

/** Canales de MetaGenesis que tienen espejo en la puerta del A1. */
export type IdCanalMetaGenesis = "principal" | "general" | "audiovisual";

/** Mapa canónico: canal de MetaGenesis → fuente del espejo en la puerta del A1. */
export const CANAL_A_FUENTE_ESPEJO: Readonly<Record<IdCanalMetaGenesis, FuenteEspejo>> = {
    principal: "direccion",
    general: "puente:hermes-avisos",
    audiovisual: "puente:peticiones",
} as const;

/** Fuentes especializadas que la Mac sube a "direccion" marcadas con canalEspecializado (DIR1125W). */
export const FUENTES_ESPEJO_ESPECIALIZADAS: Readonly<["direccion:audiovisual"]> = ["direccion:audiovisual"] as const;

/**
 * Devuelve la fuente del espejo para un canal de MetaGenesis.
 * Lanza si el canal no es válido (programación defensiva: los llamadores ya validan).
 */
export function fuenteEspejoDeCanal(canal: IdCanalMetaGenesis): FuenteEspejo {
    return CANAL_A_FUENTE_ESPEJO[canal];
}

/**
 * Convierte un RegistroEspejo del espejo del A1 a MensajeDirector.
 * El registro ya trae los campos de MensajeDirector + `fuente` + `cursor?` + `entregas?`.
 */
export function registroEspejoAMensajeDirector(registro: RegistroEspejo): MensajeDirector {
    const { fuente, cursor, entregas, ...resto } = registro;
    return {
        ...resto,
        // Aseguramos que los campos opcionales existan aunque vengan undefined
        canales: resto.canales ?? [],
        uso: resto.uso,
        sintesis: resto.sintesis,
        eleccion: resto.eleccion,
        evento: resto.evento,
        tarea: resto.tarea,
        modelo: resto.modelo,
        respondeA: resto.respondeA,
    } as MensajeDirector;
}

/**
 * Fusiona mensajes del espejo con los que ya llegaron por la Mac, sin duplicados.
 * Duplicados = misma `id` O mismo `t` + mismo `de` + mismo `texto`.
 * El orden final es por tiempo ascendente (epochDe de chat-director-feed).
 */
import { epochDe } from "./chat-director-feed";

export function fusionarConEspejo(
    mensajesMac: readonly MensajeDirector[],
    registrosEspejo: readonly RegistroEspejo[],
): MensajeDirector[] {
    const vistos = new Set<string>();
    const claveDe = (m: MensajeDirector) => m.id;
    const claveCompuesta = (m: MensajeDirector) => `${m.t}|${m.de}|${m.texto}`;

    // Primero los de la Mac (tienen prioridad: son la fuente viva)
    const salida: MensajeDirector[] = [];
    for (const m of mensajesMac) {
        if (!m || typeof m.id !== "string") continue;
        if (vistos.has(claveDe(m)) || vistos.has(claveCompuesta(m))) continue;
        vistos.add(claveDe(m));
        vistos.add(claveCompuesta(m));
        salida.push(m);
    }

    // Luego los del espejo que no estén duplicados
    for (const r of registrosEspejo) {
        const m = registroEspejoAMensajeDirector(r);
        if (!m || typeof m.id !== "string") continue;
        if (vistos.has(claveDe(m)) || vistos.has(claveCompuesta(m))) continue;
        vistos.add(claveDe(m));
        vistos.add(claveCompuesta(m));
        salida.push(m);
    }

    // Orden estable por tiempo
    return salida
        .map((m, i) => ({ m, i }))
        .sort((a, b) => {
            const d = epochDe(a.m.t) - epochDe(b.m.t);
            return d !== 0 ? d : a.i - b.i;
        })
        .map(({ m }) => m);
}

/**
 * Texto de aviso cuando se muestran mensajes por el espejo del A1.
 * `latido` viene de la respuesta del feed (puede ser null).
 */
export function avisoEspejo(latido: RespuestaFeed["latido"]): string {
    if (!latido) return "Mensajes por el A1 (espejo). La Mac no responde; sin latido reciente.";
    const haceMs = Date.now() - Date.parse(latido.t);
    const hace = haceTexto(haceMs);
    return `Mensajes por el A1 (espejo). La Mac no responde; último latido hace ${hace}.`;
}

function haceTexto(ms: number): string {
    const s = Math.max(0, Math.round(ms / 1000));
    if (s < 120) return `${s} s`;
    const min = Math.floor(s / 60);
    if (min < 60) return `${min} min`;
    const h = Math.floor(min / 60);
    if (h < 48) return `${h} h`;
    return `${Math.floor(h / 24)} días`;
}

/**
 * Determina si el estado remoto indica que la Mac está apagada/no responde.
 * Se usa para decidir cuándo leer del espejo.
 */
export function macNoResponde(estado: number | null | undefined): boolean {
    if (estado === null || estado === undefined) return true; // sin respuesta = asumimos caída
    return estado >= 500 || estado === 0; // 5xx o sin respuesta de red
}

/**
 * Texto cuando ambos medios (Mac y A1) fallan.
 */
export function avisoAmbosCaidos(errorMac: string, errorA1: string): string {
    return `No se pudieron leer los mensajes: la Mac (${errorMac}) y el espejo del A1 (${errorA1}) no responden.`;
}
