/**
 * SIM1217A · archivos por la malla — dos garantías que el banco SIM1216 dejó como «pendiente» (7 y 8):
 *   1) Un trozo que llega CORRUPTO (no cuadra con su SHA-256) se descarta y se VUELVE A PEDIR: el archivo termina
 *      completo e íntegro en vez de fallar entero.
 *   2) Con un 50 % de pérdida en TODOS los mensajes (control incluido), los estados finales del remitente y del receptor
 *      COINCIDEN (los dos «completada», o ninguno: nadie se queda «transfiriendo»/«verificando» para siempre).
 * Motores REALES (`crearMotorArchivos`) en los dos extremos; el cable es el del banco (`banco-simulacion-arnes`).
 */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { crearAlmacenEnMemoria, crearMotorArchivos, type CanalArchivos, type ConfigMotorArchivos, type MotorArchivos } from "@/lib/network/archivos-malla";
import { bytesDePrueba, corromperTrozoBase64, corromperTrozoBinario, crearEnlaceSim, esperarHasta, type FallosCable } from "@/lib/malla/__tests__/banco-simulacion-arnes";

const sha = (d: Uint8Array | ArrayBuffer) => createHash("sha256").update(d instanceof Uint8Array ? d : new Uint8Array(d)).digest("hex");
const TERMINALES = new Set(["completada", "error", "rechazada", "cancelada"]);

const CFG_RAPIDA: ConfigMotorArchivos = {
  tamanoChunkBase64: 4096,
  esperaTrozosFaltantesMs: 250,
  intervaloLatidoMs: 100,
  esperaSinNoticiasMs: 1500,
  esperaVerificacionMs: () => 1500,
  reenvioOfertaMs: 300,
  reintento: { maxIntentos: 4, esperaBaseMs: 5, jitterMs: 1, esperaMaximaMs: 20 },
};

function pareja(canalA: CanalArchivos, canalB: CanalArchivos, cfg: ConfigMotorArchivos = {}) {
  const recibidos = new Map<string, Blob>();
  const motorA = crearMotorArchivos({ almacen: crearAlmacenEnMemoria(), ...CFG_RAPIDA, ...cfg });
  const motorB: MotorArchivos = crearMotorArchivos({
    almacen: crearAlmacenEnMemoria(),
    ...CFG_RAPIDA,
    onOfertaEntrante: (o) => motorB.aceptarOferta(o.id),
    onCompletado: (e, b) => recibidos.set(e.id, b),
    ...cfg,
  });
  canalA.alMensaje((d) => motorA.manejarMensaje(canalA, d));
  canalB.alMensaje((d) => motorB.manejarMensaje(canalB, d, { mismaCuenta: false, verificarPermiso: () => true }));
  return { motorA, motorB, recibidos };
}

async function enviarYEsperar(p: ReturnType<typeof pareja>, canalA: CanalArchivos, datos: Uint8Array, plazoMs = 20_000) {
  const r = await p.motorA.enviarArchivo(canalA, new Blob([new Uint8Array(datos)]), "prueba.bin", { tipo: "dispositivo", id: "B" }, { tipoMime: "application/octet-stream" });
  await esperarHasta(() => TERMINALES.has(p.motorA.estadoDe(r.id)?.fase ?? "") && (p.motorA.estadoDe(r.id)?.fase !== "completada" || p.recibidos.has(r.id)), plazoMs);
  const e = p.motorA.estadoDe(r.id);
  const blob = p.recibidos.get(r.id);
  return { id: r.id, fase: e?.fase ?? "?", motivo: e?.motivo, integro: !!blob && blob.size === datos.byteLength && sha(await blob.arrayBuffer()) === sha(datos) };
}

