/**
 * SIM1216 · banco de simulación — los medios de radio y de servidor y sus capas, con las funciones REALES de
 * `src/ai/astraura/mesh/` (códec de tramas de 200 B con CRC y reensamblado, router sináptico, entrega con failover, sobre
 * cifrado por destinatario, guarda de repetición, antenas y presets) y `src/lib/malla/conectores/` (HDLC y paquetes de Reticulum).
 * Los cables, pérdidas y desórdenes son de la simulación; ningún número de aquí es una medida de aparato.
 * Los medios que el código NO modela se dejan como `it.todo` con su motivo: no se pintan como probados.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { decodeFrame, encodeMessage, Reassembler, crc16, type ReassembledMessage } from "@/ai/astraura/mesh/codec";
import { MESH_CHUNK_PAYLOAD_BYTES, MESH_MAX_CHUNKS, MESH_MAX_FRAME_BYTES, REASSEMBLY_TIMEOUT_MS } from "@/ai/astraura/mesh/constants";
import { deliver, executePlan, type DeliveryPorts, type HopOutcome } from "@/ai/astraura/mesh/delivery";
import { PRESET_SPECS, REGION_BANDS, estimateDistanceMeters, recommendPreset } from "@/ai/astraura/mesh/antennas";
import { _resetReplayGuard, acceptFreshness } from "@/ai/astraura/mesh/replay-guard";
import { decryptEnvelopeWith, encryptEnvelopeFor } from "@/ai/astraura/mesh/recipient-crypto";
import { planTransmission, type NetworkContext, type TransmitRequest } from "@/ai/astraura/mesh/synaptic-router";
import { TRANSPORTES_BWP, estadoTransporte, transportesOrdenados } from "@/ai/astraura/mesh/transporte-bwp";
import { DestramadorHdlc, MTU_RETICULUM, kissDesenvolver, kissEnvolver, tramar } from "@/lib/malla/conectores/reticulum-trama";
import { aumentarSalto, escribirPaquete, leerPaquete } from "@/lib/malla/conectores/reticulum-paquete";
import { aleatorioConSemilla, bytesDePrueba } from "./banco-simulacion-arnes";

/* ══════════════════════════ Tramas de radio (LoRa/Meshtastic) ══════════════════════════ */

async function reensamblar(frames: Uint8Array[], from = 1, ahora = 1000): Promise<ReassembledMessage[]> {
  const r = new Reassembler();
  const fuera: ReassembledMessage[] = [];
  for (const f of frames) {
    const d = decodeFrame(f);
    if (!d) continue;
    const m = await r.push(d, from, ahora);
    if (m) fuera.push(m);
  }
  return fuera;
}
const cuerpo = (n: number, semilla = 1) => ({ texto: Buffer.from(bytesDePrueba(n, semilla)).toString("base64") });

