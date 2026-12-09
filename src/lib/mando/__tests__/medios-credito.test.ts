import { describe, it, expect } from "vitest";
import { resumirMediosCredito } from "@/lib/mando/medios-credito";

const now = Date.parse("2026-12-09T12:00:00.000Z");
const baseMedidores = {
  claude: { id: "claude", nombre: "Claude", plan: "suscripción", etiqueta: "Claude", ventanas: [{ id: "semana", etiqueta: "Semana", usado_pct: 40, reinicia: "2026-12-15T00:00:00.000Z" }], extras: {}, fuente: "terminal: claude -p /usage", ok: true, obsoleto: false },
  codex: { id: "codex", nombre: "Codex", plan: "plus", etiqueta: "Codex", ventanas: [{ id: "semana", etiqueta: "Semana", usado_pct: 60, reinicia: "2026-12-15T00:00:00.000Z" }], extras: {}, fuente: "terminal: codex app-server", ok: true, obsoleto: false },
  oracle: { id: "oracle", nombre: "Oracle", plan: "gratis", etiqueta: "Oracle", ventanas: [{ id: "mes", etiqueta: "Mes", usado_pct: 10, reinicia: "2027-01-01T00:00:00.000Z" }], extras: {}, fuente: "python: medio_oracle.py", ok: true, obsoleto: false },
};
const cloudroom = {
  id: "cloudroom", nombre: "Cloudroom", plan: "gratis", etiqueta: "Cloudroom",
  ventanas: [{ id: "creditos", etiqueta: "Créditos", usado_pct: 15, reinicia: "2026-12-24T00:00:00.000Z" }],
  extras: { creditos: { usado: 151, limite: 1000, restante: 849, pct: 15, reinicia: "2026-12-24T00:00:00.000Z", extra: 0, dias: 15, por_hilo: { "hilo-1": { harness: "opencode", modelo: "nemotron-3-ultra", creditos: 12 } }, ultimos7: 45, antes7: 30 }, agentes: [{ harness: "opencode", modelos: ["nemotron-3-ultra", "kimi-k3"] }] },
  fuente: "python: medio_cloudroom.py", ok: true, obsoleto: false,
};
const reg = { "hilo-1": { tarea: "TG1", ola: "cloudroom-1208", harness: "opencode", modelo: "nemotron-3-ultra" } };
const prog = { TG1: { estado: "commit", progreso: 100 } };

describe("medios-credito", () => {
  it("forma real: cloudroom 151/1000, reinicia 24-12, un hilo con tarea -> cifras y porTarea", () => {
    const r = resumirMediosCredito({ medidores: { ...baseMedidores, cloudroom }, registro: reg, progreso: prog }, now);
    expect(r.ok).toBe(true); expect(r.medios).toHaveLength(4); expect(r.cloudroom).not.toBeNull();
    const c = r.cloudroom!; expect(c.creditos).toEqual({ usado: 151, limite: 1000, restante: 849, pct: 15, reinicia: "2026-12-24T00:00:00.000Z", extra: 0 });
    expect(c.ritmoPorDia).toBe(56); expect(c.diasRestantes).toBe(15); expect(c.porTarea).toHaveLength(1);
    expect(c.porTarea[0]).toEqual({ tarea: "TG1", ola: "cloudroom-1208", harness: "opencode", modelo: "nemotron-3-ultra", creditos: 12, resultado: "integrada" });
    expect(c.catalogo).toEqual([{ harness: "opencode", modelos: 2 }]); expect(c.ultimos7).toBe(45); expect(c.antes7).toBe(30);
    expect(c.fuente).toBe("extras.creditos"); expect(c.ok).toBe(true); expect(c.error).toBeNull();
  });

  it("sin cloudroom -> cloudroom null y medios con claude/codex/oracle", () => {
    const r = resumirMediosCredito({ medidores: baseMedidores, registro: {}, progreso: {} }, now);
    expect(r.ok).toBe(true); expect(r.medios).toHaveLength(3); expect(r.cloudroom).toBeNull();
    expect(r.medios.map(x => x.id).sort()).toEqual(["claude", "codex", "oracle"]);
  });

  it("datos corruptos (strings, null, arrays) -> no lanza y ok=false", () => {
    const med = { cloudroom: "x", claude: null, codex: [], oracle: baseMedidores.oracle };
    const r = resumirMediosCredito({ medidores: med, registro: "x", progreso: null }, now);
    expect(r.ok).toBe(false); expect(r.medios).toHaveLength(1); expect(r.medios[0].id).toBe("oracle"); expect(r.cloudroom).toBeNull();
  });

  it("por_hilo sin match -> tarea vacía (desconocido)", () => {
    const cr = { ...cloudroom, extras: { ...cloudroom.extras, creditos: { ...cloudroom.extras.creditos, por_hilo: { "hilo-999": { harness: "opencode", modelo: "nemotron-3-ultra", creditos: 12 } } } } };
    const r = resumirMediosCredito({ medidores: { cloudroom: cr }, registro: reg, progreso: prog }, now);
    expect(r.ok).toBe(true); expect(r.cloudroom).not.toBeNull(); expect(r.cloudroom!.porTarea).toHaveLength(1);
    expect(r.cloudroom!.porTarea[0]).toEqual({ tarea: "", ola: "", harness: "opencode", modelo: "nemotron-3-ultra", creditos: 12, resultado: "desconocido" });
  });
});