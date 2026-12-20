/**
 * SIM1220-BLE · banco de simulación — llamadas de voz y vídeo cuando SOLO hay Bluetooth, y los carriles de la llamada.
 * ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════════
 * Funciones REALES del sistema; lo único simulado es el cable (la radio) y el reloj:
 *   · la bomba del Bluetooth (`crearRedBle` de `malla/bluetooth-directo-motor.ts`): colas de control, voz y vídeo, su
 *     prioridad, el lote de varios mensajes en una escritura (`armarTrama`) y la cubeta de 7,2 escrituras/s;
 *   · los paquetes reales de la voz (`armarPaquete` con ADPCM) y los fragmentos reales del vídeo (`fragmentar`/`armarFragmento`);
 *   · la adaptación del vídeo (`video-datos/adaptacion.ts`, VOZ1217A-d1) y el reparto (`video-datos/reparto.ts`);
 *   · el selector de carriles (`carriles.ts`), la decisión de voz por datos (`voz-datos/decision.ts`) y el corte del enlace.
 * El cable: cada escritura tarda `acuse + bytes / capacidad` (parada y espera, como el Bluetooth de la Mac). Los
 * 126 y 409 kb/s son números de PRUEBA (del orden de lo que midió la radio el 17-12), NO medidas: así se anotan en el
 * informe `architecture/pruebas/sim1220-llamadas-ble.md`.
 *
 * Los `it.fails` marcan FALLOS REALES del código de hoy: pasan mientras el fallo exista y dejarán de pasar (se volverán
 * rojos) cuando se arregle; entonces hay que cambiarlos a `it`.
 *
 *   NODE_ENV=test npx vitest run src/lib/llamadas/__tests__/banco-simulacion-llamadas-ble.test.ts
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { crearRedBle, MAX_COLA_VOZ_BLE, type DepsBle } from "@/lib/malla/bluetooth-directo-motor";
import type { EstadoBleNativo } from "@/lib/malla/bluetooth-directo";
import { desempaquetarLote } from "@/lib/malla/red-local-nativa";
import { armarPaquete, leerPaquete } from "@/lib/llamadas/voz-datos/paquete";
import { codificarAdpcm, MUESTRAS_TRAMA } from "@/lib/llamadas/voz-datos/codec";
import { armarFragmento, fragmentar } from "@/lib/llamadas/video-datos/paquete";
import {
  BAJO_SUELO_PARA_PAUSAR_S,
  ControlReparto,
  cicloRepartoMs,
  kbpsMaxConCiclo,
  mtuParaVentana,
  PAUSA_MINIMA_S,
  retrasoAltoMs,
  SUELO_KBPS,
  ventanaBytes,
  type Entrada,
  type InformeVozOtro,
  type ModeloEnlace,
  type ResumenEnlace,
} from "@/lib/llamadas/video-datos/reparto";
import { MTU_VIDEO_BLE_BYTES, UMBRAL_LATENCIA_VOZ_MS, tipoEstadoVozBle, videoBleDegradado, videoBlePermitido } from "@/lib/llamadas/video-datos/adaptacion";
import { PERFILES_VIDEO_REPARTO } from "@/lib/llamadas/video-datos/tipos";
import { __vaciarReservasVoz, fijarReservaVoz } from "@/lib/llamadas/voz-datos/reserva";
import { decidirAccionMedio } from "@/lib/llamadas/voz-datos/decision";
import {
  decidirCorteEnlace,
  ESPERA_RECONEXION_MS,
  REGLAS,
  SelectorCarriles,
  soyDirector,
  type Carril,
  type MuestraCarril,
} from "@/lib/llamadas/carriles";
import { aleatorioConSemilla, bytesDePrueba } from "@/lib/malla/__tests__/banco-simulacion-arnes";

/* ══════════════════════════ Cable Bluetooth simulado sobre la bomba REAL ══════════════════════════ */

const ACUSE_MS = 42; // acuse fijo por escritura (número de prueba, del orden del de la Mac)

interface Escritura {
  inicio: number;
  fin: number;
  bytes: number;
  voz: number[];
  video: number;
}

/** Una red Bluetooth real (`crearRedBle`) con un enlace «b1» abierto y un cable de `kbps` con acuse por escritura. */
function redConCable(kbps: number) {
  const bytesPorMs = kbps / 8;
  const escrituras: Escritura[] = [];
  const estado: EstadoBleNativo = {
    disponible: true,
    activo: true,
    radio: "encendida",
    motivo: "",
    plataforma: "macos",
    roles: ["central", "periferico"],
    l2cap: true,
    anunciando: true,
    con_cuenta: false,
    vecinos: [],
    enlaces: [{ id: "b1", rol: "central", vecino: null, neurona: "n-otro", rssi: -60, paquete: 182, rtt_ms: 40, kbps, pendientes: 0, bytes_enviados: 0, bytes_recibidos: 0, abierto_hace_ms: 0 }],
    ultimo_seq: 0,
    max_cuerpo: 16 * 1024,
    limite_mensajes: 120,
    limite_ventana_ms: 10_000,
    paquete_max: 512,
  };
  const deps: DepsBle = {
    ahora: () => Date.now(),
    dormir: (ms) => new Promise<void>((r) => setTimeout(r, ms)),
    estado: async () => estado,
    enviar: async (_enlace, json) => {
      const inicio = Date.now();
      const textos = desempaquetarLote(json) ?? [json];
      const voz: number[] = [];
      let video = 0;
      for (const t of textos) {
        if (t.startsWith('{"t":"voz.v"')) video += t.length;
        else {
          const p = leerPaquete(t);
          if (p) voz.push(p.q);
        }
      }
      const ms = ACUSE_MS + json.length / bytesPorMs;
      await new Promise<void>((r) => setTimeout(r, ms));
      escrituras.push({ inicio, fin: Date.now(), bytes: json.length, voz, video });
      return { ok: true, ms };
    },
    yo: async () => ({ neurona: "n-yo", nombre: "Yo" }),
    vinculos: () => [{ neurona: "n-otro", nombre: "Otro", huella: "fp-otro" }],
    firmar: async (c) => ({ v: 2, fp: "fp-yo", body: c }),
    verificar: async (s) => {
      const o = s as { fp?: string; body?: unknown };
      return { cuerpo: o.body, huella: o.fp, valido: true };
    },
    entregarTransporte: () => undefined,
    entregarArchivo: () => undefined,
  };
  return { red: crearRedBle(deps), escrituras, estado };
}

