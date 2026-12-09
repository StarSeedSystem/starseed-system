import { describe, it, expect } from "vitest";

import { construirResumenMedios, type MediosCredito, type FilaMedio, type DetalleCloudroom } from "@/lib/mando/medios-credito";

describe("construirResumenMedios", () => {
    const AHORA = Date.parse("2026-12-09T12:00:00Z");

    it("forma real: cloudroom 151/1000, reinicia 24-12, un hilo con tarea -> cifras y porTarea", () => {
        const medidores = {
            claude: {
                id: "claude",
                nombre: "Claude",
                plan: "pro",
                fuente: "medidor",
                ok: true,
                obsoleto: false,
                ventanas: [{ id: "tokens", etiqueta: "tokens", usado_pct: 45, reinicia: "2026-12-15T00:00:00Z" }],
            },
            codex: {
                id: "codex",
                nombre: "Codex",
                plan: "gratis",
                fuente: "medidor",
                ok: true,
                obsoleto: false,
                ventanas: [{ id: "requests", etiqueta: "requests", usado_pct: 12, reinicia: "2026-12-10T00:00:00Z" }],
            },
            oracle: {
                id: "oracle",
                nombre: "Oracle",
                plan: "free-tier",
                fuente: "medidor",
                ok: true,
                obsoleto: false,
                ventanas: [{ id: "compute", etiqueta: "compute", usado_pct: 30, reinicia: "2026-12-20T00:00:00Z" }],
            },
            cloudroom: {
                id: "cloudroom",
                nombre: "Cloudroom",
                plan: "gratis",
                fuente: "medidor",
                ok: true,
                obsoleto: false,
                ventanas: [{ id: "creditos_cloud", etiqueta: "créditos", usado_pct: 15, reinicia: "2026-12-24T00:00:00Z" }],
                extras: {
                    creditos: {
                        usado: 151,
                        limite: 1000,
                        restante: 849,
                        pct: 15,
                        reinicia: "2026-12-24T00:00:00Z",
                        extra: { hilos_reutilizables: 8 },
                        dias: 15,
                        por_hilo: [
                            { hilo: "thread-abc", tarea: "CLR1208C", creditos: 25, harness: "opencode", modelo: "nemotron-3-ultra" },
                        ],
                        ultimos7: 120,
                        antes7: 80,
                    },
                    agentes: [
                        { harness: "opencode", modelos: ["nemotron-3-ultra", "kimi-k3"] },
                        { harness: "ssh", modelos: ["deepseek-v4-flash"] },
                    ],
                },
            },
        };

        const registro = {
            "thread-abc": { hilo: "thread-abc", tarea: "CLR1208C", ola: "cloudroom-1208", harness: "opencode", modelo: "nemotron-3-ultra" },
        };

        const progreso = {
            CLR1208C: { estado: "hecho", intento: 1 },
        };

        const resumen = construirResumenMedios(medidores, registro, progreso, AHORA);

        // Medios básicos
        expect(resumen.medios.length).toBe(4);
        const ids = resumen.medios.map((m) => m.id).sort();
        expect(ids).toEqual(["claude", "cloudroom", "codex", "oracle"]);

        // Cloudroom detalle
        expect(resumen.cloudroom).not.toBeNull();
        const cr = resumen.cloudroom as DetalleCloudroom;
        expect(cr.ok).toBe(true);
        expect(cr.fuente).toBe("medidor python");
        expect(cr.creditos).not.toBeNull();
        expect(cr.creditos?.usado).toBe(151);
        expect(cr.creditos?.limite).toBe(1000);
        expect(cr.creditos?.restante).toBe(849);
        expect(cr.creditos?.pct).toBe(15);
        expect(cr.ritmoPorDia).toBeGreaterThan(0);
        expect(cr.diasRestantes).toBe(15);
        expect(cr.ultimos7).toBe(120);
        expect(cr.antes7).toBe(80);

        // porTarea
        expect(cr.porTarea.length).toBe(1);
        const pt = cr.porTarea[0];
        expect(pt.tarea).toBe("CLR1208C");
        expect(pt.ola).toBe("cloudroom-1208");
        expect(pt.harness).toBe("opencode");
        expect(pt.modelo).toBe("nemotron-3-ultra");
        expect(pt.creditos).toBe(25);
        expect(pt.resultado).toBe("integrada");

        // catalogo
        expect(cr.catalogo.length).toBe(2);
        expect(cr.catalogo.find((c) => c.harness === "opencode")?.modelos).toBe(2);
        expect(cr.catalogo.find((c) => c.harness === "ssh")?.modelos).toBe(1);
    });

    it("sin cloudroom -> cloudroom null y medios con claude/codex/oracle", () => {
        const medidores = {
            claude: {
                id: "claude",
                nombre: "Claude",
                plan: "pro",
                fuente: "medidor",
                ok: true,
                obsoleto: false,
                ventanas: [{ id: "tokens", etiqueta: "tokens", usado_pct: 45, reinicia: "2026-12-15T00:00:00Z" }],
            },
            codex: {
                id: "codex",
                nombre: "Codex",
                plan: "gratis",
                fuente: "medidor",
                ok: true,
                obsoleto: false,
                ventanas: [{ id: "requests", etiqueta: "requests", usado_pct: 12, reinicia: "2026-12-10T00:00:00Z" }],
            },
            oracle: {
                id: "oracle",
                nombre: "Oracle",
                plan: "free-tier",
                fuente: "medidor",
                ok: true,
                obsoleto: false,
                ventanas: [{ id: "compute", etiqueta: "compute", usado_pct: 30, reinicia: "2026-12-20T00:00:00Z" }],
            },
        };

        const registro = {};
        const progreso = {};

        const resumen = construirResumenMedios(medidores, registro, progreso, AHORA);

        expect(resumen.medios.length).toBe(3);
        const ids = resumen.medios.map((m) => m.id).sort();
        expect(ids).toEqual(["claude", "codex", "oracle"]);
        expect(resumen.cloudroom).toBeNull();
    });

    it("datos corruptos (strings, null, arrays) -> no lanza y ok=false", () => {
        const medidores = {
            claude: "no-es-objeto",
            codex: null,
            oracle: [],
            cloudroom: {
                id: "cloudroom",
                nombre: "Cloudroom",
                plan: "gratis",
                fuente: "medidor",
                ok: true,
                obsoleto: false,
                ventanas: "no-es-array",
                extras: {
                    creditos: "no-es-objeto",
                    por_hilo: "no-es-array",
                    agentes: "no-es-array",
                },
            },
        };

        const registro = "no-es-objeto";
        const progreso = null;

        // No debe lanzar
        expect(() => construirResumenMedios(medidores as unknown as Record<string, unknown>, registro as unknown as Record<string, unknown>, progreso as unknown as Record<string, unknown>, AHORA)).not.toThrow();

        const resumen = construirResumenMedios(medidores as unknown as Record<string, unknown>, registro as unknown as Record<string, unknown>, progreso as unknown as Record<string, unknown>, AHORA);

        // cloudroom debe existir pero con ok=false
        expect(resumen.cloudroom).not.toBeNull();
        expect(resumen.cloudroom?.ok).toBe(false);
        expect(resumen.cloudroom?.error).not.toBeNull();
        expect(resumen.cloudroom?.creditos).toBeNull();
        expect(resumen.cloudroom?.porTarea).toEqual([]);
        expect(resumen.cloudroom?.catalogo).toEqual([]);
    });

    it("por_hilo sin match en registro -> tarea con campos vacíos y resultado desconocido", () => {
        const medidores = {
            cloudroom: {
                id: "cloudroom",
                nombre: "Cloudroom",
                plan: "gratis",
                fuente: "medidor",
                ok: true,
                obsoleto: false,
                ventanas: [{ id: "creditos_cloud", etiqueta: "créditos", usado_pct: 10, reinicia: "2026-12-24T00:00:00Z" }],
                extras: {
                    creditos: {
                        usado: 100,
                        limite: 1000,
                        restante: 900,
                        pct: 10,
                        reinicia: "2026-12-24T00:00:00Z",
                        por_hilo: [{ hilo: "thread-xyz", tarea: "TAREA-SIN-REGISTRO", creditos: 10 }],
                    },
                    agentes: [],
                },
            },
        };

        const registro = {}; // sin match
        const progreso = {};

        const resumen = construirResumenMedios(medidores, registro, progreso, AHORA);

        expect(resumen.cloudroom).not.toBeNull();
        const cr = resumen.cloudroom!;
        expect(cr.porTarea.length).toBe(1);
        const pt = cr.porTarea[0];
        expect(pt.tarea).toBe("TAREA-SIN-REGISTRO");
        expect(pt.ola).toBeNull();
        expect(pt.harness).toBeNull();
        expect(pt.modelo).toBeNull();
        expect(pt.creditos).toBe(10);
        expect(pt.resultado).toBe("desconocido");
    });

    it("progreso con estados varios -> resultado mapeado correctamente", () => {
        const medidores = {
            cloudroom: {
                id: "cloudroom",
                nombre: "Cloudroom",
                plan: "gratis",
                fuente: "medidor",
                ok: true,
                obsoleto: false,
                ventanas: [{ id: "creditos_cloud", etiqueta: "créditos", usado_pct: 10, reinicia: "2026-12-24T00:00:00Z" }],
                extras: {
                    creditos: {
                        usado: 100,
                        limite: 1000,
                        restante: 900,
                        pct: 10,
                        reinicia: "2026-12-24T00:00:00Z",
                        por_hilo: [
                            { hilo: "t1", tarea: "T1", creditos: 10 },
                            { hilo: "t2", tarea: "T2", creditos: 20 },
                            { hilo: "t3", tarea: "T3", creditos: 30 },
                            { hilo: "t4", tarea: "T4", creditos: 40 },
                            { hilo: "t5", tarea: "T5", creditos: 50 },
                        ],
                    },
                    agentes: [],
                },
            },
        };

        const registro = {
            t1: { hilo: "t1", tarea: "T1" },
            t2: { hilo: "t2", tarea: "T2" },
            t3: { hilo: "t3", tarea: "T3" },
            t4: { hilo: "t4", tarea: "T4" },
            t5: { hilo: "t5", tarea: "T5" },
        };

        const progreso = {
            T1: { estado: "commit" },
            T2: { estado: "hecho" },
            T3: { estado: "bloqueada" },
            T4: { estado: "fallo_tsc" },
            T5: { estado: "pendiente" },
        };

        const resumen = construirResumenMedios(medidores, registro, progreso, AHORA);

        const cr = resumen.cloudroom!;
        const resultados = cr.porTarea.map((pt) => pt.resultado).sort();
        expect(resultados).toEqual(["bloqueada", "fallo", "integrada", "integrada", "pendiente"]);
        const porTarea = new Map(cr.porTarea.map((pt) => [pt.tarea, pt.resultado]));
        expect(porTarea.get("T1")).toBe("integrada");
        expect(porTarea.get("T2")).toBe("integrada");
        expect(porTarea.get("T3")).toBe("bloqueada");
        expect(porTarea.get("T4")).toBe("fallo");
        expect(porTarea.get("T5")).toBe("pendiente");
    });

    it("fallback a ventana creditos_cloud cuando no hay extras.creditos", () => {
        const medidores = {
            cloudroom: {
                id: "cloudroom",
                nombre: "Cloudroom",
                plan: "gratis",
                fuente: "medidor",
                ok: true,
                obsoleto: false,
                ventanas: [
                    { id: "creditos_cloud", etiqueta: "créditos", usado_pct: 25, reinicia: "2026-12-24T00:00:00Z" },
                ],
                // sin extras.creditos
            },
        };

        const registro = {};
        const progreso = {};

        const resumen = construirResumenMedios(medidores, registro, progreso, AHORA);

        expect(resumen.cloudroom).not.toBeNull();
        const cr = resumen.cloudroom!;
        expect(cr.fuente).toBe("estimado por hilos");
        expect(cr.ok).toBe(false);
        expect(cr.creditos).not.toBeNull();
        expect(cr.creditos?.usado).toBe(250); // 25% de 1000
        expect(cr.creditos?.limite).toBe(1000);
        expect(cr.creditos?.pct).toBe(25);
    });

    it("fallback a ventana cloudroom_30d cuando no hay creditos_cloud ni extras", () => {
        const medidores = {
            cloudroom: {
                id: "cloudroom",
                nombre: "Cloudroom",
                plan: "gratis",
                fuente: "medidor",
                ok: true,
                obsoleto: false,
                ventanas: [
                    { id: "cloudroom_30d", etiqueta: "30 días", usado_pct: 40, reinicia: "2026-12-24T00:00:00Z" },
                ],
            },
        };

        const registro = {};
        const progreso = {};

        const resumen = construirResumenMedios(medidores, registro, progreso, AHORA);

        expect(resumen.cloudroom).not.toBeNull();
        const cr = resumen.cloudroom!;
        expect(cr.fuente).toBe("estimado por hilos");
        expect(cr.creditos?.pct).toBe(40);
        expect(cr.creditos?.usado).toBe(400);
    });
});
