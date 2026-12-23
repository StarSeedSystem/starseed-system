import { describe, expect, it } from "vitest";

import { chatAProceso, normalizarRama, procesarChats, VIDA_CHAT_MIN, type ChatClaudeGitHub } from "../chats-claude-github";
import type { ProcesoDireccion } from "../procesos-direccion";

const AHORA = Date.parse("2026-11-11T07:30:00Z");

const chatBase = (minutos: number, titulo: string | null = "Mi título") => ({
    rama: "claude/mi-rama",
    titulo,
    ultimaActividadMs: AHORA - minutos * 60_000,
    activo: minutos <= 30,
});

describe("chats-claude-github · lógica pura", () => {
    describe("normalizarRama", () => {
        it("quita el prefijo claude/", () => {
            expect(normalizarRama("claude/mi-rama")).toBe("mi-rama");
            expect(normalizarRama("claude/otra")).toBe("otra");
        });
        it("no cambia ramas sin prefijo", () => {
            expect(normalizarRama("otra-rama")).toBe("otra-rama");
        });
    });

    describe("chatAProceso", () => {
        it("convierte un chat activo (≤20 min) en proceso activo", () => {
            const chat = chatBase(10, "Título de prueba");
            const proceso = chatAProceso(chat, AHORA, new Set());
            expect(proceso).not.toBeNull();
            expect(proceso!.estado).toBe("activo");
            expect(proceso!.titulo).toBe("Chat de Claude: Título de prueba");
            expect(proceso!.fase).toBe("activo");
            expect(proceso!.senal).toBe("commit en GitHub");
        });

        it("convierte un chat viejo (>20 min) en proceso en-silencio con edad", () => {
            const chat = chatBase(25, "Título viejo");
            const proceso = chatAProceso(chat, AHORA, new Set());
            expect(proceso).not.toBeNull();
            expect(proceso!.estado).toBe("en-silencio");
            expect(proceso!.fase).toBe("en silencio desde hace 25 min");
            expect(proceso!.senal).toBe("commit en GitHub hace 25 min");
            expect(proceso!.porque).toBe("última actividad en GitHub hace 25 min");
        });

        it("usa el nombre de la rama si no hay título", () => {
            const chat = chatBase(10, null);
            const proceso = chatAProceso(chat, AHORA, new Set());
            expect(proceso).not.toBeNull();
            expect(proceso!.titulo).toBe("Chat de Claude: mi-rama");
        });

        it("devuelve null si la rama ya tiene ficha propia (normalizada)", () => {
            const chat = chatBase(10, "Título");
            const ramasConFicha = new Set(["mi-rama"]);
            const proceso = chatAProceso(chat, AHORA, ramasConFicha);
            expect(proceso).toBeNull();
        });

        it("no duplica si la rama en ficha tiene prefijo claude/ (se normaliza)", () => {
            const chat = chatBase(10, "Título");
            const ramasConFicha = new Set(["mi-rama"]);
            const proceso = chatAProceso(chat, AHORA, ramasConFicha);
            expect(proceso).toBeNull();
        });
    });

    describe("procesarChats", () => {
        it("procesa múltiples chats y filtra los duplicados", () => {
            const chats = {
                leidoMs: AHORA,
                error: null,
                parcial: false,
                activos: 2,
                chats: [
                    { ...chatBase(10, "Activo 1"), rama: "claude/rama-1" },
                    { ...chatBase(25, "Viejo 1"), rama: "claude/rama-2" },
                    { ...chatBase(5, "Activo 2"), rama: "claude/rama-3" },
                ],
                edadMin: 0,
            };
            const ramasConFicha = new Set(["rama-2"]);
            const procesos = procesarChats(chats, AHORA, ramasConFicha);
            expect(procesos).toHaveLength(2);
            expect(procesos[0].titulo).toBe("Chat de Claude: Activo 1");
            expect(procesos[0].estado).toBe("activo");
            expect(procesos[1].titulo).toBe("Chat de Claude: Activo 2");
            expect(procesos[1].estado).toBe("activo");
        });

        it("devuelve array vacío si no hay chats", () => {
            expect(procesarChats(null, AHORA, new Set())).toEqual([]);
            expect(procesarChats({ ...chatsVacios(), chats: [] }, AHORA, new Set())).toEqual([]);
        });

        it("devuelve array vacío si chats es null", () => {
            expect(procesarChats(null, AHORA, new Set())).toEqual([]);
        });
    });
});

function chatsVacios(): ChatClaudeGitHub {
    return {
        leidoMs: AHORA,
        error: null,
        parcial: false,
        activos: 0,
        chats: [],
        edadMin: 0,
    };
}
