import { describe, it, expect } from "vitest";

import {
    resumirMediosCredito,
    type FilaMedio,
    type MediosCredito,
    type DetalleCloudroom,
} from "@/lib/mando/medios-credito";

const AHORA = Date.UTC(2026, 11, 9, 12, 0, 0); // 2026-12-09 12:00:00 UTC
const REINICIA_CLOUDROOM = Date.UTC(2026, 11, 24, 12, 0, 0); // 2026-12-24 12:00:00 UTC

describe("medios-credito", () => {
    describe("forma real (cloudroom 151/1000, reinicia 24-12, un hilo con tarea)", () => {
        it("devuelve cifras correctas y porTarea poblado", () => {
            const medidores: Record<string, unknown> = {
                claude: {
                    id: "claude",
                    nombre: "Claude",
                    plan: "pro",
                    ventanas: [{ id: "semana", etiqueta: "Semana", usado_pct: 45, reinicia: "2026-12-15T00:00:00Z" }],
                    fuente: "terminal",
                    ok: true,
                    obsoleto: false,
                },
                codex: {
                    id: "codex",
                    nombre: "Codex",
                    plan: "plus",
                    ventanas: [{ id: "mes", etiqueta: "Mes", usado_pct: 30, reinicia: "2026-12-20T00:00:00Z" }],
                    fuente: "terminal",
                    ok: true,
                    obsoleto: false,
                },
                oracle: {
                    id: "oracle",
                    nombre: "Oracle",
                    plan: "free",
                    ventanas: [{ id: "dia", etiqueta: "Día", usado_pct: 10, reinicia: "2026-12-10T00:00:00Z" }],
                    fuente: "api",
                    ok: true,
                    obsoleto: false,
                },
                cloudroom: {
                    id: "cloudroom",
                    nombre: "Cloudroom",
                    plan: "gratis",
                    ventanas: [{ id: "mes", etiqueta: "Mes (30 días)", usado_pct: 15, reinicia: new Date(REINICIA_CLOUDROOM).toISOString() }],
                    extras: {
                        creditos: {
                            usado: 151,
                            limite: 1000,
                            restante: 849,
                            pct: 15.1,
                            reinicia: new Date(REINICIA_CLOUDROOM).toISOString(),
                            extra: 50,
                            dias: 15,
                            por_hilo: {
                                "hilo-1": { creditos: 25, tarea: "TG1", modelo: "minimax-m3.1-flash", harness: "pi" },
                            },
                            ultimos7: 120,
                            antes7: 80,
                        },
                        agentes: [
                            { harness: "pi", modelos: ["minimax-m3.1-flash", "nemotron-3-ultra"] },
                            { harness: "ssh", modelos: ["gpt-oss-120b"] },
                        ],
                    },
                    fuente: "medidor_cloudroom.py",
                    ok: true,
                    obsoleto: false,
                },
            };

            const registro: Record<string, unknown> = {
                "hilo-1": { tarea: "TG1", ola: "1208", harness: "pi", modelo: "minimax-m3.1-flash" },
            };

            const progreso: Record<string, unknown> = {
                TG1: { estado: "commit" },
            };

            const resultado = resumirMediosCredito({ medidores, registro, progreso, ahora: AHORA });

            expect(resultado.medios).toHaveLength(4);
            const cloudroomFila = resultado.medios.find((m) => m.id === "cloudroom");
            expect(cloudroomFila).toBeDefined();
            expect(cloudroomFila?.usadoPct).toBeCloseTo(15.1, 1);
            expect(cloudroomFila?.reinicia).toBe(new Date(REINICIA_CLOUDROOM).toISOString());

            expect(resultado.cloudroom).not.toBeNull();
            const cr = resultado.cloudroom as DetalleCloudroom;
            expect(cr.ok).toBe(true);
            expect(cr.fuente).toBe("medidor_cloudroom.py");
            expect(cr.creditos).not.toBeNull();
            expect(cr.creditos?.usado).toBe(151);
            expect(cr.creditos?.limite).toBe(1000);
            expect(cr.creditos?.restante).toBe(849);
            expect(cr.creditos?.pct).toBeCloseTo(15.1, 1);
            expect(cr.creditos?.reinicia).toBe(new Date(REINICIA_CLOUDROOM).toISOString());
            expect(cr.creditos?.extra).toBe(50);

            expect(cr.ritmoPorDia).not.toBeNull();
            expect(cr.diasRestantes).not.toBeNull();

            expect(cr.porTarea).toHaveLength(1);
            expect(cr.porTarea[0]).toMatchObject({
                tarea: "TG1",
                ola: "1208",
                harness: "pi",
                modelo: "minimax-m3.1-flash",
                creditos: 25,
                resultado: "integrada",
            });

            expect(cr.catalogo).toHaveLength(2);
            expect(cr.catalogo).toEqual(
                expect.arrayContaining([
                    { harness: "pi", modelos: 2 },
                    { harness: "ssh", modelos: 1 },
                ])
            );

            expect(cr.ultimos7).toBe(120);
            expect(cr.antes7).toBe(80);
        });
    });

    describe("sin cloudroom", () => {
        it("devuelve cloudroom null y medios con claude/codex/oracle", () => {
            const medidores: Record<string, unknown> = {
                claude: {
                    id: "claude",
                    nombre: "Claude",
                    plan: "pro",
                    ventanas: [{ id: "semana", etiqueta: "Semana", usado_pct: 45, reinicia: "2026-12-15T00:00:00Z" }],
                    fuente: "terminal",
                    ok: true,
                    obsoleto: false,
                },
                codex: {
                    id: "codex",
                    nombre: "Codex",
                    plan: "plus",
                    ventanas: [{ id: "mes", etiqueta: "Mes", usado_pct: 30, reinicia: "2026-12-20T00:00:00Z" }],
                    fuente: "terminal",
                    ok: true,
                    obsoleto: false,
                },
                oracle: {
                    id: "oracle",
                    nombre: "Oracle",
                    plan: "free",
                    ventanas: [{ id: "dia", etiqueta: "Día", usado_pct: 10, reinicia: "2026-12-10T00:00:00Z" }],
                    fuente: "api",
                    ok: true,
                    obsoleto: false,
                },
            };

            const resultado = resumirMediosCredito({ medidores, registro: {}, progreso: {}, ahora: AHORA });

            expect(resultado.medios).toHaveLength(3);
            expect(resultado.medios.map((m) => m.id).sort()).toEqual(["claude", "codex", "oracle"]);
            expect(resultado.cloudroom).toBeNull();
        });
    });

    describe("datos corruptos (strings, null, arrays)", () => {
        it("no lanza y devuelve ok=false", () => {
            const medidores: Record<string, unknown> = {
                claude: "no es un objeto",
                codex: null,
                oracle: [],
                cloudroom: {
                    id: "cloudroom",
                    nombre: "Cloudroom",
                    plan: "gratis",
                    ventanas: "no es array",
                    extras: "no es objeto",
                    fuente: "medidor_cloudroom.py",
                    ok: true,
                    obsoleto: false,
                },
            };

            const registro: Record<string, unknown> = {
                "hilo-1": "no es objeto",
            };

            const progreso: Record<string, unknown> = {
                TG1: "no es objeto",
            };

            const resultado = resumirMediosCredito({ medidores, registro, progreso, ahora: AHORA });

            expect(resultado.medios).toHaveLength(0);
            expect(resultado.cloudroom).not.toBeNull();
            expect(resultado.cloudroom?.ok).toBe(false);
            expect(resultado.cloudroom?.error).toBeDefined();
        });
    });

    describe("por_hilo sin match en registro/progreso", () => {
        it("devuelve tarea con campos vacíos y resultado desconocido", () => {
            const medidores: Record<string, unknown> = {
                cloudroom: {
                    id: "cloudroom",
                    nombre: "Cloudroom",
                    plan: "gratis",
                    ventanas: [{ id: "mes", etiqueta: "Mes", usado_pct: 15, reinicia: new Date(REINICIA_CLOUDROOM).toISOString() }],
                    extras: {
                        creditos: {
                            usado: 151,
                            limite: 1000,
                            restante: 849,
                            pct: 15.1,
                            reinicia: new Date(REINICIA_CLOUDROOM).toISOString(),
                            por_hilo: {
                                "hilo-desconocido": { creditos: 10, tarea: "TG99", modelo: "desconocido", harness: "pi" },
                            },
                        },
                    },
                    fuente: "medidor_cloudroom.py",
                    ok: true,
                    obsoleto: false,
                },
            };

            const registro: Record<string, unknown> = {};
            const progreso: Record<string, unknown> = {};

            const resultado = resumirMediosCredito({ medidores, registro, progreso, ahora: AHORA });

            expect(resultado.cloudroom).not.toBeNull();
            expect(resultado.cloudroom?.porTarea).toHaveLength(1);
            const pt = resultado.cloudroom!.porTarea[0];
            expect(pt.tarea).toBe("TG99");
            expect(pt.ola).toBe("");
            expect(pt.harness).toBe("pi");
            expect(pt.modelo).toBe("desconocido");
            expect(pt.creditos).toBe(10);
            expect(pt.resultado).toBe("desconocido");
        });
    });
});