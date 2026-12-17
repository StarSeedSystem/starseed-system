/**
 * SIM1216 · banco de simulación — flujos en tiempo real: voz en vivo, vídeo en vivo y pantalla compartida.
 * Piezas REALES: paquetes de voz (`armarPaquete`/`armarPaqueteB` y sus lectores), `BufferJitter`, `ColaSalidaVoz`, códec ADPCM,
 * `fragmentar`/`ReensambladorVideo`/`leerFragmento`, `planificarVias` (escalera vídeo → voz → paramétrico).
 * El cable es discreto (sin relojes reales): números de PRUEBA, nunca medidos en un aparato.
 */
import { describe, expect, it } from "vitest";
import { codificarAdpcm, decodificarAdpcm, MUESTRAS_TRAMA, relacionSenalRuido } from "@/lib/llamadas/voz-datos/codec";
import { armarPaquete, armarPaqueteB, etiquetaLlamada, leerPaquete, leerPaqueteB } from "@/lib/llamadas/voz-datos/paquete";
import { BufferJitter } from "@/lib/llamadas/voz-datos/jitter";
import { ColaSalidaVoz } from "@/lib/llamadas/voz-datos/cola-salida";
import { armarFragmento, fragmentar, leerFragmento, ReensambladorVideo, ESPERA_FRAGMENTOS_MS, type FragmentoVideo } from "@/lib/llamadas/video-datos/paquete";
import { aleatorioConSemilla, bytesDePrueba, llegadasPorCable } from "./banco-simulacion-arnes";

/* ══════════════════════════ VOZ EN VIVO ══════════════════════════ */

const MS_TRAMA = 20;
const TRAMAS_POR_PAQUETE = 3; // 60 ms por paquete (valor de prueba)

/** Una señal de voz de prueba (suma de dos senos) en tramas de 20 ms. */
function tramasPcm(n: number): Int16Array[] {
  const out: Int16Array[] = [];
  for (let t = 0; t < n; t++) {
    const p = new Int16Array(MUESTRAS_TRAMA);
    for (let i = 0; i < MUESTRAS_TRAMA; i++) {
      const k = t * MUESTRAS_TRAMA + i;
      p[i] = Math.round(9000 * Math.sin((2 * Math.PI * 220 * k) / 16000) + 4000 * Math.sin((2 * Math.PI * 660 * k) / 16000));
    }
    out.push(p);
  }
  return out;
}

/** Simula una llamada de `ms` ms de voz por un cable defectuoso y devuelve lo que el receptor logra reproducir. */
function llamadaDeVoz(ms: number, cable: Parameters<typeof llegadasPorCable>[1], semilla: number) {
  const nTramas = Math.floor(ms / MS_TRAMA);
  const pcm = tramasPcm(nTramas);
  const codificadas = pcm.map((p) => codificarAdpcm(p));
  const envios: Array<{ salidaMs: number; dato: string }> = [];
  for (let q = 0; q < nTramas; q += TRAMAS_POR_PAQUETE) {
    const tramas = codificadas.slice(q, q + TRAMAS_POR_PAQUETE);
    envios.push({ salidaMs: (q + tramas.length) * MS_TRAMA, dato: armarPaquete({ s: "llamada-sim", q, ts: q * MS_TRAMA, c: "adpcm", f: MS_TRAMA, tramas }) });
  }
  const llegadas = llegadasPorCable(envios, cable, semilla);
  const jitter = new BufferJitter();
  const reproducidas: Array<{ pcm: Int16Array; oculta: boolean }> = [];
  let i = 0;
  const fin = ms + 600;
  let paquetesLeidos = 0;
  for (let reloj = 0; reloj <= fin; reloj += MS_TRAMA) {
    while (i < llegadas.length && llegadas[i].llegadaMs <= reloj) {
      const p = leerPaquete(llegadas[i].dato);
      if (p) {
        paquetesLeidos++;
        jitter.llegada(llegadas[i].llegadaMs, p.q);
        p.tramas.forEach((b, k) => jitter.meter(p.q + k, decodificarAdpcm(b, MUESTRAS_TRAMA)));
      }
      i++;
    }
    const s = jitter.sacar();
    if (s) reproducidas.push(s);
  }
  return { pcm, jitter, reproducidas, paquetesLeidos, llegadas: llegadas.length, enviados: envios.length };
}

