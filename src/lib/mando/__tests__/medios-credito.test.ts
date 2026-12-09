import { describe, expect, it } from "vitest";
import { construirMediosCredito, type FilaMedio, type DetalleCloudroom, type MediosCredito } from "@/lib/mando/medios-credito";

describe("construirMediosCredito", () => {
    const ahora = Date.parse("2026-12-09T12:00:00.000Z");

    it("forma real: cloudroom 151/1000, reinicia 24-12, un hilo con tarea -> cifras y porTarea", () => {
        const medidores = {
            claude: {
                nombre: "Claude",
                plan: "Pro",
                ventanas: [{ id: "claude_semanal", etiqueta: "semanal", usado_pct: 45, reinicia: "2026-12-14T00:00:00.000Z" }],
                fuente: "medidor",
                ok: true,
                obsoleto: false,
            },
            codex: {
                nombre: "Codex",
                plan: "Free",
                ventanas: [{ id: "codex_diario", etiqueta: "diario", usado_pct: 12, reinicia: "2026-12-10T00:00:00.000Z" }],
                fuente: "medidor",
                ok: true,
                obsoleto: false,
            },
            oracle: {
                nombre: "Oracle",
                plan: "Free Tier",
                ventanas: [{ id: "oracle_mensual", etiqueta: "mensual", usado_pct: 0, reinicia: "2027-01-01T00:00:00.000Z" }],
                fuente: "medidor",
                ok: true,
                obsoleto: false,
            },
            cloudroom: {
                nombre: "Cloudroom",
                plan: "Gratis",
                ventanas: [{ id: "cloudroom_30d", etiqueta: "30 días", usado_pct: 15, reinicia: "2026-12-24T00:00:00.000Z" }],
                extras: {
                    creditos: { usado: 151, limite: 1000, restante: 849, pct: 15, reinicia: "2026-12-24T00:00:00.000Z", extra: 50, dias: 15, por_hilo: 3.2, ultimos7: 42, antes7: 38 },
                    por_hilo: [{ hilo: "thread-abc", creditos: 12 }],
                    agentes: [{ harness: "opencode", modelos: ["nim/kimi-k3", "nim/deepseek-v4-flash"] }],
                    ultimos7: 42,
                    antes7: 38,
                },
                fuente: "medidor",
                ok: true,
                obsoleto: false,
            },
        };
        const registro = [{ hilo: "thread-abc", tarea: "CLR1208C", ola: "cloudroom-1208", harness: "opencode", modelo: "nim/kimi-k3" }];
        const progreso = { CLR1208C: { estado: "en_curso" } };

        const resultado = construirMediosCredito(medidores, registro, progreso, ahora);

        expect(resultado.medios).toHaveLength(4);
        const cloudroom = resultado.cloudroom;
        expect(cloudroom).not.toBeNull();
        expect(cloudroom?.creditos).toEqual({
            usado: 151,
            limite: 1000,
            restante: 849,
            pct: 15,
            reinicia: "2026-12-24T00:00:00.000Z",
            extra: 50,
        });
        expect(cloudroom?.ritmoPorDia).toBeGreaterThan(0);
        expect(cloudroom?.diasRestantes).toBe(15);
        expect(cloudroom?.porTarea).toHaveLength(1);
        expect(cloudroom?.porTarea[0]).toEqual({
            tarea: "CLR1208C",
            ola: "cloudroom-1208",
            harness: "opencode",
            modelo: "nim/kimi-k3",
            creditos: 12,
            resultado: "pendiente",
        });
        expect(cloudroom?.catalogo).toEqual([{ harness: "opencode", modelos: 2 }]);
        expect(cloudroom?.ultimos7).toBe(42);
        expect(cloudroom?.antes7).toBe(38);
        expect(cloudroom?.fuente).toBe("extras.creditos");
        expect(cloudroom?.ok).toBe(true);
        expect(cloudroom?.error).toBeNull();
    });

    it("sin cloudroom -> cloudroom null y medios con claude/codex/oracle", () => {
        const medidores = {
            claude: {
                nombre: "Claude",
                plan: "Pro",
                ventanas: [{ id: "claude_semanal", etiqueta: "semanal", usado_pct: 45, reinicia: "2026-12-14T00:00:00.000Z" }],
                fuente: "medidor",
                ok: true,
                obsoleto: false,
            },
            codex: {
                nombre: "Codex",
                plan: "Free",
                ventanas: [{ id: "codex_diario", etiqueta: "diario", usado_pct: 12, reinicia: "2026-12-10T00:00:00.000Z" }],
                fuente: "medidor",
                ok: true,
                obsoleto: false,
            },
            oracle: {
                nombre: "Oracle",
                plan: "Free Tier",
                ventanas: [{ id: "oracle_mensual", etiqueta: "mensual", usado_pct: 0, reinicia: "2027-01-01T00:00:00.000Z" }],
                fuente: "medidor",
                ok: true,
                obsoleto: false,
            },
        };
        const registro: unknown[] = [];
        const progreso: Record<string, { estado?: unknown } | undefined> = {};

        const resultado = construirMediosCredito(medidores, registro, progreso, ahora);

        expect(resultado.medios).toHaveLength(3);
        expect(resultado.medios.map((m) => m.id)).toEqual(["claude", "codex", "oracle"]);
        expect(resultado.cloudroom).toBeNull();
    });

    it("datos corruptos (strings, null, arrays) -> no lanza y ok=false", () => {
        const medidores = {
            claude: "no es un objeto",
            codex: null,
            oracle: [],
            cloudroom: {
                nombre: "Cloudroom",
                plan: "Gratis",
                ventanas: "no es array",
                extras: "tampoco es objeto",
                fuente: "medidor",
                ok: true,
                obsoleto: false,
            },
        };
        const registro = "no es array";
        const progreso: Record<string, { estado?: unknown } | undefined> = {};

        const resultado = construirMediosCredito(medidores, registro, progreso, ahora);

        expect(resultado.medios).toHaveLength(1);
        expect(resultado.medios[0].id).toBe("cloudroom");
        expect(resultado.cloudroom).not.toBeNull();
        expect(resultado.cloudroom?.ok).toBe(false);
        expect(resultado.cloudroom?.error).toBe("sin datos de créditos de Cloudroom");
    });

    it("por_hilo sin match -> tarea vacía", () => {
        const medidores = {
            cloudroom: {
                nombre: "Cloudroom",
                plan: "Gratis",
                ventanas: [{ id: "cloudroom_30d", etiqueta: "30 días", usado_pct: 15, reinicia: "2026-12-24T00:00:00.000Z" }],
                extras: {
                    creditos: { usado: 151, limite: 1000, restante: 849, pct: 15, reinicia: "2026-12-24T00:00:00.000Z", extra: null, dias: 15, por_hilo: 3.2, ultimos7: 42, antes7: 38 },
                    por_hilo: [{ hilo: "thread-xyz", creditos: 8 }],
                    agentes: [{ harness: "codex", modelos: ["qwen3-coder-plus"] }],
                },
                fuente: "medidor",
                ok: true,
                obsoleto: false,
            },
        };
        const registro = [{ hilo: "thread-abc", tarea: "CLR1208C", ola: "cloudroom-1208", harness: "opencode", modelo: "nim/kimi-k3" }];
        const progreso = { CLR1208C: { estado: "en_curso" } };

        const resultado = construirMediosCredito(medidores, registro, progreso, ahora);

        expect(resultado.cloudroom).not.toBeNull();
        expect(resultado.cloudroom?.porTarea).toHaveLength(1);
        expect(resultado.cloudroom?.porTarea[0]).toEqual({
            tarea: "",
            ola: null,
            harness: null,
            modelo: null,
            creditos: 8,
            resultado: "desconocido",
        });
    });

    it("usa ventana creditos_cloud como fallback cuando no hay extras.creditos", () => {
        const medidores = {
            cloudroom: {
                nombre: "Cloudroom",
                plan: "Gratis",
                ventanas: [{ id: "creditos_cloud", etiqueta: "créditos", usado_pct: 25, reinicia: "2026-12-24T00:00:00.000Z" }],
                extras: { por_hilo: [], agentes: [] },
                fuente: "medidor",
                ok: true,
                obsoleto: false,
            },
        };
        const registro: unknown[] = [];
        const progreso: Record<string, { estado?: unknown } | undefined> = {};

        const resultado = construirMediosCredito(medidores, registro, progreso, ahora);

        expect(resultado.cloudroom).not.toBeNull();
        expect(resultado.cloudroom?.creditos).not.toBeNull();
        expect(resultado.cloudroom?.creditos?.usado).toBe(250);
        expect(resultado.cloudroom?.creditos?.limite).toBe(1000);
        expect(resultado.cloudroom?.creditos?.pct).toBe(25);
        expect(resultado.cloudroom?.fuente).toBe("ventana estimada");
    });

    it("calcula ritmoPorDia y diasRestantes correctamente", () => {
        const medidores = {
            cloudroom: {
                nombre: "Cloudroom",
                plan: "Gratis",
                ventanas: [{ id: "cloudroom_30d", etiqueta: "30 días", usado_pct: 50, reinicia: "2026-12-14T00:00:00.000Z" }],
                extras: {
                    creditos: { usado: 500, limite: 1000, restante: 500, pct: 50, reinicia: "2026-12-14T00:00:00.000Z", extra: null, dias: 5, por_hilo: 0, ultimos7: 0, antes7: 0 },
                    por_hilo: [],
                    agentes: [],
                },
                fuente: "medidor",
                ok: true,
                obsoleto: false,
            },
        };
        const registro: unknown[] = [];
        const progreso: Record<string, { estado?: unknown } | undefined> = {};

        const resultado = construirMediosCredito(medidores, registro, progreso, ahora);

        expect(resultado.cloudroom).not.toBeNull();
        expect(resultado.cloudroom?.diasRestantes).toBe(5);
        expect(resultado.cloudroom?.ritmoPorDia).toBe(100);
    });

    it("resultado de tarea: commit/hecho=integrada, bloqueada=bloqueada, fallo*=fallo, pendiente/reasignada=pendiente", () => {
        const medidores = {
            cloudroom: {
                nombre: "Cloudroom",
                plan: "Gratis",
                ventanas: [{ id: "cloudroom_30d", etiqueta: "30 días", usado_pct: 10, reinicia: "2026-12-24T00:00:00.000Z" }],
                extras: {
                    creditos: { usado: 100, limite: 1000, restante: 900, pct: 10, reinicia: "2026-12-24T00:00:00.000Z", extra: null, dias: 15, por_hilo: 0, ultimos7: 0, antes7: 0 },
                    por_hilo: [
                        { hilo: "h1", creditos: 10 },
                        { hilo: "h2", creditos: 20 },
                        { hilo: "h3", creditos: 30 },
                        { hilo: "h4", creditos: 40 },
                        { hilo: "h5", creditos: 50 },
                    ],
                    agentes: [],
                },
                fuente: "medidor",
                ok: true,
                obsoleto: false,
            },
        };
        const registro = [
            { hilo: "h1", tarea: "T1", ola: "O1", harness: "h1", modelo: "m1" },
            { hilo: "h2", tarea: "T2", ola: "O2", harness: "h2", modelo: "m2" },
            { hilo: "h3", tarea: "T3", ola: "O3", harness: "h3", modelo: "m3" },
            { hilo: "h4", tarea: "T4", ola: "O4", harness: "h4", modelo: "m4" },
            { hilo: "h5", tarea: "T5", ola: "O5", harness: "h5", modelo: "m5" },
        ];
        const progreso = {
            T1: { estado: "commit" },
            T2: { estado: "hecho" },
            T3: { estado: "bloqueada" },
            T4: { estado: "fallo_tsc" },
            T5: { estado: "pendiente" },
        };

        const resultado = construirMediosCredito(medidores, registro, progreso, ahora);

        expect(resultado.cloudroom?.porTarea).toHaveLength(5);
        expect(resultado.cloudroom?.porTarea[0].resultado).toBe("integrada");
        expect(resultado.cloudroom?.porTarea[1].resultado).toBe("integrada");
        expect(resultado.cloudroom?.porTarea[2].resultado).toBe("bloqueada");
        expect(resultado.cloudroom?.porTarea[3].resultado).toBe("fallo");
        expect(resultado.cloudroom?.porTarea[4].resultado).toBe("pendiente");
    });

    it("incluye medidores adicionales más allá de los preferidos", () => {
        const medidores = {
            claude: { nombre: "Claude", plan: "Pro", ventanas: [{ id: "c", etiqueta: "c", usado_pct: 10, reinicia: "2026-12-14T00:00:00.000Z" }], fuente: "m", ok: true, obsoleto: false },
            antigravity: { nombre: "Antigravity", plan: "Free", ventanas: [{ id: "a", etiqueta: "a", usado_pct: 5, reinicia: "2026-12-14T00:00:00.000Z" }], fuente: "m", ok: true, obsoleto: false },
        };
        const registro: unknown[] = [];
        const progreso: Record<string, { estado?: unknown } | undefined> = {};

        const resultado = construirMediosCredito(medidores, registro, progreso, ahora);

        expect(resultado.medios).toHaveLength(2);
        expect(resultado.medios.map((m) => m.id)).toEqual(["claude", "antigravity"]);
    });
});