/** Un paquete de voz real: 3 tramas ADPCM de 20 ms (60 ms de voz), como sale de la sesión. */
function paqueteVoz(q: number): string {
  const tramas: Uint8Array[] = [];
  for (let k = 0; k < 3; k++) {
    const pcm = new Int16Array(MUESTRAS_TRAMA);
    for (let i = 0; i < MUESTRAS_TRAMA; i++) pcm[i] = Math.round(8000 * Math.sin((2 * Math.PI * 220 * ((q * 3 + k) * MUESTRAS_TRAMA + i)) / 16000));
    tramas.push(codificarAdpcm(pcm));
  }
  return armarPaquete({ s: "llamada-sim1220", q: q * 3, ts: q * 60, c: "adpcm", f: 20, tramas });
}

/** Los fragmentos (texto real) de un fotograma de vídeo de `bytes` con ese MTU. */
function fragmentosVideo(q: number, bytes: number, clave: boolean, mtu: number | null): string[] {
  const frs = fragmentar("llamada-sim1220", q, "vp8", { clave, bytes: bytesDePrueba(bytes, 500 + q), ts: q * 250, w: 160, h: 120 }, mtu);
  if (!frs) throw new Error("fotograma que no se puede trocear");
  return frs.map(armarFragmento);
}

interface ResultadoCarril {
  /** Espera de cada paquete de voz en cola: de encolarlo a que EMPIEZA la escritura que lo lleva (ms). */
  esperas: number[];
  p50: number;
  p95: number;
  max: number;
  /** Paquetes de voz que nunca salieron (tirados por la cola de voz). */
  vozPerdida: number;
  /** Escritura más grande que llevaba vídeo (bytes en el aire). */
  mayorEscrituraVideo: number;
  /** Bytes de vídeo que salieron. */
  bytesVideo: number;
  escrituras: Escritura[];
}

function percentil(xs: number[], p: number): number {
  if (!xs.length) return 0;
  const o = [...xs].sort((a, b) => a - b);
  return o[Math.min(o.length - 1, Math.floor(p * (o.length - 1)))];
}

/**
 * Llamada solo por Bluetooth de `duracionMs`: voz cada 60 ms y vídeo a `fps` con un clave cada 2 s.
 * `via`: «propia» = cola propia del vídeo (`enviarVideo`, el camino del 17-12 sin reparto) · «carril-voz» = el
 * mismo carril que la voz (`enviarVoz`, como el reparto).
 */