describe("SIM1216 · voz en vivo: cable sano", () => {
  it("sin fallos: ninguna trama inventada salvo el vaciado final al acabar el flujo, todo en orden y el audio decodificado se parece al original (SNR > 10 dB, ADPCM)", () => {
    const r = llamadaDeVoz(3000, { latenciaMs: 20 }, 1);
    const reales = r.reproducidas.filter((x) => !x.oculta);
    // Al acabar el flujo el búfer se vacía una vez (1 trama tapada con fundido): no es pérdida de red.
    expect(r.jitter.estadisticas().ocultadas).toBeLessThanOrEqual(1);
    expect(r.jitter.estadisticas().perdidas).toBe(0);
    expect(reales.length).toBe(Math.floor(3000 / MS_TRAMA));
    // El audio decodificado es el original: la tira de tramas reales empieza en la trama 0.
    const snr = relacionSenalRuido(r.pcm[0], reales[0].pcm);
    expect(snr).toBeGreaterThan(10);
  });
});

describe("SIM1216 · voz en vivo: pérdida, jitter, reordenación y duplicados", () => {
  for (const perdida of [0.05, 0.2, 0.5]) {
    it(`pérdida ${Math.round(perdida * 100)} % de paquetes: se tapa con fundido (nunca silencio seco) y la pérdida medida es del orden de la inyectada`, () => {
      const r = llamadaDeVoz(8000, { perdida, latenciaMs: 25, jitterMs: 10 }, 21);
      const est = r.jitter.estadisticas();
      expect(r.llegadas).toBeLessThan(r.enviados);
      expect(est.ocultadas).toBeGreaterThan(0);
      // Lo que el receptor dice haber perdido está dentro de ±15 puntos de lo inyectado (el cable pierde PAQUETES de 3 tramas).
      expect(Math.abs(r.jitter.perdidaPct() - perdida * 100)).toBeLessThan(15);
      // Cada trama oculta es un fundido de la anterior: nunca más fuerte que la última real.
      const maxReal = Math.max(...r.reproducidas.filter((x) => !x.oculta).map((x) => Math.max(...Array.from(x.pcm, Math.abs))));
      for (const x of r.reproducidas.filter((y) => y.oculta)) expect(Math.max(...Array.from(x.pcm, Math.abs))).toBeLessThanOrEqual(maxReal);
    });
  }

  it("jitter fuerte (0–120 ms) + reordenación 30 %: el objetivo del búfer sube pero siempre queda entre 60 y 200 ms", () => {
    const r = llamadaDeVoz(10_000, { latenciaMs: 30, jitterMs: 120, reordenar: 0.3, retrasoReordenMs: 80 }, 5);
    const est = r.jitter.estadisticas();
    expect(est.objetivoMs).toBeGreaterThanOrEqual(60);
    expect(est.objetivoMs).toBeLessThanOrEqual(200);
    expect(est.reordenadas + est.tardias).toBeGreaterThan(0);
    expect(est.recibidas).toBeGreaterThan(0);
  });

  it("duplicados 50 %: el búfer los descarta (cada trama suena una sola vez)", () => {
    const r = llamadaDeVoz(4000, { latenciaMs: 20, duplicar: 0.5 }, 9);
    const est = r.jitter.estadisticas();
    expect(est.duplicadas + est.tardias).toBeGreaterThan(5);
    expect(r.reproducidas.filter((x) => !x.oculta).length).toBeLessThanOrEqual(Math.floor(4000 / MS_TRAMA));
  });
});

