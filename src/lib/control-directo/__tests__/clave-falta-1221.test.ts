/**
 * Aviso de clave que falta, bilingüe y con enlace a Ajustes (FF-WS-52, FF-APP-52..53).
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * tests/test_missing_key.py, tests/test_missing_key_544.py, tests/test_voice_missing_key.py.
 */
import { describe, expect, it } from "vitest";
import { SesionControl } from "../sesion";
import { crearPlanificador, type EnrutadorFn, type PeticionEnrutador } from "../planificador";
import { MENSAJES_FINAL, type EstadoFinal } from "../sesion-turnos";

const sse = (trozos: string[], status = 200): Response => {
  const cuerpo = trozos.map((t) => `data: ${JSON.stringify({ choices: [{ delta: { content: t } }] })}\n\n`).join("") + "data: [DONE]\n\n";
  return new Response(cuerpo, { status, headers: { "Content-Type": "text/event-stream" } });
};

function fetchPorPuerto(tabla: Record<string, () => Response>): typeof fetch {
  return async (url) => {
    const puerto = new URL(String(url)).port;
    const r = tabla[puerto];
    return r ? r() : new Response("{}", { status: 500 });
  };
}

async function todo(g: AsyncIterable<string>): Promise<string> {
  let s = "";
  for await (const t of g) s += t;
  return s;
}

function base(opts: { planificador: ReturnType<typeof crearPlanificador>; limites?: { turnos?: number }; cuadro?: { ancho: number; alto: number } } = { planificador: crearPlanificador() }) {
  return {
    planificador: opts.planificador,
    decisor: async () => ({ esParaMi: true, yaHecho: false, esRiesgoso: false, planViejo: false }),
    compuerta: async () => ({ ejecutar: true, modo: "conducir" as const, requiereConfirmacion: false }),
    ejecutor: async () => ({ ok: true }),
    modo: "conducir" as const,
    nivelDestino: "controlar" as const,
    cuadro: opts.cuadro ?? { ancho: 100, alto: 100 },
    limites: opts.limites ?? { turnos: 6 },
  };
}

describe("clave que falta · FF-WS-52, FF-APP-52..53", () => {
  it("cadena con solo un externo sin clave → final error con mensaje y proveedor", async () => {
    const enrutador: EnrutadorFn = async (req: PeticionEnrutador) => {
      req.onChunk?.("");
      return { text: "", route: { sourceId: "openrouter-free", model: "gemini-3.1-flash-lite", free: true, missingKey: "OpenRouter" } };
    };
    const p = crearPlanificador({ fetch: fetchPorPuerto({}), enrutador, cadena: [{ fuente: "externo-gratis" }] });
    const s = new SesionControl(base({ planificador: p, limites: { turnos: 1 } }));
    const r = await s.iniciar("haz algo");
    expect(r.final).toBe("sin_clave");
    expect(r.mensaje).toBe("Falta la clave de OpenRouter: ponla en Ajustes › IA o usa un modelo local");
    expect(r.codigo).toBe("missing_key");
    expect(p.intentos.some((i) => i.estado === "sin_clave")).toBe(true);
  });

  it("con un local que responde nunca aparece el aviso", async () => {
    const enrutador: EnrutadorFn = async () => {
      throw new Error("no debía llegar al enrutador");
    };
    const p = crearPlanificador({
      fetch: fetchPorPuerto({ "1234": () => sse(["click 10 20\n", 'done "ok"\n']) }),
      enrutador,
      cadena: [{ fuente: "local", especs: ["lmstudio:local-model"] }, { fuente: "externo-gratis" }],
    });
    const s = new SesionControl(base({ planificador: p }));
    const r = await s.iniciar("haz clic en el botón");
    expect(r.final).toBe("done");
    expect(r.mensaje).toBe("Hecho.");
    expect(p.intentos.some((i) => i.estado === "sin_clave")).toBe(false);
  });

  it("planificador-1221.test.ts sigue en verde (regresión)", async () => {
    const enrutador: EnrutadorFn = async (req: PeticionEnrutador) => {
      req.onChunk?.("scroll 500 400 0 300\n");
      req.onChunk?.('done "listo"\n');
      return { text: "", route: { sourceId: "astraura-158-nube", model: "astraura-158/auto", free: true } };
    };
    const p = crearPlanificador({ fetch: fetchPorPuerto({}), enrutador });
    const s = new SesionControl(base({ planificador: p, cuadro: { ancho: 1000, alto: 1000 } }));
    const r = await s.iniciar("baja la página");
    expect(r.final).toBe("done");
    expect(r.mensaje).toBe("Hecho.");
  });

  it("mensaje bilingüe en MENSAJES_FINAL", () => {
    expect(MENSAJES_FINAL.sin_clave.es).toBe("Falta la clave de {proveedor}: ponla en Ajustes › IA o usa un modelo local");
    expect(MENSAJES_FINAL.sin_clave.en).toBe("Missing key for {provider}: add it in Settings › AI or use a local model");
    expect(Object.keys(MENSAJES_FINAL)).toContain("sin_clave");
  });

  it("EstadoFinal incluye sin_clave", () => {
    const estados: EstadoFinal[] = ["done", "sin_clave", "error"];
    expect(estados).toContain("sin_clave");
  });
});
