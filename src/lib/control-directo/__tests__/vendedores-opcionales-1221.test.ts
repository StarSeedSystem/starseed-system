/**
 * Eslabones externos opcionales (FPV1221I): Vercel AI Gateway y OpenAI Responses (FF-PRV-08 y 14).
 * Pensados para Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar). No copian sus
 * vectores: la forma de los cuerpos sale de las API públicas de Vercel y OpenAI.
 */
import { describe, expect, it } from "vitest";
import { CADENA_PLAN_POR_DEFECTO, crearPlanificador, cuerpoResponses, resolverEspec, type EslabonPlan, type OpcionesPlanificador } from "../planificador";
import { RespuestaTruncada } from "../sesion-turnos";
import { ajustesPorDefecto } from "../perfil";
import { urlPermitida } from "../privacidad";

const sse = (...eventos: object[]): Response => new Response(eventos.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(""));
const PAGO = (spec: string): EslabonPlan[] => [{ fuente: "externo-pago", especs: [spec] }];

async function correr(opciones: OpcionesPlanificador, respuesta: () => Response, imagen?: string) {
  const vistos: Array<{ url: string; init: RequestInit }> = [];
  const p = crearPlanificador({
    ...opciones,
    fetch: async (url, init) => {
      vistos.push({ url: String(url), init: init ?? {} });
      return respuesta();
    },
  });
  let texto = "";
  let error: unknown = null;
  try {
    for await (const t of p.turno({ sistema: "S", contexto: "Task: x", imagen })) texto += t;
  } catch (e) {
    error = e;
  }
  return { texto, error, vistos, intentos: p.intentos };
}

describe("vendedores externos opcionales", () => {
  it("se resuelven a su servidor fijo: una URL propia no se lleva la clave", () => {
    const urls = { vercel: "https://otro.ejemplo.com/v1" };
    expect(resolverEspec("vercel:openai/gpt-x", urls)).toMatchObject({ modelo: "openai/gpt-x", destino: { tipo: "directo", baseUrl: "https://ai-gateway.vercel.sh/v1", protocolo: "chat" } });
    expect(resolverEspec("openai-responses:gpt-x").destino).toEqual({ tipo: "directo", baseUrl: "https://api.openai.com/v1", protocolo: "responses" });
  });

  it("la cadena por defecto no los contiene", () => {
    const especs = CADENA_PLAN_POR_DEFECTO.flatMap((e) => e.especs ?? []);
    expect(especs.filter((s) => /^(vercel|openai-responses):/.test(s))).toEqual([]);
  });

  it("el gateway de Vercel pide el consentimiento de pago, no el gratuito", () => {
    const con = (id: string) => ({ ...ajustesPorDefecto(), consentimiento: { receptores: [id], aceptadoEn: null } });
    const url = "https://ai-gateway.vercel.sh/v1/chat/completions";
    expect(urlPermitida(url, con("externos-gratis"))).toBe(false);
    expect(urlPermitida(url, con("externos-pago"))).toBe(true);
  });

  it("forma del cuerpo de Responses: instrucciones aparte, entrada por partes y sin guardar", () => {
    expect(cuerpoResponses("gpt-x", "S", "Task: x", "data:image/png;base64,AA", 300)).toEqual({
      model: "gpt-x",
      instructions: "S",
      input: [{ role: "user", content: [{ type: "input_text", text: "Task: x" }, { type: "input_image", image_url: "data:image/png;base64,AA" }] }],
      stream: true,
      store: false,
      max_output_tokens: 300,
    });
  });

  it("con clave y pago permitido: llama a /responses y lee sus deltas", async () => {
    const r = await correr({ cadena: PAGO("openai-responses:gpt-x"), permitirPago: true, clave: () => "tu_clave" }, () =>
      sse({ type: "response.output_text.delta", delta: "press " }, { type: "response.output_text.delta", delta: "return\n" }, { type: "response.completed" }),
    );
    expect(r.texto).toBe("press return\n");
    expect(r.vistos.map((v) => v.url)).toEqual(["https://api.openai.com/v1/responses"]);
    expect(r.vistos[0].init.headers).toMatchObject({ Authorization: "Bearer tu_clave" });
  });

  it("Vercel usa chat/completions", async () => {
    const r = await correr({ cadena: PAGO("vercel:openai/gpt-x"), permitirPago: true, clave: () => "tu_clave" }, () => sse({ choices: [{ delta: { content: "press return\n" } }] }));
    expect(r.texto).toBe("press return\n");
    expect(r.vistos[0].url).toBe("https://ai-gateway.vercel.sh/v1/chat/completions");
  });

  it("sin clave, sin permiso de pago o fuera del eslabón de pago no sale nada", async () => {
    const spec = "vercel:openai/gpt-x";
    const casos: OpcionesPlanificador[] = [
      { cadena: PAGO(spec), permitirPago: true },
      { cadena: PAGO(spec), clave: () => "tu_clave" },
      { cadena: [{ fuente: "local", especs: [spec] }], permitirPago: true, clave: () => "tu_clave" },
    ];
    for (const caso of casos) {
      const r = await correr(caso, () => sse());
      expect(r.vistos).toEqual([]);
      expect(r.intentos.map((i) => i.estado)).toEqual([caso.clave ? "saltado" : "sin_clave"]);
    }
  });

  it("Responses cortado por límite de tokens avisa como truncado", async () => {
    const r = await correr({ cadena: PAGO("openai-responses:gpt-x"), permitirPago: true, clave: () => "tu_clave" }, () =>
      sse({ type: "response.output_text.delta", delta: "press" }, { type: "response.incomplete", response: { incomplete_details: { reason: "max_output_tokens" } } }),
    );
    expect(r.error).toBeInstanceOf(RespuestaTruncada);
  });

  it("un fallo dentro del flujo de Responses no cuenta como éxito", async () => {
    const r = await correr({ cadena: PAGO("openai-responses:gpt-x"), permitirPago: true, clave: () => "tu_clave" }, () => sse({ type: "response.failed" }));
    expect(r.intentos.map((i) => i.estado)).toEqual(["caido"]);
  });
});