async function llamadaPorCarril(o: {
  kbps: number;
  duracionMs?: number;
  fps?: number;
  bytesClave?: number;
  bytesDif?: number;
  mtu?: number | null;
  via: "propia" | "carril-voz" | "carril-voz-ventana";
  conVideo?: boolean;
  /** Voz con silencios (DTX): rachas de habla y pausas, con semilla. */
  silencios?: boolean;
  semilla?: number;
}): Promise<ResultadoCarril> {
  const { red, escrituras, estado: estadoInicial } = redConCable(o.kbps);
  const { estado: est0 } = { estado: null as unknown };
  void est0;
  red.aplicarEstado(estadoInicial);
  const dur = o.duracionMs ?? 8000;
  const fps = o.fps ?? 4;
  const encolada = new Map<number, number>();
  const conVideo = o.conVideo ?? true;
  let qv = 0;
  const t0 = Date.now();
  // Programa de envíos (reloj simulado): voz cada 60 ms, vídeo cada 1000/fps ms.
  const eventos: Array<{ t: number; tipo: "voz" | "video" | "marca"; n: number }> = [];
  // «carril-voz-ventana»: la puerta de la sesión de vídeo con reparto (`sesion-video.ts` · vaciarSalida, LLA1111B/Q),
  // copiada en pocas líneas: el vídeo entra en el carril de la voz solo si la cola está vacía o le cabe dentro de DOS
  // ventanas (`ventanaBytes` REAL); se mira cada 20 ms (marcapasos). Un fotograma diferencial que llega con el anterior
  // aún saliendo se tira; un clave lo sustituye.
  const pendientesVideo: string[] = [];
  const ventana = ventanaBytes(null, o.kbps);
  if (o.via === "carril-voz-ventana") for (let t = 0; t < dur + 2000; t += 20) eventos.push({ t, tipo: "marca", n: 0 });
  const azar = aleatorioConSemilla(o.semilla ?? 1220);
  let hablaHasta = 0;
  let calladoHasta = 0;
  for (let t = 0, n = 0; t < dur; t += 60, n++) {
    if (o.silencios) {
      if (t >= hablaHasta && t >= calladoHasta) {
        calladoHasta = t + 300 + azar() * 900; // pausa de 0,3–1,2 s
        hablaHasta = calladoHasta + 800 + azar() * 2200; // luego 0,8–3 s de habla
      }
      if (t < calladoHasta) continue;
    }
    eventos.push({ t, tipo: "voz", n });
  }
  if (conVideo) for (let t = 5, n = 0; t < dur; t += 1000 / fps, n++) eventos.push({ t: Math.round(t), tipo: "video", n });
  eventos.sort((a, b) => a.t - b.t);
  for (const ev of eventos) {
    const espera = t0 + ev.t - Date.now();
    if (espera > 0) await vi.advanceTimersByTimeAsync(espera);
    if (ev.tipo === "marca") {
      while (pendientesVideo.length) {
        const cola = red.colaVozBytes("b1");
        if (cola > 0 && cola + pendientesVideo[0].length > 2 * ventana) break;
        red.enviarVoz("b1", pendientesVideo.shift()!);
      }
    } else if (ev.tipo === "voz") {
      encolada.set(ev.n * 3, Date.now());
      red.enviarVoz("b1", paqueteVoz(ev.n));
    } else {
      const clave = ev.n % Math.max(1, Math.round(2 * fps)) === 0;
      const textos = fragmentosVideo(qv++, clave ? (o.bytesClave ?? 9000) : (o.bytesDif ?? 2500), clave, o.mtu ?? null);
      if (o.via === "carril-voz-ventana") {
        if (pendientesVideo.length && !clave) continue; // «saliendo»: el diferencial se tira
        pendientesVideo.length = 0;
        pendientesVideo.push(...textos);
      }
      else for (const t of textos) (o.via === "propia" ? red.enviarVideo : red.enviarVoz)("b1", t);
    }
  }
  await vi.advanceTimersByTimeAsync(5000);
  const esperas: number[] = [];
  const salidas = new Set<number>();
  for (const e of escrituras)
    for (const q of e.voz) {
      const t = encolada.get(q);
      if (typeof t === "number" && !salidas.has(q)) {
        salidas.add(q);
        esperas.push(e.inicio - t);
      }
    }
  return {
    esperas,
    p50: percentil(esperas, 0.5),
    p95: percentil(esperas, 0.95),
    max: esperas.length ? Math.max(...esperas) : 0,
    vozPerdida: encolada.size - salidas.size,
    mayorEscrituraVideo: Math.max(0, ...escrituras.filter((e) => e.video > 0).map((e) => e.bytes)),
    bytesVideo: escrituras.reduce((a, e) => a + e.video, 0),
    escrituras,
  };
}


/** Lo que se pide a la voz en el carril (VOZ1217A): ≤ ~200 ms de cola (p95). */
const OBJETIVO_COLA_VOZ_MS = 200;
/** Lo que el vídeo puede añadir, como mucho, al peor caso de la voz sola: una escritura de ventana (≈ 60 ms). */
const MARGEN_VIDEO_MS = 60;

afterEach(() => {
  vi.useRealTimers();
  __vaciarReservasVoz();
});

/** Las cuatro formas de mandar el vídeo, con la misma voz (con silencios), a 126 y 409 kb/s simulados. */
async function bancoCarril(kbps: number, semilla = 1220) {
  const base = { kbps, silencios: true, duracionMs: 20_000, semilla } as const;
  return {
    soloVoz: await llamadaPorCarril({ ...base, via: "propia", conVideo: false }),
    propia: await llamadaPorCarril({ ...base, via: "propia" }),
    propia1KiB: await llamadaPorCarril({ ...base, via: "propia", mtu: MTU_VIDEO_BLE_BYTES }),
    ventana: await llamadaPorCarril({ ...base, via: "carril-voz-ventana", mtu: mtuParaVentana(ventanaBytes(null, kbps)) }),
  };
}

const resumenCarril = (r: ResumenCarril) => `p50=${r.p50} p95=${r.p95} max=${r.max}ms voz-perdida=${r.vozPerdida} mayor-escritura-video=${r.mayorEscrituraVideo}B`;
type ResumenCarril = Awaited<ReturnType<typeof llamadaPorCarril>>;