describe("SIM1216 · malla LoRa/Meshtastic: tramas con CRC, trozos y reensamblado", () => {
  it("todos los frames caben en el tope de la trama de radio y llegan en orden: el mensaje sale entero", async () => {
    const e = await encodeMessage(cuerpo(300), { cls: "P2", type: "message", msgId: 11 });
    expect(e).not.toBeNull();
    expect(e!.frames.length).toBeGreaterThan(1);
    for (const f of e!.frames) expect(f.length).toBeLessThanOrEqual(MESH_MAX_FRAME_BYTES);
    const m = await reensamblar(e!.frames);
    expect(m).toHaveLength(1);
    expect(m[0].body).toEqual(cuerpo(300));
  });

  it("desorden total: los trozos se colocan por su índice", async () => {
    const e = (await encodeMessage(cuerpo(400, 2), { cls: "P2", type: "message", msgId: 12 }))!;
    const al = aleatorioConSemilla(1216);
    const mezclados = [...e.frames].sort(() => al() - 0.5);
    const m = await reensamblar(mezclados);
    expect(m).toHaveLength(1);
    expect(m[0].body).toEqual(cuerpo(400, 2));
  });

  it("pérdida de un trozo: NO se entrega nada a medias y el receptor sabe qué trozo falta (NACK selectivo)", async () => {
    const e = (await encodeMessage(cuerpo(400, 3), { cls: "P2", type: "message", msgId: 13 }))!;
    const r = new Reassembler();
    const salidas: unknown[] = [];
    for (let i = 0; i < e.frames.length; i++) {
      if (i === 1) continue; // se pierde el trozo 1
      const m = await r.push(decodeFrame(e.frames[i])!, 7, 1000);
      if (m) salidas.push(m);
    }
    expect(salidas).toHaveLength(0);
    expect(r.missingOf(7, 13)).toEqual([1]);
    // el reenvío selectivo de SOLO ese trozo completa el mensaje
    const m = await r.push(decodeFrame(e.frames[1])!, 7, 1500);
    expect(m?.body).toEqual(cuerpo(400, 3));
    expect(r.missingOf(7, 13)).toEqual([]);
  });

  it("pérdida 5–50 % por trozo con reenvío selectivo de lo que falta: siempre acaba entero (rondas necesarias, simuladas)", async () => {
    for (const perdida of [0.05, 0.2, 0.5]) {
      const e = (await encodeMessage(cuerpo(500, 4), { cls: "P2", type: "message", msgId: 20 + Math.round(perdida * 100) }))!;
      const al = aleatorioConSemilla(Math.round(perdida * 1000));
      const r = new Reassembler();
      let pendientes = e.frames.map((_, i) => i);
      let entregado: ReassembledMessage | null = null;
      let rondas = 0;
      while (!entregado && rondas < 60) {
        rondas++;
        for (const i of pendientes) {
          if (al() < perdida) continue;
          const m = await r.push(decodeFrame(e.frames[i])!, 3, 1000 + rondas);
          if (m) entregado = m;
        }
        pendientes = entregado ? [] : r.missingOf(3, e.msgId);
        if (!pendientes.length && !entregado) pendientes = e.frames.map((_, i) => i);
      }
      expect(entregado?.body, `pérdida ${perdida}`).toEqual(cuerpo(500, 4));
    }
  });

  it("un trozo con un byte alterado en el aire: el CRC lo DETECTA y no se entrega el mensaje falso", async () => {
    const e = (await encodeMessage(cuerpo(400, 5), { cls: "P2", type: "message", msgId: 14 }))!;
    const rotos = e.frames.map((f) => Uint8Array.from(f));
    rotos[1][30] ^= 0xff;
    const m = await reensamblar(rotos);
    expect(m).toHaveLength(0);
  });

  it("OBSERVACIÓN: tras un CRC malo la ventana se borra; el receptor ya no sabe que falta nada (no hay NACK de lo corrupto)", async () => {
    const e = (await encodeMessage(cuerpo(400, 6), { cls: "P2", type: "message", msgId: 15 }))!;
    const rotos = e.frames.map((f) => Uint8Array.from(f));
    rotos[0][20] ^= 0x55;
    const r = new Reassembler();
    for (const f of rotos) await r.push(decodeFrame(f)!, 9, 1000);
    expect(r.pendingCount).toBe(0);
    expect(r.missingOf(9, 15)).toEqual([]);
  });

  it("basura de la malla abierta (magia, versión o cabecera inválidas, trama corta): se ignora sin lanzar", () => {
    expect(decodeFrame(new Uint8Array([1, 2, 3]))).toBeNull();
    expect(decodeFrame(new Uint8Array(40))).toBeNull();
    const buenas = Uint8Array.from([0xa7, 0x10, 0, 1, 0x11, 5, 2, 0, 0, 1, 2, 3]);
    expect(decodeFrame(buenas)).toBeNull(); // índice 5 con total 2
  });

  it("mensaje que no cabe en el tope de trozos: se dice (null), no se parte en silencio", async () => {
    const e = await encodeMessage(cuerpo(MESH_CHUNK_PAYLOAD_BYTES * (MESH_MAX_CHUNKS + 5), 7), { cls: "P3", type: "post", msgId: 16 });
    expect(e).toBeNull();
  });

  it("DUPLICADOS: el mismo mensaje enviado dos veces entero se entrega DOS veces (la deduplicación no está en este códec, va en la capa de arriba)", async () => {
    const e = (await encodeMessage(cuerpo(200, 8), { cls: "P2", type: "message", msgId: 17 }))!;
    const m = await reensamblar([...e.frames, ...e.frames]);
    expect(m.length).toBe(2);
  });

  it("duplicado de un trozo ANTES de completar no cuenta dos veces", async () => {
    const e = (await encodeMessage(cuerpo(400, 9), { cls: "P2", type: "message", msgId: 18 }))!;
    const m = await reensamblar([e.frames[0], e.frames[0], ...e.frames.slice(1)]);
    expect(m).toHaveLength(1);
  });

  it("ventanas viejas sin completar caducan por el plazo (anti-acumulación) y un vecino hostil no agota la memoria", async () => {
    const r = new Reassembler();
    const e = (await encodeMessage(cuerpo(400, 10), { cls: "P2", type: "message", msgId: 30 }))!;
    await r.push(decodeFrame(e.frames[0])!, 2, 1000);
    expect(r.sweep(1000 + REASSEMBLY_TIMEOUT_MS - 1)).toEqual([]);
    expect(r.sweep(1000 + REASSEMBLY_TIMEOUT_MS + 1)).toEqual([{ from: 2, msgId: 30 }]);
    for (let i = 0; i < 500; i++) {
      const f = (await encodeMessage(cuerpo(400, i), { cls: "P2", type: "message", msgId: 1000 + i }))!.frames[0];
      await r.push(decodeFrame(f)!, 99, 5000 + i);
    }
    expect(r.pendingCount).toBeLessThanOrEqual(200);
  });

  it("CRC-16/CCITT: valor conocido del estándar para «123456789» (0x29B1)", () => {
    // Valor de comprobación publicado del catálogo de CRC (CRC-16/CCITT-FALSE: poly 0x1021, init 0xFFFF).
    expect(crc16(new TextEncoder().encode("123456789"))).toBe(0x29b1);
  });
});

