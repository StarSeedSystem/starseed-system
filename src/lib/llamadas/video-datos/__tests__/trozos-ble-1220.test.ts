/**
 * VOZ1217A-d2 y SIM1217D (1220) · vídeo ligero por Bluetooth.
 *  · d2: cada trozo de vídeo cabe en 1 KiB CON su cabecera (`MTU_VIDEO_BLE_BYTES`), para que la voz se intercale entre
 *    trozos. Antes, con reparto, el trozo medía la ventana del carril (hasta 2,25 KiB) y sin reparto 1200 B crudos
 *    (≈ 1,75 KiB en texto).
 *  · SIM1217D: cada trozo lleva su CRC-32 (`z`); el receptor descarta el trozo corrupto, no pinta nada de ese fotograma
 *    y pide un clave al momento. Simulación con corrupción en el aire.
 */
import { describe, expect, it } from "vitest";
import { MTU_VIDEO_BLE_BYTES } from "../adaptacion";
import { armarFragmento, crc32, fragmentar, leerFragmento, mtuParaTextoMax, ReensambladorVideo } from "../paquete";
import { SesionVideoDatos } from "../sesion-video";
import type { InformeVozOtro } from "../reparto";
import type { CodecVideo, CodificadorVideo, DecodificadorVideo, FabricaVideo, FrameCodificado, FuenteVideo, ImagenDecodificada, PerfilVideo, SalidaVideo, TransporteVideo } from "../tipos";

function bytes(n: number, relleno: number): Uint8Array {
  const b = new Uint8Array(n);
  for (let i = 0; i < n; i++) b[i] = (i * 31 + relleno) & 255;
  return b;
}

function relojManual() {
  let t = 1_000;
  const timers: Array<{ fn: () => void; ms: number; prox: number; vivo: boolean }> = [];
  return {
    ahora: () => t,
    cada(fn: () => void, ms: number) {
      const x = { fn, ms, prox: t + ms, vivo: true };
      timers.push(x);
      return () => void (x.vivo = false);
    },
    avanzar(ms: number) {
      const fin = t + ms;
      while (t < fin) {
        t = Math.min(fin, t + 5);
        for (const x of timers.slice()) {
          while (x.vivo && x.prox <= t) {
            x.prox += x.ms;
            x.fn();
          }
        }
      }
    },
  };
}

class Cod implements CodificadorVideo {
  cb: (f: FrameCodificado) => void = () => undefined;
  constructor(readonly codec: CodecVideo) {}
  configurar(_p: PerfilVideo) {}
  codificar(f: { ts: number; w: number; h: number }, clave: boolean) {
    this.cb({ clave, bytes: bytes(clave ? 3000 : 500, clave ? 1 : 2), ts: f.ts, w: f.w, h: f.h });
  }
  alSalir(cb: (f: FrameCodificado) => void) {
    this.cb = cb;
  }
  cerrar() {}
}

class Dec implements DecodificadorVideo {
  recibidos: FrameCodificado[] = [];
  img: (i: ImagenDecodificada) => void = () => undefined;
  decodificar(f: FrameCodificado) {
    this.recibidos.push(f);
    this.img({ imagen: { ts: f.ts }, w: f.w, h: f.h });
  }
  alImagen(cb: (i: ImagenDecodificada) => void) {
    this.img = cb;
  }
  alError() {}
  cerrar() {}
}

function fabrica(): FabricaVideo & { decs: Dec[] } {
  const decs: Dec[] = [];
  return {
    decs,
    codificables: () => ["vp8"],
    decodificables: () => ["vp8"],
    codificador: (c) => new Cod(c),
    decodificador: () => {
      const d = new Dec();
      decs.push(d);
      return d;
    },
  };
}

const fuente = (): FuenteVideo => {
  let n = 0;
  return { capturar: (w, h) => ({ imagen: {}, w, h, ts: ++n * 100 }), cerrar() {} };
};

/** Un lado del Bluetooth de mentira. `compartido`: con los contadores del carril (reparto LLA1111B). */
class Lado implements TransporteVideo {
  otro!: Lado;
  oyentes = new Set<(t: string) => void>();
  salidos: string[] = [];
  entrados = 0;
  corromper: (t: string, n: number) => string = (t) => t;
  private n = 0;
  bytesEntrados?: () => number;
  constructor(compartido: boolean) {
    if (compartido) this.bytesEntrados = () => this.entrados;
  }
  private mandar(t: string) {
    this.salidos.push(t);
    this.entrados += t.length;
    const llega = t.startsWith('{"t":"voz.v"') ? this.corromper(t, this.n++) : t;
    queueMicrotask(() => this.otro.oyentes.forEach((cb) => cb(llega)));
    return "ok" as const;
  }
  enviar(t: string) {
    return this.mandar(t);
  }
  enviarVideo(t: string) {
    return this.mandar(t);
  }
  colaVozBytes() {
    return 0;
  }
  colaVideoBytes() {
    return 0;
  }
  ocupado() {
    return false;
  }
  alRecibir(cb: (t: string) => void) {
    this.oyentes.add(cb);
    return () => void this.oyentes.delete(cb);
  }
  abierto() {
    return true;
  }
  capacidadKbps() {
    return 320;
  }
  info() {
    return { tipo: "ble", cifrada: true };
  }
}