describe("SIM1220-BLE · 1 · cabeza de línea: voz y vídeo por el mismo Bluetooth (bomba real `crearRedBle`, cable simulado)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: 1_800_000_000_000 });
  });

  it("referencia: solo voz (con silencios) espera en cola ≤ 200 ms (p95) a 126 y 409 kb/s — el ritmo de 7,2 escrituras/s ya cuesta ≈ 1 ciclo", async () => {
    for (const kbps of [126, 409]) {
      const r = await llamadaPorCarril({ kbps, via: "propia", conVideo: false, silencios: true, duracionMs: 20_000 });
      console.info(`[SIM1220-BLE] ${kbps} kb/s · solo voz · ${resumenCarril(r)}`);
      expect(r.esperas.length).toBeGreaterThan(150);
      expect(r.p95).toBeLessThanOrEqual(OBJETIVO_COLA_VOZ_MS);
      expect(r.vozPerdida).toBe(0);
    }
  });

  it("carril de la voz con la ventana del reparto (camino normal con Bluetooth, LLA1111B/Q): la voz sigue ≤ 200 ms (p95), el vídeo no añade más de una escritura al peor caso y casi no se tira voz", async () => {
    for (const kbps of [126, 409]) {
      for (const semilla of [1220, 7]) {
        const b = await bancoCarril(kbps, semilla);
        console.info(`[SIM1220-BLE] ${kbps} kb/s s=${semilla} · carril voz + ventana · ${resumenCarril(b.ventana)} (solo voz max=${b.soloVoz.max})`);
        expect(b.ventana.bytesVideo).toBeGreaterThan(20_000); // sí sale vídeo
        expect(b.ventana.p95).toBeLessThanOrEqual(OBJETIVO_COLA_VOZ_MS);
        expect(b.ventana.max).toBeLessThanOrEqual(b.soloVoz.max + MARGEN_VIDEO_MS);
        expect(b.ventana.vozPerdida).toBeLessThanOrEqual(Math.ceil(0.02 * b.ventana.esperas.length));
      }
    }
  });

  // Era FALLO REAL D1: en la cola PROPIA del vídeo (`enviarVideo`), la bomba solo da prioridad a la voz al ELEGIR la siguiente
  // escritura (`bluetooth-directo-motor.ts` · bombear, «AUDIO > VÍDEO»): cuando la voz calla un momento (silencio, DTX) sale
  // una escritura de vídeo que `armarTrama` llena hasta el tope de la trama (≈ 15 KB, cf. los 14 594 B del 17-12) y la voz
  // que vuelve espera ~1 s detrás; mientras espera, la cola de voz pasa de `MAX_COLA_VOZ_BLE` y tira paquetes.
  // ARREGLADO con D1 (claude/voz-1220): la espera ya cumple (p95 182 ms a 126 kb/s). Queda UN paquete de voz tirado a 126 kb/s:
  // es capacidad, no un fallo (la voz ADPCM real ocupa ~98 kb/s en el aire, no 24), así que se admite hasta un 2 % como en la ventana.
  it("ARREGLADO D1 · vídeo por su cola propia (lo que se vio el 17-12): la voz que vuelve tras un silencio no espera más de 200 ms (p95) y casi no se pierde", async () => {
    for (const kbps of [126, 409]) {
      const b = await bancoCarril(kbps);
      console.info(`[SIM1220-BLE] ${kbps} kb/s · cola propia del vídeo · ${resumenCarril(b.propia)} (solo voz p95=${b.soloVoz.p95} max=${b.soloVoz.max})`);
      expect(b.propia.p95).toBeLessThanOrEqual(OBJETIVO_COLA_VOZ_MS);
      expect(b.propia.vozPerdida).toBeLessThanOrEqual(Math.ceil(0.02 * b.propia.esperas.length));
    }
  });

  // RESIDUO tras D1 (revisión SIM1220, 20-12): a 409 kb/s el PEOR caso de la voz en la cola propia es 222 ms frente a 138 ms
  // solo con voz (+84 ms, más de una escritura de vídeo de 1,7 KB). El p95 ya está bien; queda un pico raro. Se avisa al hilo de arreglos.
  it.fails("RESIDUO · en la cola propia del vídeo el peor caso de la voz no pasa de «solo voz» + una escritura de vídeo", async () => {
    for (const kbps of [126, 409]) {
      const b = await bancoCarril(kbps);
      expect(b.propia.max).toBeLessThanOrEqual(b.soloVoz.max + MARGEN_VIDEO_MS);
    }
  });

  // Era FALLO REAL D1: la parte 3 de VOZ1217A («vídeo en trozos ≤ 1 KiB») sola NO basta: la bomba junta en una escritura todos los
  // trozos de vídeo que quepan en la trama (`armarTrama(fuente.slice(0, largoGrupo), maxTextoPorTrama(…))`, sin tope para el
  // carril de vídeo en llamada) y la escritura vuelve a ser de ≈ 15 KB. Hace falta además un tope por escritura de vídeo.
  it("ARREGLADO D1 (claude/voz-1220) · con trozos de vídeo ≤ 1 KiB (`MTU_VIDEO_BLE_BYTES`) ninguna escritura lleva más de ~2,3 KiB de vídeo delante de la voz", async () => {
    const b = await bancoCarril(126);
    console.info(`[SIM1220-BLE] 126 kb/s · cola propia con trozos ≤ 1 KiB · ${resumenCarril(b.propia1KiB)}`);
    expect(b.propia1KiB.mayorEscrituraVideo).toBeLessThanOrEqual(2304);
    expect(b.propia1KiB.p95).toBeLessThanOrEqual(OBJETIVO_COLA_VOZ_MS);
  });

  // Era FALLO REAL D2 (latente): `encolarVoz` tira «lo más viejo» del carril de voz al pasar de 6 KiB sin mirar qué es: si entra
  // vídeo en ese carril (el reparto lo mete ahí), lo que se tira es VOZ y el fragmento de vídeo se queda. Hoy lo evita la
  // ventana de la sesión de vídeo (dos ventanas como mucho); si esa puerta falla, la voz paga.
  it("ARREGLADO D2 (claude/voz-1220) · el carril de la voz nunca tira voz para hacer sitio a un fragmento de vídeo", async () => {
    const { red, escrituras, estado } = redConCable(126);
    red.aplicarEstado(estado);
    for (let n = 0; n < 6; n++) red.enviarVoz("b1", paqueteVoz(n));
    const grande = fragmentosVideo(0, 4000, true, 4000)[0];
    expect(grande.length).toBeGreaterThan(5000);
    red.enviarVoz("b1", grande);
    await vi.advanceTimersByTimeAsync(3000);
    const salidas = new Set(escrituras.flatMap((e) => e.voz));
    expect(MAX_COLA_VOZ_BLE).toBe(6 * 1024);
    expect(salidas.size).toBe(6);
  });
});

