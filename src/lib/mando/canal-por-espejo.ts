import type { RegistroEspejo } from "@/lib/chats-genesis/tipos";
import type { MensajeDirector } from "@/lib/mando/chat-director-tipos";

export type IdCanalEspecializado = "principal" | "general" | "audiovisual";

export interface MensajeHilo {
    id: string;
    t?: number;
    de: string;
    rol: string;
    tipo?: string;
    canal?: string;
    texto: string;
}

export const FUENTES_ESPEJO_POR_CANAL: Record<IdCanalEspecializado, string> = {
    principal: "direccion",
    general: "puente:hermes-avisos",
    audiovisual: "direccion:audiovisual",
} as const;

export function fuenteEspejoDeCanal(canal: IdCanalEspecializado): string {
    return FUENTES_ESPEJO_POR_CANAL[canal] ?? "direccion";
}

function epochDe(t: string): number {
    if (typeof t !== "string" || t.trim() === "") return 0;
    const local = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(t.trim());
    if (local && !/[zZ]|[+-]\d{2}:\d{2}$/.test(t.trim())) {
        const ms = new Date(
            Number(local[1]),
            Number(local[2]) - 1,
            Number(local[3]),
            Number(local[4]),
            Number(local[5]),
            Number(local[6] || 0),
        ).getTime();
        return Number.isFinite(ms) ? ms : 0;
    }
    const ms = Date.parse(t);
    return Number.isFinite(ms) ? ms : 0;
}

function claveDuplicado(m: RegistroEspejo): string {
    return `${epochDe(m.t)}|${m.de}|${m.texto}`;
}

export function registrosEspejoAMensajesDirector(
    registros: readonly RegistroEspejo[],
): MensajeDirector[] {
    const vistos = new Set<string>();
    const clavesDuplicado = new Set<string>();
    const salida: MensajeDirector[] = [];

    for (const r of registros) {
        if (!r || typeof r.id !== "string") continue;
        if (vistos.has(r.id)) continue;
        const claveDup = claveDuplicado(r);
        if (clavesDuplicado.has(claveDup)) continue;

        vistos.add(r.id);
        clavesDuplicado.add(claveDup);
        salida.push(r);
    }

    return salida.sort((a, b) => epochDe(a.t) - epochDe(b.t));
}

export function registrosEspejoAMensajesHilo(
    registros: readonly RegistroEspejo[],
): MensajeHilo[] {
    const vistos = new Set<string>();
    const clavesDuplicado = new Set<string>();
    const salida: MensajeHilo[] = [];

    for (const r of registros) {
        if (!r || typeof r.id !== "string") continue;
        if (vistos.has(r.id)) continue;
        const claveDup = claveDuplicado(r);
        if (clavesDuplicado.has(claveDup)) continue;

        vistos.add(r.id);
        clavesDuplicado.add(claveDup);

        const m: MensajeHilo = {
            id: r.id,
            t: epochDe(r.t) ? Math.floor(epochDe(r.t) / 1000) : undefined,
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