describe("SIM1216 · voz en vivo: formato compacto b1 con redundancia", () => {
  it("un paquete b1 pierde menos voz que el plano: la redundancia repite las tramas del paquete anterior y recupera un paquete perdido", () => {
    const etiqueta = etiquetaLlamada("llamada-sim");
    const tramas = tramasPcm(12).map((p) => codificarAdpcm(p));
    const paq = (q: number) => armarPaqueteB({
      etiqueta, q, cubre: 3, ts: q * 20, c: "adpcm",
      tramas: [0, 1, 2].map((k) => ({ q: q + k, n: 1, bytes: tramas[q + k] })),
      red: q >= 3 ? [{ q: q - 1, n: 1, bytes: tramas[q - 1] }] : [],
    });
    const textos = [0, 3, 6, 9].map(paq);
    expect(textos.every((t) => typeof t === "string")).toBe(true);
    // Se pierde el paquete q=3 (tramas 3,4,5): la redundancia del paquete 6 trae la trama 5.
    const llegaron = [textos[0]!, textos[2]!, textos[3]!].map((t) => leerPaqueteB(t));
    expect(llegaron.every((p) => p !== null)).toBe(true);
    const recuperadas = new Set<number>();
    for (const p of llegaron) {
      for (const t of p!.tramas) recuperadas.add(t.q);
      for (const t of p!.red) recuperadas.add(t.q);
    }
    expect(recuperadas.has(5)).toBe(true);
    expect(recuperadas.has(3)).toBe(false);
    expect(recuperadas.has(4)).toBe(false);
  });

  it("un paquete que no es de voz, truncado o con bytes alterados se rechaza con null (dato del otro aparato: nada se da por bueno)", () => {
    const valido = armarPaquete({ s: "x", q: 0, ts: 0, c: "adpcm", f: 20, tramas: [new Uint8Array(40).fill(7)] });
    expect(leerPaquete(valido)).not.toBeNull();
    expect(leerPaquete(valido.slice(0, valido.length - 12))).toBeNull();
    expect(leerPaquete('{"t":"voz.p","s":"x","q":-1,"c":"adpcm","f":20,"d":"AAAA"}')).toBeNull();
    expect(leerPaquete('{"t":"voz.p","s":"x","q":0,"c":"opus","f":20,"d":"@@@"}')).toBeNull();
    expect(leerPaqueteB('{"t":"voz.b","d":"AAAA"}')).toBeNull();
  });
});

describe("SIM1216 · voz en vivo: cola de salida con el medio estrecho", () => {
  it("con un medio que no da el ancho, la cola nunca pasa de 240 ms y tira lo MÁS VIEJO (la voz de ahora importa más que la de hace un segundo)", () => {
    const cola = new ColaSalidaVoz({ maxMs: 240, msTrama: 20 });
    let tiradas = 0;
    for (let q = 0; q < 100; q++) tiradas += cola.encolar({ q, ts: q * 20, n: 1, bytes: new Uint8Array(10), silencio: false });
    expect(cola.unidadesEnCola).toBeLessThanOrEqual(12);
    expect(tiradas).toBeGreaterThan(80);
    expect(cola.mirar()[0].q).toBeGreaterThanOrEqual(88);
    expect(cola.descartadas).toBe(tiradas);
  });
});

/* ══════════════════════════ VÍDEO Y PANTALLA ══════════════════════════ */

const PREFIJO = { s: "video-sim" };

function framesDePrueba(n: number, bytesClave: number, bytesDif: number, cadaClave = 10) {
  return Array.from({ length: n }, (_, q) => {
    const clave = q % cadaClave === 0;
    return { q, clave, bytes: bytesDePrueba(clave ? bytesClave : bytesDif, 100 + q), ts: q * 66, w: 320, h: 240 };
  });
}

function emitirVideo(frames: ReturnType<typeof framesDePrueba>, mtu: number) {
  const envios: Array<{ salidaMs: number; dato: string }> = [];
  for (const f of frames) {
    const frs = fragmentar(PREFIJO.s, f.q, "h264", { clave: f.clave, bytes: f.bytes, ts: f.ts, w: f.w, h: f.h }, mtu);
    if (!frs) throw new Error("fotograma demasiado grande para ese MTU");
    for (const fr of frs) envios.push({ salidaMs: f.q * 66, dato: armarFragmento(fr) });
  }
  return envios;
}

