import { afterEach, describe, expect, it } from "vitest";
import { AJUSTES_PUERTA_POR_DEFECTO, type AjustesPuerta, type EstadoPropio } from "@/lib/malla/puerta/politica";
import { TablaPuertas, crearAnuncioPropio } from "@/lib/malla/puerta/tabla";
import { crearGestorPuerta, type GestorPuerta, type MetaVecino, type SocketSalida, type Trama } from "@/lib/malla/puerta/tunel";
import { crearRitmo } from "../ritmo";

/** Dos neuronas unidas en memoria: «cli» sin internet y «pue» con salida. El sitio manda `bajada` al abrirse. */
function pareja(o: { misma: boolean; kbps: number; bajada: number; est?: () => EstadoPropio; moviles?: AjustesPuerta["datosMoviles"]; alServir?: (n: number) => void; topeDatos?: () => boolean }) {
  const oyentes = new Map<string, (v: string, t: Trama, m: MetaVecino) => void>();
  const lados: string[] = [];
  const publica = { ...AJUSTES_PUERTA_POR_DEFECTO.publica, ofrecer: true, usar: true };
  const aj: AjustesPuerta = { ...AJUSTES_PUERTA_POR_DEFECTO, publica, ...(o.moviles ? { datosMoviles: o.moviles } : {}) };
  const nodo = (id: string, otro: string, est: () => EstadoPropio): GestorPuerta => {
    const ritmo = crearRitmo({ limiteKbps: () => o.kbps });
    return crearGestorPuerta({
      transporte: {
        yo: () => id,
        vecinos: () => [otro],
        tamTrozo: () => 4096,
        enviar: async (v, t) => (queueMicrotask(() => oyentes.get(v)?.(id, t, { mismaCuenta: o.misma, tipoEnlace: "local", etiqueta: "local" })), true),
        alRecibir: (cb) => (oyentes.set(id, cb), () => oyentes.delete(id)),
      },
      tabla: new TablaPuertas(() => Date.now(), id),
      ajustes: () => aj,
      estado: est,
      ...(id === "pue" ? { alServir: o.alServir, topeDatos: o.topeDatos } : {}),
      miCuenta: () => (o.misma ? "yo" : id),
      anuncioPropio: () => (est().conInternet ? crearAnuncioPropio({ id, uid: o.misma ? "yo" : id, capas: ["internet"], latenciaMs: 5, estado: est(), op: true, ahora: Date.now() }) : null),
      ritmoPublico: (_v, lado, n) => (lados.push(`${id}:${lado}`), ritmo.tomar("wifi", lado, n)),
      abrirTcp: async (): Promise<SocketSalida> => ({
        escribir: async () => undefined,
        alDatos: (cb) => void setTimeout(async () => { for (let i = 0; i < o.bajada; i += 4096) await cb(new Uint8Array(4096)); }, 5),
        alCerrar: () => undefined,
        cerrar: () => undefined,
      }),
    });
  };
  const con: EstadoPropio = { conInternet: true, bateria: null, cargando: true, medida: false, prestaPublica: true };
  const cli = nodo("cli", "pue", () => ({ ...con, conInternet: false }));
  const pue = nodo("pue", "cli", o.est ?? (() => con));
  return { cli, pue, lados };
}

const vivos: GestorPuerta[] = [];
afterEach(() => vivos.splice(0).forEach((g) => g.detener()));

async function descargar(o: Parameters<typeof pareja>[0]) {
  const p = pareja(o);
  vivos.push(p.cli, p.pue);
  p.cli.iniciar();
  p.pue.iniciar();
  p.pue.anunciar();
  await new Promise((r) => setTimeout(r, 20));
  const t = await p.cli.abrirTunel("ejemplo.org", 443);
  if ("error" in t) throw new Error(t.error);
  let bytes = 0;
  let motivo = "";
  const t0 = Date.now();
  await new Promise<void>((res) => {
    t.alCerrar((m) => ((motivo = m), res()));
    t.alDatos((b) => void ((bytes += b.length) >= o.bajada && res()));
  });
  return { bytes, motivo, ms: Date.now() - t0, lados: new Set(p.lados) };
}

const TAM = 40 * 4096; // 1,31 Mbit

describe("INT1222 · el límite por segundo se aplica a los túneles públicos", () => {
  it("una descarga pública va al ritmo del límite, contado como ofrecido en la puerta y propio en quien usa", async () => {
    const r = await descargar({ misma: false, kbps: 1000, bajada: TAM });
    expect(r.bytes).toBe(TAM);
    expect(r.ms).toBeGreaterThan(900);
    expect(r.ms).toBeLessThan(3000);
    expect(r.lados).toEqual(new Set(["pue:ofrecido", "cli:propio"]));
  });
  it("entre mis neuronas no se aplica", async () => {
    const r = await descargar({ misma: true, kbps: 1000, bajada: TAM });
    expect(r.lados.size).toBe(0);
    expect(r.ms).toBeLessThan(700);
  });
  it("si la salida pasa a ser limitada a mitad de una descarga, se corta", async () => {
    let presta = true;
    setTimeout(() => (presta = false), 400);
    const r = await descargar({ misma: false, kbps: 1000, bajada: TAM, est: () => ({ conInternet: true, bateria: null, cargando: true, medida: false, prestaPublica: presta }) });
    expect(r.motivo).toBe("cuota");
    expect(r.bytes).toBeLessThan(TAM);
  });
  it("INT1222-AB · cuenta lo que sale también para mis neuronas, y el tope escrito lo corta por datos móviles", async () => {
    const con: EstadoPropio = { conInternet: true, bateria: null, cargando: true, medida: true, prestaPublica: false };
    const moviles = { modo: "si" as const, bytesDia: 1024 ** 3 };
    let servidos = 0;
    const alServir = (n: number) => void (servidos += n);
    const r = await descargar({ misma: true, kbps: 1000, bajada: TAM, est: () => con, moviles, alServir });
    expect(r.bytes).toBe(TAM);
    expect(servidos).toBe(TAM);
    servidos = 0;
    const cortada = await descargar({ misma: true, kbps: 1000, bajada: TAM, est: () => con, moviles, alServir, topeDatos: () => servidos >= 5 * 4096 });
    expect(cortada.motivo).toBe("cuota");
    expect(cortada.bytes).toBeLessThan(TAM);
  });
});
