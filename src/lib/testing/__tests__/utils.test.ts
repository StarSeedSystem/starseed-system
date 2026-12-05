import { describe, expect, it } from "vitest";

import { hastaQue, hastaQueYaNo, opcionesAnte, type RelojEspera } from "../utils";

/** Reloj falso: avanza al dormir, así la espera se prueba sin tiempo real. */
function relojFalso(): RelojEspera & { dormido: number } {
    const reloj = {
        dormido: 0,
        ahora: () => reloj.dormido,
        dormir: async (ms: number) => {
            reloj.dormido += ms;
        },
    };
    return reloj;
}

describe("opcionesAnte", () => {
    it("usa plazo de 5 s e intervalo de 50 ms por defecto", () => {
        expect(opcionesAnte()).toEqual({ timeoutMs: 5000, intervaloMs: 50 });
    });

    it("respeta los valores indicados", () => {
        expect(opcionesAnte({ timeoutMs: 120, intervaloMs: 7 })).toEqual({
            timeoutMs: 120,
            intervaloMs: 7,
        });
    });

    it("rechaza un intervalo de 0 porque sondearía sin pausa", () => {
        expect(() => opcionesAnte({ intervaloMs: 0 })).toThrow(/Intervalo/);
    });

    it("rechaza un plazo negativo", () => {
        expect(() => opcionesAnte({ timeoutMs: -1 })).toThrow(/Plazo/);
    });
});

describe("hastaQue", () => {
    it("devuelve al instante si la condición ya se cumple", async () => {
        const reloj = relojFalso();
        await expect(hastaQue(() => "listo", undefined, reloj)).resolves.toBe("listo");
        expect(reloj.dormido).toBe(0);
    });

    it("espera hasta que la condición se cumple y devuelve su valor", async () => {
        const reloj = relojFalso();
        let lecturas = 0;
        const valor = await hastaQue(
            () => {
                lecturas += 1;
                return lecturas >= 3 ? "apareció" : null;
            },
            { timeoutMs: 500, intervaloMs: 10 },
            reloj,
        );
        expect(valor).toBe("apareció");
        expect(lecturas).toBe(3);
    });

    it("acepta 0, false y cadena vacía como condiciones cumplidas", async () => {
        const reloj = relojFalso();
        await expect(hastaQue(() => 0, undefined, reloj)).resolves.toBe(0);
        await expect(hastaQue(() => false, undefined, reloj)).resolves.toBe(false);
        await expect(hastaQue(() => "", undefined, reloj)).resolves.toBe("");
    });

    it("falla con un mensaje claro al agotar el plazo", async () => {
        const reloj = relojFalso();
        await expect(
            hastaQue(() => null, { timeoutMs: 40, intervaloMs: 10 }, reloj),
        ).rejects.toThrow(/no se cumplió en 40 ms/);
        expect(reloj.dormido).toBe(40);
    });
});

describe("hastaQueYaNo", () => {
    it("no espera si el elemento ya se retiró", async () => {
        const reloj = relojFalso();
        await expect(hastaQueYaNo(() => null, undefined, reloj)).resolves.toBeUndefined();
        expect(reloj.dormido).toBe(0);
    });

    it("espera hasta que el elemento desaparece", async () => {
        const reloj = relojFalso();
        let presente = true;
        const espera = hastaQueYaNo(
            () => (presente ? "ventana" : null),
            { timeoutMs: 500, intervaloMs: 10 },
            {
                ahora: reloj.ahora,
                dormir: async (ms) => {
                    await reloj.dormir(ms);
                    if (reloj.dormido >= 20) presente = false;
                },
            },
        );
        await expect(espera).resolves.toBeUndefined();
        expect(presente).toBe(false);
    });

    it("falla con un mensaje claro si sigue presente", async () => {
        const reloj = relojFalso();
        await expect(
            hastaQueYaNo(() => "sigo", { timeoutMs: 30, intervaloMs: 10 }, reloj),
        ).rejects.toThrow(/siguió presente tras 30 ms/);
    });
});
