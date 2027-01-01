/** PSP0101B · el archivo de prueba de una neurona propia se acepta solo; lo demás sigue preguntando. */
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ARCHIVO_DE_PRUEBA, crearAlmacenEnMemoria, crearMotorArchivos, esPruebaPropia, type CanalArchivos, type ContextoRecepcion } from "../archivos-malla";

const MIA = "a".repeat(64);
const ctxDe = (huella: string): ContextoRecepcion => ({ mismaCuenta: false, verificarPermiso: () => true, verificacion: { tipo: "firma", huella, texto: "firma" } });
const mias = async () => [MIA];

/** Dos motores por un canal en memoria: lo que recibe B lleva el contexto del Bluetooth (pregunta siempre). */
async function recibe(nombre: string, huella: string, espera = 40): Promise<string | undefined> {
  const aA: Array<(d: string | ArrayBuffer) => void> = [];
  const b = crearMotorArchivos({ almacen: crearAlmacenEnMemoria(), huellasDeMiCuenta: mias });
  const canalB: CanalArchivos = { enviar: (t) => (queueMicrotask(() => aA.forEach((f) => f(t))), true), alMensaje: () => () => undefined };
  const canalA: CanalArchivos = {
    enviar: (t) => (queueMicrotask(() => b.manejarMensaje(canalB, t, ctxDe(huella))), true),
    admiteAnuncio: () => true,
    alMensaje: (f) => (aA.push(f), () => undefined),
  };
  const a = crearMotorArchivos({ almacen: crearAlmacenEnMemoria(), tamanoChunkBase64: 4096 });
  canalA.alMensaje((d) => a.manejarMensaje(canalA, d));
  const r = await a.enviarArchivo(canalA, new Blob([new Uint8Array(20_000).fill(7)]), nombre, { tipo: "dispositivo" });
  await r.listo;
  for (let i = 0; i < espera && b.estadoDe(r.id)?.fase !== "completada"; i++) await new Promise((s) => setTimeout(s, 5));
  return b.estadoDe(r.id)?.fase;
}

describe("PSP0101B · archivo de prueba", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("de una neurona de la cuenta llega entero sin que nadie acepte", async () => expect(await recibe(ARCHIVO_DE_PRUEBA, MIA, 1600)).toBe("completada"));
  it("otro archivo de la misma neurona sigue preguntando", async () => expect(await recibe("foto.jpg", MIA)).toBe("pendiente-aceptar"));
  it("el de prueba desde una neurona ajena sigue preguntando", async () => expect(await recibe(ARCHIVO_DE_PRUEBA, "b".repeat(64))).toBe("pendiente-aceptar"));

  it("no vale sin firma, con tamaño de más, con «preguntar siempre» ni si el espejo falla", async () => {
    const msg = { nombre: ARCHIVO_DE_PRUEBA, tamano: 1000 };
    expect(await esPruebaPropia(msg, ctxDe(MIA), mias)).toBe(true);
    expect(await esPruebaPropia(msg, { mismaCuenta: false, verificacion: { tipo: "codigo", huella: MIA, texto: "" } }, mias)).toBe(false);
    expect(await esPruebaPropia({ ...msg, tamano: 104_857_601 }, ctxDe(MIA), mias)).toBe(false);
    expect(await esPruebaPropia(msg, ctxDe(MIA), async () => Promise.reject(new Error("x")))).toBe(false);
    vi.stubGlobal("window", { localStorage: { getItem: () => "0" } });
    expect(await esPruebaPropia(msg, ctxDe(MIA), mias)).toBe(false);
  });

  it("el banco manda el archivo con ese mismo nombre", () => {
    expect(readFileSync("src/lib/banco-llamadas/app.ts", "utf8")).toContain(`new File([datos], "${ARCHIVO_DE_PRUEBA}")`);
  });
});
