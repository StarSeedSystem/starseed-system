"use client";

import type { RegistroEspejo } from "./cabecera-espejo";
import type { LiveMessage, LoadedSession, ActionItem } from "@/components/exocortex/aurora-chat-view";
import type { CatalogoCanon } from "@/lib/chats-genesis/canon";
import { nombreDeAutor } from "@/lib/mando/chat-director-feed";
import { momentoTexto } from "./cabecera-espejo";

export interface GenesisChatAdapterProps {
    registros: RegistroEspejo[];
    catalogo?: CatalogoCanon | null;
    fuente: string;
    esDueno: boolean;
    aparatoNombre?: string | null;
}

function autorDeRegistro(m: RegistroEspejo, catalogo: CatalogoCanon | null, aparatoNombre: string | null): { role: "user" | "aurora"; name: string } {
    if (m.rol === "alex") {
        return { role: "user", name: "Tú" };
    }
    if (m.rol === "sistema") {
        return { role: "aurora", name: "Sistema" };
    }
    const autor = nombreDeAutor(m.de);
    return { role: "aurora", name: autor };
}

function esConfigChange(m: RegistroEspejo): boolean {
    return m.tipo === "actualizacion" && (m.evento === "config" || (m.canal as string) === "config");
}

export function registrosToLiveMessages(
    registros: RegistroEspejo[],
    catalogo: CatalogoCanon | null,
    aparatoNombre: string | null,
): LiveMessage[] {
    return registros.map((m) => {
        const { role, name } = autorDeRegistro(m, catalogo, aparatoNombre);
        const isConfig = esConfigChange(m);
        return {
            role: isConfig ? "system" : role,
            text: m.texto,
            at: Date.parse(m.t),
            meta: m.tipo !== "mensaje" ? { kind: m.tipo, canal: m.canal, modelo: (m as unknown as Record<string, unknown>).modelo as string | undefined } : undefined,
            attachments: (m as unknown as Record<string, unknown>).attachments as unknown[] | null,
        };
    });
}

export function crearLoadedSession(
    registros: RegistroEspejo[],
    catalogo: CatalogoCanon | null,
    aparatoNombre: string | null,
    day: string,
    label?: string,
): LoadedSession {
    return {
        day,
        entries: registros.map((m) => ({
            role: m.rol === "alex" ? "user" : "aurora",
            text: m.texto,
            ts: Date.parse(m.t),
            meta: m.tipo !== "mensaje" ? { kind: m.tipo, canal: m.canal } : undefined,
        })),
        label,
    };
}

export function crearActionLog(envios: { clave: string; texto: string; estado: string; iniciado: number }[]): ActionItem[] {
    return envios.map((e) => ({
        name: e.texto.slice(0, 50),
        ok: e.estado === "hecho" || e.estado === "entregado",
        message: e.estado,
    }));
}

export function fmtTime(ts?: number): string {
    if (!ts) return "";
    const d = new Date(ts);
    return d.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
}

export function dayLabel(day: string): string {
    const [y, m, d] = day.split("-");
    return `${d}/${m}/${y}`;
}

export function filtrarPorAutor(registros: RegistroEspejo[], autor: "todos" | "directores" | "agentes" | "tu" | "sistema"): RegistroEspejo[] {
    if (autor === "todos") return registros;
    return registros.filter((m) => {
        if (autor === "tu") return m.rol === "alex";
        if (autor === "sistema") return m.rol === "sistema";
        if (autor === "directores") return m.rol === "director";
        if (autor === "agentes") return m.rol === "agente";
        return true;
    });
}

export function buscarEnRegistros(registros: RegistroEspejo[], query: string): RegistroEspejo[] {
    if (!query.trim()) return registros;
    const q = query.toLowerCase();
    return registros.filter((m) =>
        m.texto.toLowerCase().includes(q) ||
        m.de.toLowerCase().includes(q) ||
        (m.canal && m.canal.toLowerCase().includes(q))
    );
}

export function obtenerAutoresUnicos(registros: RegistroEspejo[]): string[] {
    const autores = new Set<string>();
    for (const m of registros) {
        if (m.rol === "alex") autores.add("Tú");
        else if (m.rol === "sistema") autores.add("Sistema");
        else autores.add(nombreDeAutor(m.de));
    }
    return Array.from(autores).sort();
}