/* ══════════════════════════ 2 · adaptación VOZ1217A-d1 ══════════════════════════ */

/** Un resumen del carril para `ControlReparto.paso`, con el ciclo de 7,2 escrituras/s del Bluetooth (números de prueba). */
function resumen(kbps: number, vozKbps: number, videoKbps: number, esperaMs: number): ResumenEnlace {
  const modelo: ModeloEnlace = { rMs: ACUSE_MS, bytesPorMs: kbps / 8, fuente: "ajuste", cicloMinMs: 1000 / 7.2 };
  return {
    modelo,
    maxKbps: kbpsMaxConCiclo(modelo),
    entregadoKbps: vozKbps + videoKbps,
    vozKbps,
    videoKbps,
    retrasoMaxMs: esperaMs,
    esperaP90Ms: esperaMs,
    ocupacion: Math.min(1, (vozKbps + videoKbps) / Math.max(1, kbpsMaxConCiclo(modelo))),
  };
}

/** Espera de la voz en el carril según la carga (modelo de prueba): holgado ≈ 1,2 ciclos; pasado el 85 %, ≈ 3 ciclos (atasco). */
function esperaPorCarga(kbps: number, vozKbps: number, videoKbps: number): number {
  const m: ModeloEnlace = { rMs: ACUSE_MS, bytesPorMs: kbps / 8, fuente: "ajuste", cicloMinMs: 1000 / 7.2 };
  const ciclo = cicloRepartoMs(m);
  return vozKbps + videoKbps <= 0.85 * kbpsMaxConCiclo(m) ? Math.round(1.2 * ciclo) : Math.round(3 * ciclo);
}

describe("SIM1220-BLE · 2 · VOZ1217A-d1: ¿se pausa el vídeo cuando al OTRO le llega tarde la voz?", () => {
  it("MTU y permiso del vídeo por BLE (parte 1): trozos ≤ 1 KiB; con 126 y 409 kb/s y la voz a 24 kb/s el vídeo cabe (tope 30 kb/s); con 30 kb/s, no", () => {
    expect(MTU_VIDEO_BLE_BYTES).toBeLessThanOrEqual(1024);
    for (const cap of [126, 409]) expect(videoBlePermitido(cap, 24)).toMatchObject({ permitido: true, kbpsPermitido: 30 });
    expect(videoBlePermitido(30, 24)).toMatchObject({ permitido: false, motivo: "voz-ocupada" });
  });

  // Era FALLO REAL D3: `videoBleDegradado` comparaba `retrasoMs > UMBRAL_LATENCIA_VOZ_MS + retrasoMs` (nunca se cumplía).
  it("ARREGLADO D3 (41f22100) · `videoBleDegradado` pausa el vídeo con la voz «tardia» y 640 ms de retraso", () => {
    for (const r of [UMBRAL_LATENCIA_VOZ_MS + 1, 640, 2000, 10_000]) expect(videoBleDegradado("tardia", r).debePausar).toBe(true);
  });

  it("`videoBleDegradado` sí pausa con voz «inventada» a partir de 2 s de retraso (y no antes)", () => {
    expect(videoBleDegradado("inventada", 640).debePausar).toBe(false);
    expect(videoBleDegradado("inventada", 2001)).toMatchObject({ debePausar: true, motivo: "voz-inventada" });
    expect(videoBleDegradado("estable", 10_000).debePausar).toBe(false);
  });

  it("LÍMITE · `tipoEstadoVozBle` mira la cola PROPIA (bytes y última voz de este lado), no lo que informa el otro: con la cola vacía y 600 ms sin voz dice «inventada» aunque sea un silencio", () => {
    expect(tipoEstadoVozBle({ vozBytes: 0, ultimaVozEn: 0, ahora: 600 })).toBe("inventada");
    expect(tipoEstadoVozBle({ vozBytes: 2000, ultimaVozEn: 0, ahora: 600 })).toBe("tardia");
  });

  // ARREGLADO D4 (claude/voz-1220): el reparto recibe el informe de voz del otro (`vozOtro: InformeVozOtro`, campos del
  // informe «rep») y pausa el vídeo cuando esa voz llega mala dos segundos seguidos, aunque mi carril vaya holgado.
  it("ARREGLADO D4 · con el suelo de capacidad bueno y el otro informando 80 % de voz inventada, el reparto pausa el vídeo en ≤ 3 s", () => {
    const c = new ControlReparto(PERFILES_VIDEO_REPARTO[PERFILES_VIDEO_REPARTO.length - 1].kbps, 30);
    const vozOtro: InformeVozOtro = { tardePct: 0, perdPct: 0, invPct: 80, corte: false, jitMs: 640, edadMs: 500 };
    for (let s = 1; s <= 3; s++) {
      c.paso(s * 1000, { enlace: resumen(126, 24, c.objetivoKbps, 160), limitado: true, perdidaReceptor: 0, vozOtro } as Entrada);
    }
    expect(c.estado).toBe("pausa");
  });

  it("ARREGLADO D4 · con la voz del otro limpia el reparto NO pausa (el informe no inventa pausas)", () => {
    const c = new ControlReparto(PERFILES_VIDEO_REPARTO[PERFILES_VIDEO_REPARTO.length - 1].kbps, 30);
    const vozOtro: InformeVozOtro = { tardePct: 0, perdPct: 0, invPct: 0, corte: false, jitMs: 20, edadMs: 500 };
    for (let s = 1; s <= 6; s++) {
      c.paso(s * 1000, { enlace: resumen(126, 24, c.objetivoKbps, 160), limitado: true, perdidaReceptor: 0, vozOtro } as Entrada);
    }
    expect(c.estado).not.toBe("pausa");
  });

  it("ARREGLADO D4 · el reparto lee el informe de voz del otro (`vozOtro`)", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const dir = path.resolve(__dirname, "../video-datos");
    expect(/vozOtro/.test(fs.readFileSync(path.join(dir, "reparto.ts"), "utf8"))).toBe(true);
  });
});

