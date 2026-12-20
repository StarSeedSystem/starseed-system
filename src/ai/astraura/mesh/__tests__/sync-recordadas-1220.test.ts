/**
 * REV1220-9 · Lo recordado para atender un `chunk-req` (32 mensajes) solo guarda mensajes de DATOS que el otro lado
 * puede pedir: ni `chunk-req` ni latidos de presencia. Antes cada `chunk-req` y cada latido ocupaba un hueco y
 * expulsaba los datos que de verdad se iban a pedir.
 */
import { afterEach, describe, expect, it } from "vitest";
import { olvidarTramasEnviadas, recordarTramasEnviadas, seRecuerdaParaReenvio, tramasParaReenvio } from "@/ai/astraura/mesh/sync";

const trama = (n: number) => new Uint8Array([n & 0xff, 1, 2, 3]);

afterEach(() => olvidarTramasEnviadas());

describe("REV1220-9 · enviadasRecientes solo guarda datos que puedan pedirse", () => {
  it("qué tipos se recuerdan", () => {
    expect((["alert", "message", "post", "state-delta", "manifest"] as const).every((t) => seRecuerdaParaReenvio(t))).toBe(true);
    expect(seRecuerdaParaReenvio("chunk-req")).toBe(false);
    expect(seRecuerdaParaReenvio("presence")).toBe(false);
  });

  it("los `chunk-req` y los latidos no se recuerdan ni expulsan los datos", () => {
    for (let id = 1; id <= 32; id++) recordarTramasEnviadas(id, [trama(id), trama(id + 1)], { cls: "P1", type: "message" }, 1000);
    for (let id = 100; id < 140; id++) {
      recordarTramasEnviadas(id, [trama(id)], { cls: "P2", type: id % 2 ? "chunk-req" : "presence" }, 1000);
    }
    expect(tramasParaReenvio(100, [0], 2000)).toBeNull();
    expect(tramasParaReenvio(101, [0], 2000)).toBeNull();
    expect(tramasParaReenvio(1, [1], 2000)?.frames).toEqual([trama(2)]);
    expect(tramasParaReenvio(32, [0], 2000)?.frames).toEqual([trama(32)]);
  });
});
