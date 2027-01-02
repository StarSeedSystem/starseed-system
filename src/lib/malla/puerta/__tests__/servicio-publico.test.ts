// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aliasPublico } from "@/lib/malla/internet-gratuito/identidad-efimera";
import type { NecesidadVinculo, VinculoVivo } from "@/lib/malla/internet-gratuito/vinculo-publico-real";
import { activarInternetGratuito, estadoPuerta, iniciarPuertaMalla, lineaInternetGratuito } from "../servicio";
import { leerConexionSistema, wifiGratuito, type PostLocal } from "../puente-local";
import type { TransportePuerta } from "../tunel";

// Con la Mac cargada (150 de carga), abrir la puerta por primera vez pasa de 3 s: se espera lo que haga falta, no un plazo justo.
const ESPERA = 40_000;
vi.setConfig({ testTimeout: 120_000 });
const vecinas = (n: number) => vi.waitFor(() => expect(estadoPuerta().gratuitoVivo?.vecinos).toBe(n), ESPERA);

/** El enlace con otras cuentas, de mentira: se le puede hacer llegar y perder a una vecina. */
function publicoDeMentira() {
  const YO = aliasPublico();
  const VEC = aliasPublico();
  let dentro = false;
  let detenido = 0;
  let necesidad: NecesidadVinculo | null = null;
  const enviado: unknown[] = [];
  const tramas = new Set<(id: string, t: unknown) => void>();
  const cambios = new Set<(q: "llega" | "va" | "nombre", id: string) => void>();
  const oir = <T,>(s: Set<T>, cb: T) => {
    s.add(cb);
    return () => void s.delete(cb);
  };
  const vivo = {
    vinculo: {
      miId: () => YO,
      vecinos: () => (dentro ? [{ id: VEC, tipo: "nativo" as const, terminos: 1 }] : []),
      enviar: async (_: string, t: unknown) => (enviado.push(t), true),
      recibir: async () => undefined,
      refrescar: async () => undefined,
      cerrar: async () => undefined,
      alTrama: (cb: (id: string, t: unknown) => void) => oir(tramas, cb),
      alCambio: (cb: (q: "llega" | "va" | "nombre", id: string) => void) => oir(cambios, cb),
    },
    recibir: async () => undefined,
    vuelta: async () => undefined,
    detener: () => void detenido++,
  } as unknown as VinculoVivo;
  return {
    abrir: async (n: NecesidadVinculo) => ((necesidad = n), vivo),
    llega: () => ((dentro = true), cambios.forEach((c) => c("llega", VEC))),
    seVa: () => ((dentro = false), cambios.forEach((c) => c("va", VEC))),
    anuncia: () => tramas.forEach((c) => c(VEC, { k: "anuncio", a: { v: 1, id: VEC, capas: ["internet"], latenciaMs: 20, anchoKbps: null, medida: false, bateria: null, cargando: true, op: true, saltos: 0, via: [VEC], ts: Date.now() } })),
    necesidad: () => necesidad,
    detenido: () => detenido,
    enviado,
    YO,
    VEC,
  };
}
const solo: TransportePuerta = { yo: () => "mi-neurona", vecinos: () => [], enviar: async () => true, alRecibir: () => () => undefined };

let parar: () => void = () => undefined;
const red = (hay: boolean) => Object.defineProperty(window.navigator, "onLine", { value: hay, configurable: true });
beforeEach(() => window.localStorage.clear());
afterEach(() => {
  parar();
  red(true);
});