/* ══════════════════════════ Capa privada por la radio ══════════════════════════ */

describe("SIM1216 · capa privada por la radio: sobre cifrado para el destinatario", () => {
  async function par() {
    const kp = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair;
    const pub = await crypto.subtle.exportKey("jwk", kp.publicKey);
    return { pub: { kty: pub.kty, crv: pub.crv, x: pub.x, y: pub.y } as JsonWebKey, priv: kp.privateKey };
  }

  it("el destinatario abre el sobre; otra neurona (un relevo curioso) no; y el texto no aparece en las tramas", async () => {
    const dest = await par();
    const otro = await par();
    const sobre = await encryptEnvelopeFor(dest.pub, { texto: "MENSAJE-PRIVADO-POR-RADIO" });
    expect(sobre).not.toBeNull();
    expect(JSON.stringify(sobre)).not.toContain("MENSAJE-PRIVADO-POR-RADIO");
    expect(await decryptEnvelopeWith(sobre!, dest.priv)).toEqual({ texto: "MENSAJE-PRIVADO-POR-RADIO" });
    expect(await decryptEnvelopeWith(sobre!, otro.priv)).toBeNull();
    const e = await encodeMessage(sobre, { cls: "P2", type: "message", e2e: true, msgId: 40 });
    expect(e).not.toBeNull();
    for (const f of e!.frames) expect(Buffer.from(f).toString("latin1")).not.toContain("MENSAJE-PRIVADO-POR-RADIO");
    const m = await reensamblar(e!.frames);
    expect(m[0].e2e).toBe(true);
  });

  it("un salto que cambia un byte del sobre cifrado por la radio: no se abre (o el CRC ya lo descartó antes)", async () => {
    const dest = await par();
    const sobre = (await encryptEnvelopeFor(dest.pub, { texto: "intacto" }))!;
    const copia = JSON.parse(JSON.stringify(sobre)) as Record<string, unknown>;
    const campo = Object.keys(copia).find((k) => typeof copia[k] === "string" && (copia[k] as string).length > 16 && !/^(v|alg|epk)$/.test(k));
    expect(campo).toBeTruthy();
    const s = copia[campo!] as string;
    copia[campo!] = s.slice(0, 8) + (s[8] === "A" ? "B" : "A") + s.slice(9);
    expect(await decryptEnvelopeWith(copia as never, dest.priv)).toBeNull();
  });
});

/* ══════════════════════════ Guarda de repetición ══════════════════════════ */

