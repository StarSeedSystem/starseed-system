/**
 * SIM1217A · Prueba para el reintento de trozos corruptos en la malla.
 */
import { describe, expect, it } from "vitest";
import { crearAlmacenEnMemoria, crearMotorArchivos, type ConfigMotorArchivos } from "@/lib/network/archivos-malla";
import { bytesDePrueba, corromperTrozoBase64, crearEnlaceSim, esperarHasta } from "./banco-simulacion-arnes";
import { createHash } from "node:crypto";

const sha = (d: Uint8Array | ArrayBuffer) => createHash("sha256").update(d instanceof Uint8Array ? d : new Uint8Array(d)).digest("hex");
const TERMINALES = new Set(["completada", "error", "rechazada", "cancelada"]);
const CFG_RAPIDA: ConfigMotorArchivos = {
  tamanoChunkBase64: 4096,
  esperaTrozosFaltantesMs: 250,
  intervaloLatidoMs: 100,
  esperaSinNoticiasMs: 3000,
  esperaVerificacionMs: () => 4000,
  reintento: { maxIntentos: 5, esperaBaseMs: 5, jitterMs: 1, esperaMaximaMs: 20 },
};

describe("SIM1217A · Reintento de trozos corruptos", () => {
  it("si un trozo está corrupto (SHA-256 no coincide), se vuelve a pedir y la transferencia llega íntegra", async () => {
    let corrupto = false;
    const { a, b } = conEnlaceConAlteracion(() => {
      if (!corrupto) {
        corrupto = true;
        return true;
      }
      return false;
    });
    // ...
  });
});