describe("la puerta con neuronas de otras cuentas", () => {
  it("la que llega cuenta como vecina pública, y su internet se puede usar", async () => {
    const p = publicoDeMentira();
    red(false);
    expect(activarInternetGratuito(true)).toBe(true);
    parar = iniciarPuertaMalla({ transporte: solo, yo: "mi-neurona", esNativo: false, sonda: async () => ({ conInternet: false, latenciaMs: null }), publico: p.abrir });
    await vecinas(0);
    expect(p.necesidad()?.activo()).toBe(true);
    expect(p.necesidad()?.conInternet()).toBe(false);
    expect(p.necesidad()?.hayPuertas()).toBe(false);

    p.llega();
    p.anuncia();
    await vecinas(1);
    expect(p.necesidad()?.hayPuertas()).toBe(true);
    window.dispatchEvent(new Event("online")); // vuelta inmediata, sin esperar al reloj
    await vi.waitFor(() => expect(estadoPuerta().puertas).toHaveLength(1), ESPERA);
    expect(estadoPuerta().puertas.map((x) => x.nombre)).toEqual(["Neurona StarSeed cercana"]);

    p.seVa();
    await vecinas(0);
    expect(p.necesidad()?.hayPuertas()).toBe(false);
  });

  it("sin aceptar los términos el enlace sabe que está apagado, y al parar la puerta se detiene", async () => {
    const p = publicoDeMentira();
    parar = iniciarPuertaMalla({ transporte: solo, yo: "mi-neurona", esNativo: false, sonda: async () => ({ conInternet: true, latenciaMs: 5 }), publico: p.abrir });
    await vecinas(0);
    expect(p.necesidad()?.activo()).toBe(false);
    activarInternetGratuito(true);
    expect(p.necesidad()?.activo()).toBe(true);
    activarInternetGratuito(false);
    expect(p.necesidad()?.activo()).toBe(false);
    parar();
    expect(p.detenido()).toBe(1);
  });

  it("si el enlace no arranca, la puerta sigue como siempre", async () => {
    parar = iniciarPuertaMalla({ transporte: solo, yo: "mi-neurona", esNativo: false, sonda: async () => ({ conInternet: true, latenciaMs: 5 }), publico: async () => Promise.reject(new Error("no")) });
    await vecinas(0);
  });
});

describe("INT1222-AC · cuándo se da por perdido el internet propio", () => {
  const vueltas = async (duda: boolean) => {
    let hay = true;
    let sondas = 0;
    parar = iniciarPuertaMalla({ transporte: solo, yo: "mi-neurona", esNativo: false, sonda: async () => (sondas++, { conInternet: hay, latenciaMs: null, duda: !hay && duda }), publico: async () => null });
    await vi.waitFor(() => expect(estadoPuerta().conInternet && sondas === 1).toBe(true), ESPERA);
    hay = false;
    const visto: boolean[] = [];
    for (let n = 2; n <= 4; n++) {
      window.dispatchEvent(new Event("online")); // vuelta inmediata, sin esperar al reloj
      await vi.waitFor(() => expect(sondas).toBe(n), ESPERA);
      await new Promise((r) => setTimeout(r, 60));
      visto.push(estadoPuerta().conInternet);
    }
    return visto;
  };
  it("dos fallos claros seguidos", async () => expect(await vueltas(false)).toEqual([true, false, false]));
  it("si es duda, hace falta uno más", async () => expect(await vueltas(true)).toEqual([true, true, false]));
});

describe("INT1222-AE · al pasar a datos móviles", () => {
  it("se sabe antes que la sonda de internet, y desde ese momento no se comparte", async () => {
    let movil = false;
    let sondas = 0;
    const post = (async (accion: string) => {
      if (accion === "conexion") return Response.json({ medida: movil, moviles: { movil, encendidos: true, en: 1, arranque: 1, aparato: 0, tramos: null } });
      return accion === "pendientes" ? new Promise<Response>(() => undefined) : Response.json({});
    }) as unknown as PostLocal;
    activarInternetGratuito(true);
    parar = iniciarPuertaMalla({
      transporte: solo, yo: "mi-neurona", esNativo: true, post, puenteProxy: null, publico: async () => null,
      // La primera contesta; la de después del cambio se queda esperando, como pasa al saltar de red.
      sonda: async () => (++sondas === 1 ? { conInternet: true, latenciaMs: 5 } : new Promise(() => undefined)),
    });
    await vi.waitFor(() => expect(estadoPuerta().gratuitoVivo?.oferta.motivo).toBe("libre"), ESPERA);
    expect(estadoPuerta().moviles?.movil).toBe(false);
    movil = true;
    window.dispatchEvent(new Event("online")); // vuelta inmediata, sin esperar al reloj
    await vi.waitFor(() => expect(sondas).toBe(2), ESPERA);
    expect(estadoPuerta().moviles?.movil).toBe(true);
    expect(estadoPuerta().conexionMedida).toBe(true);
    expect(estadoPuerta().gratuitoVivo?.oferta.aporta).toBe(false);
  });
});