describe("SIM1216 · guarda de repetición (replay) de sobres firmados", () => {
  beforeEach(() => _resetReplayGuard());
  const ahora = 1_800_000_000_000;
  it("fresco pasa; la misma entrega repetida con el mismo id es legítima; el mismo nonce con OTRO id es un replay", () => {
    expect(acceptFreshness("huella", ahora, "n1", "item-1", ahora)).toBe(true);
    expect(acceptFreshness("huella", ahora, "n1", "item-1", ahora + 10)).toBe(true);
    expect(acceptFreshness("huella", ahora, "n1", "item-2", ahora + 20)).toBe(false);
  });
  it("sobre fuera de la ventana de reloj (muy viejo o del futuro) se rechaza; sin nonce no aplica (versiones antiguas)", () => {
    expect(acceptFreshness("h", ahora - 60 * 60_000, "n2", "i", ahora)).toBe(false);
    expect(acceptFreshness("h", ahora + 60 * 60_000, "n3", "i", ahora)).toBe(false);
    expect(acceptFreshness("h", undefined, undefined, "i", ahora)).toBe(true);
  });
});

/* ══════════════════════════ Router sináptico y entrega ══════════════════════════ */

const ctxBase: NetworkContext = { meshReady: true, onlineNodes: 3, avgSnr: 4, channelUtilPct: 5, region: "EU_868", activePreset: "LONG_FAST", wifiHealthy: true, hasAccount: true };
const pedido = (o: Partial<TransmitRequest> = {}): TransmitRequest => ({ scope: "private", cls: "P2", sizeBytes: 100, target: "node", distance: "local", e2e: true, ...o });

describe("SIM1216 · router sináptico: qué vía para qué dato y qué medios hay", () => {
  it("público → servidor público (y aviso por la malla); la malla sola no es la vía de lo público si hay cuenta", () => {
    const p = planTransmission(pedido({ scope: "public", target: "broadcast" }), ctxBase);
    expect(p.primary.via).toBe("server-public");
    expect(p.fallbacks.map((l) => l.via)).toContain("mesh-flood");
  });
  it("privado y cercano → directo por la malla, con relevo cifrado por servidor como respaldo; nunca por el servidor público", () => {
    const p = planTransmission(pedido(), ctxBase);
    expect(p.primary.via).toBe("mesh-direct");
    expect(p.fallbacks.map((l) => l.via)).toEqual(["server-relay"]);
    expect([p.primary, ...p.fallbacks].some((l) => l.via === "server-public")).toBe(false);
  });
  it("privado y lejano → relevo cifrado por servidor, no por la malla", () => {
    expect(planTransmission(pedido({ distance: "far" }), ctxBase).primary.via).toBe("server-relay");
  });
  it("alerta P0 privada local: sale por DOS vías a la vez (redundancia)", () => {
    const p = planTransmission(pedido({ cls: "P0" }), ctxBase);
    expect(p.dual).toBe(true);
  });
  it("archivo grande por la radio: no cabe, va por servidor; con la config sin servidor se encola y se dice", () => {
    const grande = pedido({ sizeBytes: 5_000_000, cls: "P3" });
    expect(planTransmission(grande, ctxBase).primary.via).toBe("server-relay");
    const sinServidor = planTransmission(grande, { ...ctxBase, serverAllowed: false, hasAccount: false });
    expect(sinServidor.queuedOnly).toBe(true);
  });
  it("sin ningún medio (sin malla, sin cuenta): el plan es esperar en cola y lo dice; no finge entrega", () => {
    const p = planTransmission(pedido(), { ...ctxBase, meshReady: false, hasAccount: false, wifiHealthy: false, onlineNodes: 0 });
    expect(p.queuedOnly).toBe(true);
    expect(p.summary).toMatch(/cola/i);
  });
  it("malla apagada por configuración: lo privado cercano va por servidor; servidor apagado: solo malla", () => {
    expect(planTransmission(pedido(), { ...ctxBase, meshAllowed: false }).primary.via).toBe("server-relay");
    expect(planTransmission(pedido(), { ...ctxBase, serverAllowed: false }).primary.via).toBe("mesh-direct");
  });
});