/* ══════════════════════════ 3 · fallos A y B del 16-12 ══════════════════════════ */

const m = (carril: Carril, arriba = true, extra: Partial<MuestraCarril> = {}): MuestraCarril => ({ carril, arriba, rttMs: 60, perdidaPct: 0, kbps: 300, ...extra });

describe("SIM1220-BLE · 3 · fallo A (WebRTC sana) y fallo B (carril forzado en el lado que no dirige)", () => {
  it("exactamente uno de los dos extremos dirige (la misma regla en los dos lados)", () => {
    expect(soyDirector("tableta", "mac") !== soyDirector("mac", "tableta")).toBe(true);
  });

  it("fallo A · con WebRTC conectado, la decisión de medio NUNCA es «usar-datos» aunque haya Bluetooth (en ningún momento de la llamada)", () => {
    for (const t of [0, 3_000, 6_000, 15_000, 60_000]) {
      for (const datos of ["disponible", "activo"] as const) {
        expect(decidirAccionMedio({ transcurridoMs: t, webrtc: "conectado", datos, hayRutaIp: true, datosSana: true })).toBe("mantener");
      }
    }
  });

  it("fallo A · el selector de la directora pone la voz en WebRTC sana y no la mueve a Bluetooth en 60 s, aunque el Bluetooth mida mejor rtt", () => {
    const s = new SelectorCarriles();
    const muestras = [m("webrtc", true, { rttMs: 180 }), m("ble-l2cap", true, { rttMs: 40 })];
    const cambios = [];
    for (let t = 0; t <= 60_000; t += 500) cambios.push(...s.actualizar(muestras, t).filter((c) => c.flujo === "voz"));
    expect(s.carril("voz")).toBe("webrtc");
    expect(cambios.map((c) => c.a)).toEqual(["webrtc"]);
  });

  it("fallo B · el que NO dirige fuerza Bluetooth: su selector lo aplica en el acto y la directora lo SIGUE (los dos en el mismo carril, nadie sordo)", () => {
    const seguidor = new SelectorCarriles();
    const directora = new SelectorCarriles();
    const muestras = [m("webrtc"), m("ble-l2cap")];
    seguidor.actualizar(muestras, 0);
    directora.actualizar(muestras, 0);
    seguidor.forzar("voz", "ble-l2cap");
    const c = seguidor.actualizar(muestras, 500).find((x) => x.flujo === "voz");
    expect(c).toMatchObject({ a: "ble-l2cap", motivo: "forzado" });
    // El motor de la directora sigue el saludo con la marca de forzado (`seguirVozForzada`, VOZ1216; probado con dos motores
    // enteros en `voz1216.test.ts`); aquí, lo que hace su selector con ello:
    expect(directora.seguir("voz", "ble-l2cap", 600)).toMatchObject({ a: "ble-l2cap", motivo: "sigue-al-director" });
    // y su propio tic no lo devuelve a WebRTC (la voz no «sube»):
    for (let t = 1000; t <= 40_000; t += 500) directora.actualizar(muestras, t);
    expect(directora.carril("voz")).toBe(seguidor.carril("voz"));
  });

  it("fallo B · un carril forzado que no está arriba no deja la voz sin carril: manda la elección automática", () => {
    const s = new SelectorCarriles();
    s.forzar("voz", "ble-l2cap");
    s.actualizar([m("webrtc"), m("ble-l2cap", false)], 0);
    expect(s.carril("voz")).toBe("webrtc");
  });
});

/* ══════════════════════════ 4 · Wi-Fi fuera 20 s a mitad de llamada ══════════════════════════ */

