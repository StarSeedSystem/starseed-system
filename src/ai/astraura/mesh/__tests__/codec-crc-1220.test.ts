/**
 * SIM1217B · radio: una trama con CRC malo PIDE REENVÍO (pendiente 4 del banco SIM1216).
 * Antes, al completar la ventana con un trozo alterado, el CRC fallaba, la ventana se BORRABA y el receptor ya no
 * sabía que faltaba nada: ni se entregaba corrupto ni se pedía otra vez (pérdida silenciosa).
 * Ahora: la ventana se conserva «sospechosa», se pide el reenvío (NACK `chunk-req` por el códec y `missingOf`) y en
 * cuanto llega la copia buena del trozo dañado el mensaje se entrega ENTERO y correcto. Nunca se entrega corrupto.
 * Lado emisor (`sync.ts`): recuerda las tramas enviadas y atiende el `chunk-req` volviendo a mandar esas tramas.
 */
import { describe, expect, it } from "vitest";
import { decodeFrame, encodeMessage, Reassembler, type NackCrc } from "@/ai/astraura/mesh/codec";
import { tramasParaReenvio, recordarTramasEnviadas, olvidarTramasEnviadas } from "@/ai/astraura/mesh/sync";

/** Texto pseudoaleatorio (poco comprimible: varios trozos de radio), reproducible por semilla. */
const cuerpo = (n: number, semilla = 1) => {
  let a = semilla >>> 0;
  let txt = "";
  for (let i = 0; i < n; i++) {
    a = (Math.imul(a, 1664525) + 1013904223) >>> 0;
    txt += String.fromCharCode(33 + (a >>> 24) % 90);
  }
  return { txt };
};

