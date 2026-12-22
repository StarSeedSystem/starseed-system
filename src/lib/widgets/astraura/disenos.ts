import type { ClaseTamano } from "@/lib/widgets/forma/tamanos";
import type { ReactNode } from "react";
import type { Registro } from "@/lib/protomolecula/orbe4d/coreografia";
import type { EleccionForma } from "./apariencia";

export type Diseno = "minimo" | "conversacion" | "acciones" | "voz";
export type EleccionDiseno = Diseno | "auto";

export const DISENOS: Record<Diseno, { nombre: string; sirvePara: string }> = {
    minimo: {
        nombre: "Mínimo",
        sirvePara: "La Protomolécula en grande, su estado y una línea para preguntar",
    },
    conversacion: {
        nombre: "Conversación",
        sirvePara: "Lo último que hablasteis, para retomar la charla",
    },
    acciones: {
        nombre: "Acciones",
        sirvePara: "Tus atajos a un toque, para empezar rápido",
    },
    voz: {
        nombre: "Voz",
        sirvePara: "Un botón grande para hablar, con las manos ocupadas o desde lejos",
    },
};

export type TamanoWidget = "compacto" | "medio" | "grande";

export function tamanoDe(clase: ClaseTamano): TamanoWidget {
    if (clase === "micro" || clase === "s") return "compacto";
    if (clase === "m" || clase === "panoramico") return "medio";
    return "grande";
}

export function disenoValido(x: unknown): EleccionDiseno {
    if (typeof x === "string") {
        const v = x as EleccionDiseno;
        if (v === "minimo" || v === "conversacion" || v === "acciones" || v === "voz" || v === "auto") {
            return v;
        }
    }
    return "auto";
}

export interface ContextoDiseno {
    tamano: TamanoWidget;
    tactil: boolean;
    hayVoz: boolean;
    hayConversacion: boolean;
    /** Tan pequeño que solo cabe la forma (`esDiminuto`): ahí cualquier elección se ve como Mínimo. */
    diminuto?: boolean;
}

export interface ResultadoDiseno {
    diseno: Diseno;
    degradado: boolean;
}

function autoPara(ctx: ContextoDiseno): Diseno {
    if (ctx.tamano === "compacto") return "minimo";
    if (ctx.tamano === "medio") return ctx.hayConversacion ? "conversacion" : "acciones";
    if (ctx.tactil && ctx.hayVoz) return "voz";
    if (ctx.hayConversacion) return "conversacion";
    return "acciones";
}

export function resolverDiseno(eleccion: EleccionDiseno, ctx: ContextoDiseno): ResultadoDiseno {
    const valida = disenoValido(eleccion);
    if (valida !== "auto") {
        if (ctx.diminuto && valida !== "minimo") {
            return { diseno: "minimo", degradado: true };
        }
        return { diseno: valida, degradado: false };
    }
    return { diseno: autoPara(ctx), degradado: false };
}

export interface PropsDiseno {
    estado: EstadoAsistente;
    tam: number;
    ultima: { texto: string; ts: number } | null;
    hilo: { rol: "user" | "aurora"; texto: string; ts: number }[];
    ahora: number;
    tactil: boolean;
    voz: boolean;
    preguntar: ReactNode;
    botonVoz: ReactNode;
    sugerencias: string[];
    onAbrirChat: () => void;
    onSugerencia: (t: string) => void;
    /** Medidas reales del widget en px (sin ellas, las de un widget mediano). */
    ancho?: number;
    alto?: number;
    /** Línea corta bajo el estado: última respuesta, lo que va oyendo… */
    detalle?: string;
    /** Hay un botón de opciones en la esquina superior derecha: el estado le deja sitio. */
    conAjustes?: boolean;
    /** Aviso pasajero (enviado, Astraura dormida…) sobre el pie. */
    aviso?: ReactNode;
    /** Forma elegida para la calma; los demás estados tienen la suya. */
    forma?: EleccionForma;
    paleta?: Registro;
    visible?: boolean;
}

export type EstadoAsistente = "calma" | "escuchando" | "pensando" | "hablando" | "error";