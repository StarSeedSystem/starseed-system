/**
 * VOZ1217A-d2 (1220) · Llamada solo por Bluetooth: la voz sale SIEMPRE antes que el vídeo en la bomba del enlace y el
 * vídeo nunca le pone delante más de UN trozo.
 *
 * Prueba en aparatos del 17-12 (Mac ↔ tableta solo por Bluetooth, c2–c6): voz tardía y silencios. En el carril de la voz
 * (donde el reparto LLA1111B mete el vídeo ligero) la cola era FIFO y cada escritura juntaba en un `nl.lote` todo lo que
 * cupiera en 16 KiB: un paquete de voz que llegaba detrás de dos ventanas de vídeo salía en la misma escritura, DETRÁS de
 * varios KiB de vídeo (≈ 0,2–0,8 s de aire a 40–160 kb/s). Y las escrituras solo de vídeo gastaban las fichas de la cubeta
 * del emisor (7,2 escrituras/s): la voz que llegaba después esperaba su ficha.
 *
 * Dos apps en memoria con el puente Bluetooth de mentira de `bluetooth-directo-motor.test.ts` (versión mínima).
 */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { crearRedBle, RESERVA_FICHAS_VOZ_BLE, reservaFichasVoz, type DepsBle, type RedBle } from "@/lib/malla/bluetooth-directo-motor";
import type { EstadoBleNativo } from "@/lib/malla/bluetooth-directo";

interface Lado {
  red: RedBle;
  enlace: string;
}

interface Escritura {
  json: string;
  t: number;
}

function dosApps(limiteMensajes = 120) {
  const reloj = { ahora: 1_800_000_000_000 };
  const aire = { escrituras: [] as Escritura[] };
  /** Mientras exista, la escritura de la Mac espera a que se resuelva (una escritura «en vuelo»). */
  const compuerta: { abierta: Promise<void> | null } = { abierta: null };
  /** REV1220-6: escrituras de la Mac que fallan a propósito y lo que pasa mientras la bomba duerme. */
  const fallos = { mac: 0, alDormir: null as ((ms: number) => void) | null };
  const lados: Record<string, Lado> = {};
  const otro: Record<string, string> = { mac: "tab", tab: "mac" };
  const app = (nombre: string, neurona: string, enlace: string, rol: string, reconoce: string | null): Lado => {
    const estado: EstadoBleNativo = {
      disponible: true,
      activo: true,
      radio: "encendida",
      motivo: "",
      plataforma: nombre === "mac" ? "macos" : "android",
      roles: ["central", "periferico"],
      l2cap: true,
      anunciando: true,
      con_cuenta: true,
      vecinos: [],
      enlaces: [{ id: enlace, rol, vecino: null, neurona: reconoce, rssi: -60, paquete: 182, rtt_ms: 80, kbps: 160, pendientes: 0, bytes_enviados: 0, bytes_recibidos: 0, abierto_hace_ms: 0 }],
      ultimo_seq: 0,
      max_cuerpo: 16 * 1024,
      limite_mensajes: limiteMensajes,
      limite_ventana_ms: 10_000,
      paquete_max: 512,
    } as EstadoBleNativo;
    const lado = { enlace } as Lado;
    const deps: DepsBle = {
      ahora: () => reloj.ahora,
      dormir: async (ms) => {
        if (nombre === "mac" && fallos.alDormir) fallos.alDormir(ms);
        reloj.ahora += ms;
        await new Promise((r) => setTimeout(r, 0));
      },
      estado: async () => estado,
      enviar: async (_e, json) => {
        if (nombre === "mac" && compuerta.abierta) await compuerta.abierta;
        if (nombre === "mac" && fallos.mac > 0) {
          fallos.mac -= 1;
          return { ok: false, motivo: "ocupado (prueba)" };
        }
        if (nombre === "mac") aire.escrituras.push({ json, t: reloj.ahora });
        const destino = lados[otro[nombre]];
        setTimeout(() => void destino.red.recibir(json, destino.enlace), 0);
        return { ok: true, ms: 40 };
      },
      yo: async () => ({ neurona, nombre }),
      vinculos: () => [],
      neuronasCuenta: () => ["n-mac", "n-tab"],
      firmar: async (cuerpo) => ({ v: 2, fp: `fp-${nombre}`, body: cuerpo }),
      verificar: async (s) => {
        const o = s as { fp?: string; body?: unknown };
        return { cuerpo: o.body, huella: o.fp, valido: typeof o.fp === "string" };
      },
      entregarTransporte: () => undefined,
      entregarArchivo: () => undefined,
      pruebaCuenta: async (t) => createHash("sha256").update(`${"ab".repeat(32)}|${t}`).digest("hex").slice(0, 32),
      huellaPropia: async () => `fp-${nombre}`,
      marcarLigado: () => undefined,
      anexarRegistro: () => undefined,
    };
    lado.red = crearRedBle(deps);
    return lado;
  };
  lados.mac = app("mac", "n-mac", "b1", "central", "n-tab");
  lados.tab = app("tab", "n-tab", "b7", "periferico", null);
  return { lados, aire, reloj, compuerta, fallos };
}