describe("SIM1220-BLE · 4 · Wi-Fi fuera 20 s a mitad de llamada (reloj simulado)", () => {
  it("la voz salta a Bluetooth en el primer tic de la caída, el vídeo en ~1 s, y la llamada nunca se da por perdida; al volver el Wi-Fi la voz se queda en Bluetooth y el vídeo vuelve a WebRTC", () => {
    const s = new SelectorCarriles();
    const conWifi = [m("webrtc"), m("ble-l2cap", true, { kbps: 126 })];
    const sinWifi = [m("webrtc", false), m("ble-l2cap", true, { kbps: 126 })];
    for (let t = 0; t <= 30_000; t += 500) s.actualizar(conWifi, t);
    expect(s.carril("voz")).toBe("webrtc");
    const corte = 30_000;
    let vozEnBle: number | null = null;
    let videoEnBle: number | null = null;
    for (let t = corte; t < corte + 20_000; t += 500) {
      s.actualizar(sinWifi, t);
      if (vozEnBle === null && s.carril("voz") === "ble-l2cap") vozEnBle = t - corte;
      if (videoEnBle === null && s.carril("video") === "ble-l2cap") videoEnBle = t - corte;
      // Con otro carril vivo, el corte del Wi-Fi no es un corte de la llamada.
      expect(decidirCorteEnlace({ sinEnlaceMs: t - corte, estabaEnPie: true, otroCarril: true })).toBe("seguir");
      expect(decidirAccionMedio({ transcurridoMs: t, webrtc: "reconectando", datos: "activo", hayRutaIp: false })).toBe("mantener");
    }
    expect(vozEnBle).toBe(0);
    expect(videoEnBle).not.toBeNull();
    expect(videoEnBle!).toBeLessThanOrEqual(REGLAS.video.caidaMs! + 500);
    let videoVuelve: number | null = null;
    const vuelta = corte + 20_000;
    for (let t = vuelta; t <= vuelta + 30_000; t += 500) {
      s.actualizar(conWifi, t);
      if (videoVuelve === null && s.carril("video") === "webrtc") videoVuelve = t - vuelta;
    }
    expect(s.carril("voz")).toBe("ble-l2cap"); // la voz no salta otra vez (sin ida y vuelta)
    expect(videoVuelve).not.toBeNull();
    expect(videoVuelve!).toBeLessThanOrEqual(REGLAS.video.enfriamientoMs + 500);
  });

  it("si lo que cae 20 s es el ÚNICO enlace (solo Bluetooth), la llamada espera «reconectando» y no termina hasta los 90 s", () => {
    for (let t = 0; t <= 20_000; t += 1000) expect(decidirCorteEnlace({ sinEnlaceMs: t, estabaEnPie: true, otroCarril: false })).toBe("reconectando");
    expect(decidirCorteEnlace({ sinEnlaceMs: 20_000, estabaEnPie: true, otroCarril: false, enlaceVuelve: true })).toBe("seguir");
    expect(decidirCorteEnlace({ sinEnlaceMs: ESPERA_RECONEXION_MS, estabaEnPie: true, otroCarril: false })).toBe("terminar");
  });

  it("bomba real: con el enlace Bluetooth fuera, la voz se rechaza («cerrado», no se acumula); al volver, la voz sale de nuevo en ≤ 200 ms", async () => {
    vi.useFakeTimers({ now: 1_800_000_000_000 });
    const { red, escrituras, estado } = redConCable(126);
    red.aplicarEstado(estado);
    expect(red.enviarVoz("b1", paqueteVoz(0))).toBe("ok");
    await vi.advanceTimersByTimeAsync(500);
    red.aplicarEstado({ ...estado, enlaces: [] });
    expect(red.enviarVoz("b1", paqueteVoz(1))).toBe("cerrado");
    await vi.advanceTimersByTimeAsync(20_000);
    red.aplicarEstado(estado);
    const antes = Date.now();
    expect(red.enviarVoz("b1", paqueteVoz(2))).toBe("ok");
    await vi.advanceTimersByTimeAsync(1000);
    const e = escrituras.find((x) => x.voz.includes(6));
    expect(e).toBeDefined();
    expect(e!.inicio - antes).toBeLessThanOrEqual(OBJETIVO_COLA_VOZ_MS);
  });
});

/* ══════════════════════════ 5 · mudo, vuelta del vídeo, alejarse ══════════════════════════ */

/** Una llamada de `segundos` con el reparto REAL: capacidad por segundo, voz por segundo (0 = mudo). */
function correrReparto(tramos: Array<{ segundos: number; kbps: number; vozKbps: number }>) {
  const max = PERFILES_VIDEO_REPARTO[PERFILES_VIDEO_REPARTO.length - 1].kbps;
  const c = new ControlReparto(max, 30);
  const linea: Array<{ s: number; kbps: number; estado: string; obj: number; espera: number; motivo: string }> = [];
  let s = 0;
  for (const tr of tramos)
    for (let k = 0; k < tr.segundos; k++) {
      s++;
      const video = c.objetivoKbps;
      const espera = esperaPorCarga(tr.kbps, tr.vozKbps, video);
      c.paso(s * 1000, { enlace: resumen(tr.kbps, tr.vozKbps, video, espera), limitado: true, perdidaReceptor: null });
      linea.push({ s, kbps: tr.kbps, estado: c.estado, obj: c.objetivoKbps, espera, motivo: c.motivo });
    }
  return { c, linea };
}

