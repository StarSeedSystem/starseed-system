import type { MensajeDirector } from "./chat-director-tipos";
import type { FuenteEspejo, RegistroEspejo } from "@/lib/chats-genesis/tipos";
import type { IdCanalEspecializado } from "./canales-especializados";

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

<<<<<<< HEAD
export const MAX_VISTOS_CANAL = 600;
=======
export const MAX_VISTOS_CANAL = 600;

/** Fuente del espejo que se lee para un canal (su copia en el A1). */
export function fuenteEspejoParaLectura(canal: IdCanalEspecializado): FuenteEspejo {
    return FUENTES_ESPEJO_POR_CANAL[canal];
}

/** Claves de deduplicación: la id (si existe) y t+de+texto. */
function clavesDeduplicacion(m: Pick<MensajeDirector, "id" | "t" | "de" | "texto">): string[] {
    const claves = [`t:${m.t}|${m.de}|${m.texto}`];
    if (m.id && m.id.trim() !== "") claves.unshift(`id:${m.id}`);
    return claves;
}

/**
 * Convierte los registros del espejo al formato que pinta el chat, sin repetir los
 * que ya llegaron por la Mac (misma id o mismo t+de+texto) y en orden de tiempo.
 * Los tiempos inválidos van al final, sin romper el orden del resto.
 */
export function espejoAMensajes(
    registros: readonly RegistroEspejo[],
    yaLlegaron: readonly MensajeDirector[],
): MensajeDirector[] {
    const vistos = new Set<string>();
    for (const m of yaLlegaron) for (const clave of clavesDeduplicacion(m)) vistos.add(clave);

    const salida: Array<{ m: MensajeDirector; i: number }> = [];
    let i = 0;
    for (const r of registros) {
        if (!r || typeof r.id !== "string" || typeof r.t !== "string") continue;
        const claves = clavesDeduplicacion(r);
        if (claves.some((clave) => vistos.has(clave))) continue;
        for (const clave of claves) vistos.add(clave);
        const { fuente: _fuente, cursor: _cursor, entregas: _entregas, ...resto } = r;
        salida.push({ m: resto as MensajeDirector, i: i++ });
    }

    return salida
        .sort((a, b) => {
            const ta = Date.parse(a.m.t);
            const tb = Date.parse(b.m.t);
            const aValido = Number.isFinite(ta);
            const bValido = Number.isFinite(tb);
            if (aValido && bValido) return ta - tb || a.i - b.i;
            if (aValido) return -1;
            if (bValido) return 1;
            return a.i - b.i;
        })
        .map(({ m }) => m);
}

/** Aviso cuando se ven mensajes del espejo porque la Mac no responde. */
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

/** Aviso cuando ni la Mac ni el A1 responden, nombrando los dos medios probados. */
export function avisoDosMedios(ultimoMac: string | null, ultimoA1: string | null): string {
    const partes: string[] = [];
    if (ultimoMac) {
        const ms = Date.now() - Date.parse(ultimoMac);
        if (!Number.isNaN(ms)) partes.push(`Mac (último latido hace ${Math.round(ms / 60000)} min)`);
        else partes.push("Mac");
    } else partes.push("Mac");
    if (ultimoA1) {
        const ms = Date.now() - Date.parse(ultimoA1);
        if (!Number.isNaN(ms)) partes.push(`A1 (último latido hace ${Math.round(ms / 60000)} min)`);
        else partes.push("A1");
    } else partes.push("A1");
    return `Ni la Mac ni el A1 responden. Medios probados: ${partes.join(" y ")}.`;
}

/** ¿Se puede intentar leer del espejo del A1? El espejo es parte del diseño. */
export function espejoDisponible(): boolean {
    return true;
}

/**
 * ¿La Mac no respondió? Se decide con lo medido por quien llama, nunca adivinando:
 * sin dato (`null`/`undefined`) no se da por caída; con `false` sí.
 */
export function espejoMacCaida(macRespondio: boolean | null = true): boolean {
    return macRespondio === false;
}
>>>>>>> 48086a18eb (1220 · Reparar bloqueadas: el sistema que fabrica atascos y el trabajo que sigue haciendo falta · BLQ1220Q: Chats de MetaGenesis por el espejo del A1 cuando la Mac no responde, con las pruebas de «Mac caída»)
