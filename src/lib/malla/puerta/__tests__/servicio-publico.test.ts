// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aliasPublico } from "@/lib/malla/internet-gratuito/identidad-efimera";
import type { NecesidadVinculo, VinculoVivo } from "@/lib/malla/internet-gratuito/vinculo-publico-real";
import { activarInternetGratuito, estadoPuerta, iniciarPuertaMalla } from "../servicio";
import type { TransportePuerta } from "../tunel";

const vecinas = (n: number) => vi.waitFor(() => expect(estadoPuerta().gratuitoVivo?.vecinos).toBe(n), 3000);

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
    await vi.waitFor(() => expect(estadoPuerta().puertas).toHaveLength(1), 3000);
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