function recibirVideo(llegadas: Array<{ llegadaMs: number; dato: string }>, tamper?: (t: string, n: number) => string) {
  const re = new ReensambladorVideo();
  const entregados: Array<{ q: number; clave: boolean; bytes: Uint8Array }> = [];
  let perdidas = 0;
  let n = 0;
  for (const l of llegadas) {
    const texto = tamper ? tamper(l.dato, n++) : l.dato;
    const fr = leerFragmento(texto);
    if (!fr) continue;
    const r = re.meter(fr, l.llegadaMs);
    if (r.tipo === "frame") entregados.push({ q: r.q, clave: r.frame.clave, bytes: r.frame.bytes });
    if (r.tipo === "perdida") perdidas++;
  }
  const ultimo = llegadas.length ? llegadas[llegadas.length - 1].llegadaMs : 0;
  const c = re.caducar(ultimo + ESPERA_FRAGMENTOS_MS + 1);
  if (c.tipo === "perdida") perdidas++;
  return { entregados, perdidas, reensamblador: re };
}

describe("SIM1216 · vídeo en vivo y pantalla compartida: fragmentación por MTU", () => {
  it("MTU de 200 B (mínimo del código): un fotograma de 3 KB se parte en ≥ 15 fragmentos y se rehace byte a byte", () => {
    const f = framesDePrueba(1, 3000, 0)[0];
    const frs = fragmentar(PREFIJO.s, 0, "h264", { clave: true, bytes: f.bytes, ts: 0, w: 320, h: 240 }, 200)!;
    expect(frs.length).toBeGreaterThanOrEqual(15);
    expect(frs.every((x) => x.datos.length <= 200)).toBe(true);
    const r = recibirVideo(llegadasPorCable(envios(frs), { latenciaMs: 5 }));
    expect(r.entregados.length).toBe(1);
    expect(Buffer.from(r.entregados[0].bytes).equals(Buffer.from(f.bytes))).toBe(true);
  });

  it("un fotograma que pasaría de 64 fragmentos con ese MTU se rechaza (null): no se manda a medias", () => {
    expect(fragmentar("x", 0, "h264", { clave: true, bytes: new Uint8Array(200 * 65), ts: 0, w: 320, h: 240 }, 200)).toBeNull();
  });
});

function envios(frs: FragmentoVideo[]) {
  return frs.map((fr) => ({ salidaMs: 0, dato: armarFragmento(fr) }));
}

describe("SIM1216 · vídeo en vivo y pantalla compartida: pérdida, reordenación y duplicados", () => {
  const frames = framesDePrueba(30, 6000, 1500);

  it("cable sano: los 30 fotogramas llegan completos, en orden e idénticos", () => {
    const r = recibirVideo(llegadasPorCable(emitirVideo(frames, 1200), { latenciaMs: 10 }));
    expect(r.entregados.map((x) => x.q)).toEqual(frames.map((f) => f.q));
    expect(r.entregados.every((x, i) => Buffer.from(x.bytes).equals(Buffer.from(frames[i].bytes)))).toBe(true);
    expect(r.perdidas).toBe(0);
  });

  it("reordenación 40 % + jitter + duplicados 30 %: se reensambla igual, sin repetir ni saltarse fotogramas", () => {
    const r = recibirVideo(llegadasPorCable(emitirVideo(frames, 1200), { latenciaMs: 10, jitterMs: 25, reordenar: 0.4, retrasoReordenMs: 30, duplicar: 0.3 }, 3));
    const qs = r.entregados.map((x) => x.q);
    expect(new Set(qs).size).toBe(qs.length);
    expect([...qs].sort((a, b) => a - b)).toEqual(qs);
    // Con reordenación fuerte puede haber algún fotograma perdido por llegar tras el siguiente: debe quedar dicho (perdida) y lo entregado ser fiel.
    for (const x of r.entregados) expect(Buffer.from(x.bytes).equals(Buffer.from(frames[x.q].bytes))).toBe(true);
    expect(qs.length).toBeGreaterThan(20);
  });

  for (const perdida of [0.05, 0.2, 0.5]) {
    it(`pérdida ${Math.round(perdida * 100)} % de fragmentos: lo entregado es fiel; lo roto se declara «perdida» (se pide un fotograma clave) y NUNCA se entrega un diferencial sin su base`, () => {
      const r = recibirVideo(llegadasPorCable(emitirVideo(frames, 1200), { perdida, latenciaMs: 10 }, 77));
      for (const x of r.entregados) expect(Buffer.from(x.bytes).equals(Buffer.from(frames[x.q].bytes))).toBe(true);
      expect(r.entregados.length).toBeLessThan(frames.length);
      expect(r.perdidas).toBeGreaterThan(0);
      // Tras cada hueco, el primer entregado es un fotograma clave.
      let previo = -1;
      for (const x of r.entregados) {
        if (previo >= 0 && x.q !== previo + 1) expect(x.clave).toBe(true);
        previo = x.q;
      }
    });
  }

  it("fragmentos en trozos que NO llegan: pasado ESPERA_FRAGMENTOS_MS el reensamblador da el fotograma por perdido y exige un clave", () => {
    const frs = fragmentar(PREFIJO.s, 1, "h264", { clave: false, bytes: bytesDePrueba(4000, 1), ts: 0, w: 320, h: 240 }, 1200)!;
    const re = new ReensambladorVideo();
    re.meter(leerFragmento(armarFragmento({ ...fragmentar(PREFIJO.s, 0, "h264", { clave: true, bytes: bytesDePrueba(800, 2), ts: 0, w: 320, h: 240 }, 1200)![0] }))!, 0);
    re.meter(frs[0], 100);
    expect(re.caducar(100 + ESPERA_FRAGMENTOS_MS - 1).tipo).toBe("nada");
    expect(re.caducar(100 + ESPERA_FRAGMENTOS_MS).tipo).toBe("perdida");
    expect(re.necesitaClave).toBe(true);
  });
});