describe("SIM1217A · un trozo corrupto se vuelve a pedir", () => {
  it("trozo en base64 alterado UNA vez: el receptor lo descarta, lo pide de nuevo y el archivo llega íntegro", async () => {
    let n = 0;
    const alterarUno: FallosCable["alterar"] = (d) => (typeof d === "string" && d.startsWith('{"t":"archivo.chunk"') && ++n === 5 ? corromperTrozoBase64(d) : d);
    const enlace = crearEnlaceSim({ ida: { alterar: alterarUno } });
    const p = pareja(enlace.a, enlace.b);
    const datos = bytesDePrueba(120_000, 9);
    const r = await enviarYEsperar(p, enlace.a, datos);
    expect(enlace.a.estadisticas().alterados).toBe(1);
    expect(r.fase, `motivo: ${r.motivo}`).toBe("completada");
    expect(r.integro).toBe(true);
    // El receptor también acaba «completada» (y no con un error de integridad).
    const enB = p.motorB.listaTransferencias().find((t) => t.id === r.id);
    expect(enB?.fase).toBe("completada");
  }, 30_000);

  it("trozo binario alterado UNA vez (enlace directo de datos): se vuelve a pedir y llega íntegro", async () => {
    let n = 0;
    const enlace = crearEnlaceSim({ ida: { alterar: (d) => (typeof d !== "string" && ++n === 3 ? corromperTrozoBinario(d) : d) }, binario: true, tamanoTrozo: 16 * 1024 });
    const p = pareja(enlace.a, enlace.b);
    const datos = bytesDePrueba(180_000, 10);
    const r = await enviarYEsperar(p, enlace.a, datos);
    expect(enlace.a.estadisticas().alterados).toBe(1);
    expect(r.fase, `motivo: ${r.motivo}`).toBe("completada");
    expect(r.integro).toBe(true);
  }, 30_000);

  it("un salto que corrompe SIEMPRE el mismo trozo: no se entrega nada corrupto y los dos lados acaban en error (sin bucle infinito)", async () => {
    // Corrompe todas las copias del trozo 3 (un salto malicioso persistente).
    const alterarSiempre: FallosCable["alterar"] = (d) => (typeof d === "string" && d.startsWith('{"t":"archivo.chunk"') && /"index":3,/.test(d) ? corromperTrozoBase64(d) : d);
    const enlace = crearEnlaceSim({ ida: { alterar: alterarSiempre } });
    const p = pareja(enlace.a, enlace.b);
    const datos = bytesDePrueba(60_000, 11);
    const r = await enviarYEsperar(p, enlace.a, datos);
    expect(r.fase).toBe("error");
    expect(r.integro).toBe(false);
    expect(p.recibidos.size).toBe(0);
    await esperarHasta(() => TERMINALES.has(p.motorB.listaTransferencias().find((t) => t.id === r.id)?.fase ?? ""), 5000);
    expect(p.motorB.listaTransferencias().find((t) => t.id === r.id)?.fase).toBe("error");
  }, 30_000);
});

describe("SIM1217A · 50 % de pérdida en todos los mensajes: estados finales coherentes en los dos lados", () => {
  for (const semilla of [3, 11, 21, 42]) {
    it(`semilla ${semilla}: los dos lados terminan y en el MISMO estado (completada ↔ completada; si no, ninguno completado)`, async () => {
      const enlace = crearEnlaceSim({ ida: { perdida: 0.5, latenciaMs: 2 }, vuelta: { perdida: 0.5, latenciaMs: 2 }, semilla });
      const p = pareja(enlace.a, enlace.b);
      const datos = bytesDePrueba(40_000, semilla);
      const r = await enviarYEsperar(p, enlace.a, datos, 40_000);
      expect(TERMINALES.has(r.fase), `A quedó en ${r.fase}`).toBe(true);
      // Estados FINALES: se deja asentar (un «ok» o un aviso de rendición tardío pueden cambiar uno de los dos) con
      // tope; el receptor tiene su propia vigilancia, así que tampoco se queda colgado.
      const faseA = () => p.motorA.estadoDe(r.id)?.fase ?? "?";
      const faseB = () => p.motorB.listaTransferencias().find((t) => t.id === r.id)?.fase;
      const coherentes = () => {
        const b = faseB();
        if (b === undefined) return TERMINALES.has(faseA()) && faseA() !== "completada";
        return TERMINALES.has(faseA()) && TERMINALES.has(b) && (faseA() === "completada") === (b === "completada");
      };
      await esperarHasta(coherentes, 20_000);
      const a = faseA();
      const b = faseB();
      expect(TERMINALES.has(a), `A quedó en ${a}`).toBe(true);
      // B puede no haber visto nunca la oferta (se perdió siempre): entonces A no puede haber completado.
      if (b === undefined) expect(a).not.toBe("completada");
      else {
        expect(TERMINALES.has(b), `B quedó en ${b} (A: ${a} · ${p.motorA.estadoDe(r.id)?.motivo})`).toBe(true);
        expect(b === "completada", `A: ${a} (${p.motorA.estadoDe(r.id)?.motivo}) · B: ${b}`).toBe(a === "completada");
      }
      if (a === "completada") expect(p.recibidos.has(r.id)).toBe(true);
    }, 70_000);
  }
});
