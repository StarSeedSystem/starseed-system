/**
 * VID1220A · la pausa por «voz-tardia-otro» no puede quedarse pegada porque el otro tenga los temporizadores lentos.
 * La Mac con hueco=683 ms reproducía menos tramas de las que «debía» y el `inv` salía altísimo (y hasta `corte`) sin
 * que faltara voz: eso pausaba el vídeo de la tableta toda la llamada. `inv` mide lo que de verdad salió oculto o
 * vacío, no los tics que no llegaron a tiempo.
 */
import { describe, expect, it } from "vitest";
import { armarControl, armarPaqueteB, etiquetaLlamada, leerControl, type ControlVoz } from "../paquete";
import { SesionVozDatos, fabricaCodecsSimples, type TransporteVoz } from "../sesion";

interface Temporizador {
  fn: () => void;
  ms: number;
  prox: number;
  vivo: boolean;
}

function relojControlado(desde = 10_000) {
  let t = desde;
  const timers: Temporizador[] = [];
  return {
    timers,
    ahora: () => t,
    cada(fn: () => void, ms: number) {
      const x: Temporizador = { fn, ms, prox: t + ms, vivo: true };
      timers.push(x);
      return () => {
        x.vivo = false;
      };
    },
    avanzar(ms: number, correr: (x: Temporizador) => boolean = () => true) {
      const fin = t + ms;
      for (;;) {
        let prox = Infinity;
        for (const x of timers) if (x.vivo && x.prox <= fin) prox = Math.min(prox, x.prox);
        if (!Number.isFinite(prox)) break;
        t = Math.max(t, prox);
        for (const x of timers.slice()) {
          while (x.vivo && x.prox <= t) {
            x.prox += x.ms;
            if (correr(x)) x.fn();
          }
        }
      }
      t = fin;
    },
  };
}

describe("VID1220A · el audio inventado no cuenta los tics lentos como invención", () => {
  it("con la reproducción atrasada pero tramas reales en el búfer, el informe manda inv=0 y no corte", async () => {
    let oyente: (texto: string) => void = () => undefined;
    const enviados: string[] = [];
    const transporte: TransporteVoz = {
      enviar: (texto) => {
        enviados.push(texto);
        return "ok";
      },
      ocupado: () => false,
      alRecibir: (cb) => {
        oyente = cb;
        return () => undefined;
      },
      abierto: () => true,
      info: () => ({ tipo: "ble", cifrada: true }),
    };
    const reloj = relojControlado();
    const sesion = new SesionVozDatos({
      idLlamada: "s",
      transporte,
      audio: { iniciar: async () => true, reproducir: () => undefined, detener: () => undefined },
      codecs: fabricaCodecsSimples(),
      reloj,
    });
    await sesion.iniciar();
    oyente(armarControl({ s: "s", k: "hola", codecs: ["adpcm"], fmt: ["b1"] }));
    const paquete = armarPaqueteB({ etiqueta: etiquetaLlamada("s"), q: 0, cubre: 100, ts: reloj.ahora(), c: "adpcm", tramas: [], red: [] });
    expect(paquete).not.toBeNull();
    oyente(paquete!);
    const repro = reloj.timers.filter((x) => x.ms === 20)[1];
    expect(repro).toBeDefined();
    let reproducidas = 0;
    reloj.avanzar(1000, (x) => {
      if (x !== repro) return true;
      if (reproducidas >= 10) return false;
      reproducidas++;
      return true;
    });
    expect(reproducidas).toBe(10);
    const reps = enviados.map((t) => leerControl(t)).filter((c): c is ControlVoz => !!c && c.k === "rep");
    expect(reps.length).toBeGreaterThan(0);
    expect(reps.at(-1)!.inv).toBe(0);
    expect(reps.at(-1)!.corte).toBeUndefined();
    sesion.detener();
  });

  it("un vaciado real del búfer sí cuenta como audio inventado", async () => {
    let oyente: (texto: string) => void = () => undefined;
    const enviados: string[] = [];
    const transporte: TransporteVoz = {
      enviar: (texto) => {
        enviados.push(texto);
        return "ok";
      },
      ocupado: () => false,
      alRecibir: (cb) => {
        oyente = cb;
        return () => undefined;
      },
      abierto: () => true,
      info: () => ({ tipo: "ble", cifrada: true }),
    };
    const reloj = relojControlado();
    const sesion = new SesionVozDatos({
      idLlamada: "s",
      transporte,
      audio: { iniciar: async () => true, reproducir: () => undefined, detener: () => undefined },
      codecs: fabricaCodecsSimples(),
      reloj,
    });
    await sesion.iniciar();
    oyente(armarControl({ s: "s", k: "hola", codecs: ["adpcm"], fmt: ["b1"] }));
    for (const q of [0, 10]) {
      const paquete = armarPaqueteB({ etiqueta: etiquetaLlamada("s"), q, cubre: 10, ts: reloj.ahora(), c: "adpcm", tramas: [], red: [] });
      expect(paquete).not.toBeNull();
      oyente(paquete!);
    }
    reloj.avanzar(1000);
    const reps = enviados.map((t) => leerControl(t)).filter((c): c is ControlVoz => !!c && c.k === "rep");
    expect(reps.at(-1)!.inv).toBeGreaterThan(20);
    sesion.detener();
  });
});