describe("SIM1217B · trama de radio con CRC malo", () => {
  it("el CRC malo NO borra la ventana: pide reenvío de los trozos (NACK) y no entrega nada corrupto", async () => {
    const nacks: NackCrc[] = [];
    const r = new Reassembler({ onNack: (n) => nacks.push(n) });
    const e = (await encodeMessage(cuerpo(400, 6), { cls: "P2", type: "message", msgId: 15 }))!;
    const rotos = e.frames.map((f) => Uint8Array.from(f));
    rotos[0][20] ^= 0x55;
    const salidas: unknown[] = [];
    for (const f of rotos) {
      const m = await r.push(decodeFrame(f)!, 9, 1000);
      if (m) salidas.push(m);
    }
    expect(salidas).toHaveLength(0); // nunca corrupto
    expect(r.pendingCount).toBe(1); // la ventana sigue viva
    expect(nacks).toHaveLength(1);
    expect(nacks[0]).toMatchObject({ from: 9, msgId: 15, motivo: "crc" });
    expect(nacks[0].indices).toEqual(e.frames.map((_, i) => i)); // no se sabe cuál: se piden todos
    expect(r.missingOf(9, 15)).toEqual(e.frames.map((_, i) => i));
  });

  it("al llegar la copia buena del trozo dañado se entrega el mensaje correcto (sin esperar al resto)", async () => {
    const r = new Reassembler({ onNack: () => undefined });
    const e = (await encodeMessage(cuerpo(700, 7), { cls: "P2", type: "message", msgId: 16 }))!;
    const rotos = e.frames.map((f) => Uint8Array.from(f));
    expect(e.frames.length).toBeGreaterThanOrEqual(3);
    rotos[1][25] ^= 0x01;
    for (const f of rotos) expect(await r.push(decodeFrame(f)!, 4, 1000)).toBeNull();
    // Antes la ventana se borraba aquí y el reenvío de un solo trozo abría una ventana nueva, incompleta, para siempre.
    // Reenvío: llega primero el trozo 0 (igual que el guardado) y después el 1 bueno.
    expect(await r.push(decodeFrame(e.frames[0])!, 4, 1100)).toBeNull();
    const m = await r.push(decodeFrame(e.frames[1])!, 4, 1200);
    expect(m?.body).toEqual(cuerpo(700, 7));
    expect(r.pendingCount).toBe(0);
  });

  it("mensaje de UN trozo con CRC malo: también se pide y el reenvío lo completa", async () => {
    const nacks: NackCrc[] = [];
    const r = new Reassembler({ onNack: (n) => nacks.push(n) });
    const e = (await encodeMessage({ txt: "hola" }, { cls: "P1", type: "message", msgId: 17 }))!;
    expect(e.frames).toHaveLength(1);
    const roto = Uint8Array.from(e.frames[0]);
    roto[roto.length - 1] ^= 0x10;
    expect(await r.push(decodeFrame(roto)!, 2, 1000)).toBeNull();
    expect(nacks.map((n) => n.indices)).toEqual([[0]]);
    expect((await r.push(decodeFrame(e.frames[0])!, 2, 1500))?.body).toEqual({ txt: "hola" });
  });

  it("un salto que estropea SIEMPRE: tras los reintentos se rinde (ventana fuera), sin bucle y sin entregar nada", async () => {
    const nacks: NackCrc[] = [];
    const r = new Reassembler({ onNack: (n) => nacks.push(n) });
    const e = (await encodeMessage(cuerpo(300, 8), { cls: "P2", type: "message", msgId: 18 }))!;
    const rotos = e.frames.map((f) => Uint8Array.from(f));
    rotos[0][15] ^= 0x22;
    for (let ronda = 0; ronda < 6; ronda++) {
      for (const f of rotos) expect(await r.push(decodeFrame(f)!, 5, 1000 + ronda)).toBeNull();
    }
    expect(nacks.length).toBeGreaterThanOrEqual(1);
    expect(nacks.length).toBeLessThanOrEqual(3);
    expect(r.missingOf(5, 18)).toEqual([]);
  });

  it("sin oyente de NACK (uso anterior) el comportamiento es compatible: no lanza y tampoco entrega corrupto", async () => {
    const r = new Reassembler();
    const e = (await encodeMessage(cuerpo(700, 9), { cls: "P2", type: "message", msgId: 19 }))!;
    const rotos = e.frames.map((f) => Uint8Array.from(f));
    rotos[2][12] ^= 0xff;
    for (const f of rotos) expect(await r.push(decodeFrame(f)!, 3, 1000)).toBeNull();
    // y el reenvío de la copia buena también completa aquí
    expect((await r.push(decodeFrame(e.frames[2])!, 3, 1200))?.body).toEqual(cuerpo(700, 9));
  });

  it("emisor: guarda las tramas enviadas y devuelve las pedidas por un chunk-req (y nada de lo que no tiene)", async () => {
    const e = (await encodeMessage(cuerpo(400, 10), { cls: "P2", type: "message", msgId: 20 }))!;
    recordarTramasEnviadas(e.msgId, e.frames, { cls: "P2", type: "message" }, 1000);
    const pedidas = tramasParaReenvio(20, [1, 0, 99], 2000);
    expect(pedidas?.frames).toEqual([e.frames[1], e.frames[0]]);
    expect(pedidas?.cls).toBe("P2");
    expect(tramasParaReenvio(21, [0], 2000)).toBeNull();
    olvidarTramasEnviadas();
    expect(tramasParaReenvio(20, [0], 2000)).toBeNull();
  });

  it("de punta a punta: CRC malo → NACK → el emisor reenvía esas tramas → el receptor entrega el mensaje correcto", async () => {
    const e = (await encodeMessage(cuerpo(500, 11), { cls: "P2", type: "message", msgId: 22 }))!;
    recordarTramasEnviadas(e.msgId, e.frames, { cls: "P2", type: "message" }, 1000);
    const nacks: NackCrc[] = [];
    const r = new Reassembler({ onNack: (n) => nacks.push(n) });
    const rotos = e.frames.map((f) => Uint8Array.from(f));
    rotos[rotos.length - 1][11] ^= 0x40;
    for (const f of rotos) expect(await r.push(decodeFrame(f)!, 8, 1000)).toBeNull();
    expect(nacks).toHaveLength(1);
    const reenvio = tramasParaReenvio(nacks[0].msgId, nacks[0].indices, 1500)!;
    let entregado: unknown = null;
    for (const f of reenvio.frames) {
      const m = await r.push(decodeFrame(f)!, 8, 1600);
      if (m) entregado = m.body;
    }
    expect(entregado).toEqual(cuerpo(500, 11));
    olvidarTramasEnviadas();
  });
});
