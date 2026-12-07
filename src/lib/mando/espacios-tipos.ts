export type EstadoEspacio = "pendiente" | "cediendo" | "en_curso" | "hecho" | "fallido" | "caducado" | "cancelado";

export type NodoNombre = "mac" | "maggabox" | "a1" | "cloudroom";

export interface RequisitosEspacio {
    carga_max?: number;
    presion_max?: number;
    swap_max_pct?: number;
    ram_libre_min_mb?: number;
    sin_procesos?: string[];
    claude?: boolean;
}

export interface EspacioSolicitud {
    id: string;
    titulo: string;
    tipo: string;
    orden: string;
    ordenes: Record<string, string>;
    cwd: string;
    pide: string;
    prioridad: number;
    nodos: NodoNombre[];
    requisitos: RequisitosEspacio;
    espera_min: number;
    ceder_max_min: number;
    duracion_max_min: number;
    reintentos: number;
    retiene: boolean;
    estado: EstadoEspacio;
    creado: number;
    espera_desde: number;
    intentos: number;
    nodo?: NodoNombre;
    inicio?: number;
    pid?: number;
    fin?: number;
    rc?: number;
    motivo?: string;
    cede_desde?: number;
    no_antes_de?: number;
}

export interface SucesoEspacio {
    t: string;
    que: "lanzar" | "cortar" | "avisar";
    id: string;
    nodo?: string;
    texto: string;
    medida?: MedidaNodo;
}

export interface MedidaNodo {
    nodo: string;
    alcanzable: boolean;
    carga?: number;
    nucleos?: number;
    ram_libre_mb?: number;
    presion?: number | null;
    swap_pct?: number;
    procesos?: string[];
    conversando?: boolean;
    claude_descansa_min?: number;
}

export interface GobernadorEstado {
    trabajadores: number;
    retener_arranques: boolean;
    retener_hasta: number;
    motivo: string;
    espacio: { id: string; titulo: string; estado: string } | null;
    presion?: number | null;
    ram_libre_mb?: number | null;
    swap_mb?: number | null;
    swap_total_mb?: number | null;
    ram_pura_mb?: number | null;
    disco_libre_mb?: number | null;
    nucleos?: number;
    ram_total_mb?: number | null;
    t?: string;
}

export interface LimiteClaudeEquipo {
    hasta: number;
    hasta_texto: string;
    aviso: string;
    t: string;
}

export interface LimitesClaudeEstado {
    sesion?: { pct: number; queda: number; reinicio: string; minutos_para_reinicio: number | null; coste: number | null; proyeccion: number | null; reiniciada: boolean; tono: string };
    semana?: { pct: number; queda: number; reinicio: string; minutos_para_reinicio: number | null; coste: number | null; proyeccion: number | null; reiniciada: boolean; tono: string };
    modelo?: { pct: number | null; queda: number | null; reinicio: string | null; minutos_para_reinicio: number | null; coste: number | null; proyeccion: number | null; reiniciada: boolean; tono: string };
    modelo_nombre?: string;
    lectura_hace_min?: number | null;
    desactualizada?: boolean;
    recomendacion?: string | null;
}

export interface EspaciosRespuesta {
    generado: string;
    solicitudes: EspacioSolicitud[];
    sucesos: SucesoEspacio[];
    gobernador: GobernadorEstado | null;
    limite_equipo: LimiteClaudeEquipo | null;
    limites_claude: LimitesClaudeEstado | null;
    error?: string;
}

export const ESTADOS_ORDEN: EstadoEspacio[] = ["en_curso", "cediendo", "pendiente", "hecho", "fallido", "caducado", "cancelado"];

export const PRIORIDAD_ETIQUETA: Record<number, string> = {
    1: "Urgente",
    2: "Normal",
    3: "Cuando se pueda",
};

export const PRIORIDAD_CLASE: Record<number, string> = {
    1: "border-red-400/40 bg-red-500/10 text-red-200",
    2: "border-amber-400/40 bg-amber-500/10 text-amber-200",
    3: "border-cyan-400/40 bg-cyan-500/10 text-cyan-200",
};

export const ESTADO_CLASE: Record<EstadoEspacio, { bg: string; label: string; icon: string }> = {
    en_curso: { bg: "border-emerald-500/40 bg-emerald-500/20 text-emerald-300", label: "En curso", icon: "play" },
    cediendo: { bg: "border-amber-500/40 bg-amber-500/20 text-amber-300", label: "Cediendo", icon: "pause" },
    pendiente: { bg: "border-cyan-500/40 bg-cyan-500/20 text-cyan-300", label: "Pendiente", icon: "clock" },
    hecho: { bg: "border-emerald-500/40 bg-emerald-500/10 text-emerald-300", label: "Hecho", icon: "check-circle" },
    fallido: { bg: "border-red-500/40 bg-red-500/20 text-red-300", label: "Fallido", icon: "x-circle" },
    caducado: { bg: "border-zinc-500/40 bg-zinc-500/20 text-zinc-400", label: "Caducado", icon: "archive" },
    cancelado: { bg: "border-rose-500/40 bg-rose-500/20 text-rose-300", label: "Cancelado", icon: "ban" },
};

export const NODO_ICONOS: Record<NodoNombre, string> = {
    mac: "cpu",
    maggabox: "server",
    a1: "database",
    cloudroom: "cloud",
};

export const NODO_ETIQUETAS: Record<NodoNombre, string> = {
    mac: "Mac",
    maggabox: "Maggabox",
    a1: "A1 (Oracle)",
    cloudroom: "Cloudroom",
};