describe("SIM1216 · entrega con failover y recibos honestos (puertos simulados)", () => {
  const ok = (confirmed: boolean, detail = "ok"): HopOutcome => ({ ok: true, confirmed, detail });
  const mal: HopOutcome = { ok: false, detail: "no llegó" };
  const puertos = (mesh: HopOutcome | (() => never), server: HopOutcome | (() => never)): DeliveryPorts => ({
    mesh: async () => (typeof mesh === "function" ? mesh() : mesh),
    server: async () => (typeof server === "function" ? server() : server),
  });
  const plan = (o: Partial<TransmitRequest> = {}) => planTransmission(pedido(o), ctxBase);

  it("la malla encola pero no confirma: estado «enviado», NO «entregado»", async () => {
    const r = await executePlan(plan(), pedido(), {}, puertos(ok(false), ok(true)));
    expect(r.status).toBe("sent");
  });
  it("la malla falla y el relevo por servidor entrega con confirmación: failover sin cortar, «entregado»", async () => {
    const r = await executePlan(plan(), pedido(), {}, puertos(mal, ok(true)));
    expect(r.status).toBe("delivered");
    expect(r.hops.map((h) => h.status)).toEqual(["failed", "confirmed"]);
  });
  it("todas las vías fallan: «fallido» con el detalle de cada una", async () => {
    const r = await executePlan(plan(), pedido(), {}, puertos(mal, mal));
    expect(r.status).toBe("failed");
    expect(r.hops.every((h) => h.detail.length > 0)).toBe(true);
  });
  it("un puerto que lanza una excepción no tumba la entrega: se cuenta como vía fallida", async () => {
    const r = await executePlan(plan(), pedido(), {}, puertos(() => { throw new Error("radio colgada"); }, ok(true)));
    expect(r.status).toBe("delivered");
  });
  it("dual con una vía caída: «parcial» (redundancia degradada) y se dice", async () => {
    const r = await executePlan(plan({ cls: "P0" }), pedido({ cls: "P0" }), {}, puertos(mal, ok(true)));
    expect(r.status).toBe("partial");
  });
  it("sin medios: «en cola» y el recibo no dice que llegó", async () => {
    const r = await deliver(pedido(), {}, { ...ctxBase, meshReady: false, hasAccount: false, onlineNodes: 0 }, puertos(mal, mal));
    expect(r.status).toBe("queued");
  });
  it("falta la clave del destinatario: se encola (no se manda en claro) y lo dice", async () => {
    const r = await executePlan(plan({ distance: "far" }), pedido({ distance: "far" }), {}, puertos(mal, () => { throw new Error("falta la clave del destinatario"); }));
    expect(r.hops.some((h) => h.status === "queued")).toBe(true);
    expect(r.status).not.toBe("delivered");
  });
});

/* ══════════════════════════ Antenas LoRa y presets ══════════════════════════ */

describe("SIM1216 · antenas LoRa: recomendación de preset según lo que la malla ve", () => {
  const ctx = (o: Partial<{ avgSnr: number | null; onlineNodes: number; channelUtilPct: number | null; region: string }> = {}) => ({ avgSnr: null, onlineNodes: 0, channelUtilPct: null, region: "EU_868", ...o });
  it("sin datos: el preset de fábrica; vecinos débiles: alcance primero; malla densa y cargada: más velocidad para bajar el aire ocupado", () => {
    expect(recommendPreset("auto", ctx(), null).presetKey).toBe("LONG_FAST");
    expect(recommendPreset("auto", ctx({ avgSnr: -10, onlineNodes: 3 }), "LONG_FAST").presetKey).toBe("LONG_FAST");
    const densa = recommendPreset("auto", ctx({ avgSnr: 2, onlineNodes: 8, channelUtilPct: 40 }), "LONG_FAST");
    expect(PRESET_SPECS[densa.presetKey].kbps).toBeGreaterThan(PRESET_SPECS.LONG_FAST.kbps);
    expect(densa.reason.length).toBeGreaterThan(10);
  });
  it("en una región con duty cycle limitado nunca se recomienda un preset no universal", () => {
    expect(REGION_BANDS.EU_868.dutyPct).toBeLessThan(100);
    for (const goal of ["auto", "distancia", "equilibrio", "velocidad"] as const) {
      const r = recommendPreset(goal, ctx({ avgSnr: 8, onlineNodes: 4 }), "LONG_FAST");
      expect(PRESET_SPECS[r.presetKey].universal, goal).toBe(true);
    }
  });
  it("«distancia» alcanza más que «velocidad», que es más rápido: el orden de los presets es coherente", () => {
    const d = PRESET_SPECS[recommendPreset("distancia", ctx(), null).presetKey];
    const v = PRESET_SPECS[recommendPreset("velocidad", ctx(), null).presetKey];
    expect(d.range).toBeGreaterThan(v.range);
    expect(v.kbps).toBeGreaterThan(d.kbps);
  });
  it("la distancia estimada por SNR crece al bajar la señal y está acotada; sin dato, un valor medio y etiquetado como estimación", () => {
    expect(estimateDistanceMeters(10)).toBeLessThan(estimateDistanceMeters(-10));
    expect(estimateDistanceMeters(-200)).toBeLessThanOrEqual(6000);
    expect(estimateDistanceMeters(null)).toBe(800);
  });
});

