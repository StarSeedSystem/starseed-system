/** Síntesis diarias por canal (SIN1222): lo que comparten la ruta y el panel. Sin Node. */

export const CANALES_SINTESIS = ["audiovisual", "contactos", "principal"] as const;
export type CanalSintesis = (typeof CANALES_SINTESIS)[number];

export interface SintesisCanal {
    canal: CanalSintesis;
    titulo: string;
    /** «activa, llega a las 08:10» o «en pausa hasta…». */
    estado: string;
    pausada: boolean;
    hora: string;
    extension: "corta" | "media" | "larga";
    audio: boolean;
    indicaciones: string[];
    secciones: { id: string; nombre: string; activa: boolean }[];
    ultima: string | null;
    ultima_hora: string | null;
    enlace: string | null;
    elegidas: number;
    opciones: number;
    fallo: { fecha?: string; motivo?: string } | null;
}

export interface RespuestaSintesis {
    canales: SintesisCanal[];
    /** Milisegundos desde el último contacto con el motor; null si nunca lo hubo. */
    hace_ms: number | null;
    fallo: string | null;
}

/** Una orden del panel: la misma frase que valdría en el chat tras `/sintesis`. */
export function ordenSintesis(cuerpo: unknown): { canal: CanalSintesis; texto: string } | { error: string } {
    const c = (cuerpo && typeof cuerpo === "object" ? cuerpo : {}) as Record<string, unknown>;
    if (!CANALES_SINTESIS.includes(c.canal as CanalSintesis)) return { error: "Ese canal no tiene síntesis." };
    const texto = typeof c.texto === "string" ? c.texto.replace(/\s+/g, " ").trim() : "";
    if (texto.length < 4 || texto.length > 300) return { error: "Escribe el cambio en una frase de hasta 300 caracteres." };
    return { canal: c.canal as CanalSintesis, texto };
}

export function haceCuanto(ms: number | null): string {
    if (ms === null) return "sin contacto todavía";
    const min = Math.round(ms / 60_000);
    if (min < 1) return "ahora mismo";
    return min < 60 ? `hace ${min} min` : `hace ${Math.round(min / 60)} h`;
}
