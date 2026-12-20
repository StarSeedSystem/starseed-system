/**
 * VOZ1217A-d3 (1220) · «pausa por tardías del otro». El receptor de la voz mide lo que le llega tarde (paquetes tras su
 * turno), el audio que tuvo que inventar y su colchón de jitter, y se lo dice al otro en su informe (`voz.c` «rep», con
 * los campos nuevos `inv` y `jit`). El que manda vídeo por Bluetooth lo lee y, mientras al otro le llega la voz tarde,
 * pausa el vídeo (o lo baja) con histéresis; lo reanuda cuando la voz vuelve a estar bien. Queda en el registro con un
 * motivo legible.
 *
 * Antes el reparto (LLA1111B) solo miraba la espera de la voz EN EL CARRIL DEL EMISOR: en la tableta (acuse largo) el
 * carril del emisor parecía sano mientras al otro le llegaba la voz a golpes, y el vídeo seguía.
 */
import { describe, expect, it } from "vitest";
import {
  ControlReparto,
  PAUSA_MINIMA_S,
  VOZ_OTRO_FRESCA_MS,
  vozOtroBuena,
  vozOtroMala,
  textoVozOtro,
  type InformeVozOtro,
  type ResumenEnlace,
} from "../reparto";
import { armarControl, leerControl } from "@/lib/llamadas/voz-datos/paquete";
import { SesionVozDatos, fabricaCodecsSimples, type TransporteVoz } from "@/lib/llamadas/voz-datos/sesion";

const enlaceSano = (o: Partial<ResumenEnlace> = {}): ResumenEnlace => ({
  modelo: { rMs: 42, bytesPorMs: 20, fuente: "ajuste" },
  maxKbps: 160,
  entregadoKbps: 80,
  vozKbps: 30,
  videoKbps: 30,
  retrasoMaxMs: 60, // la voz casi no espera en el carril del emisor
  ocupacion: 0.5,
  ...o,
});

const bien: InformeVozOtro = { tardePct: 0, perdPct: 0, invPct: 1, corte: false, jitMs: 120, edadMs: 500 };
const tarde: InformeVozOtro = { tardePct: 14, perdPct: 1, invPct: 22, corte: false, jitMs: 200, edadMs: 500 };
const regular: InformeVozOtro = { tardePct: 5, perdPct: 0, invPct: 8, corte: false, jitMs: 160, edadMs: 500 };

/**
 * REV1220-7: como en la llamada, el informe del otro llega cada 2 s (`seq` nuevo) y entre medias se ve el mismo con la
 * edad creciendo. Un informe con `edadMs` fuera de lo fresco se pasa tal cual.
 */
const enElTiempo = (voz: InformeVozOtro | null, t: number): InformeVozOtro | null =>
  voz && voz.edadMs <= VOZ_OTRO_FRESCA_MS ? { ...voz, seq: Math.floor(t / 2000), edadMs: t % 2000 } : voz;

function pasos(c: ControlReparto, desde: number, n: number, voz: InformeVozOtro | null) {
  const cambios: Array<{ t: number; estado: string; motivo: string }> = [];
  for (let k = 0; k < n; k++) {
    const t = desde + k * 1000;
    const r = c.paso(t, { enlace: enlaceSano(), limitado: false, perdidaReceptor: null, vozOtro: enElTiempo(voz, t) });
    if (r) cambios.push({ t, estado: r.estado, motivo: r.motivo });
  }
  return cambios;
}