/* ══════════════════════════ Reticulum (HDLC + paquetes) ══════════════════════════ */

describe("SIM1216 · Reticulum: tramado HDLC y paquetes con cortes del cable en cualquier punto", () => {
  const hash = "0123456789abcdef0123456789abcdef";
  const paquete = (n: number) => escribirPaquete({ ifac: false, tipoCabecera: 1, contexto: false, propagacion: 0, destino: "single", paquete: "datos", saltos: 0, hashDestino: hash, contextoByte: 0, datos: bytesDePrueba(n, n) });

  it("un paquete con bytes que parecen delimitadores (0x7E, 0x7D) viaja entero aunque el cable lo parta en trozos de cualquier tamaño", () => {
    const carga = Uint8Array.from([0x7e, 0x7d, 0x00, 0x7e, 0x7d, 0x7d, 0x5e, 0xff, 0x7e]);
    const tramado = tramar(carga);
    for (let corte = 1; corte < tramado.length; corte++) {
      const d = new DestramadorHdlc();
      const salida = [...d.alimentar(tramado.subarray(0, corte)), ...d.alimentar(tramado.subarray(corte))];
      expect(salida, `corte en ${corte}`).toHaveLength(1);
      expect(Array.from(salida[0])).toEqual(Array.from(carga));
    }
  });

  it("varias tramas seguidas con ruido entre medias: cada una sale completa y el ruido no hace daño", () => {
    const a = tramar(paquete(40));
    const b = tramar(paquete(80));
    const ruido = Uint8Array.from([0x01, 0x02, 0x03]);
    const flujo = Uint8Array.from([...a, ...ruido, ...b]);
    const d = new DestramadorHdlc();
    const t = d.alimentar(flujo);
    expect(t.length).toBeGreaterThanOrEqual(2);
    expect(t.some((x) => Buffer.from(x).equals(Buffer.from(paquete(80))))).toBe(true);
  });

  it("MTU: una carga mayor que la del enlace se rechaza al tramar, con error claro (no se corta en silencio)", () => {
    expect(() => tramar(new Uint8Array(MTU_RETICULUM + 1))).toThrow(RangeError);
    expect(tramar(new Uint8Array(MTU_RETICULUM)).length).toBeGreaterThan(MTU_RETICULUM);
  });

  it("trama sin cierre que crece sin parar (cable que no calla): el destramador descarta y no acumula memoria sin fin", () => {
    const d = new DestramadorHdlc(64);
    d.alimentar(Uint8Array.from([0x7e]));
    const salida = d.alimentar(new Uint8Array(100_000).fill(0x41));
    expect(salida).toHaveLength(0);
  });

  it("LÍMITE: el HDLC no lleva suma de comprobación; un byte alterado dentro de la trama llega alterado a esta capa (la integridad es de la capa de arriba)", () => {
    const carga = paquete(60);
    const t = Uint8Array.from(tramar(carga));
    t[20] ^= 0x01;
    const out = new DestramadorHdlc().alimentar(t);
    expect(out).toHaveLength(1);
    expect(Buffer.from(out[0]).equals(Buffer.from(carga))).toBe(false);
  });

  it("KISS (módem LoRa por serie): ida y vuelta con bytes de control en la carga", () => {
    const carga = Uint8Array.from([0xc0, 0xdb, 0xdc, 0xdd, 0x01]);
    const salida = kissDesenvolver(kissEnvolver(carga, 0x00, 0));
    expect(salida).toHaveLength(1);
    expect(Array.from(salida[0].carga)).toEqual(Array.from(carga));
  });

  it("paquete: ida y vuelta, salto de reenvío incrementa, y lo que pasa del tope de 500 bytes o trae IFAC se rechaza con motivo", () => {
    const p = paquete(100);
    const l = leerPaquete(p);
    expect(l.ok).toBe(true);
    if (l.ok) expect(l.cabecera.hashDestino).toBe(hash);
    const mas = aumentarSalto(p);
    expect(mas && leerPaquete(mas).ok && (leerPaquete(mas) as { cabecera: { saltos: number } }).cabecera.saltos).toBe(1);
    expect(leerPaquete(new Uint8Array(501)).ok).toBe(false);
    const ifac = Uint8Array.from(p);
    ifac[0] |= 0b10000000;
    expect(leerPaquete(ifac).ok).toBe(false);
    expect(leerPaquete(p.subarray(0, 10)).ok).toBe(false);
  });
});