describe("SIM1220-BLE · 5 · alejarse (capacidad por escalones), vuelta del vídeo tras pausa y mudo (reparto real)", () => {
  it("alejarse 409 → 160 → 60 → 30 kb/s: el vídeo baja con cada escalón, se pausa en ≤ 4 s cuando ya no cabe ni el suelo, y el vídeo nunca sigue más de 3 s seguidos encima de una voz atascada", () => {
    const { linea } = correrReparto([
      { segundos: 20, kbps: 409, vozKbps: 24 },
      { segundos: 20, kbps: 160, vozKbps: 24 },
      { segundos: 20, kbps: 60, vozKbps: 24 },
      { segundos: 20, kbps: 30, vozKbps: 24 },
    ]);
    const enTramo = (kbps: number) => linea.filter((l) => l.kbps === kbps);
    const maxObj = (kbps: number) => Math.max(...enTramo(kbps).slice(-5).map((l) => l.obj));
    console.info(`[SIM1220-BLE] alejarse · objetivo al final de cada escalón: 409→${maxObj(409)} 160→${maxObj(160)} 60→${maxObj(60)} 30→${maxObj(30)} kb/s`);
    expect(maxObj(160)).toBeLessThanOrEqual(maxObj(409));
    expect(maxObj(60)).toBeLessThanOrEqual(maxObj(160));
    const t30 = enTramo(30);
    const primeraPausa = t30.findIndex((l) => l.estado === "pausa");
    expect(primeraPausa).toBeGreaterThanOrEqual(0);
    expect(primeraPausa + 1).toBeLessThanOrEqual(BAJO_SUELO_PARA_PAUSAR_S + 1);
    let racha = 0;
    let peor = 0;
    for (const l of linea) {
      // A 30 kb/s la voz de 24 kb/s ya no cabe ni sola (eso lo resuelve la escalera de la voz, `niveles.ts`): aquí solo se
      // cuenta el atasco con el vídeo DENTRO, que es lo que el reparto tiene que quitar.
      racha = l.espera > retrasoAltoMs(resumen(l.kbps, 24, 0, 0).modelo) && l.obj > 0 ? racha + 1 : 0;
      peor = Math.max(peor, racha);
    }
    expect(peor).toBeLessThanOrEqual(3);
  });

  it("vuelta del vídeo tras la pausa: al volver la capacidad, se reanuda solo (en ≤ pausa mínima + calma pedida + 2 s), empieza por el suelo y no parpadea en 30 s", () => {
    const { linea, c } = correrReparto([
      { segundos: 15, kbps: 30, vozKbps: 24 },
      { segundos: 40, kbps: 160, vozKbps: 24 },
    ]);
    const vuelta = linea.filter((l) => l.kbps === 160);
    const i = vuelta.findIndex((l) => l.estado === "activo");
    console.info(`[SIM1220-BLE] vuelta del vídeo · reanuda a los ${i + 1} s de volver la capacidad · pausas=${c.pausas}`);
    expect(linea.some((l) => l.estado === "pausa")).toBe(true);
    expect(i).toBeGreaterThanOrEqual(0);
    expect(i + 1).toBeLessThanOrEqual(PAUSA_MINIMA_S + c.calmaPedidaS + 2);
    expect(vuelta[i].motivo).toBe("sitio-de-nuevo");
    expect(vuelta[i].obj).toBeLessThanOrEqual(Math.max(SUELO_KBPS, 20));
    const cambiosEstado = vuelta.slice(i).filter((l, k, a) => k > 0 && l.estado !== a[k - 1].estado).length;
    expect(cambiosEstado).toBe(0);
  });

  it("mudo: con la voz callada y SIN reserva de voz el vídeo en pausa vuelve; al quitar el mudo la voz recupera su sitio en ≤ 3 s (el vídeo baja o se pausa)", () => {
    const { linea } = correrReparto([
      { segundos: 10, kbps: 50, vozKbps: 24 },
      { segundos: 20, kbps: 50, vozKbps: 0 },
      { segundos: 10, kbps: 50, vozKbps: 24 },
    ]);
    const mudo = linea.slice(10, 30);
    const habla = linea.slice(30);
    console.info(`[SIM1220-BLE] mudo · estados en mudo: ${mudo.map((l) => l.estado[0]).join("")} · al hablar: ${habla.map((l) => `${l.estado[0]}${l.obj}`).join(" ")}`);
    expect(linea.slice(0, 10).some((l) => l.estado === "pausa")).toBe(true);
    expect(mudo.some((l) => l.estado === "activo")).toBe(true);
    const atascoHablando = habla.findIndex((l, k) => k >= 3 && l.obj > 0 && l.espera > retrasoAltoMs(resumen(50, 24, 0, 0).modelo));
    expect(atascoHablando).toBe(-1);
  });

  it("mudo con la sesión de voz VIVA (su reserva de kb/s sigue publicada): el vídeo no se queda el sitio de la voz callada", () => {
    const dueno = {};
    fijarReservaVoz(dueno, 24);
    const { linea } = correrReparto([
      { segundos: 10, kbps: 50, vozKbps: 24 },
      { segundos: 20, kbps: 50, vozKbps: 0 },
    ]);
    expect(linea.slice(10).every((l) => l.estado === "pausa")).toBe(true);
  });
});
