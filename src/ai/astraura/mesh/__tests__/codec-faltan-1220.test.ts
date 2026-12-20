/**
 * SIM1220-D7 · NACK selectivo por trozo PERDIDO. SIM1217B ya pedía reenvío con CRC malo (`onNack`); faltaba el caso
 * más común: un trozo que no llega. La ventana esperaba 90 s y caducaba sin pedir nada. Ahora, tras
 * CHUNK_NACK_SILENCE_MS sin novedad, `ventanasCalladas` la devuelve (como mucho CHUNK_NACK_MAX_RETRIES veces) y
 * quien llama (index.ts) pide `missingOf` con un `chunk-req`; el emisor reenvía SOLO esos trozos.
 */
import { afterEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { decodeFrame, encodeMessage, Reassembler } from "../codec";
import { CHUNK_NACK_MAX_RETRIES, CHUNK_NACK_SILENCE_MS, REASSEMBLY_TIMEOUT_MS } from "../constants";
import { olvidarTramasEnviadas, recordarTramasEnviadas, tramasParaReenvio } from "../sync";

const ruido = (n: number, semilla: number) => {
  let x = semilla >>> 0;
  return Buffer.from(Array.from({ length: n }, () => ((x = (x * 1664525 + 1013904223) >>> 0) >>> 24))).toString("base64");
};

afterEach(() => olvidarTramasEnviadas());

describe("SIM1220-D7 · NACK selectivo por trozo perdido", () => {
  it("un trozo perdido: tras el silencio la ventana se devuelve con lo que falta (solo ese índice), no antes", async () => {
    const e = (await encodeMessage({ texto: ruido(500, 1) }, { cls: "P2", type: "message", msgId: 71 }))!;
    expect(e.frames.length).toBeGreaterThan(2);
    const r = new Reassembler();
    for (const [i, f] of e.frames.entries()) if (i !== 1) await r.push(decodeFrame(f)!, 9, 1_000);
    expect(r.ventanasCalladas(1_000 + CHUNK_NACK_SILENCE_MS - 1)).toEqual([]);
    expect(r.ventanasCalladas(1_000 + CHUNK_NACK_SILENCE_MS)).toEqual([{ from: 9, msgId: 71, intento: 1 }]);
    expect(r.missingOf(9, 71)).toEqual([1]);
  });

  it("como mucho CHUNK_NACK_MAX_RETRIES peticiones, separadas por el silencio, y la ventana sigue caducando a los 90 s", async () => {
    const e = (await encodeMessage({ texto: ruido(500, 2) }, { cls: "P2", type: "message", msgId: 72 }))!;
    const r = new Reassembler();
    await r.push(decodeFrame(e.frames[0])!, 9, 0);
    const intentos: number[] = [];
    for (let t = 0; t <= REASSEMBLY_TIMEOUT_MS; t += 5_000) for (const v of r.ventanasCalladas(t)) intentos.push(v.intento);
    expect(intentos).toEqual(Array.from({ length: CHUNK_NACK_MAX_RETRIES }, (_, i) => i + 1));
    expect(r.sweep(REASSEMBLY_TIMEOUT_MS + 1)).toEqual([{ from: 9, msgId: 72 }]);
  });

  it("ventanas completas, ya entregadas o «sospechosas» por CRC (esas piden por onNack) no se devuelven", async () => {
    const e = (await encodeMessage({ texto: ruido(500, 3) }, { cls: "P2", type: "message", msgId: 73 }))!;
    const pedidos: number[] = [];
    const r = new Reassembler({ onNack: (n) => pedidos.push(n.msgId) });
    const rotos = e.frames.map((f) => Uint8Array.from(f));
    rotos[0][20] ^= 0x01;
    for (const f of rotos) await r.push(decodeFrame(f)!, 9, 0);
    expect(pedidos).toEqual([73]);
    expect(r.ventanasCalladas(CHUNK_NACK_SILENCE_MS * 2)).toEqual([]);
    const sano = new Reassembler();
    let m = null;
    for (const f of e.frames) m = (await sano.push(decodeFrame(f)!, 9, 0)) ?? m;
    expect(m).not.toBeNull();
    expect(sano.ventanasCalladas(CHUNK_NACK_SILENCE_MS * 2)).toEqual([]);
  });

  it("de punta a punta: trozo perdido → chunk-req con missingOf → el emisor reenvía solo ese trozo → se entrega el mensaje", async () => {
    const cuerpo = { texto: ruido(500, 4) };
    const e = (await encodeMessage(cuerpo, { cls: "P2", type: "message", msgId: 74 }))!;
    recordarTramasEnviadas(74, e.frames, { cls: "P2", type: "message" }, 0);
    const r = new Reassembler();
    for (const [i, f] of e.frames.entries()) if (i !== 2) await r.push(decodeFrame(f)!, 9, 0);
    const [v] = r.ventanasCalladas(CHUNK_NACK_SILENCE_MS);
    const pedido = tramasParaReenvio(v.msgId, r.missingOf(v.from, v.msgId), CHUNK_NACK_SILENCE_MS);
    expect(pedido?.frames).toHaveLength(1);
    const m = await r.push(decodeFrame(pedido!.frames[0])!, 9, CHUNK_NACK_SILENCE_MS + 500);
    expect(m?.body).toEqual(cuerpo);
  });

  it("index.ts lo cablea: en el barrido pide `missingOf` de las ventanas calladas con un chunk-req", () => {
    const index = readFileSync(resolve(__dirname, "../index.ts"), "utf8");
    expect(index).toMatch(/ventanasCalladas\(/);
    expect(index).toMatch(/missingOf\(/);
  });
});