async function esperarHasta(fn: () => boolean, ms = 5_000): Promise<void> {
  const t0 = Date.now();
  while (!fn()) {
    if (Date.now() - t0 > ms) throw new Error("esperarHasta: se agotó el tiempo");
    await new Promise((r) => setTimeout(r, 1));
  }
}

async function ligar(l: Record<string, Lado>): Promise<void> {
  await l.tab.red.refrescar();
  await l.mac.red.refrescar();
  await esperarHasta(() => l.mac.red.enlaces().length > 0 && l.tab.red.enlaces().length > 0);
}

/** Los textos de una escritura (suelto o dentro de un `nl.lote`). */
function textos(json: string): string[] {
  if (json.startsWith('{"t":"nl.lote"')) return (JSON.parse(json) as { m: string[] }).m;
  return [json];
}
const esVid = (t: string) => t.startsWith('{"t":"voz.v"');
const esAudio = (t: string) => t.startsWith('{"t":"voz.p"');
/** Un trozo de vídeo de ≤ 1 KiB con su cabecera (lo que manda ya la sesión de vídeo por Bluetooth, VOZ1217A-d2). */
const vid = (q: number) => JSON.stringify({ t: "voz.v", s: "s1", q, k: 0, i: 0, n: 1, c: "vp8", w: 160, h: 120, ts: q, d: "A".repeat(880) });
const voz = (q: number) => JSON.stringify({ t: "voz.p", s: "s1", q, d: "B".repeat(300) });