async function vaciar() {
  for (let i = 0; i < 6; i++) await Promise.resolve();
}

async function llamada(compartido: boolean, corromper?: (t: string, n: number) => string, vozDelOtro?: () => InformeVozOtro | null) {
  const reloj = relojManual();
  const x = new Lado(compartido);
  const y = new Lado(compartido);
  x.otro = y;
  y.otro = x;
  if (corromper) x.corromper = corromper;
  const fb = fabrica();
  const hitosB: string[] = [];
  const hitosA: string[] = [];
  const a = new SesionVideoDatos({ idLlamada: "llamada-0f4c2a9e-7b1d-4e55-9c33-1a2b3c4d5e6f", transporte: x, codecs: fabrica(), salida: null, reloj, anotar: (h) => hitosA.push(h), vozDelOtro });
  const pintadas: ImagenDecodificada[] = [];
  const salida: SalidaVideo = { stream: null, pintar: (i) => void pintadas.push(i), cerrar: () => undefined };
  const b = new SesionVideoDatos({ idLlamada: "llamada-0f4c2a9e-7b1d-4e55-9c33-1a2b3c4d5e6f", transporte: y, codecs: fb, salida, reloj, anotar: (h) => hitosB.push(h) });
  a.iniciar();
  b.iniciar();
  await vaciar();
  a.ponerFuente(fuente());
  for (let k = 0; k < 40; k++) {
    reloj.avanzar(100);
    await vaciar();
  }
  return { x, y, a, b, fb, pintadas, hitosA, hitosB, reloj };
}

const trozos = (l: Lado) => l.salidos.filter((t) => t.startsWith('{"t":"voz.v"'));

describe("VOZ1217A-d2 · trozos de vídeo de ≤ 1 KiB por Bluetooth", () => {
  it("mtuParaTextoMax da los bytes crudos con los que el trozo en texto, cabecera incluida, cabe en el tope", () => {
    const f: FrameCodificado = { clave: true, bytes: bytes(5000, 1), ts: 1_734_567_890_123, w: 160, h: 120 };
    const id = "x".repeat(80); // el id más largo que se acepta
    const m = mtuParaTextoMax(MTU_VIDEO_BLE_BYTES, id, 2_000_000_000, "vp8", f);
    const fr = fragmentar(id, 2_000_000_000, "vp8", f, m)!;
    expect(fr.length).toBeGreaterThan(1);
    for (const x of fr) expect(new TextEncoder().encode(armarFragmento(x)).length).toBeLessThanOrEqual(MTU_VIDEO_BLE_BYTES);
    // Y no se desperdicia: el trozo lleno pasa de 3/4 del tope.
    expect(new TextEncoder().encode(armarFragmento(fr[0])).length).toBeGreaterThan(0.75 * MTU_VIDEO_BLE_BYTES);
  });

  it("con reparto (carril compartido con la voz) ningún trozo que sale pasa de 1 KiB y el otro pinta", async () => {
    const { x, pintadas } = await llamada(true);
    const t = trozos(x);
    expect(t.length).toBeGreaterThan(3);
    for (const s of t) expect(new TextEncoder().encode(s).length).toBeLessThanOrEqual(MTU_VIDEO_BLE_BYTES);
    expect(pintadas.length).toBeGreaterThan(0);
  });

  it("sin reparto pero por Bluetooth (`info().tipo === 'ble'`) tampoco", async () => {
    const { x, pintadas } = await llamada(false);
    const t = trozos(x);
    expect(t.length).toBeGreaterThan(3);
    for (const s of t) expect(new TextEncoder().encode(s).length).toBeLessThanOrEqual(MTU_VIDEO_BLE_BYTES);
    expect(pintadas.length).toBeGreaterThan(0);
  });
});

