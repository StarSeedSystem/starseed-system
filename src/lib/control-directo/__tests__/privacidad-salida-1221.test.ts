// @vitest-environment jsdom
/**
 * FPR1221B · Salida de datos: lista de destinos permitidos y modo «solo local».
 * Vectores adaptados de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar).
 */
import { describe, it, expect, beforeEach, vi } from "vitest";
import { urlPermitida, transporteVigilado } from "../privacidad";
import { opcionesDeAjustes } from "../control-ui";
import { crearPlanificador } from "../planificador";
import { ajustesPorDefecto, aceptarReceptores } from "../perfil";

beforeEach(() => {
  vi.unstubAllGlobals();
});

function ajustesSoloLocal() {
  const d = ajustesPorDefecto();
  return { ...d, privacidad: { ...d.privacidad, soloLocal: true } };
}

describe("urlPermitida · salida de datos FPR1221B", () => {
  it("con soloLocal: loopback http://127.0.0.1:8790/completion pasa y https://api.ejemplo.com no (fetch no llamado)", () => {
    const ajustes = ajustesSoloLocal();

    // Loopback debe pasar
    expect(urlPermitida("http://127.0.0.1:8790/completion", ajustes)).toBe(true);

    // Externo debe fallar
    expect(urlPermitida("https://api.ejemplo.com/v1", ajustes)).toBe(false);
  });

  it("http:// a un host remoto nunca pasa (aunque sea https interno)", () => {
    const ajustes = ajustesPorDefecto();

    // http:// a host externo siempre falso
    expect(urlPermitida("http://externo.com/dato", ajustes)).toBe(false);
  });

  it("receptor externo sin consentimiento se rechaza; tras aceptarReceptores, pasa", () => {
    const d = ajustesPorDefecto();
    const ajustes = { ...d, capas: { ...d.capas, planificador: "externo" as const } };

    // Sin consentimiento: externo rechazado
    expect(urlPermitida("https://api.ejemplo.com/v1", ajustes)).toBe(false);

    // Tras aceptarReceptores, pasa
    const conConsentimiento = aceptarReceptores(ajustes, "2026-12-21T00:00:00.000Z");
    expect(urlPermitida("https://api.ejemplo.com/v1", conConsentimiento)).toBe(true);
  });

  it("transporteVigilado rechaza lo no permitido sin llamar al fetch", async () => {
    const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
    const vigilado = transporteVigilado(fetchMock, ajustesSoloLocal());

    await expect(vigilado("https://api.ejemplo.com/v1")).rejects.toThrow("URL no permitida");
    expect(fetchMock).not.toHaveBeenCalled();

    // Con loopback y soloLocal, sí debe pasar
    const result = await vigilado("http://127.0.0.1:8790/completion", { method: "GET" });
    expect(result.ok).toBe(true);
  });

  it("con soloLocal, dirección IPv6 [::1] http://[::1]/completion pasa y https://api.ejemplo.com no", () => {
    const ajustes = ajustesSoloLocal();
    expect(urlPermitida("http://[::1]/completion", ajustes)).toBe(true);
    expect(urlPermitida("https://api.ejemplo.com/v1", ajustes)).toBe(false);
  });
});

describe("urlPermitida · fallos reparados", () => {
  it("un host remoto que solo contiene «local» o «starseed» no es de casa", () => {
    for (const u of ["https://local.atacante.com", "https://starseed.atacante.com", "https://127.0.0.1.atacante.com"]) {
      expect(urlPermitida(u, ajustesSoloLocal()), u).toBe(false);
      expect(urlPermitida(u, ajustesPorDefecto()), u).toBe(false);
    }
  });

  it("http:// remoto no pasa ni con el receptor aceptado", () => {
    expect(urlPermitida("http://api.ejemplo.com/v1", aceptarReceptores(ajustesPorDefecto()))).toBe(false);
  });

  it("servidor StarSeed: pasa si una capa lo permite; con solo local, no", () => {
    const d = ajustesPorDefecto();
    const conStarSeed = { ...d, capas: { ...d.capas, planificador: "starseed" as const } };
    const url = "https://astraura.vercel.app/api";
    expect(urlPermitida(url, conStarSeed)).toBe(true);
    expect(urlPermitida(url, { ...conStarSeed, privacidad: { ...d.privacidad, soloLocal: true } })).toBe(false);
  });
});

describe("conexión: la sesión usa el transporte vigilado", () => {
  it("el planificador de la sesión no llama a una URL externa sin consentimiento", async () => {
    const red = vi.fn(async () => new Response("{}", { status: 500 }));
    vi.stubGlobal("fetch", red);
    const o = await opcionesDeAjustes(ajustesPorDefecto());
    const plan = crearPlanificador({ ...o.opcionesPlanificador, cadena: [{ fuente: "local", especs: ["ollama:m"] }], urls: { ollama: "https://api.ejemplo.com/v1" } });
    try {
      for await (const _ of plan.turno({ sistema: "s", contexto: "c" })) void _;
    } catch {
      /* sin ningún eslabón útil el turno falla: aquí solo importa la red */
    }
    expect(plan.intentos[0]?.estado).toBe("caido");
    expect(red).not.toHaveBeenCalled();
  });

  it("con solo local, ni el enrutador ni Needle en la nube entran en la sesión", async () => {
    const d = ajustesSoloLocal();
    const o = await opcionesDeAjustes({ ...d, capas: { ...d.capas, planificador: "pago", decisor: "pago" } });
    expect(o.opcionesPlanificador?.cadena?.map((e) => e.fuente)).toEqual(["local"]);
    const motores = o.opcionesDecisor?.eslabones?.map((e) => e.motor.nombre);
    expect(motores).toEqual(["bitnet", "needle-wasm", "needle-servidor", "jev"]);
  });
});
