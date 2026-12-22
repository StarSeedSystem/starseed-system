/**
 * reticulum/cargar-motor — trae el motor Reticulum solo cuando la persona enciende la red (DSM1222A).
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * Personal RNS (`personal-rns` 0.3.7, MIT o Apache-2.0) pesa ~0,9 MB en WebAssembly: nada de esto es
 * un import estático, así que no entra en el paquete inicial ni en el layout raíz.
 *
 * El motor sabe traer su propio `.wasm`, pero con una dirección que solo conoce al ejecutarse, y ahí
 * webpack no lo encuentra («WasmLoadFailed»). Por eso se importa aquí con su ruta y se le entrega ya
 * iniciado: webpack lo publica como archivo aparte y la versión es siempre la del paquete instalado.
 */
import type { MotorReticulum } from "../conectores/motor-reticulum";

type ResultadoCrear = { readonly tag: string; readonly data?: unknown };
export interface PiezasMotor {
  crear(wasm: unknown): Promise<ResultadoCrear>;
  wasm(): Promise<unknown>;
}

const PIEZAS: PiezasMotor = {
  async crear(wasm) {
    const { Prns } = await import("personal-rns/browser");
    type Opciones = Parameters<typeof Prns.create>[0];
    return (await Prns.create({ wasm } as Opciones)) as ResultadoCrear;
  },
  async wasm() {
    // El paquete no exporta esta ruta por su nombre; por eso va relativa.
    const modulo = await import("../../../../node_modules/personal-rns/wasm/prns_wasm.js");
    await modulo.default();
    return modulo;
  },
};

function motivoDe(r: ResultadoCrear): string {
  const d = r.data as { detail?: unknown } | undefined;
  return typeof d?.detail === "string" ? `${r.tag}: ${d.detail}` : r.tag;
}

/** Crea un motor nuevo. Si no queda listo, lanza un error con el motivo que dio el motor. */
export async function cargarMotorReticulum(piezas: PiezasMotor = PIEZAS): Promise<MotorReticulum> {
  const r = await piezas.crear(await piezas.wasm());
  if (r.tag !== "Ready" || !r.data) throw new Error(`El motor Reticulum no arrancó (${motivoDe(r)})`);
  return r.data as MotorReticulum;
}
