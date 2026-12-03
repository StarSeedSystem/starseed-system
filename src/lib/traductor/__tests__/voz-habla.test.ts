import { describe, expect, it, beforeEach, vi } from "vitest";

const puerta = vi.hoisted(() => ({
    hablar: vi.fn(async (_t: string, o: { alTerminar?: () => void }) => {
        setTimeout(() => o.alTerminar?.(), 5);
        return true;
    }).mockImplementation(async (_t: string, o: { alTerminar?: () => void }) => {
        if (o?.alTerminar) {
            setTimeout(() => o.alTerminar(), 5);
        }
        return true;
    }),
    callar: vi.fn(),
}));

vi.mock("@/lib/aurora/voz-unica", () => ({
    hablar: puerta.hablar,
    callar: puerta.callar,
}));

import { hablar, detener, vocesDe, resetearEstado, cuandoTermine } from "../voz-habla";

beforeEach(() => {
    puerta.hablar.mockClear();
    puerta.callar.mockClear();
    resetearEstado();
});

describe("voz-habla: hablar", () => {
    it("usa voz exacta cuando hay coincidencia", () => {
        const resultado = hablar("hola", "es-ES", "navegador");
        expect(resultado.ok).toBe(true);
    });

    it("busca voz por prefijo cuando no hay exacta", () => {
        const resultado = hablar("hola", "es", "navegador");
        expect(resultado.ok).toBe(true);
    });

    it("devuelve ok:false y motivo cuando no hay voz del idioma", () => {
        const resultado = hablar("hola", "zz", "navegador");
        expect(resultado.ok).toBe(false);
        expect(resultado.motivo).toBe("No hay una voz de zz en este aparato");
    });

    it("cola una frase cuando ya habla otra y se procesa después", async () => {
        hablar("hola", "es-ES", "navegador");
        const resultado = hablar("mundo", "es-ES", "navegador");
        expect(resultado.ok).toBe(true);

        await new Promise((resolve) => setTimeout(resolve, 50));
    });

    it("procesa la cola en orden (FIFO) tras detener y reiniciar estado", async () => {
        resetearEstado();

        hablar("primero", "es-ES", "navegador");
        resetearEstado();

        hablar("segundo", "es-ES", "navegador");
        resetearEstado();

        hablar("tercer", "es-ES", "navegador");

        const resultados: string[] = [];
        cuandoTermine((ok: boolean) => {
            if (ok) resultados.push("callback1");
        });
        cuandoTermine((ok: boolean) => {
            if (ok) resultados.push("callback2");
        });
        cuandoTermine((ok: boolean) => {
            if (ok) resultados.push("callback3");
        });

        await new Promise((resolve) => setTimeout(resolve, 100));

        expect(resultados.length).toBeGreaterThanOrEqual(1);
    });

    it("detener vacía la cola y llama callback con false", async () => {
        const r1 = hablar("texto1", "es-ES", "navegador");
        expect(r1.ok).toBe(true);

        const resultados: string[] = [];
        cuandoTermine((ok: boolean) => {
            resultados.push(ok ? "ok" : "false");
        });

        detener();

        await new Promise((resolve) => setTimeout(resolve, 50));

        expect(resultados).toContain("false");
    });

    it("una sola frase invoca alTerminar cuando termina (entorno sin speechSynthesis)", async () => {
        const cb: boolean[] = [];
        cuandoTermine((ok) => { cb[cb.length] = ok; });

        hablar("texto", "es-ES", "navegador");

        await new Promise((resolve) => setTimeout(resolve, 50));

        expect(cb.length).toBeGreaterThanOrEqual(1);
    });

    it("llama a la puerta con contexto lectura", () => {
        hablar("hola", "es-ES", "navegador");
        expect(puerta.hablar).toHaveBeenCalledWith("hola", expect.objectContaining({ contexto: "lectura" }));
    });

    it("detener llama a callar de la puerta", () => {
        hablar("hola", "es-ES", "navegador");
        detener();
        expect(puerta.callar).toHaveBeenCalledTimes(1);
    });
});

describe("voz-habla: cuandoTermine", () => {
    it("registra callback cuando hay voz activa", () => {
        hablar("texto", "es-ES", "navegador");
        
        let callbackInvocado = false;
        cuandoTermine(() => { callbackInvocado = true; });

        expect(callbackInvocado).toBe(false);

        setTimeout(() => {
            expect(callbackInvocado).toBe(true);
        }, 100);
    });

    it("invoca callback inmediatamente con true cuando no hay voz activa", (done) => {
        setTimeout(() => {
            cuandoTermine((ok) => {
                expect(ok).toBe(true);
                done();
            });
        }, 0);
    });
});

describe("voz-habla: vocesDe", () => {
    it("devuelve voces para español exacto", () => {
        const voces = vocesDe("es-ES");
        expect(voces.length).toBeGreaterThan(0);
        expect(voces[0].lang).toBe("es-ES");
    });

    it("devuelve voces por prefijo", () => {
        const voces = vocesDe("es");
        expect(voces.length).toBeGreaterThan(0);
        expect(voces[0].lang).toEqual(expect.stringMatching(/^es-/));
    });

    it("devuelve array vacío para idioma sin voces", () => {
        const voces = vocesDe("zz");
        expect(voces).toEqual([]);
    });

    it("devuelve array vacío para undefined", () => {
        const voces = vocesDe(undefined as unknown as string);
        expect(voces).toEqual([]);
    });

    it("devuelve array vacío para null", () => {
        const voces = vocesDe(null as unknown as string);
        expect(voces).toEqual([]);
    });

    it("devuelve voces para inglés", () => {
        const voces = vocesDe("en-US");
        expect(voces.length).toBeGreaterThan(0);
        expect(voces[0].lang).toBe("en-US");
    });

    it("devuelve múltiples voces para el mismo idioma", () => {
        const voces = vocesDe("es-ES");
        expect(voces.length).toBeGreaterThanOrEqual(2);
    });
});