describe("INT1222-C · el Wi-Fi gratuito visto desde la página", () => {
  const responde = (cuerpo: unknown, ok = true) => {
    const pedidos: string[] = [];
    const post = (async (accion: string, texto: string) => (pedidos.push(`${accion} ${texto}`), { ok, json: async () => cuerpo })) as unknown as PostLocal;
    return { post, pedidos };
  };
  it("dice a la app si puede entrar y lee cómo va", async () => {
    const r = responde({ estado: "dentro" });
    expect(await wifiGratuito(r.post, true)).toBe("dentro");
    expect(r.pedidos).toEqual(['portal {"activo":true}']);
  });
  it("con una app anterior o una respuesta rara, no se sabe", async () => {
    expect(await wifiGratuito(responde({ error: "accion" }, false).post, true)).toBeNull();
    expect(await wifiGratuito(responde({ estado: "otra-cosa" }).post, true)).toBeNull();
    expect(await wifiGratuito((async () => Promise.reject(new Error("sin puerta"))) as unknown as PostLocal, true)).toBeNull();
  });
});

describe("INT1222-AB · lo que dice el sistema de la conexión", () => {
  const post = (cuerpo: unknown, ok = true) => (async () => ({ ok, json: async () => cuerpo })) as unknown as PostLocal;
  it("lee el límite y los datos móviles; con una app anterior o en otro sistema, no se saben", async () => {
    const moviles = { movil: true, encendidos: true, en: 5, arranque: 1, aparato: 9, tramos: [[1, 2, 3]] };
    expect(await leerConexionSistema(post({ medida: true, moviles }))).toEqual({ medida: true, moviles });
    expect(await leerConexionSistema(post({ medida: false }))).toEqual({ medida: false, moviles: null });
    expect(await leerConexionSistema(post({}, false))).toEqual({ medida: null, moviles: null });
    expect(await leerConexionSistema((async () => Promise.reject(new Error("sin puerta"))) as unknown as PostLocal)).toEqual({ medida: null, moviles: null });
  });
});

describe("INT1222 · la línea del registro para las rondas de pruebas", () => {
  it("cuenta el estado sin nombres ni direcciones", () => {
    const base = estadoPuerta();
    const linea = lineaInternetGratuito({ ...base, gratuito: null, gratuitoVivo: null, conexionMedida: null, wifiGratuito: null });
    expect(linea).toBe("internet-gratuito activo=no con-limite=no-se-sabe wifi=no-se-sabe ofrece=midiendo otras-cuentas=0 usadas-a-la-vez=0 atendidas-a-la-vez=0 kbps=-");
    const viva = lineaInternetGratuito({
      ...base, conexionMedida: false, wifiGratuito: "dentro",
      moviles: { movil: false, encendidos: true, en: 1, arranque: 1, aparato: 1, tramos: null },
      gratuitoVivo: { vecinos: 2, usadas: 2, atendidas: 1, oferta: { aporta: true, motivo: "libre" } as never, limites: [{ antena: "wifi", propioKbps: 900, mallaKbps: 900, motivo: "ok" }, { antena: "lora", propioKbps: 0, mallaKbps: 0, motivo: "solo-senal" }] },
    });
    expect(viva).toContain("con-limite=no moviles=encendidos wifi=dentro ofrece=libre otras-cuentas=2 usadas-a-la-vez=2 atendidas-a-la-vez=1 kbps=wifi:900");
    const oculta = lineaInternetGratuito({ ...base, gratuito: null, gratuitoVivo: null }, { oculta: true, retrasoMaxMs: 140 });
    expect(oculta).toContain("atendidas-a-la-vez=0 oculta=si retraso=140 kbps=-");
  });
});
