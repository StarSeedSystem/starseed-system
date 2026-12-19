/**
 * VOZ1217A (parte 3) · bordes de la voz primero: informes a medias, informes caducados, app antigua y reanudación.
 * Complementa voz-manda-1217. Sin red: enlace y códec falsos.
 */
import { describe, expect, it } from "vitest";
import { armarControlVideo, leerControlVideo } from "../paquete";
import {
  GuardiaVozOtro,
  SesionVideoDatos,
  VOZ_ESTABLE_S,
  VOZ_INFORME_CADUCA_MS,
  VOZ_SIN_INFORME_S,
  VOZ_TARDE_ESTABLE_PCT,
  VOZ_TARDE_PAUSA_PCT,
} from "../sesion-video";
import type { CodecVideo, CodificadorVideo, FabricaVideo, FrameCodificado, FuenteVideo, TransporteVideo } from "../tipos";

const ID = "llamada-1217";
const informe = (tarde: number, corte = false) => JSON.stringify({ t: "voz.c", s: ID, k: "rep", perd: 1, tarde, kbps: 6, ...(corte ? { corte: 1 } : {}) });
const S = VOZ_ESTABLE_S * 1000;
const MEDIO = (VOZ_TARDE_ESTABLE_PCT + VOZ_TARDE_PAUSA_PCT) / 2;

describe("GuardiaVozOtro · bordes", () => {
  it("un informe intermedio (entre estable y pausa) no cuenta como estable", () => {
    const g = new GuardiaVozOtro(0);
    for (let t = 0; t <= 2 * S; t += 2000) g.informe(t, { tarde: MEDIO, corte: false });
    expect(g.bloquea(2 * S)).toBe(true);
  });

  it("un informe intermedio reinicia la cuenta de estabilidad", () => {
    const g = new GuardiaVozOtro(0);
    for (let t = 0; t < S; t += 2000) g.informe(t, { tarde: 0, corte: false });
    g.informe(S - 1000, { tarde: MEDIO, corte: false });
    g.informe(S, { tarde: 0, corte: false });
    expect(g.bloquea(S)).toBe(true);
    for (let t = S + 2000; t <= 2 * S; t += 2000) g.informe(t, { tarde: 0, corte: false });
    expect(g.bloquea(2 * S)).toBe(false);
  });

  it("si los informes dejan de llegar, la estabilidad caduca y la pausa sigue", () => {
    const g = new GuardiaVozOtro(0);
    g.informe(0, { tarde: 0, corte: false });
    g.informe(2000, { tarde: 0, corte: false });
    expect(g.bloquea(2000 + VOZ_INFORME_CADUCA_MS + 1)).toBe(true);
    expect(g.bloquea(S + 2000)).toBe(true);
  });

  it("la app antigua (sin informes) sale a los N s, pero un «tarde» posterior la vuelve a pausar", () => {
    const g = new GuardiaVozOtro(0);
    expect(g.bloquea(VOZ_SIN_INFORME_S * 1000)).toBe(false);
    g.informe(VOZ_SIN_INFORME_S * 1000 + 100, { tarde: VOZ_TARDE_PAUSA_PCT, corte: false });
    expect(g.bloquea(VOZ_SIN_INFORME_S * 1000 + 100)).toBe(true);
  });
});

/* ───────────────────────── Sesión con carril compartido (solo-Bluetooth) ───────────────────────── */

function montar() {
  let t = 1000;
  const timers: Array<{ fn: () => void; ms: number; prox: number; vivo: boolean }> = [];
  const reloj = {
    ahora: () => t,
    cada(fn: () => void, ms: number) {
      const x = { fn, ms, prox: t + ms, vivo: true };
      timers.push(x);
      return () => {
        x.vivo = false;
      };
    },
  };
  const avanzar = (ms: number) => {
    const fin = t + ms;
    while (t < fin) {
      t = Math.min(fin, t + 10);
      for (const x of timers.slice()) while (x.vivo && x.prox <= t) { x.prox += x.ms; x.fn(); }
    }
  };
  const oyentes = new Set<(s: string) => void>();
  const salidos: string[] = [];
  let entrados = 0;
  const transporte: TransporteVideo = {
    enviar: (s) => { salidos.push(s); entrados += s.length; return "ok"; },
    enviarVideo: (s) => { salidos.push(s); entrados += s.length; return "ok"; },
    colaVozBytes: () => 0,
    colaVideoBytes: () => 0,
    bytesEntrados: () => entrados,
    ocupado: () => false,
    alRecibir: (cb) => { oyentes.add(cb); return () => void oyentes.delete(cb); },
    abierto: () => true,
    capacidadKbps: () => 400,
    mtu: () => 4000,
  };
  let capturas = 0;
  const fuente: FuenteVideo = { capturar: (w, h) => { capturas++; return { imagen: {}, w, h, ts: capturas * 100 }; }, cerrar: () => undefined };
  const codificador = (): CodificadorVideo => {
    let cb: (f: FrameCodificado) => void = () => undefined;
    return { configurar: () => undefined, codificar: (f, clave) => cb({ clave, bytes: new Uint8Array(5000).fill(3), ts: f.ts, w: f.w, h: f.h }), alSalir: (c) => { cb = c; }, cerrar: () => undefined };
  };
  const codecs: FabricaVideo = { codificables: () => ["vp8"], decodificables: () => ["vp8"], codificador: () => codificador(), decodificador: () => null };
  const sesion = new SesionVideoDatos({ idLlamada: ID, transporte, codecs, salida: null, reloj });
  sesion.iniciar();
  sesion.ponerFuente(fuente);
  const oir = (s: string) => oyentes.forEach((cb) => cb(s));
  oir(armarControlVideo({ s: ID, k: "hola", dec: ["vp8" as CodecVideo] }));
  const fragmentos = () => salidos.filter((s) => s.startsWith('{"t":"voz.v"'));
  const controles = () => salidos.map(leerControlVideo).filter((c) => c !== null).map((c) => c!.k);
  return { sesion, avanzar, oir, fragmentos, controles };
}

describe("sesión de vídeo · reanudación por voz estable", () => {
  it("al estabilizarse la voz tras una pausa avisa con «sigue»", () => {
    const m = montar();
    for (let s = 0; s < VOZ_ESTABLE_S + 2; s++) { m.oir(informe(0)); m.avanzar(1000); }
    m.oir(informe(60));
    m.avanzar(500);
    expect(m.controles()).toContain("pausa");
    for (let s = 0; s < VOZ_ESTABLE_S + 3; s++) { m.oir(informe(0)); m.avanzar(1000); }
    expect(m.sesion.estado().pausado).toBe(false);
    expect(m.controles()).toContain("sigue");
  });

  it("con informes a medias (voz regular) el vídeo no arranca", () => {
    const m = montar();
    for (let s = 0; s < VOZ_ESTABLE_S + 6; s++) { m.oir(informe(MEDIO)); m.avanzar(1000); }
    expect(m.sesion.estado().pausado).toBe(true);
    expect(m.fragmentos().length).toBe(0);
  });

  it("sin ningún informe en VOZ_SIN_INFORME_S s el vídeo sale (app antigua del otro lado)", () => {
    const m = montar();
    m.avanzar((VOZ_SIN_INFORME_S + 4) * 1000);
    expect(m.sesion.estado().pausado).toBe(false);
    expect(m.fragmentos().length).toBeGreaterThan(0);
  });
});