describe("VOZ1217A-d2 · bomba del Bluetooth: la voz antes que el vídeo, y como mucho un trozo de vídeo delante", () => {
  it("en el carril de la voz, el audio que llega detrás de varios trozos de vídeo sale en la PRIMERA escritura y ninguna lleva más de un trozo", async () => {
    const { lados, aire } = dosApps();
    await ligar(lados);
    const mac = lados.mac.red;
    const antes = aire.escrituras.length;
    // Dos ventanas de vídeo ya en el carril (lo que deja el reparto) y, en el mismo instante, un paquete de voz.
    for (let q = 0; q < 5; q++) expect(mac.enviarVoz("b1", vid(q))).toBe("ok");
    expect(mac.enviarVoz("b1", voz(0))).toBe("ok");
    await esperarHasta(() => mac.colaVozBytes("b1") === 0);
    const llamada = aire.escrituras.slice(antes).map((e) => textos(e.json)).filter((m) => m.some((t) => t.startsWith('{"t":"voz.')));
    // La primera escritura de la llamada ya lleva la voz, y la voz va la primera dentro de ella.
    expect(llamada[0].findIndex(esAudio)).toBe(0);
    // Ninguna escritura lleva más de un trozo de vídeo (la voz que llegue nunca espera más de uno).
    for (const m of llamada) expect(m.filter(esVid).length).toBeLessThanOrEqual(1);
    // Nada se perdió ni se repitió: los cinco trozos salieron una vez y en orden.
    const qs = llamada.flat().filter(esVid).map((t) => (JSON.parse(t) as { q: number }).q);
    expect(qs).toEqual([0, 1, 2, 3, 4]);
  });

  it("con un trozo de vídeo EN VUELO, la voz que llega pasa delante de los que esperan (no del que vuela) y no se pierde ni repite nada", async () => {
    const { lados, aire, compuerta } = dosApps();
    await ligar(lados);
    const mac = lados.mac.red;
    let abrir: () => void = () => undefined;
    compuerta.abierta = new Promise<void>((r) => (abrir = r));
    const antes = aire.escrituras.length;
    for (let q = 0; q < 4; q++) mac.enviarVoz("b1", vid(q));
    // Deja que la bomba arranque y se quede en vuelo con su primera escritura.
    for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
    mac.enviarVoz("b1", voz(7));
    compuerta.abierta = null;
    abrir();
    await esperarHasta(() => mac.colaVozBytes("b1") === 0);
    const llamada = aire.escrituras.slice(antes).map((e) => textos(e.json));
    expect(llamada[0].filter(esVid).length).toBe(1);
    expect(llamada[0].some(esAudio)).toBe(false); // la que volaba era solo vídeo
    expect(llamada[1].findIndex(esAudio)).toBe(0); // la voz, en la siguiente y la primera
    const qs = llamada.flat().filter(esVid).map((t) => (JSON.parse(t) as { q: number }).q);
    expect(qs).toEqual([0, 1, 2, 3]);
    expect(llamada.flat().filter(esAudio)).toHaveLength(1);
  });

  it("la cola PROPIA del vídeo sale de un trozo en un trozo y deja fichas para la voz: la voz no espera su ficha", async () => {
    const { lados, aire, reloj } = dosApps();
    await ligar(lados);
    const mac = lados.mac.red;
    const antes = aire.escrituras.length;
    // Más trozos de vídeo de los que caben en la ráfaga de la cubeta (36 fichas con 120 mensajes / 10 s).
    for (let q = 0; q < 26; q++) mac.enviarVideo("b1", vid(q));
    await esperarHasta(() => aire.escrituras.length - antes >= 20);
    for (const e of aire.escrituras.slice(antes)) expect(textos(e.json).filter(esVid).length).toBeLessThanOrEqual(1);
    // Se acaba la ráfaga: el vídeo se para antes de gastar las fichas que se guardan para la voz.
    await esperarHasta(() => mac.colaVideoBytes("b1") === 0, 10_000);
    for (let q = 100; q < 140; q++) mac.enviarVideo("b1", vid(q));
    await new Promise((r) => setTimeout(r, 30));
    const t0 = reloj.ahora;
    mac.enviarVoz("b1", voz(1));
    await esperarHasta(() => aire.escrituras.some((e) => textos(e.json).some(esAudio)), 10_000);
    const salida = aire.escrituras.find((e) => textos(e.json).some(esAudio))!;
    // Sin reserva la voz esperaría una ficha entera (≈ 139 ms a 7,2 escrituras/s); con ella sale en el siguiente turno.
    expect(salida.t - t0).toBeLessThan(60);
    expect(RESERVA_FICHAS_VOZ_BLE).toBeGreaterThanOrEqual(1);
  }, 20_000);

  // REV1220-5: con un límite pequeño del otro (≤ 9 mensajes por ventana) la cubeta tiene cap ≤ 2: exigir
  // 1 + RESERVA_FICHAS_VOZ_BLE fichas para una escritura solo de vídeo la dejaba esperando para siempre.
  it("la reserva para la voz nunca llena la cubeta entera", () => {
    expect([1, 2, 3, 36].map(reservaFichasVoz)).toEqual([0, 1, 2, 2]);
  });
  for (const limite of [8, 3]) {
    it(`con limite_mensajes ${limite} (cubeta pequeña) el vídeo sí sale`, async () => {
      const { lados, aire } = dosApps(limite);
      await ligar(lados);
      const mac = lados.mac.red;
      const antes = aire.escrituras.length;
      for (let q = 0; q < 3; q++) mac.enviarVideo("b1", vid(q));
      await esperarHasta(() => mac.colaVideoBytes("b1") === 0, 3_000);
      const qs = aire.escrituras.slice(antes).flatMap((e) => textos(e.json)).filter(esVid).map((t) => (JSON.parse(t) as { q: number }).q);
      expect(qs).toEqual([0, 1, 2]);
    }, 10_000);
  }

  // REV1220-6: tras una escritura fallida la bomba duerme (esperaTrasFallo) con `enVuelo` aún puesto: la voz que llegaba
  // en ese rato se ponía DETRÁS del trozo de vídeo que ya no volaba.
  it("la voz que llega mientras la bomba espera tras un fallo pasa delante del trozo de vídeo que falló", async () => {
    const { lados, aire, fallos } = dosApps();
    await ligar(lados);
    const mac = lados.mac.red;
    const antes = aire.escrituras.length;
    fallos.mac = 1;
    let metida = false;
    fallos.alDormir = (ms) => {
      if (!metida && ms >= 500) {
        metida = true;
        expect(mac.enviarVoz("b1", voz(9))).toBe("ok");
      }
    };
    mac.enviarVoz("b1", vid(0));
    await esperarHasta(() => mac.colaVozBytes("b1") === 0);
    expect(metida).toBe(true);
    const llamada = aire.escrituras.slice(antes).map((e) => textos(e.json));
    expect(llamada[0].findIndex(esAudio)).toBe(0);
    expect(llamada.flat().filter(esVid)).toHaveLength(1);
  });
});