describe("SIM1216 · vídeo y pantalla: salto malicioso", () => {
  it("fragmento con JSON o campos alterados se descarta (leerFragmento → null) y el fotograma queda perdido, no corrupto", () => {
    const frames = framesDePrueba(6, 3000, 800);
    const alterar = (t: string, n: number) => (n === 4 ? t.replace('"n":', '"n":99,"x":') : n === 7 ? t.slice(0, 60) : t);
    const r = recibirVideo(llegadasPorCable(emitirVideo(frames, 1200), { latenciaMs: 5 }), alterar);
    for (const x of r.entregados) expect(Buffer.from(x.bytes).equals(Buffer.from(frames[x.q].bytes))).toBe(true);
  });

  it("LÍMITE CONOCIDO (no modelado en esta capa): un salto que cambia solo los bytes de imagen dentro del base64 de un fragmento NO se detecta aquí — el vídeo no lleva suma de comprobación propia; la integridad la da el cifrado del enlace (AES-GCM de la sesión)", () => {
    const frames = framesDePrueba(1, 2000, 0);
    const envs = emitirVideo(frames, 1200);
    const alterados = envs.map((e, i) => (i === 0 ? { ...e, dato: e.dato.replace(/"d":"(.)(.)/, (_m, a: string, b: string) => `"d":"${b}${a === "A" ? "B" : "A"}`) } : e));
    const r = recibirVideo(llegadasPorCable(alterados, { latenciaMs: 1 }));
    // Documentado: el fotograma se entrega (alterado). Si algún día se añade un hash por fotograma, este caso debe pasar a «detectado».
    expect(r.entregados.length === 0 || !Buffer.from(r.entregados[0].bytes).equals(Buffer.from(frames[0].bytes))).toBe(true);
  });
});

describe("SIM1216 · el generador de pruebas es repetible", () => {
  it("la misma semilla da las mismas llegadas", () => {
    const a = llegadasPorCable([{ salidaMs: 0, dato: "a" }, { salidaMs: 20, dato: "b" }], { perdida: 0.3, jitterMs: 10 }, 5);
    const b = llegadasPorCable([{ salidaMs: 0, dato: "a" }, { salidaMs: 20, dato: "b" }], { perdida: 0.3, jitterMs: 10 }, 5);
    expect(a).toEqual(b);
    expect(aleatorioConSemilla(3)()).toBe(aleatorioConSemilla(3)());
  });
});