describe("SIM1217D · cada trozo lleva su CRC-32 y el corrupto se descarta y se repide", () => {
  it("crc32 es el estándar (IEEE 802.3) y el trozo lo lleva y lo comprueba", () => {
    expect(crc32(new TextEncoder().encode("123456789")).toString(16)).toBe("cbf43926");
    const f: FrameCodificado = { clave: true, bytes: bytes(900, 1), ts: 5, w: 160, h: 120 };
    const [fr] = fragmentar("s", 1, "vp8", f, 1200)!;
    const t = armarFragmento(fr);
    expect(JSON.parse(t).z).toMatch(/^[0-9a-f]{8}$/);
    expect(leerFragmento(t)!.corrupto).toBeFalsy();
    // Un carácter del base64 cambiado en el aire: sigue siendo base64 válido, pero los bytes ya no son los que salieron.
    const o = JSON.parse(t) as { d: string };
    const roto = t.replace(o.d, o.d.slice(0, 100) + (o.d[100] === "A" ? "B" : "A") + o.d.slice(101));
    expect(leerFragmento(roto)!.corrupto).toBe(true);
    // Un emisor anterior (sin `z`) se sigue aceptando tal cual.
    const sinZ = JSON.stringify({ ...JSON.parse(t), z: undefined });
    expect(leerFragmento(sinZ)!.corrupto).toBeFalsy();
  });

  it("el reensamblador no entrega un fotograma con un trozo corrupto, pide clave al momento e ignora el resto de ese fotograma", () => {
    const r = new ReensambladorVideo();
    const clave: FrameCodificado = { clave: true, bytes: bytes(3000, 1), ts: 1, w: 160, h: 120 };
    for (const fr of fragmentar("s", 0, "vp8", clave, 600)!) r.meter(fr, 0);
    const delta: FrameCodificado = { clave: false, bytes: bytes(1800, 2), ts: 2, w: 160, h: 120 };
    const fr = fragmentar("s", 1, "vp8", delta, 600)!;
    expect(r.meter(fr[0], 10).tipo).toBe("nada");
    const res = r.meter({ ...fr[1], corrupto: true }, 10);
    expect(res).toEqual({ tipo: "perdida", motivo: "fragmento corrupto" });
    expect(r.meter(fr[2], 10).tipo).toBe("nada"); // el resto de ese fotograma ya no cuenta
    expect(r.necesitaClave).toBe(true);
  });

  it("simulación: con trozos corrompidos en el aire el receptor NUNCA decodifica basura, pide claves y sigue pintando", async () => {
    // Uno de cada nueve trozos llega con un byte cambiado (como un fallo de rearmado de la trama nativa).
    const corromper = (t: string, n: number) => {
      if (n % 9 !== 3) return t;
      const o = JSON.parse(t) as { d: string };
      const k = Math.floor(o.d.length / 2);
      return t.replace(o.d, o.d.slice(0, k) + (o.d[k] === "Q" ? "R" : "Q") + o.d.slice(k + 1));
    };
    const { fb, pintadas, hitosB, b } = await llamada(false, corromper);
    const recibidos = fb.decs.flatMap((d) => d.recibidos);
    expect(recibidos.length).toBeGreaterThan(0);
    for (const f of recibidos) expect(Array.from(f.bytes)).toEqual(Array.from(bytes(f.clave ? 3000 : 500, f.clave ? 1 : 2)));
    expect(pintadas.length).toBeGreaterThan(0);
    expect(b.estado().clavesPedidas).toBeGreaterThan(0);
    // Se corrompieron trozos de claves y de diferenciales: ninguno llegó a pintarse.
    expect(recibidos.length).toBeLessThan(16);
    expect(hitosB.some((h) => /video-datos rx-corrupto/.test(h))).toBe(true);
  });
});

describe("VOZ1217A-d3 · la sesión de vídeo pausa por la voz tardía del otro y lo deja en el registro", () => {
  it("con el carril compartido: el otro dice «tarde» → pausa con motivo legible; vuelve a decir «bien» → sigue", async () => {
    let edad = 500;
    let inf: InformeVozOtro | null = null;
    const { x, hitosA, reloj } = await llamada(true, undefined, () => (inf ? { ...inf, edadMs: edad } : null));
    expect(hitosA.some((h) => h.includes("pausa motivo="))).toBe(false);
    const antes = trozos(x).length;
    inf = { tardePct: 14, perdPct: 1, invPct: 22, corte: false, jitMs: 200, edadMs: 0 };
    for (let k = 0; k < 40; k++) {
      reloj.avanzar(100);
      await vaciar();
    }
    const pausa = hitosA.find((h) => h.startsWith("video-datos pausa motivo=voz-tardia-otro"));
    expect(pausa).toContain("otro-voz=(tarde=14% inv=22% perd=1% jit=200ms)");
    expect(x.salidos.some((t) => t.includes('"k":"pausa"') && t.includes("voz-tardia-otro"))).toBe(true);
    // En pausa no sale vídeo.
    const enPausa = trozos(x).length;
    for (let k = 0; k < 30; k++) {
      reloj.avanzar(100);
      await vaciar();
    }
    expect(trozos(x).length).toBe(enPausa);
    expect(enPausa).toBeGreaterThanOrEqual(antes);
    // La voz vuelve a llegar bien: tras la calma, sigue.
    inf = { tardePct: 0, perdPct: 0, invPct: 1, corte: false, jitMs: 120, edadMs: 0 };
    for (let k = 0; k < 300 && !hitosA.some((h) => h.startsWith("video-datos sigue")); k++) {
      reloj.avanzar(100);
      await vaciar();
    }
    expect(hitosA.some((h) => h.startsWith("video-datos sigue motivo=sitio-de-nuevo"))).toBe(true);
    edad = 0;
  });
});
