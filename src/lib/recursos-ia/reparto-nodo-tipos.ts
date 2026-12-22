/**
 * Encender, apagar y ver el reparto de este nodo desde la pantalla (REP1222B) · tipos y validación, sin Node.
 * Los usan la API (`/api/mando/reparto-ia`) y la tarjeta de «Reparto entre nodos».
 */

export interface EstadoRepartoNodo {
    /** Servidor de IA de este nodo (127.0.0.1:4480). */
    servidor: boolean;
    /** Motores y nodos que contestan ahora a través de él. */
    motores: { id: string; nombre: string; modelos: number; nodo: boolean }[];
    /** Modelos que contestan, con el nodo donde están (vacío: este). */
    instalados?: { id: string; nodo: string }[];
    /** En lo privado, preferir las versiones liberadas. Encendido de fábrica. */
    liberados?: boolean;
    /** Archivos .gguf de este nodo. */
    modelos: { nombre: string; gb: number }[];
    /** Nodos propios de la configuración de SSH. */
    nodos: string[];
    /** Modelo partido entre nodos que hay encendido. `listo`: ya contesta. */
    reparto: { modelo: string; ayudantes: string[]; desde: string; listo: boolean } | null;
    /** La puerta para otras personas con cuenta. Apagada de fábrica. */
    publica: { activo: boolean; solicitudesDia: number };
    /** Lo último que dijo el reparto si se cerró solo. */
    aviso?: string;
}

/** Topes que se pueden elegir; el primero es el de fábrica (`servicios/servidor-ia/src/publica.mjs`). */
export const SOLICITUDES_DIA = [200, 50, 500, 1000];

export type OrdenReparto =
    | { accion: "servidor"; encender: boolean }
    | { accion: "ofrecer"; encender: boolean; solicitudesDia: number }
    | { accion: "preferir"; liberados: boolean }
    | { accion: "apagar" }
    | { accion: "repartir"; modelo: string; ayudantes: string[] };

/**
 * Lo que llega de fuera acaba en una línea de órdenes: solo se acepta un modelo y unos nodos que este nodo ya
 * tiene en sus listas.
 */
export function leerOrden(crudo: unknown, conocidos: Pick<EstadoRepartoNodo, "modelos" | "nodos">): OrdenReparto | { error: string } {
    const c = (crudo && typeof crudo === "object" ? crudo : {}) as Record<string, unknown>;
    if (c.accion === "servidor" && typeof c.encender === "boolean") return { accion: "servidor", encender: c.encender };
    if (c.accion === "ofrecer" && typeof c.encender === "boolean") {
        const n = c.solicitudesDia as number;
        return { accion: "ofrecer", encender: c.encender, solicitudesDia: SOLICITUDES_DIA.includes(n) ? n : SOLICITUDES_DIA[0] };
    }
    if (c.accion === "preferir" && typeof c.liberados === "boolean") return { accion: "preferir", liberados: c.liberados };
    if (c.accion === "apagar") return { accion: "apagar" };
    if (c.accion !== "repartir") return { error: "No conozco esa orden." };
    if (!conocidos.modelos.some((m) => m.nombre === c.modelo)) return { error: "Ese modelo no está en este nodo." };
    const ayudantes = Array.isArray(c.ayudantes) ? c.ayudantes : [];
    if (!ayudantes.length || !ayudantes.every((a) => conocidos.nodos.includes(a))) return { error: "Elige al menos uno de tus nodos." };
    return { accion: "repartir", modelo: c.modelo as string, ayudantes: [...new Set(ayudantes as string[])] };
}

/** `starseed-maggabox` → «Maggabox». */
export function nombreDeNodo(host: string): string {
    const n = host.replace(/^starseed-/, "");
    return n.charAt(0).toUpperCase() + n.slice(1);
}
