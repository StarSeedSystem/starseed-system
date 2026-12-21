import type { FuenteEspejo } from "@/lib/chats-genesis/tipos";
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

export const MAX_VISTOS_CANAL = 600;

export function espejoDisponible(): boolean {
    return true;
}

export function espejoMacCaida(): boolean {
    return false;
}