describe("VOZ1217A-d3 · el emisor pausa el vídeo mientras al otro le llega la voz tarde", () => {
  it("umbrales con histéresis: «mala» para entrar, «buena» para salir, y lo de en medio no es ninguna", () => {
    expect(vozOtroMala(tarde)).toBe(true);
    expect(vozOtroMala({ ...bien, corte: true })).toBe(true);
    expect(vozOtroBuena(bien)).toBe(true);
    expect(vozOtroMala(regular)).toBe(false);
    expect(vozOtroBuena(regular)).toBe(false);
    expect(textoVozOtro(tarde)).toBe("tarde=14% inv=22% perd=1% jit=200ms");
  });

  it("con la voz del otro tarde se pausa (motivo legible), no vuelve mientras siga tarde y vuelve con la voz bien", () => {
    const c = new ControlReparto(60, 30);
    const t0 = 10_000;
    const entrar = pasos(c, t0, 3, tarde);
    expect(entrar.at(-1)).toMatchObject({ estado: "pausa", motivo: "voz-tardia-otro" });
    // Aunque el carril del emisor esté holgado, mientras el otro siga oyendo tarde no se reanuda.
    expect(pasos(c, t0 + 3000, 30, tarde)).toEqual([]);
    expect(c.estado).toBe("pausa");
    // Lo de en medio tampoco reanuda (histéresis).
    expect(pasos(c, t0 + 33_000, 10, regular)).toEqual([]);
    // Con la voz bien, reanuda tras la calma pedida.
    const salir = pasos(c, t0 + 43_000, 20, bien);
    expect(salir.find((x) => x.estado === "activo")).toMatchObject({ motivo: "sitio-de-nuevo" });
  });

  it("un informe viejo no frena (el otro calla o es un aparato anterior) y uno regular solo baja la tasa", () => {
    const c = new ControlReparto(60, 40);
    expect(pasos(c, 0, 5, { ...tarde, edadMs: VOZ_OTRO_FRESCA_MS + 1 })).toEqual([]);
    expect(c.estado).toBe("activo");
    const antes = c.objetivoKbps;
    const r = pasos(c, 5000, 1, regular);
    expect(r[0]).toMatchObject({ estado: "activo", motivo: "voz-tardia-otro" });
    expect(c.objetivoKbps).toBeLessThan(antes);
  });

  it("si recae al poco de reanudar, la calma pedida se dobla (no parpadea)", () => {
    const c = new ControlReparto(60, 30);
    pasos(c, 0, 3, tarde);
    const salir = pasos(c, 3000, 20, bien);
    const tVuelta = salir.find((x) => x.estado === "activo")!.t;
    const calma1 = c.calmaPedidaS;
    const recae = pasos(c, tVuelta + 1000, 3, tarde);
    expect(recae.at(-1)).toMatchObject({ estado: "pausa", motivo: "voz-tardia-otro" });
    expect(c.calmaPedidaS).toBeGreaterThan(calma1);
    expect(PAUSA_MINIMA_S).toBeGreaterThan(0);
  });
});

describe("REV1220-7 · la pausa exige dos informes malos DISTINTOS (salvo «corte»)", () => {
  /** El mismo informe visto en segundos seguidos (llega cada 2 s y vale 5 s). */
  const visto = (c: ControlReparto, t: number, v: InformeVozOtro) =>
    c.paso(t, { enlace: enlaceSano(), limitado: false, perdidaReceptor: null, vozOtro: v });

  it("un solo informe malo, visto tres segundos seguidos, no pausa (solo baja)", () => {
    const c = new ControlReparto(60, 30);
    for (const [k, edad] of [500, 1500, 2500, 3500].entries()) {
      const r = visto(c, 10_000 + k * 1000, { ...tarde, seq: 7, edadMs: edad });
      expect(r?.estado ?? "activo").toBe("activo");
    }
    expect(c.estado).toBe("activo");
  });

  it("el relleno del búfer al empezar a hablar (un solo inv ≥ 15 %) no pausa", () => {
    const c = new ControlReparto(60, 30);
    const relleno: InformeVozOtro = { ...bien, invPct: 30, seq: 1, edadMs: 0 };
    visto(c, 0, relleno);
    visto(c, 1000, { ...relleno, edadMs: 1000 });
    visto(c, 2000, { ...bien, seq: 2, edadMs: 0 });
    visto(c, 3000, { ...bien, seq: 2, edadMs: 1000 });
    expect(c.estado).toBe("activo");
  });

  it("dos informes malos distintos seguidos sí pausan; uno bueno en medio vuelve a contar desde cero", () => {
    const c = new ControlReparto(60, 30);
    visto(c, 0, { ...tarde, seq: 1, edadMs: 0 });
    visto(c, 2000, { ...bien, seq: 2, edadMs: 0 });
    visto(c, 4000, { ...tarde, seq: 3, edadMs: 0 });
    expect(c.estado).toBe("activo");
    const r = visto(c, 6000, { ...tarde, seq: 4, edadMs: 0 });
    expect(r).toMatchObject({ estado: "pausa", motivo: "voz-tardia-otro" });
  });

  it("en la prueba tras reanudar también hacen falta dos informes malos distintos", () => {
    const c = new ControlReparto(60, 30);
    pasos(c, 0, 3, tarde);
    expect(c.estado).toBe("pausa");
    const salir = pasos(c, 3000, 20, bien);
    const tVuelta = salir.find((x) => x.estado === "activo")!.t;
    const r = visto(c, tVuelta + 500, { ...tarde, seq: 999, edadMs: 0 });
    expect(r?.estado ?? c.estado).toBe("activo");
    expect(visto(c, tVuelta + 1500, { ...tarde, seq: 1000, edadMs: 0 })).toMatchObject({ estado: "pausa" });
  });

  it("«corte» (no se entiende) pausa con un solo informe", () => {
    const c = new ControlReparto(60, 30);
    expect(visto(c, 0, { ...bien, corte: true, seq: 1, edadMs: 0 })).toMatchObject({ estado: "pausa", motivo: "voz-tardia-otro" });
  });

  it("sin `seq` (sesión de voz anterior) la identidad sale de la hora de llegada: el mismo informe no cuenta dos veces", () => {
    const c = new ControlReparto(60, 30);
    visto(c, 10_000, { ...tarde, edadMs: 500 });
    visto(c, 11_000, { ...tarde, edadMs: 1500 });
    visto(c, 12_000, { ...tarde, edadMs: 2500 });
    expect(c.estado).toBe("activo");
    expect(visto(c, 13_000, { ...tarde, edadMs: 1000 })).toMatchObject({ estado: "pausa" });
  });
});

