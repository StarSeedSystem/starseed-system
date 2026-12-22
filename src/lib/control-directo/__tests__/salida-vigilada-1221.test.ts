// @vitest-environment jsdom
/**
 * FPR1221C · El planificador y el decisor usan el transporte vigilado y redactan sus errores
 * (FF-CFG-38, FF-CFG-43..44, FF-PRV-06). Sin red: todo `fetch` es un espía.
 * Las claves son inventadas y se montan al ejecutar: ninguna cadena del archivo tiene forma de clave.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
// Los motores lo cargan al usarse y es circular con `needle-wasm`: cargado antes, ningún plazo lo pilla a medias.
import "@/lib/astraura/needle3-client";
import { opcionesDeAjustes } from "../control-ui";
import { crearControlDirecto } from "../crear-control";
import { crearDecisor, type IntentoDecisor } from "../decisor";
import { motorBitNet, motorEstructurado, motorJev, motorNeedleServidor, type MotorDecisor } from "../decisor-motores";
import { ajustesPorDefecto, type AjustesControlDirecto } from "../perfil";
import { crearPlanificador, type EnrutadorFn, type IntentoPlan } from "../planificador";
import { transporteVigilado } from "../privacidad";
import { MARCA_OCULTO as M } from "../redactar";

const CLAVE = ["sk", "or", "v1", "0a".repeat(16)].join("-");
const PREGUNTA = { nombre: "risk", tipo: "score" as const, instrucciones: "¿riesgo?", niveles: 5 };

function soloLocal(): AjustesControlDirecto {
  const d = ajustesPorDefecto();
  return { ...d, capas: { ...d.capas, planificador: "pago", decisor: "pago" }, privacidad: { ...d.privacidad, soloLocal: true } };
}

/** Un modelo local que contesta en :8080; los demás servicios de la neurona, apagados. */
const redLocal = () =>
  vi.fn(async (entrada: RequestInfo | URL, _init?: RequestInit): Promise<Response> => {
    if (new URL(String(entrada), location.origin).port !== "8080") throw new TypeError("fetch failed");
    const dato = JSON.stringify({ choices: [{ delta: { content: 'click 10 20\ndone "hecho"\n' } }] });
    return new Response(`data: ${dato}\n\ndata: [DONE]\n\n`, { status: 200 });
  });

async function agotar(g: AsyncIterable<string>): Promise<void> {
  for await (const _ of g) void _;
}

/** El motivo con que la cadena del decisor anota la caída de un motor. */
async function motivoDe(motor: MotorDecisor): Promise<string> {
  const registro: IntentoDecisor[] = [];
  await crearDecisor({ eslabones: [{ motor }], registrar: (i) => registro.push(i) }).decidir([PREGUNTA], { texto: "click 1 1" });
  expect(registro[0]).toMatchObject({ motor: motor.nombre, estado: "caido" });
  return registro[0].motivo ?? "";
}

afterEach(() => vi.unstubAllGlobals());

describe("solo local: nada sale de la neurona", () => {
  it("tres sesiones con el modelo local no llaman a ningún host ajeno", async () => {
    const red = redLocal();
    vi.stubGlobal("fetch", red);
    for (let i = 0; i < 3; i++) {
      const control = crearControlDirecto({
        ...(await opcionesDeAjustes(soloLocal())),
        modo: "ensayo",
        ejecutor: async () => ({ ok: true }),
        cuadro: { ancho: 800, alto: 600 },
      });
      const r = await control.ejecutar("pulsa el botón azul de la derecha");
      expect(r.plan.map((l) => l.linea)).toContain("click 10 20");
    }
    const hosts = red.mock.calls.map(([u]) => new URL(String(u), location.origin).hostname);
    expect(hosts.length).toBeGreaterThanOrEqual(3);
    expect(hosts.filter((h) => !["127.0.0.1", "localhost", "[::1]"].includes(h))).toEqual([]);
  });

  it("el bloqueo del transporte llega al registro con su motivo, no como un servidor caído", async () => {
    const red = redLocal();
    const vigilado = transporteVigilado(red, soloLocal());
    const p = crearPlanificador({ fetch: vigilado, cadena: [{ fuente: "local", especs: ["vllm:m"] }], urls: { vllm: "https://api.ejemplo.com/v1" } });
    await agotar(p.turno({ sistema: "s", contexto: "c" }));
    expect(p.intentos[0]).toMatchObject({ estado: "caido", motivo: expect.stringContaining("URL no permitida") });
    expect(await motivoDe(motorBitNet({ url: "https://api.ejemplo.com", fetch: vigilado }))).toContain("URL no permitida");
    expect(red).not.toHaveBeenCalled();
  });

  it("el texto que ponga el transporte llega tal cual al planificador y al decisor", async () => {
    const aviso = "No sale de esta neurona: el modo solo local está activo";
    const cerrado: typeof fetch = async () => Promise.reject(new Error(aviso));
    const p = crearPlanificador({ fetch: cerrado, cadena: [{ fuente: "local", especs: ["bonsai:m"] }] });
    await agotar(p.turno({ sistema: "s", contexto: "c" }));
    expect(p.intentos[0].motivo).toBe(aviso);
    expect(await motivoDe(motorBitNet({ fetch: cerrado }))).toBe(aviso);
    expect(await motivoDe(motorNeedleServidor({ transporte: cerrado }))).toContain(aviso);
  });
});

describe("errores de proveedor redactados", () => {
  const fallo = `HTTP 401 · Invalid API key: ${CLAVE}`;
  const limpio = `HTTP 401 · Invalid API key: ${M}`;

  it("planificador: el registro recibe el error sin la clave", async () => {
    const registro: IntentoPlan[] = [];
    const enrutador: EnrutadorFn = async () => Promise.reject(new Error(fallo));
    const p = crearPlanificador({ enrutador, cadena: [{ fuente: "externo-gratis" }], registrar: (i) => registro.push(i) });
    await agotar(p.turno({ sistema: "s", contexto: "c" }));
    expect(registro.map((i) => i.motivo)).toEqual([limpio]);
  });

  it("planificador: un corte a mitad llega a la interfaz sin la clave", async () => {
    const enrutador: EnrutadorFn = async (q) => {
      q.onChunk?.("click 10 20\n");
      throw new Error(fallo);
    };
    const control = crearControlDirecto({
      opcionesPlanificador: { enrutador, cadena: [{ fuente: "externo-gratis" }] },
      opcionesDecisor: { eslabones: [] },
      ejecutor: async () => ({ ok: true }),
      cuadro: { ancho: 800, alto: 600 },
    });
    const r = await control.ejecutar("pulsa el botón azul de la derecha");
    expect(r.final).toBe("error");
    expect(r.error).toContain(limpio);
    expect(JSON.stringify(r)).not.toContain(CLAVE);
  });

  it("decisor: Needle, Jev y el motor estructurado; tampoco queda media clave al recortar", async () => {
    const relleno = "error del servidor de decisiones, repite: ";
    const needle = await motivoDe(motorNeedleServidor({ llamar: async () => ({ ok: false, confianza: null, error: relleno + CLAVE }) }));
    expect(needle).toContain(M);
    expect(needle).not.toContain("sk-");
    expect(await motivoDe(motorJev({ preguntar: async () => ({ respuestas: null, motivo: fallo }) }))).toBe(limpio);
    expect(await motivoDe(motorEstructurado(() => Promise.reject(new Error(fallo))))).toBe(limpio);
  });
});
