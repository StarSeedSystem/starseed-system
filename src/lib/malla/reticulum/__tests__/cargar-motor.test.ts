import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { cargarMotorReticulum } from "../cargar-motor";

describe("cargarMotorReticulum (DSM1222A)", () => {
  it("entrega al motor el wasm ya iniciado y devuelve el motor listo", async () => {
    const wasm = { listo: true };
    const motor = { stop: async () => undefined };
    let recibido: unknown;
    const r = await cargarMotorReticulum({
      wasm: async () => wasm,
      crear: async (w) => { recibido = w; return { tag: "Ready", data: motor }; },
    });
    expect(recibido).toBe(wasm);
    expect(r).toBe(motor);
  });

  it("si no queda listo, dice el motivo del motor", async () => {
    const piezas = { wasm: async () => ({}), crear: async () => ({ tag: "WasmLoadFailed", data: { detail: "sin red" } }) };
    await expect(cargarMotorReticulum(piezas)).rejects.toThrow("WasmLoadFailed: sin red");
  });

  it("no importa el motor de forma estática y la versión es exacta", () => {
    const fuente = readFileSync(path.join(__dirname, "../cargar-motor.ts"), "utf8");
    expect(fuente).not.toMatch(/^import (?!type).*personal-rns/m);
    const pkg = JSON.parse(readFileSync(path.join(process.cwd(), "package.json"), "utf8"));
    expect(pkg.dependencies["personal-rns"]).toBe("0.3.7");
  });
});
