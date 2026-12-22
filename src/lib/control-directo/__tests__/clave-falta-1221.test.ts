/**
 * Aviso de clave que falta (FPV1221E · FF-WS-52, FF-APP-52..53).
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar): la idea de
 * `MissingKey` (`providers/base.py`). Los casos son propios de StarSeed: no copian sus vectores.
 */
import { describe, expect, it } from "vitest";
import { crearPlanificador, type EnrutadorFn, type EslabonPlan, type OpcionesPlanificador } from "../planificador";
import { SesionControl } from "../sesion";
import { FaltaClave, mensajeFaltaClave } from "../sesion-turnos";

const LOCAL: EslabonPlan = { fuente: "local", especs: ["lmstudio:local-model"] };
const VERCEL: EslabonPlan = { fuente: "externo-pago", especs: ["vercel:openai/gpt-x"] };
const GRATIS: EslabonPlan = { fuente: "externo-gratis" };
const AVISO_VERCEL = "Falta la clave de Vercel AI Gateway: ponla en Ajustes › IA o usa un modelo local";

const caido: typeof fetch = async () => new Response("{}", { status: 500 });
const contesta: typeof fetch = async () => new Response(`data: ${JSON.stringify({ choices: [{ delta: { content: 'done "ok"\n' } }] })}\n\ndata: [DONE]\n\n`);
/** El enrutador cuando nadie contesta: plantilla local con los fallos de la cadena. */
const nadie = (...errores: string[]): EnrutadorFn => async () => ({
  text: "plantilla",
  route: { sourceId: "local", model: "x", free: true, local: true, failovers: errores.map((error) => ({ sourceId: "s", error })) },
});

async function correr(opciones: OpcionesPlanificador) {
  let turnos = 0;
  const p = crearPlanificador({ fetch: caido, ...opciones });
  const planificador = { ...p, turno: (...a: Parameters<typeof p.turno>) => (turnos++, p.turno(...a)) };
  const r = await new SesionControl({
    planificador,
    decisor: async () => ({ esParaMi: true, yaHecho: false, esRiesgoso: false, planViejo: false }),
    compuerta: async () => ({ ejecutar: true, modo: "conducir", requiereConfirmacion: false }),
    ejecutor: async () => ({ ok: true }),
    modo: "conducir",
    nivelDestino: "controlar",
    cuadro: { ancho: 100, alto: 100 },
  }).iniciar("haz clic en el botón");
  return { r, turnos, intentos: p.intentos };
}

describe("clave que falta", () => {
  it("solo un externo sin clave: error con el aviso y el proveedor, sin repetir el turno", async () => {
    const { r, turnos, intentos } = await correr({ cadena: [VERCEL], permitirPago: true, clave: () => null });
    expect(r).toMatchObject({ final: "error", estado: "error", codigo: "missing_key", mensaje: AVISO_VERCEL });
    expect(r.error).toContain(mensajeFaltaClave("Vercel AI Gateway").en); // `error` lleva los dos idiomas
    expect(intentos).toEqual([expect.objectContaining({ estado: "sin_clave", proveedor: "Vercel AI Gateway" })]);
    expect(turnos).toBe(1);
  });

  it("con el local caído, el único que queda es el externo sin clave: sale el aviso", async () => {
    const { r, intentos } = await correr({ cadena: [LOCAL, VERCEL], permitirPago: true });
    expect(intentos.map((i) => i.estado)).toEqual(["caido", "sin_clave"]);
    expect(r.mensaje).toBe(AVISO_VERCEL);
  });

  it("el enrutador dice qué fuente no tiene clave, en su lista de fallos o como error", async () => {
    const texto = "Groq (gratis): falta la clave (conéctala en Ajustes → Inteligencia).";
    const lanza: EnrutadorFn = async () => {
      throw new Error(texto);
    };
    for (const enrutador of [nadie("timeout", texto), lanza]) {
      // El eslabón de pago no permitido queda «saltado» detrás y no tapa el aviso.
      const { r, intentos } = await correr({ cadena: [GRATIS, VERCEL], enrutador });
      expect(intentos.map((i) => i.estado)).toEqual(["sin_clave", "saltado"]);
      expect(r.mensaje).toBe(mensajeFaltaClave("Groq").es);
    }
  });

  it("con un local que responde nunca aparece el aviso", async () => {
    const { r, intentos } = await correr({ cadena: [LOCAL, VERCEL], permitirPago: true, fetch: contesta });
    expect(r).toMatchObject({ final: "done", mensaje: "Hecho." });
    expect(intentos.map((i) => i.estado)).toEqual(["ok"]);
  });

  it("si el fallo no es de clave, no se culpa a la clave", async () => {
    const sinRed = await correr({ cadena: [GRATIS], enrutador: nadie("timeout") });
    expect(sinRed.intentos.map((i) => i.estado)).toEqual(["sin_modelo"]);
    expect(sinRed.r.codigo).not.toBe("missing_key");
    // El último probado sí tenía clave y se cayó: la causa es otra.
    const openai: EslabonPlan = { fuente: "externo-pago", especs: ["vercel:openai/gpt-x", "openai-responses:gpt-x"] };
    const conOtra = await correr({ cadena: [openai], permitirPago: true, clave: (v) => (v === "vercel" ? null : "tu_clave") });
    expect(conOtra.intentos.map((i) => i.estado)).toEqual(["sin_clave", "caido"]);
    expect(conOtra.r.codigo).not.toBe("missing_key");
  });

  it("el aviso existe en español y en inglés, y el error lo lleva", () => {
    expect(mensajeFaltaClave("OpenAI")).toEqual({
      es: "Falta la clave de OpenAI: ponla en Ajustes › IA o usa un modelo local",
      en: "The OpenAI key is missing: add it in Settings › AI or use a local model",
    });
    expect(new FaltaClave("OpenAI")).toMatchObject({ proveedor: "OpenAI", message: mensajeFaltaClave("OpenAI").es });
  });
});
