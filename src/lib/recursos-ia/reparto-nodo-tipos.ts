/**
 * Encender, apagar y ver el reparto de este nodo desde la pantalla (REP1222B) · tipos y validación, sin Node.
 * Los usan la API (`/api/mando/reparto-ia`) y la tarjeta de «Reparto entre nodos».
 */

export interface EstadoRepartoNodo {
    /** Servidor de IA de este nodo (127.0.0.1:4480). */
    servidor: boolean;
    /** Motores y nodos que contestan ahora a través de él. */
    motores: { id: string; nombre: string; modelos: number; nodo: boolean }[];
    /** Archivos .gguf de este nodo. */
    modelos: { nombre: string; gb: number }[];
    /** Nodos propios de la configuración de SSH. */
    nodos: string[];
    /** Modelo partido entre nodos que hay encendido. `listo`: ya contesta. */
    reparto: { modelo: string; ayudantes: string[]; desde: string; listo: boolean } | null;
    /** Lo último que dijo el reparto si se cerró solo. */
    aviso?: string;
}

export type OrdenReparto =
    | { accion: "servidor"; encender: boolean }
    | { accion: "apagar" }
    | { accion: "repartir"; modelo: string; ayudantes: string[] };

/**
 * Lo que llega de fuera acaba en una línea de órdenes: solo se acepta un modelo y unos nodos que este nodo ya
 * tiene en sus listas.
 */
export function leerOrden(crudo: unknown, conocidos: Pick<EstadoRepartoNodo, "modelos" | "nodos">): OrdenReparto | { error: string } {
    const c = (crudo && typeof crudo === "object" ? crudo : {}) as Record<string, unknown>;
    if (c.accion === "servidor" && typeof c.encender === "boolean") return { accion: "servidor", encender: c.encender };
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