describe("VOZ1217A-d3 · el informe de la voz lleva el audio inventado y el colchón de jitter", () => {
  it("`inv` y `jit` van y vuelven; un aparato anterior los ignora y uno nuevo tolera que falten", () => {
    const t = armarControl({ s: "s", k: "rep", perd: 1, tarde: 12.5, kbps: 30, inv: 21.3, jit: 180 });
    expect(leerControl(t)).toMatchObject({ k: "rep", perd: 1, tarde: 12.5, inv: 21.3, jit: 180 });
    expect(leerControl(armarControl({ s: "s", k: "rep", perd: 0, tarde: 0, kbps: 1 }))!.inv).toBeUndefined();
    expect(leerControl(JSON.stringify({ t: "voz.c", s: "s", k: "rep", inv: 900, jit: -4 }))).toMatchObject({ inv: 100 });
  });

  it("la sesión de voz guarda el último informe del otro y lo da con su edad (para el vídeo)", async () => {
    let t = 1_000;
    let oyente: (x: string) => void = () => undefined;
    const tr: TransporteVoz = {
      enviar: () => "ok",
      ocupado: () => false,
      alRecibir: (cb) => {
        oyente = cb;
        return () => undefined;
      },
      abierto: () => true,
      info: () => ({ tipo: "ble", cifrada: true }),
    };
    const s = new SesionVozDatos({
      idLlamada: "s",
      transporte: tr,
      audio: { iniciar: async () => true, reproducir: () => undefined, detener: () => undefined },
      codecs: fabricaCodecsSimples(),
      reloj: { ahora: () => t, cada: () => () => undefined },
    });
    await s.iniciar();
    expect(s.informeDelOtro()).toBeNull();
    oyente(armarControl({ s: "s", k: "rep", perd: 2, tarde: 15, kbps: 30, inv: 25, jit: 200, corte: 1 }));
    t += 700;
    expect(s.informeDelOtro()).toEqual({ tardePct: 15, perdPct: 2, invPct: 25, corte: true, jitMs: 200, edadMs: 700, seq: 1 });
    // REV1220-7: cada informe que llega tiene su número (para no contar dos veces el mismo).
    oyente(armarControl({ s: "s", k: "rep", perd: 0, tarde: 0, kbps: 30 }));
    expect(s.informeDelOtro()!.seq).toBe(2);
    s.detener();
  });
});