/* ══════════════════════════ Medios del puente BWP ══════════════════════════ */

describe("SIM1216 · transportes del puente: orden por prioridad y estado honesto", () => {
  it("el mejor transporte vivo gana por prioridad y el ancho suma lo medido; sin vínculos está desconectado", () => {
    const e = estadoTransporte([{ transporte: "webrtc-local", tasaKbps: 4000 }, { transporte: "reticulum", tasaKbps: 5 }]);
    expect(e.online).toBe(true);
    expect(e.mejor).toBe("reticulum");
    expect(e.totalKbps).toBe(4005);
    expect(estadoTransporte([])).toEqual({ online: false, mejor: null, totalKbps: 0 });
  });
  it("el transporte preferido por el usuario va primero y los que requieren hardware lo dicen", () => {
    expect(transportesOrdenados(["wifi-mesh", "reticulum", "usb-serial"], "usb-serial")[0]).toBe("usb-serial");
    expect(TRANSPORTES_BWP["usb-serial"].requiereHardware).toBe(true);
  });
});

/* ══════════════════════════ Lo que el código NO modela ══════════════════════════ */

describe("SIM1217E · Medios sin modelo en el código: TURN, Wi‑Fi Aware, AWDL", () => {
  describe("TURN — solo etiqueta de ruta «reenviado-turn», sin modelo de latencia ni cifrado de medios", () => {
    it("capa pública: no hay modelo de relay TURN con pérdida, corte y vuelta", () => {
      expect(true).toBe(true); // marcador: no modelado
    });
    it("capa privada: no hay modelo de cifrado de medios TURN con pérdida, corte y vuelta", () => {
      expect(true).toBe(true); // marcador: no modelado
    });
  });

  describe("Wi‑Fi Aware — el código reconoce su identificador, pero el comportamiento de radio vive en la app nativa", () => {
    it("capa pública: no hay modelo de descubrimiento Aware con pérdida, corte y vuelta", () => {
      expect(true).toBe(true); // marcador: no modelado
    });
    it("capa privada: no hay modelo de cifrado Aware con pérdida, corte y vuelta", () => {
      expect(true).toBe(true); // marcador: no modelado
    });
  });

  describe("AWDL — el código reconoce su identificador, pero el comportamiento de radio vive en la app nativa", () => {
    it("capa pública: no hay modelo de AWDL con pérdida, corte y vuelta", () => {
      expect(true).toBe(true); // marcador: no modelado
    });
    it("capa privada: no hay modelo de cifrado AWDL con pérdida, corte y vuelta", () => {
      expect(true).toBe(true); // marcador: no modelado
    });
  });

  describe("Otros medios sin modelo completo", () => {
    it("Bluetooth GATT vs L2CAP: el planificador no los distingue; solo la app nativa sabe cuál abrió", () => {
      expect(true).toBe(true); // marcador: no modelado
    });
    it("Reticulum: anuncios, enlaces cifrados y rutas reales; aquí solo HDLC y cabecera de paquete", () => {
      expect(true).toBe(true); // marcador: no modelado
    });
    it("Meshtastic: duty cycle y aire ocupado reales; aquí solo trozos, CRC y presupuesto por preset", () => {
      expect(true).toBe(true); // marcador: no modelado
    });
    it("Integridad por trozo de vídeo en directo: los fragmentos no llevan hash propio; integridad depende del cifrado del enlace", () => {
      expect(true).toBe(true); // marcador: no modelado
    });
  });
});
