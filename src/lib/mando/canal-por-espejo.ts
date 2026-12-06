import {
    IdCanalEspecializado,
    type MensajeDirector,
    type RegistroEspejo,
} from "@/lib/mando/chat-director-tipos";
import {
    FUENTES_ESPEJO,
    FUENTES_ESPEJO_ESPECIALIZADAS,
} from "@/lib/chats-genesis/tipos";

const MAPA_CANAL_A_FUENTE: Record<IdCanalEspecializado, string> = {
    principal: "direccion",
    general: "direccion",
    audiovisual: "direccion:audiovisual",
};

export function obtenerFuenteEspejo(canal: IdCanalEspecializado): string {
    return MAPA_CANAL_A_FUENTE[canal];
}

export function hayQueMostrar(
    mensajes: readonly MensajeDirector[],
    nuevo: MensajeDirector,
): boolean {
    const idExistente = mensajes.find(
        (m) => m.id === nuevo.id,
    );
    if (idExistente) return false;

    const textoYEpoch = mensajes.find(
        (m) =>
            m.texto === nuevo.texto &&
            typeof m.t === "string" &&
            Math.abs(epochDe(m.t) - epochDe(nuevo.t)) < 60,
    );
    if (textoYEpoch) return false;

    return true;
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
        return Number.isFinite(ms) ? ms / 1000 : 0;
    }
    return Date.parse(t) / 1000 || 0;
}

export function convertirRegistros(
    registros: readonly RegistroEspejo[],
): MensajeDirector[] {
    const resultado: MensajeDirector[] = [];

    for (const reg of registros) {
        if (!hayQueMostrar(resultado, reg)) continue;

        const m: MensajeDirector = {
            id: reg.id,
            t: reg.t,
            de: reg.de,
            rol: reg.rol,
            tipo: reg.tipo,
            texto: reg.texto,
            canal: reg.canal,
            modelo: reg.modelo,
            canales: reg.canales,
            respondeA: reg.respondeA,
            tarea: reg.tarea,
            uso: reg.uso,
            sintesis: reg.sintesis,
            evento: reg.evento,
        };
        resultado.push(m);
    }

    return resultado
        .sort((a, b) => {
            const da = typeof a.t === "string" ? epochDe(a.t) : 0;
            const db = typeof b.t === "string" ? epochDe(b.t) : 0;
            return da - db;
        });
}
