/**
 * VOZ1217A · en un enlace solo-Bluetooth la voz va antes que el vídeo ligero: el vídeo espera a que la voz del otro esté
 * estable, se pausa en cuanto su informe dice «tarde» y sale en trozos pequeños. Sin red: enlace y códec falsos.
 */
import { describe, expect, it } from "vitest";
import { armarControlVideo, leerControlVideo } from "../paquete";
import { GuardiaVozOtro, leerInformeVozOtro, SesionVideoDatos, VOZ_ESTABLE_S, VOZ_SIN_INFORME_S } from "../sesion-video";
import type { CodecVideo, CodificadorVideo, FabricaVideo, FrameCodificado, FuenteVideo, TransporteVideo } from "../tipos";

const ID = "llamada-1217";
const informe = (tarde: number, corte = false) => JSON.stringify({ t: "voz.c", s: ID, k: "rep", perd: 1, tarde, kbps: 6, ...(corte ? { corte: 1 } : {}) });

describe("leerInformeVozOtro", () => {
  it("lee tarde y corte del informe de voz de esta llamada", () => {
    expect(leerInformeVozOtro(informe(27), ID)).toEqual({ tarde: 27, corte: false });
    expect(leerInformeVozOtro(informe(2, true), ID)).toEqual({ tarde: 2, corte: true });
  });
  it("ignora otra llamada, otros controles y basura", () => {
    expect(leerInformeVozOtro(informe(27), "otra")).toBeNull();
    expect(leerInformeVozOtro('{"t":"voz.c","s":"llamada-1217","k":"ping"}', ID)).toBeNull();
    expect(leerInformeVozOtro("{no es json", ID)).toBeNull();
  });
});

/** Informes buenos cada 2 s desde `desde` hasta `hasta` (como los manda la voz del otro). */
function buenos(g: GuardiaVozOtro, desde: number, hasta: number, tarde = 0): void {
  for (let t = desde; t <= hasta; t += 2000) g.informe(t, { tarde, corte: false });
}

describe("GuardiaVozOtro", () => {
  it("empieza quieta y arranca tras N s de voz estable", () => {
    const g = new GuardiaVozOtro(0);
    expect(g.bloquea(0)).toBe(true);
    buenos(g, 1000, 1000 + VOZ_ESTABLE_S * 1000 - 2000);
    expect(g.bloquea(1000 + VOZ_ESTABLE_S * 1000 - 100)).toBe(true);
    buenos(g, 1000 + VOZ_ESTABLE_S * 1000, 1000 + VOZ_ESTABLE_S * 1000);
    expect(g.bloquea(1000 + VOZ_ESTABLE_S * 1000)).toBe(false);
  });
  it("sin ningún informe en mucho tiempo (app antigua) deja salir el vídeo", () => {
    const g = new GuardiaVozOtro(0);
    expect(g.bloquea(VOZ_SIN_INFORME_S * 1000 - 1)).toBe(true);
    expect(g.bloquea(VOZ_SIN_INFORME_S * 1000)).toBe(false);
  });
  it("se pausa en cuanto la voz llega tarde y no vuelve hasta otros N s estables", () => {
    const g = new GuardiaVozOtro(0);
    const S = VOZ_ESTABLE_S * 1000;
    buenos(g, 0, S);
    expect(g.bloquea(S)).toBe(false);
    g.informe(S + 500, { tarde: 40, corte: false });
    expect(g.bloquea(S + 500)).toBe(true);
    const t0 = S + 2000;
    buenos(g, t0, t0 + S - 2000);
    expect(g.bloquea(t0 + S - 1000)).toBe(true);
    buenos(g, t0 + S, t0 + S);
    expect(g.bloquea(t0 + S)).toBe(false);
  });
  it("«corte» (inventado alto) también pausa, aunque lo tardío sea bajo", () => {
    const g = new GuardiaVozOtro(0);
    buenos(g, 0, VOZ_ESTABLE_S * 1000);
    expect(g.bloquea(VOZ_ESTABLE_S * 1000)).toBe(false);
    g.informe(VOZ_ESTABLE_S * 1000 + 100, { tarde: 1, corte: true });
    expect(g.bloquea(VOZ_ESTABLE_S * 1000 + 100)).toBe(true);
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
  return { sesion, avanzar, oir, fragmentos, controles, capturas: () => capturas };
}

describe("sesión de vídeo con la voz primero", () => {
  it("no captura ni manda vídeo mientras la voz del otro no esté estable", () => {
    const m = montar();
    m.avanzar(4000);
    expect(m.sesion.conReparto).toBe(true);
    expect(m.capturas()).toBe(0);
    expect(m.fragmentos().length).toBe(0);
    expect(m.sesion.estado().pausado).toBe(true);
  });

  it("con voz estable el vídeo sale en trozos de ≤ 1 KiB", () => {
    const m = montar();
    for (let s = 0; s < VOZ_ESTABLE_S + 4; s++) {
      m.oir(informe(0));
      m.avanzar(1000);
    }
    const f = m.fragmentos();
    expect(f.length).toBeGreaterThan(0);
    expect(Math.max(...f.map((x) => x.length))).toBeLessThanOrEqual(1024);
  });

  it("el informe del otro con voz tarde pausa el vídeo y avisa con «pausa»", () => {
    const m = montar();
    for (let s = 0; s < VOZ_ESTABLE_S + 2; s++) {
      m.oir(informe(0));
      m.avanzar(1000);
    }
    expect(m.sesion.estado().pausado).toBe(false);
    m.oir(informe(60));
    m.avanzar(500);
    expect(m.sesion.estado().pausado).toBe(true);
    expect(m.controles()).toContain("pausa");
    const antes = m.fragmentos().length;
    m.oir(informe(60));
    m.avanzar(3000);
    expect(m.fragmentos().length).toBe(antes);
  });
});
