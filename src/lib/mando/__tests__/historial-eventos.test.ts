import { describe, expect, it } from "vitest";
import { resumirHistorial } from "../historial-eventos";

describe("resumirHistorial", () => {
    it("devuelve valores por defecto para un índice nulo o corrupto", () => {
        expect(resumirHistorial(null, Date.now())).toEqual({
            partes: 0,
            eventos: 0,
            bytes: 0,
            desde: null,
            hasta: null,
            ultimaPasada: null,
            texto: "Aún no hay historial guardado.",
            avisos: [],
        });
    });

    it("resume un índice válido con partes", () => {
        const ahora = new Date("2026-12-16T12:00:00Z").getTime();
        const indice = {
            partes: [
                { leidas: 10, telemetria: 5, conservadas: 2, bytes: 1024, desde: "2026-12-01", hasta: "2026-12-05", creada: "2026-12-06T10:00:00Z" },
                { leidas: 20, telemetria: 10, conservadas: 4, bytes: 2048, desde: "2026-12-06", hasta: "2026-12-10", creada: "2026-12-11T10:00:00Z" },
                { leidas: 5, telemetria: 2, conservadas: 1, bytes: 512, desde: "2026-12-11", hasta: "2026-12-15", creada: "2026-12-16T09:00:00Z" },
            ]
        };
        const resultado = resumirHistorial(indice, ahora);
        expect(resultado.partes).toBe(3);
        expect(resultado.eventos).toBe(59); // (10+5+2) + (20+10+4) + (5+2+1) = 17+34+8 = 59
        expect(resultado.bytes).toBe(3584); // 1024 + 2048 + 512 = 3584
        expect(resultado.desde).toBe("2026-12-01");
        expect(resultado.hasta).toBe("2026-12-15");
        expect(resultado.ultimaPasada).toBe("2026-12-16T09:00:00Z");
        expect(resultado.texto).toBe("3 parte(s), 59 evento(s), 3.5 KB");
        expect(resultado.avisos).toEqual([]);
    });

    it("añade avisos cuando hay muchas partes o hace mucho tiempo de la última pasada", () => {
        const ahora = new Date("2026-12-20T12:00:00Z").getTime();
        const indice = {
            partes: Array(401).fill({ leidas: 1, telemetria: 0, conservadas: 0, bytes: 10, desde: "2026-01-01", hasta: "2026-01-01", creada: "2026-12-10T10:00:00Z" })
        };
        const resultado = resumirHistorial(indice, ahora);
        expect(resultado.avisos).toContain("Hay muchas partes; conviene podar las antiguas, con tu permiso.");
        expect(resultado.avisos).toContain("La última pasada del historial fue hace más de 2 días.");
    });
});
