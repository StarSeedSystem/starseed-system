export type TipoNotificacion = "aviso" | "hecho" | "error";

export interface NotificacionConectada {
    canal: string;
    mensaje: string;
    tipo: TipoNotificacion;
    timestamp: number;
    origen: string;
}

export interface CanalNotificacion {
    id: string;
    nombre: string;
    formato: "plain" | "markdown" | "telegram";
    habilitado: boolean;
}

export interface ConfirmacionEntrega {
    canal: string;
    entregado: boolean;
    timestamp: number;
    mensajeFormateado: string;
    razon?: string;
}

export type ConfiguracionCanales = Record<string, boolean>;

const CANALES_POR_DEFECTO: CanalNotificacion[] = [
    { id: "chat-principal", nombre: "Chat Principal (Genesis)", formato: "plain", habilitado: true },
    { id: "telegram", nombre: "Telegram", formato: "telegram", habilitado: true },
    { id: "drive", nombre: "Google Drive / NotebookLM", formato: "markdown", habilitado: true },
];

const VENTANA_AGRUPACION_MS = 5 * 60 * 1000;

function formatearTimestamp(ts: number): string {
    const fecha = new Date(ts);
    return fecha.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function prefijoTipo(tipo: TipoNotificacion): string {
    switch (tipo) {
        case "aviso": return "[AVISO]";
        case "hecho": return "[HECHO]";
        case "error": return "[ERROR]";
    }
}

function emojiTipo(tipo: TipoNotificacion): string {
    switch (tipo) {
        case "aviso": return "⚠️";
        case "hecho": return "✅";
        case "error": return "❌";
    }
}

export function formatearNotificacion(
    notificacion: NotificacionConectada,
    formato: "plain" | "markdown" | "telegram"
): string {
    const { mensaje, tipo, timestamp, origen } = notificacion;
    const hora = formatearTimestamp(timestamp);

    switch (formato) {
        case "plain": {
            return `${prefijoTipo(tipo)} ${hora} · ${origen} · ${mensaje}`;
        }
        case "markdown": {
            const tipoCapitalizado = tipo.charAt(0).toUpperCase() + tipo.slice(1);
            return [
                "## Notificación",
                "",
                `**Tipo:** ${tipoCapitalizado}`,
                `**Mensaje:** ${mensaje}`,
                `**Origen:** ${origen}`,
                `**Timestamp:** ${new Date(timestamp).toISOString()}`,
            ].join("\n");
        }
        case "telegram": {
            const resumen = mensaje.length > 80 ? mensaje.slice(0, 77) + "…" : mensaje;
            return `${emojiTipo(tipo)} ${resumen} — ${origen}`;
        }
    }
}

export async function enviarNotificacion(
    notificacion: NotificacionConectada,
    configuracion: ConfiguracionCanales = {}
): Promise<ConfirmacionEntrega[]> {
    const canalesConfig = filtrarCanales(configuracion);
    const resultados: ConfirmacionEntrega[] = [];

    for (const canal of CANALES_POR_DEFECTO) {
        const habilitado = canalesConfig[canal.id] ?? true;
        const timestamp = Date.now();

        if (!habilitado) {
            resultados.push({
                canal: canal.id,
                entregado: false,
                timestamp,
                mensajeFormateado: "",
                razon: "canal_deshabilitado",
            });
            continue;
        }

        const mensajeFormateado = formatearNotificacion(notificacion, canal.formato);

        resultados.push({
            canal: canal.id,
            entregado: true,
            timestamp,
            mensajeFormateado,
        });
    }

    return resultados;
}

export interface GrupoNotificaciones {
    tipo: TipoNotificacion;
    origen: string;
    notificaciones: NotificacionConectada[];
    ventanaInicio: number;
    ventanaFin: number;
}

export function agruparNotificaciones(
    notificaciones: NotificacionConectada[],
    ventanaMs: number = VENTANA_AGRUPACION_MS
): GrupoNotificaciones[] {
    if (notificaciones.length === 0) return [];

    const ordenadas = [...notificaciones].sort((a, b) => a.timestamp - b.timestamp);
    const grupos: GrupoNotificaciones[] = [];
    let grupoActual: GrupoNotificaciones | null = null;

    for (const notif of ordenadas) {
        if (!grupoActual) {
            grupoActual = {
                tipo: notif.tipo,
                origen: notif.origen,
                notificaciones: [notif],
                ventanaInicio: notif.timestamp,
                ventanaFin: notif.timestamp,
            };
            continue;
        }

        const mismoTipo = notif.tipo === grupoActual.tipo;
        const mismoOrigen = notif.origen === grupoActual.origen;
        const dentroVentana = notif.timestamp - grupoActual.ventanaInicio <= ventanaMs;

        if (mismoTipo && mismoOrigen && dentroVentana) {
            grupoActual.notificaciones.push(notif);
            grupoActual.ventanaFin = notif.timestamp;
        } else {
            grupos.push(grupoActual);
            grupoActual = {
                tipo: notif.tipo,
                origen: notif.origen,
                notificaciones: [notif],
                ventanaInicio: notif.timestamp,
                ventanaFin: notif.timestamp,
            };
        }
    }

    if (grupoActual) {
        grupos.push(grupoActual);
    }

    return grupos;
}

export function filtrarCanales(configuracion: ConfiguracionCanales): ConfiguracionCanales {
    const canalesConocidos = CANALES_POR_DEFECTO.map((c) => c.id);
    const resultado: ConfiguracionCanales = {};

    for (const id of canalesConocidos) {
        resultado[id] = configuracion[id] ?? true;
    }

    return resultado;
}