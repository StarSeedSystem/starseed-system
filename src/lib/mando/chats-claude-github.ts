/**
 * (POT1223E) Lógica pura para procesar chats de Claude desde GitHub.
 *
 * Convierte los chats leídos de `chats-claude-github.json` en procesos de la dirección,
 * sin duplicar ramas que ya tienen ficha propia y marcando como inactivos los de más de 20 min.
 */
import type { ProcesoDireccion } from "./procesos-direccion";

export const VIDA_CHAT_MIN = 20;

export interface ChatClaudeGitHub {
    leidoMs: number | null;
    error: string | null;
    parcial: boolean | null;
    activos: number | null;
    chats: Array<{
        rama: string;
        titulo: string | null;
        ultimaActividadMs: number;
        activo: boolean;
    }> | null;
    edadMin: number | null;
}

export function normalizarRama(rama: string): string {
    return rama.replace(/^claude\//, "");
}

type ChatItem = NonNullable<ChatClaudeGitHub["chats"]>[number];

export function chatAProceso(
    chat: ChatItem,
    ahora: number,
    ramasConFicha: Set<string>
): ProcesoDireccion | null {
    if (!chat) return null;
    const ramaNormalizada = normalizarRama(chat.rama);
    if (ramasConFicha.has(ramaNormalizada)) return null;

    const edadMin = Math.max(0, Math.floor((ahora - chat.ultimaActividadMs) / 60_000));
    const activo = chat.activo && edadMin <= VIDA_CHAT_MIN;
    const titulo = chat.titulo ? `Chat de Claude: ${chat.titulo}` : `Chat de Claude: ${ramaNormalizada}`;
    const senal = edadMin <= VIDA_CHAT_MIN ? "commit en GitHub" : `commit en GitHub hace ${edadMin} min`;

    return {
        id: `chat-${ramaNormalizada}`,
        titulo,
        modelo: "claude (github)",
        tipo: "agente",
        donde: "~/.starseed/direccion/chats-claude-github.json",
        rama: chat.rama,
        fase: activo ? "activo" : `en silencio desde hace ${edadMin} min`,
        desdeMs: chat.ultimaActividadMs,
        estado: activo ? "activo" : "en-silencio",
        senal,
        ultimaSenalMs: chat.ultimaActividadMs,
        cerradoMs: null,
        porque: `última actividad en GitHub hace ${edadMin} min`,
        relevable: false,
    };
}

export function procesarChats(
    chats: ChatClaudeGitHub | null,
    ahora: number,
    ramasConFicha: Set<string>
): ProcesoDireccion[] {
    if (!chats || !chats.chats || chats.chats.length === 0) {
        return [];
    }
    const procesos: ProcesoDireccion[] = [];
    for (const chat of chats.chats) {
        const proceso = chatAProceso(chat, ahora, ramasConFicha);
        if (proceso) {
            procesos.push(proceso);
        }
    }
    return procesos;
}
