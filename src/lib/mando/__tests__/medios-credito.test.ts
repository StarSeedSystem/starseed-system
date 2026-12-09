import { describe, expect, it } from "vitest";
import { resumirMediosCredito } from "@/lib/mando/medios-credito";
import type { MediosCredito, FilaMedio, DetalleCloudroom } from "@/lib/mando/medios-credito";

describe("medios-credito - resumirMediosCredito", () => {
    const ahora = Date.now();
    const reiniciaFutura = new Date(ahora + 30 * 86_400_000).toISOString(); // ~30 días en el futuro

    it("forma real: cloudroom 151/1000, reinicia 24-12, un hilo con tarea -> cifras y porTarea", () => {
        const entrada = {
            medidores: {
                claude: {
                    id: "claude",
                    nombre: "Claude",
                    plan: "Pro",
                    ventanas: [{ id: "ventana1", etiqueta: "mensual", usado_pct: 45, reinicia: reiniciaFutura }],
                    ok: true,
                    obsoleto: false,
                    fuente: "medidor",
                },
                codex: {
                    id: "codex",
                    nombre: "Codex",
                    plan: "Free",
                    ventanas: [{ id: "ventana1", etiqueta: "diario", usado_pct: 10, reinicia: reiniciaFutura }],
                    ok: true,
                    obsoleto: false,
                    fuente: "medidor",
                },
                oracle: {
                    id: "oracle",
                    nombre: "Oracle",
                    plan: "Free Tier",
                    ventanas: [{ id: "ventana1", etiqueta: "mensual", usado_pct: 5, reinicia: reiniciaFutura }],
                    ok: true,
                    obsoleto: false,
                    fuente: "medidor",
                },
                cloudroom: {
                    id: "cloudroom",
                    nombre: "Cloudroom",
                    plan: "Gratis",
                    ventanas: [{ id: "creditos_cloud", etiqueta: "créditos", usado_pct: 15, reinicia: reiniciaFutura }],
                    ok: true,
                    obsoleto: false,
                    fuente: "medidor",
                    extras: {
                        creditos: {
                            usado: 151,
                            limite: 1000,
                            restante: 849,
                            pct: 15,
                            reinicia: reiniciaFutura,
                            extra: { por_hilo: 8 },
                            ultimos7: 42,
                            antes7: 38,
                        },
                        por_hilo: {
                            "hilo-123": {
                                tarea: "TG1",
                                ola: "ola-1",
                                harness: "opencode",
                                modelo: "kimi-k3",
                                creditos: 12,
                            },
                        },
                        agentes: [
                            { harness: "opencode", modelos: ["kimi-k3", "deepseek-v4-flash"] },
                            { harness: "acp-opencode", modelos: ["glm-5.3-flash"] },
                        ],
                    },
                },
            },
            registro: {
                "hilo-123": { tarea: "TG1", ola: "ola-1", harness: "opencode", modelo: "kimi-k3" },
            },
            progreso: {
                "hilo-123": { estado: "hecho", intento: 1 },
            },
        };

        const resultado = resumirMediosCredito(entrada);

        // Verificar medios
        expect(resultado.medios).toHaveLength(4);
        const cloudroomMedio = resultado.medios.find((m: FilaMedio) => m.id === "cloudroom");
        expect(cloudroomMedio).toBeDefined();
        expect(cloudroomMedio?.usadoPct).toBe(15);
        expect(cloudroomMedio?.ok).toBe(true);

        // Verificar cloudroom detalle
        expect(resultado.cloudroom).not.toBeNull();
        const cr = resultado.cloudroom as DetalleCloudroom;
        expect(cr.ok).toBe(true);
        expect(cr.fuente).toBe("extras.creditos");
        expect(cr.creditos).not.toBeNull();
        expect(cr.creditos?.usado).toBe(151);
        expect(cr.creditos?.limite).toBe(1000);
        expect(cr.creditos?.restante).toBe(849);
        expect(cr.creditos?.pct).toBe(15);
        expect(cr.ritmoPorDia).toBeGreaterThan(0);
        expect(cr.diasRestantes).toBeGreaterThan(0);
        expect(cr.porTarea).toHaveLength(1);
        expect(cr.porTarea[0]).toEqual({
            tarea: "TG1",
            ola: "ola-1",
            harness: "opencode",
            modelo: "kimi-k3",
            creditos: 12,
            resultado: "integrada",
        });
        expect(cr.catalogo).toHaveLength(2);
        expect(cr.catalogo[0]).toEqual({ harness: "opencode", modelos: 2 });
        expect(cr.catalogo[1]).toEqual({ harness: "acp-opencode", modelos: 1 });
        expect(cr.ultimos7).toBe(42);
        expect(cr.antes7).toBe(38);
        expect(cr.error).toBeNull();
    });

    it("sin cloudroom -> cloudroom null y medios con claude/codex/oracle", () => {
        const entrada = {
            medidores: {
                claude: {
                    id: "claude",
                    nombre: "Claude",
                    plan: "Pro",
                    ventanas: [{ id: "ventana1", etiqueta: "mensual", usado_pct: 45, reinicia: reiniciaFutura }],
                    ok: true,
                    obsoleto: false,
                    fuente: "medidor",
                },
                codex: {
                    id: "codex",
                    nombre: "Codex",
                    plan: "Free",
                    ventanas: [{ id: "ventana1", etiqueta: "diario", usado_pct: 10, reinicia: reiniciaFutura }],
                    ok: true,
                    obsoleto: false,
                    fuente: "medidor",
                },
                oracle: {
                    id: "oracle",
                    nombre: "Oracle",
                    plan: "Free Tier",
                    ventanas: [{ id: "ventana1", etiqueta: "mensual", usado_pct: 5, reinicia: reiniciaFutura }],
                    ok: true,
                    obsoleto: false,
                    fuente: "medidor",
                },
            },
            registro: {},
            progreso: {},
        };

        const resultado = resumirMediosCredito(entrada);

        expect(resultado.medios).toHaveLength(3);
        const ids = resultado.medios.map((m: FilaMedio) => m.id).sort();
        expect(ids).toEqual(["claude", "codex", "oracle"]);
        expect(resultado.cloudroom).toBeNull();
    });

    it("datos corruptos (strings, null, arrays) -> no lanza y ok=false", () => {
        const entrada = {
            medidores: {
                claude: "no-es-objeto",
                codex: null,
                oracle: [],
                cloudroom: {
                    id: "cloudroom",
                    nombre: "Cloudroom",
                    plan: "Gratis",
                    ventanas: "no-es-array",
                    ok: true,
                    obsoleto: false,
                    fuente: "medidor",
                    extras: "no-es-objeto",
                },
            },
            registro: "no-es-objeto",
            progreso: null,
        };

        // No debe lanzar
        expect(() => resumirMediosCredito(entrada)).not.toThrow();

        const resultado = resumirMediosCredito(entrada);

        // Debe devolver estructura válida aunque vacía
        expect(resultado.medios).toEqual([]);
        expect(resultado.cloudroom).not.toBeNull();
        expect(resultado.cloudroom?.ok).toBe(false);
        expect(resultado.cloudroom?.error).toBeDefined();
    });

    it("por_hilo sin match -> tarea vacía en porTarea", () => {
        const entrada = {
            medidores: {
                cloudroom: {
                    id: "cloudroom",
                    nombre: "Cloudroom",
                    plan: "Gratis",
                    ventanas: [{ id: "creditos_cloud", etiqueta: "créditos", usado_pct: 15, reinicia: reiniciaFutura }],
                    ok: true,
                    obsoleto: false,
                    fuente: "medidor",
                    extras: {
                        creditos: {
                            usado: 151,
                            limite: 1000,
                            restante: 849,
                            pct: 15,
                            reinicia: reiniciaFutura,
                            extra: null,
                            ultimos7: 0,
                            antes7: 0,
                        },
                        por_hilo: {
                            "hilo-999": {
                                tarea: "TG999",
                                ola: "ola-99",
                                harness: "opencode",
                                modelo: "kimi-k3",
                                creditos: 5,
                            },
                        },
                        agentes: [{ harness: "opencode", modelos: ["kimi-k3"] }],
                    },
                },
            },
            registro: {}, // Sin registro para hilo-999
            progreso: {}, // Sin progreso para hilo-999
        };

        const resultado = resumirMediosCredito(entrada);

        expect(resultado.cloudroom).not.toBeNull();
        const cr = resultado.cloudroom as DetalleCloudroom;
        expect(cr.porTarea).toHaveLength(1);
        expect(cr.porTarea[0]).toEqual({
            tarea: "TG999",
            ola: "ola-99",
            harness: "opencode",
            modelo: "kimi-k3",
            creditos: 5,
            resultado: "desconocido", // Sin progreso -> desconocido
        });
    });
});