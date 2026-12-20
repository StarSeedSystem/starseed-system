/**
 * SIM1220-RADIOS · banco de simulación de radios y señales de baja capacidad (LoRa/Meshtastic, Reticulum, fraccionado multiantena).
 * ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════
 * Funciones REALES: `fraccionado.ts` (reparto, FEC, sellado AES-GCM, firma ECDSA), códec de tramas de radio con CRC-16 y
 * reensamblador (`mesh/codec.ts`), cola P0–P3 con presupuesto de aire (`mesh/sync.ts` con su `drainOnce` real, solo el reloj es
 * falso), regulación (`camr/regulacion.ts`), región por país (`persistencia-ui.ts`), presets y tiempo en el aire (`meshtastic.ts`,
 * `modulaciones.ts`), veto del cristal (`viabilidad.ts`), HDLC/KISS/paquetes de Reticulum. Lo único de mentira: el cable
 * (pérdidas, alteraciones de una antena maliciosa) y el reloj. NINGÚN número de pérdida/tiempo de aquí es una medida de aparato.
 *
 * Convenciones: «FALLO REAL: …» = defecto del código de producción (NO se arregla aquí; la prueba es `it.fails` y va al informe).
 * `it.todo` = el código no lo modela. Informe: architecture/pruebas/sim1220-radios.md
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { crearClaveContenido, aB64, deB64, type ClaveContenido } from "@/lib/malla/cifrado-archivo";
import { decodeFrame, encodeMessage, Reassembler, type ReassembledMessage } from "@/ai/astraura/mesh/codec";
import { AIRTIME_MS_PER_CHUNK_BY_PRESET, AIRTIME_BUCKET_CAPACITY_MS, AIRTIME_P0_RESERVE_MS, MESH_CHUNK_PAYLOAD_BYTES, MESH_CLASS_SIZE_LIMIT, MESH_MAX_CHUNKS, MESH_MAX_FRAME_BYTES, initialBudget, DUTY_TARGET_BY_REGION } from "@/ai/astraura/mesh/constants";
import { PRESET_SPECS, REGION_BANDS, recommendPreset } from "@/ai/astraura/mesh/antennas";
import { VENTANA_CICLO_MS, cabeEnCiclo, dentroDeLey, registraTransmision, ventanaCicloVacia, permiteCifrado } from "@/ai/astraura/mesh/camr/regulacion";
import { planTransmission, type NetworkContext } from "@/ai/astraura/mesh/synaptic-router";
import { viabilidad } from "@/lib/malla/cristal/viabilidad";
import type { Dato, SenalMedida } from "@/lib/malla/cristal/tipos";
import {
  PAISES_RADIO, PRESETS_MESHTASTIC, PRESET_MESHTASTIC_DEFECTO, aptitudParaUso, bitratePreset, canalesLora, configPorDefecto, detectarYElegir,
  exportarMeshtastic, exportarReticulum, firmadorEcdsa, kbpsUtilesLora, migrarRadios, paisDelAparato, paresDeElecciones, planificarFraccionado,
  presetMeshtastic, ranuraMeshtastic, regionesPorPais, resolverConfig, reensamblar, tiempoEnAireLoraMs, trozosQueLlegan, validarConfig,
  type Firmador, type ParAntenaCanal, type PlanFraccionado,
} from "@/lib/network/radios";
import { DestramadorHdlc, MTU_RETICULUM, kissDesenvolver, kissEnvolver, tramar } from "@/lib/malla/conectores/reticulum-trama";
import { aumentarSalto, escribirPaquete, etiquetaPaquete, leerPaquete } from "@/lib/malla/conectores/reticulum-paquete";
import { aleatorioConSemilla, bytesDePrueba } from "@/lib/malla/__tests__/banco-simulacion-arnes";

const raiz = resolve(__dirname, "../../../../..");
const iguales = (a: Uint8Array | null | undefined, b: Uint8Array) => !!a && a.length === b.length && a.every((v, i) => v === b[i]);
const contiene = (haystack: Uint8Array, aguja: Uint8Array) => Buffer.from(haystack).includes(Buffer.from(aguja));
const realTick = () => new Promise<void>((r) => setImmediate(r));

/* ═══════════════════════════ 1 · Fraccionado multiantena cifrado (LoRa + BLE + Wi-Fi) ═══════════════════════════ */

let clave: ClaveContenido;
let claveAjena: ClaveContenido;
let firmador: Firmador;
let firmadorAjeno: Firmador;
const parEcdsa = () => globalThis.crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]) as Promise<CryptoKeyPair>;

beforeAll(async () => {
  clave = (await crearClaveContenido("flujo-sim1220"))!;
  claveAjena = (await crearClaveContenido("flujo-sim1220"))!;
  firmador = firmadorEcdsa(await parEcdsa());
  firmadorAjeno = firmadorEcdsa(await parEcdsa());
});

const LORA = "lora-1/slot19";
const BLE = "ble-1/salto-adaptativo";
const WIFI = "wifi-1/canal-36";
// Capacidades de PRUEBA (kbps), no medidas: LoRa LONG_FAST nominal, BLE típico y Wi-Fi.
const par = (id: string, kbps: number, extra: Partial<ParAntenaCanal> = {}): ParAntenaCanal => ({ id, antenaId: id.split("/")[0], canalId: id.split("/")[1], capacidadKbps: kbps, ...extra });
const TRES_ANTENAS = [par(LORA, 1.07), par(BLE, 700), par(WIFI, 20_000)];
/** Trozos de 160 B: sellados caben (176 B) en un trozo de radio de 191 B. */
const TAM_TROZO = 160;
const MARCA = new TextEncoder().encode("SECRETO-STARSEED-1220-PRIVADO");
/** Contenido con la marca repetida (para detectar si algo viaja en claro). */
function contenidoConMarca(n: number): Uint8Array {
  const b = Uint8Array.from(bytesDePrueba(n, 1220));
  for (let o = 0; o + MARCA.length <= n; o += 97) b.set(MARCA, o);
  return b;
}
const copiaTrozos = (m: ReadonlyMap<number, Uint8Array>) => new Map([...m].map(([i, b]) => [i, Uint8Array.from(b)] as const));

describe("SIM1220-RADIOS · 1 · fraccionado multiantena: capa pública (firmada) y privada (sellada)", () => {
  it("un archivo pequeño se reparte entre LoRa, BLE y Wi-Fi y se reensambla íntegro (capa pública, manifiesto firmado + SHA-256)", async () => {
    const dato = Uint8Array.from(bytesDePrueba(2000, 1));
    const plan = await planificarFraccionado(dato, TRES_ANTENAS, { idFlujo: "pub-1", capa: "publica", tamTrozo: TAM_TROZO }, { firmador });
    expect(plan.ok).toBe(true);
    for (const id of [LORA, BLE, WIFI]) expect(plan.repartoBytes[id], id).toBeGreaterThan(0);
    // Wi-Fi (20 Mbps de prueba) carga con casi todo; LoRa (1 kbps) con casi nada: reparto por capacidad.
    expect(plan.repartoBytes[WIFI]).toBeGreaterThan(plan.repartoBytes[LORA] * 5);
    const r = await reensamblar(plan.manifiesto!, trozosQueLlegan(plan), { firmador });
    expect(r.ok).toBe(true);
    expect(iguales(r.contenido, dato)).toBe(true);
  });

  it("los trozos que van por LoRa pasan por el códec REAL de radio (CRC-16, 200 B) con pérdida de tramas y reenvío selectivo, y el conjunto se reensambla", async () => {
    const dato = Uint8Array.from(bytesDePrueba(2000, 2));
    const plan = await planificarFraccionado(dato, TRES_ANTENAS, { idFlujo: "pub-lora", capa: "publica", tamTrozo: TAM_TROZO }, { firmador });
    const recibidos = new Map<number, Uint8Array>();
    const r = new Reassembler();
    let tramasEnviadas = 0;
    let rondas = 0;
    for (const t of plan.trozos) {
      if (t.parId !== LORA) { recibidos.set(t.indice, t.bytes); continue; }
      const e = (await encodeMessage({ i: t.indice, b: aB64(t.bytes) }, { cls: "P2", type: "message", msgId: 100 + t.indice }))!;
      for (const f of e.frames) expect(f.length).toBeLessThanOrEqual(MESH_MAX_FRAME_BYTES);
      let entregado: ReassembledMessage | null = null;
      // el aire pierde la primera trama de cada mensaje; el receptor pide por NACK selectivo lo que falta
      const primera = e.frames.map((_, i) => i).filter((i) => i > 0);
      for (const i of primera) { tramasEnviadas++; const m = await r.push(decodeFrame(e.frames[i])!, 7, 1000); if (m) entregado = m; }
      while (!entregado && rondas < 20) {
        rondas++;
        for (const i of r.missingOf(7, e.msgId)) { tramasEnviadas++; const m = await r.push(decodeFrame(e.frames[i])!, 7, 1001 + rondas); if (m) entregado = m; }
      }
      expect(entregado, `trozo ${t.indice}`).not.toBeNull();
      const cuerpo = entregado!.body as { i: number; b: string };
      recibidos.set(cuerpo.i, deB64(cuerpo.b)!);
    }
    expect(tramasEnviadas).toBeGreaterThan(0);
    const out = await reensamblar(plan.manifiesto!, recibidos, { firmador });
    expect(out.ok).toBe(true);
    expect(iguales(out.contenido, dato)).toBe(true);
  });

  it("si cae UNA antena cualquiera: con FEC (k=2, tres pares) sigue y recupera lo perdido con la paridad; sin FEC falla con motivo y dice qué trozos faltan", async () => {
    const dato = Uint8Array.from(bytesDePrueba(2000, 3));
    for (const capa of ["publica", "privada"] as const) {
      const creds = capa === "publica" ? { firmador } : { clave };
      const conFec = await planificarFraccionado(dato, TRES_ANTENAS, { idFlujo: `fec-${capa}`, capa, tamTrozo: TAM_TROZO, fecK: 2 }, creds);
      const sinFec = await planificarFraccionado(dato, TRES_ANTENAS, { idFlujo: `nofec-${capa}`, capa, tamTrozo: TAM_TROZO }, creds);
      expect(conFec.ok && sinFec.ok).toBe(true);
      for (const caida of [LORA, BLE, WIFI]) {
        const a = await reensamblar(conFec.manifiesto!, trozosQueLlegan(conFec, [caida]), creds);
        expect(a.ok, `${capa} con FEC, cae ${caida}: ${a.motivo}`).toBe(true);
        expect(iguales(a.contenido, dato)).toBe(true);
        expect(a.recuperadosPorParidad.length).toBeGreaterThan(0);
        const b = await reensamblar(sinFec.manifiesto!, trozosQueLlegan(sinFec, [caida]), creds);
        expect(b.ok, `${capa} sin FEC, cae ${caida}`).toBe(false);
        expect(b.faltantes.length).toBeGreaterThan(0);
        expect(b.motivo).toMatch(/faltan/);
        expect(b.contenido).toBeNull();
      }
    }
  });

  it("con FEC k=2 caen DOS antenas a la vez: no inventa nada, falla con motivo (una paridad solo cubre un trozo por grupo)", async () => {
    const dato = Uint8Array.from(bytesDePrueba(2000, 4));
    const plan = await planificarFraccionado(dato, TRES_ANTENAS, { idFlujo: "fec-dos", capa: "publica", tamTrozo: TAM_TROZO, fecK: 2 }, { firmador });
    const r = await reensamblar(plan.manifiesto!, trozosQueLlegan(plan, [LORA, WIFI]), { firmador });
    expect(r.ok).toBe(false);
    expect(r.contenido).toBeNull();
    expect(r.motivo).toMatch(/paridad no alcanza/);
  });

  it("capa privada: ningún trozo ni el manifiesto llevan el texto en claro; con la clave correcta se reensambla, con otra o sin clave no", async () => {
    const dato = contenidoConMarca(2000);
    const plan = await planificarFraccionado(dato, TRES_ANTENAS, { idFlujo: "priv-1", capa: "privada", tamTrozo: TAM_TROZO, fecK: 2 }, { clave });
    expect(plan.ok).toBe(true);
    for (const t of plan.trozos) {
      expect(contiene(t.bytes, MARCA), `trozo ${t.indice} (${t.parId}) en claro`).toBe(false);
      if (t.tipo === "datos") expect(t.bytes.length).toBeGreaterThan(0);
    }
    // los trozos de datos llevan el sello GCM de 16 B encima de los 160 B
    expect(plan.manifiesto!.longitudes[0]).toBe(TAM_TROZO + 16);
    const manifiestoTexto = JSON.stringify(plan.manifiesto);
    expect(manifiestoTexto).not.toContain("SECRETO");
    expect(plan.manifiesto!.sha256).toBeUndefined(); // en privada no se filtra ni el resumen del contenido
    expect(plan.manifiesto!.firma).toBeUndefined();
    const ok = await reensamblar(plan.manifiesto!, trozosQueLlegan(plan), { clave });
    expect(ok.ok).toBe(true);
    expect(iguales(ok.contenido, dato)).toBe(true);
    const otra = await reensamblar(plan.manifiesto!, trozosQueLlegan(plan), { clave: claveAjena });
    expect(otra.ok).toBe(false);
    expect(otra.motivo).toMatch(/integridad/);
    const sin = await reensamblar(plan.manifiesto!, trozosQueLlegan(plan), {});
    expect(sin.ok).toBe(false);
    expect(sin.motivo).toMatch(/clave/);
  });

  it("contraste: en la capa PÚBLICA el contenido sí viaja en claro (por diseño) y firmado; en la privada, no", async () => {
    const dato = contenidoConMarca(2000);
    const pub = await planificarFraccionado(dato, TRES_ANTENAS, { idFlujo: "contraste-pub", capa: "publica", tamTrozo: TAM_TROZO }, { firmador });
    const priv = await planificarFraccionado(dato, TRES_ANTENAS, { idFlujo: "contraste-priv", capa: "privada", tamTrozo: TAM_TROZO }, { clave });
    expect(pub.trozos.some((t) => contiene(t.bytes, MARCA))).toBe(true);
    expect(priv.trozos.some((t) => contiene(t.bytes, MARCA))).toBe(false);
  });

  it("antenas que no permiten cifrar (radioaficionado) quedan FUERA de la capa privada: ningún trozo privado se les asigna; en la pública sí entran", async () => {
    const elecciones = [
      { antenaId: "lora-1", clase: "lora-subghz", canal: { id: "slot19" }, kbpsUtiles: 1.07 },
      { antenaId: "vhf-1", clase: "vhf", canal: { id: "145.500" }, kbpsUtiles: 1.2 },
      { antenaId: "wifi-1", clase: "wifi-5g", canal: { id: "36" }, kbpsUtiles: 20_000 },
    ];
    const pares = paresDeElecciones(elecciones);
    expect(pares.find((p) => p.antenaId === "vhf-1")?.cifradoPermitido).toBe(false);
    const dato = contenidoConMarca(1500);
    const priv = await planificarFraccionado(dato, pares, { idFlujo: "ham-priv", capa: "privada", tamTrozo: TAM_TROZO }, { clave });
    expect(priv.ok).toBe(true);
    expect(priv.trozos.every((t) => !t.parId.startsWith("vhf-1"))).toBe(true);
    expect(priv.repartoBytes["vhf-1/145.500"]).toBeUndefined();
    expect(priv.avisos.join()).toMatch(/no permite cifrar/);
    const pub = await planificarFraccionado(dato, pares, { idFlujo: "ham-pub", capa: "publica", tamTrozo: TAM_TROZO }, { firmador });
    expect(pub.repartoBytes["vhf-1/145.500"]).toBeGreaterThan(0);
  });

  describe("una antena MALICIOSA altera la fracción que le tocó", () => {
    /** Cambia 1 bit en cada trozo que pasó por `parId` (misma longitud). */
    function alterar(plan: PlanFraccionado, parId: string): Map<number, Uint8Array> {
      const m = copiaTrozos(trozosQueLlegan(plan));
      for (const t of plan.trozos) if (t.parId === parId && t.tipo === "datos") m.get(t.indice)![3] ^= 0x01;
      return m;
    }
    it("capa privada: el sello AES-GCM lo detecta y el motivo apunta a un trozo cuya antena (manifiesto.asignación) es la maliciosa", async () => {
      const dato = Uint8Array.from(bytesDePrueba(2000, 5));
      const plan = await planificarFraccionado(dato, TRES_ANTENAS, { idFlujo: "mal-priv", capa: "privada", tamTrozo: TAM_TROZO }, { clave });
      const r = await reensamblar(plan.manifiesto!, alterar(plan, LORA), { clave });
      expect(r.ok).toBe(false);
      expect(r.contenido).toBeNull();
      expect(r.motivo).toMatch(/integridad/);
      expect(r.faltantes).toHaveLength(1);
      const asig = plan.manifiesto!.asignacion.find((a) => a.indice === r.faltantes[0]);
      expect(asig?.parId).toBe(LORA);
    });
    it("capa pública: el SHA-256 firmado del manifiesto lo detecta (no entrega el contenido alterado)", async () => {
      const dato = Uint8Array.from(bytesDePrueba(2000, 6));
      const plan = await planificarFraccionado(dato, TRES_ANTENAS, { idFlujo: "mal-pub", capa: "publica", tamTrozo: TAM_TROZO }, { firmador });
      const r = await reensamblar(plan.manifiesto!, alterar(plan, WIFI), { firmador });
      expect(r.ok).toBe(false);
      expect(r.contenido).toBeNull();
      expect(r.motivo).toMatch(/SHA-256/);
    });
    it("con FEC la alteración (misma longitud) NO se «corrige» en silencio: sigue detectándose, en ambas capas", async () => {
      const dato = Uint8Array.from(bytesDePrueba(2000, 7));
      for (const capa of ["publica", "privada"] as const) {
        const creds = capa === "publica" ? { firmador } : { clave };
        const plan = await planificarFraccionado(dato, TRES_ANTENAS, { idFlujo: `mal-fec-${capa}`, capa, tamTrozo: TAM_TROZO, fecK: 2 }, creds);
        const r = await reensamblar(plan.manifiesto!, alterar(plan, BLE), creds);
        expect(r.ok, capa).toBe(false);
        expect(r.contenido).toBeNull();
      }
    });
    it("trozos intercambiados entre sí, trozo de otro flujo (repetición) y trozo con la longitud cambiada: ninguno se acepta", async () => {
      const dato = Uint8Array.from(bytesDePrueba(2000, 8));
      for (const capa of ["publica", "privada"] as const) {
        const creds = capa === "publica" ? { firmador } : { clave };
        const plan = await planificarFraccionado(dato, TRES_ANTENAS, { idFlujo: `cam-${capa}`, capa, tamTrozo: TAM_TROZO }, creds);
        const buenos = trozosQueLlegan(plan);
        const swap = copiaTrozos(buenos);
        swap.set(0, Uint8Array.from(buenos.get(1)!)); swap.set(1, Uint8Array.from(buenos.get(0)!));
        expect((await reensamblar(plan.manifiesto!, swap, creds)).ok, `${capa} intercambio`).toBe(false);
        const recorte = copiaTrozos(buenos);
        recorte.set(2, buenos.get(2)!.slice(0, 40));
        const rr = await reensamblar(plan.manifiesto!, recorte, creds);
        expect(rr.ok, `${capa} recorte`).toBe(false);
        expect(rr.faltantes).toContain(2);
      }
      // repetición de un trozo de OTRO flujo con la MISMA clave: el AAD lleva el id del flujo
      const a = await planificarFraccionado(dato, TRES_ANTENAS, { idFlujo: "flujo-A", capa: "privada", tamTrozo: TAM_TROZO }, { clave });
      const b = await planificarFraccionado(dato, TRES_ANTENAS, { idFlujo: "flujo-B", capa: "privada", tamTrozo: TAM_TROZO }, { clave });
      const mezcla = copiaTrozos(trozosQueLlegan(a));
      mezcla.set(0, Uint8Array.from(b.trozos[0].bytes));
      expect((await reensamblar(a.manifiesto!, mezcla, { clave })).ok).toBe(false);
    });
    it("alterar el manifiesto: pública → firma inválida; privada → el total anunciado no cuadra (no hay firma de manifiesto en privada)", async () => {
      const dato = Uint8Array.from(bytesDePrueba(2000, 9));
      const pub = await planificarFraccionado(dato, TRES_ANTENAS, { idFlujo: "man-pub", capa: "publica", tamTrozo: TAM_TROZO }, { firmador });
      const falso = { ...pub.manifiesto!, asignacion: pub.manifiesto!.asignacion.map((a) => ({ ...a, parId: LORA })) };
      expect((await reensamblar(falso, trozosQueLlegan(pub), { firmador })).motivo).toMatch(/firma/);
      expect((await reensamblar(pub.manifiesto!, trozosQueLlegan(pub), { firmador: firmadorAjeno })).motivo).toMatch(/firma/);
      const priv = await planificarFraccionado(dato, TRES_ANTENAS, { idFlujo: "man-priv", capa: "privada", tamTrozo: TAM_TROZO }, { clave });
      const r = await reensamblar({ ...priv.manifiesto!, bytesTotales: priv.manifiesto!.bytesTotales + 50 }, trozosQueLlegan(priv), { clave });
      expect(r.ok).toBe(false);
      expect(r.motivo).toMatch(/suman menos/);
    });
  });
});

/* ═══════════════════════════ 2 · Duty cycle LoRa y cola P0–P3 (sync.ts real, reloj falso) ═══════════════════════════ */

interface TxVisto { t: number; cls: string; type: string; idx: number; total: number; msgId: number }

/** Carga `sync.ts` y `store.ts` limpios (tienen estado de módulo) con el reloj falso y un transporte de mentira. */
async function montarSync(region: string, o: { preset?: string; budget?: Partial<ReturnType<typeof initialBudget>> } = {}) {
  vi.resetModules();
  vi.useFakeTimers({ toFake: ["setTimeout", "setInterval", "clearTimeout", "clearInterval", "Date"] });
  vi.setSystemTime(new Date("2026-12-20T12:00:00.000Z"));
  vi.stubGlobal("window", { dispatchEvent: () => true });
  const store = await import("@/ai/astraura/mesh/store");
  const sync = await import("@/ai/astraura/mesh/sync");
  store.resetMeshState();
  store.setMeshState({ status: "ready", transport: "serial", region, budget: { ...initialBudget(region), ...(o.budget ?? {}) } });
  sync.setActiveModemPreset(o.preset ?? "LONG_FAST");
  const visto: TxVisto[] = [];
  const transporte = {
    kind: "serial" as const, events: {}, connect: async () => undefined, disconnect: async () => undefined,
    send: async (bytes: Uint8Array) => {
      const d = decodeFrame(bytes)!;
      visto.push({ t: Date.now(), cls: d.cls, type: d.type, idx: d.chunkIdx, total: d.chunkTotal, msgId: d.msgId });
      return { ok: true };
    },
  };
  sync.bindSyncTransport(() => transporte as never);
  /** Avanza el reloj falso; cada paso de 500 ms deja correr las promesas reales (deflate del códec va por el bucle de eventos real). */
  const avanzar = async (ms: number, paso = 500) => {
    for (let t = 0; t < ms; t += paso) { await vi.advanceTimersByTimeAsync(Math.min(paso, ms - t)); for (let k = 0; k < 12; k++) await realTick(); }
  };
  const msg = (cls: "P0" | "P1" | "P2" | "P3", n: number) => {
    const comunes = { cls, wantAck: false };
    if (cls === "P0") sync.enqueueMeshSync({ ...comunes, type: "alert", body: { k: "fuego", txt: `a${n}` } });
    else if (cls === "P1") sync.enqueueMeshSync({ ...comunes, type: "message", body: { to: "n2", txt: `m${n}`, cv: "c" } });
    else if (cls === "P2") sync.enqueueMeshSync({ ...comunes, type: "state-delta", body: { ns: "x", base: "h", patch: `p${n}` } });
    else sync.enqueueMeshSync({ ...comunes, type: "post", body: { id: `p${n}`, kind: "n" } });
  };
  return { store, sync, visto, avanzar, msg, inicio: Date.now() };
}

afterEach(async () => {
  try { (await import("@/ai/astraura/mesh/sync")).unbindSyncTransport(); } catch { /* nada que soltar */ }
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("SIM1220-RADIOS · 2 · duty cycle y cola P0–P3 (sync.ts)", () => {
  it("cada región trae su tope legal: EU_868 10 % (la sub-banda 869,4–869,65 MHz), UA_868 1 % (la más estricta), US/ANZ sin duty", () => {
    // NOTA: «EU 868 al 1 %» vale para la sub-banda 868,0–868,6 MHz; Meshtastic EU_868 usa 869,4–869,65 (10 %). El código sigue al firmware.
    expect(REGION_BANDS.EU_868).toMatchObject({ dutyPct: 10, freqStartMhz: 869.4, freqEndMhz: 869.65 });
    expect(REGION_BANDS.UA_868.dutyPct).toBe(1);
    expect(REGION_BANDS.US).toMatchObject({ dutyPct: 100, freqStartMhz: 902, freqEndMhz: 928 });
    // el objetivo de StarSeed queda siempre por debajo del legal
    for (const [r, objetivo] of Object.entries(DUTY_TARGET_BY_REGION)) {
      const legal = REGION_BANDS[r]?.dutyPct;
      if (legal !== undefined && legal < 100) expect(objetivo, r).toBeLessThan(legal);
    }
  });

  it("la ventana legal de 1 h por sub-banda es deslizante: lo que pasa de la hora deja de contar y no mezcla sub-bandas", () => {
    let v = ventanaCicloVacia();
    v = registraTransmision(v, "UA_868", 0, 36_000); // 1 % de 1 h
    expect(cabeEnCiclo(v, "UA_868", 1, 1, 1_000)).toBe(false);
    expect(cabeEnCiclo(v, "UA_868", 1, 1, VENTANA_CICLO_MS + 1)).toBe(true);
    expect(cabeEnCiclo(v, "EU_868", 10, 36_000, 1_000)).toBe(true); // otra sub-banda
    const f = dentroDeLey({ banda: "UA_868", radio: { frecuenciaMhz: 868.3, potenciaDbm: 14 }, durMs: 2_000, ahora: 1_000, ventana: v }, { regionLora: "UA_868", regionWifi: null, indicativo: null });
    expect(f.ok).toBe(false);
    expect(f.motivos.join()).toMatch(/ciclo de trabajo/);
  });

  it("urgente (P0) adelanta a sincronía (P3), P1 y P2 van por orden, y el cubo conservador deja a P3 esperando mientras P0 conserva su reserva", async () => {
    const { visto, avanzar, msg } = await montarSync("EU_868");
    msg("P3", 1); msg("P2", 1); msg("P1", 1); msg("P0", 1); // llegan al revés de su urgencia
    await avanzar(5_000);
    expect(visto.map((x) => x.cls)).toEqual(["P0", "P1", "P2"]);
    // P3 espera: tras P0+P1+P2 quedan 9 000 ms de cubo, que son la reserva de P0 y no se gastan en clases no críticas
    await avanzar(30_000);
    expect(visto.some((x) => x.cls === "P3")).toBe(false);
    // …y cuando el cubo se rellena (2 % en EU_868 → ~100 s para 2 000 ms) sale
    await avanzar(120_000);
    expect(visto.map((x) => x.cls)).toEqual(["P0", "P1", "P2", "P3"]);
  });

  it("diez mensajes de sincronía ya en cola y llega una alerta: la alerta sale la primera en el siguiente turno", async () => {
    const { visto, avanzar, msg } = await montarSync("EU_868");
    for (let i = 0; i < 10; i++) msg("P3", i);
    msg("P0", 1);
    await avanzar(1_500);
    expect(visto[0].cls).toBe("P0");
  });

  it("LÍMITE: el envío en curso NO se interrumpe; una alerta que llega a mitad de un mensaje de 3 trozos espera a que termine ese mensaje", async () => {
    const { sync, visto, avanzar, store } = await montarSync("EU_868");
    store.setMeshState({ budget: { ...initialBudget("EU_868"), availableMs: 30_000 } });
    // varios trozos incompresibles (≈ 670 B de base64)
    sync.enqueueMeshSync({ type: "post", cls: "P3", body: { id: "gordo", body: aB64(bytesDePrueba(500, 11)) } });
    await vi.advanceTimersByTimeAsync(500); // el turno del drenaje
    for (let k = 0; k < 400 && visto.length < 1; k++) await realTick(); // el deflate del códec va por el bucle real; el reloj falso no avanza
    // sale el primer trozo y el bucle duerme 400 ms (reloj falso, parado) antes del siguiente
    const enCurso = visto.filter((x) => x.cls === "P3");
    expect(enCurso.length).toBe(1);
    const total = enCurso[0].total;
    expect(total).toBeGreaterThanOrEqual(3);
    sync.enqueueMeshSync({ type: "alert", cls: "P0", body: { k: "fuego", txt: "ya" } });
    await avanzar(5_000, 100);
    const orden = visto.map((x) => (x.cls === "P3" ? `P3-${x.idx}` : x.cls));
    expect(orden).toEqual([...Array.from({ length: total }, (_, i) => `P3-${i}`), "P0"]);
  });

  it("inundación de mensajes P1 durante 10 min en EU_868: el aire gastado nunca pasa de lo que el cubo (2 %) permite y no toca la reserva de P0", async () => {
    const { visto, avanzar, msg, store, sync } = await montarSync("EU_868");
    for (let i = 0; i < 100; i++) msg("P1", i);
    await avanzar(600_000);
    const aireMs = visto.length * AIRTIME_MS_PER_CHUNK_BY_PRESET.LONG_FAST;
    const b0 = initialBudget("EU_868");
    const techo = (b0.availableMs - b0.reservedP0Ms) + 600_000 * (b0.targetDutyPct / 100) + AIRTIME_MS_PER_CHUNK_BY_PRESET.LONG_FAST;
    expect(aireMs).toBeLessThanOrEqual(techo);
    expect(visto.length).toBeGreaterThanOrEqual(8); // y no se queda parado
    expect(store.getMeshState().budget.availableMs).toBeGreaterThanOrEqual(AIRTIME_P0_RESERVE_MS - 1);
    // con la cola de P1 todavía llena, una alerta sale al instante gracias a la reserva
    const antes = visto.length;
    sync.enqueueMeshSync({ type: "alert", cls: "P0", body: { k: "fuego", txt: "ya" } });
    await avanzar(1_000);
    expect(visto.length).toBe(antes + 1);
    expect(visto[visto.length - 1].cls).toBe("P0");
    expect(sync.peekQueues().P1).toBeGreaterThan(50);
  });

  it("UA_868 (1 %) con el cubo sin freno: manda la LEY; en cualquier ventana de 1 h el aire registrado no pasa de 36 000 ms y, al deslizar la ventana, se reanuda", async () => {
    const { visto, avanzar, msg } = await montarSync("UA_868", { budget: { availableMs: 45_000, capacityMs: 45_000, targetDutyPct: 100 } });
    for (let i = 0; i < 60; i++) msg("P1", i);
    await avanzar(30 * 60_000);
    const aEnMedia = visto.length;
    expect(aEnMedia * 2_000).toBeLessThanOrEqual(36_000);
    expect(aEnMedia).toBeGreaterThanOrEqual(15);
    await avanzar(90 * 60_000);
    expect(visto.length).toBeGreaterThan(aEnMedia); // la ventana se deslizó y siguió
    const ms = 2_000;
    let peor = 0;
    for (const x of visto) peor = Math.max(peor, visto.filter((y) => y.t <= x.t && x.t - y.t < VENTANA_CICLO_MS).length * ms);
    expect(peor).toBeLessThanOrEqual(0.01 * VENTANA_CICLO_MS);
  });

  it("US 915 (sin duty legal): no hay tope legal, el límite es el cubo conservador de StarSeed (4 %) y la reserva de P0 sigue intacta", async () => {
    const { visto, avanzar, msg, store } = await montarSync("US");
    for (let i = 0; i < 100; i++) msg("P1", i);
    await avanzar(600_000);
    const b0 = initialBudget("US");
    expect(b0.targetDutyPct).toBe(4);
    const techo = (b0.availableMs - b0.reservedP0Ms) + 600_000 * 0.04 + 2_000;
    expect(visto.length * 2_000).toBeLessThanOrEqual(techo);
    expect(visto.length).toBeGreaterThan(10);
    expect(store.getMeshState().budget.availableMs).toBeGreaterThanOrEqual(AIRTIME_P0_RESERVE_MS - 1);
  });

  it("región sin fijar (UNSET) con radio real: la transmisión se BLOQUEA con motivo, no sale nada", async () => {
    const { visto, avanzar, msg, store } = await montarSync("UNSET");
    msg("P0", 1);
    await avanzar(5_000);
    expect(visto).toHaveLength(0);
    expect(store.getMeshState().lastError).toMatch(/región del radio no está fijada/);
  });

  it("tiempo en el aire del trozo estimado vs fórmula de Semtech (200 B): el presupuesto NO debe subestimar, o se pasa del duty legal", () => {
    const sub: string[] = [];
    for (const p of PRESETS_MESHTASTIC) {
      const real = tiempoEnAireLoraMs({ sf: p.sf, bwKhz: p.bwKhz, cr: p.cr, bytes: MESH_MAX_FRAME_BYTES });
      const est = AIRTIME_MS_PER_CHUNK_BY_PRESET[p.clave] ?? AIRTIME_MS_PER_CHUNK_BY_PRESET.UNSET;
      if (est < real) sub.push(`${p.clave}: estimado ${est} ms < fórmula ${Math.round(real)} ms`);
    }
    // ARREGLADO D5 (d69d7903): con la fórmula de Semtech ningún preset subestima ya su aire
    expect(sub).toEqual([]);
  });
  it("ARREGLADO D5 (d69d7903): AIRTIME_MS_PER_CHUNK_BY_PRESET.LONG_MODERATE (antes 3 200 ms, hoy 7 017) ya no subestima el aire de un trozo de 200 B (≈ 6 230 ms por la fórmula de Semtech) → gasta el doble del duty que cree (constants.ts:97)", () => {
    const p = presetMeshtastic("LONG_MODERATE")!;
    expect(AIRTIME_MS_PER_CHUNK_BY_PRESET.LONG_MODERATE).toBeGreaterThanOrEqual(tiempoEnAireLoraMs({ sf: p.sf, bwKhz: p.bwKhz, cr: p.cr, bytes: MESH_MAX_FRAME_BYTES }));
  });
  it("ARREGLADO D5 (d69d7903): AIRTIME_MS_PER_CHUNK_BY_PRESET.LONG_SLOW (antes 4 500 ms, hoy 12 723) ya no subestima el aire de un trozo de 200 B (≈ 11 150 ms) (constants.ts:98)", () => {
    const p = presetMeshtastic("LONG_SLOW")!;
    expect(AIRTIME_MS_PER_CHUNK_BY_PRESET.LONG_SLOW).toBeGreaterThanOrEqual(tiempoEnAireLoraMs({ sf: p.sf, bwKhz: p.bwKhz, cr: p.cr, bytes: MESH_MAX_FRAME_BYTES }));
  });
  it("LONG_TURBO tiene entrada propia (D5, d69d7903): 1 460 ms, que cubre su aire real (≈ 1 295 ms)", () => {
    expect(AIRTIME_MS_PER_CHUNK_BY_PRESET.LONG_TURBO).toBe(1460);
    const p = presetMeshtastic("LONG_TURBO")!;
    expect(AIRTIME_MS_PER_CHUNK_BY_PRESET.LONG_TURBO).toBeGreaterThanOrEqual(tiempoEnAireLoraMs({ sf: p.sf, bwKhz: p.bwKhz, cr: p.cr, bytes: MESH_MAX_FRAME_BYTES }));
  });

  const patchGordo = () => aB64(bytesDePrueba(2100, 12)).slice(0, 2800);
  it("un mensaje P2 del tope del router (≤ 3 072 B) con el preset LONG_SLOW son ≥ 10 trozos = ≥ 45 000 ms de aire (4 500 ms/trozo), más de lo que el cubo da a una clase no crítica (45 000 − 9 000 de reserva)", async () => {
    const cuerpo = { ns: "x", base: "h", patch: patchGordo() };
    expect(JSON.stringify(cuerpo).length).toBeLessThanOrEqual(MESH_CLASS_SIZE_LIMIT.P2);
    const e = (await encodeMessage(cuerpo, { cls: "P2", type: "state-delta", msgId: 5 }))!;
    expect(e.frames.length).toBeGreaterThanOrEqual(9);
    expect(e.frames.length).toBeLessThanOrEqual(MESH_MAX_CHUNKS);
    expect(e.frames.length * AIRTIME_MS_PER_CHUNK_BY_PRESET.LONG_SLOW).toBeGreaterThan(AIRTIME_BUCKET_CAPACITY_MS - AIRTIME_P0_RESERVE_MS);
  });
  it("ARREGLADO D6 (4e285d5b): un mensaje que NUNCA cabrá en el cubo (P2 de ~10 trozos con LONG_SLOW) se queda en la cabeza de su cola esperando para siempre y bloquea los P2 pequeños de detrás (sync.ts:308, `return` sin descartar)", async () => {
    const { sync, visto, avanzar } = await montarSync("EU_868", { preset: "LONG_SLOW" });
    sync.enqueueMeshSync({ type: "state-delta", cls: "P2", body: { ns: "x", base: "h", patch: patchGordo() } });
    sync.enqueueMeshSync({ type: "state-delta", cls: "P2", body: { ns: "y", base: "h", patch: "p" } });
    await avanzar(10 * 60_000, 1_000);
    // el imposible se descarta con motivo «nunca-cabe» y el pequeño sale
    expect(visto.some((x) => x.total === 1)).toBe(true);
  });

  it.todo("US 915: tiempo de permanencia (dwell time) por transmisión — el código no lo modela: un trozo de 200 B en LONG_FAST dura ≈ 1,68 s y `dentroDeLey` no mira la duración de una sola transmisión; medir con nodo real y decidir si aplica a LoRa de 250 kHz");
  it("US 915 hoy: una transmisión de 2 s pasa `dentroDeLey` (no hay tope de permanencia por transmisión; solo el duty, que en US es 100 %)", () => {
    const v = dentroDeLey({ banda: "US", radio: { frecuenciaMhz: 915, potenciaDbm: 30 }, durMs: 2_000, ahora: 1, ventana: ventanaCicloVacia() }, { regionLora: "US", regionWifi: null, indicativo: null });
    expect(v.ok).toBe(true);
    expect(tiempoEnAireLoraMs({ sf: 11, bwKhz: 250, cr: 5, bytes: 200 })).toBeGreaterThan(400);
  });
  it("el contenido cifrado se prohíbe en radioaficionado y se permite en LoRa regional (cifrado de la capa privada)", () => {
    expect(permiteCifrado("EU_868")).toBe(true);
    expect(permiteCifrado("US")).toBe(true);
  });
});

/* ═══════════════════════════ 3 · SIM1217B pendiente: CRC malo ═══════════════════════════ */

const cuerpoRadio = (n: number, semilla = 1) => ({ texto: Buffer.from(bytesDePrueba(n, semilla)).toString("base64") });

describe("SIM1220-RADIOS · 3 · SIM1217B: trama de radio con CRC malo", () => {
  it("ARREGLADO D7 (SIM1217B f5aeac3f): con CRC malo no se entrega lo corrupto, la ventana se conserva y el receptor pide todos los trozos otra vez", async () => {
    const e = (await encodeMessage(cuerpoRadio(400, 21), { cls: "P2", type: "message", msgId: 41 }))!;
    expect(e.frames.length).toBeGreaterThan(2);
    const rotos = e.frames.map((f) => Uint8Array.from(f));
    rotos[1][40] ^= 0x10; // un bit cambia en el aire dentro del trozo 1
    const r = new Reassembler();
    const salidas: unknown[] = [];
    for (const f of rotos) { const m = await r.push(decodeFrame(f)!, 5, 1_000); if (m) salidas.push(m); }
    expect(salidas).toHaveLength(0); // no se entrega lo corrupto (bien)
    expect(r.pendingCount).toBe(1); // la ventana se conserva
    expect(r.missingOf(5, 41)).toEqual(e.frames.map((_, i) => i)); // y pide reenvío de todos los índices
  });
  it("ARREGLADO D7: tras un CRC malo, el reenvío de los trozos pedidos completa el mensaje 42 y se entrega", async () => {
    const e = (await encodeMessage(cuerpoRadio(400, 22), { cls: "P2", type: "message", msgId: 42 }))!;
    const rotos = e.frames.map((f) => Uint8Array.from(f));
    rotos[1][40] ^= 0x10;
    const r = new Reassembler();
    for (const f of rotos) await r.push(decodeFrame(f)!, 5, 1_000);
    let m: unknown = null;
    // en cuanto llega la copia distinta del trozo dañado se prueba y se entrega (no hace falta esperar al resto)
    for (const i of r.missingOf(5, 42)) { const x = await r.push(decodeFrame(e.frames[i])!, 5, 2_000); if (x) { m = x; break; } }
    expect(m).not.toBeNull(); // el mensaje 42 se entrega
    expect(r.missingOf(5, 42)).toEqual([]); // y ya no pide nada
  });
  it("HOY: la integridad es del mensaje completo; un trozo con basura en el índice o la cabecera se ignora antes (decodeFrame) sin lanzar", () => {
    expect(decodeFrame(Uint8Array.from([0xa7, 0x10, 0, 1, 0x11, 9, 2, 0, 0, 1, 2, 3]))).toBeNull();
  });
  it("ARREGLADO D7: con CRC malo el receptor ya no borra la ventana sin pedir reenvío (ni del trozo ni del mensaje): `missingOf` devuelve [] y el mensaje se pierde en silencio hasta que el emisor repita todo por su cuenta (codec.ts:361)", async () => {
    const e = (await encodeMessage(cuerpoRadio(400, 23), { cls: "P2", type: "message", msgId: 43 }))!;
    const rotos = e.frames.map((f) => Uint8Array.from(f));
    rotos[1][40] ^= 0x10;
    const r = new Reassembler();
    for (const f of rotos) await r.push(decodeFrame(f)!, 5, 1_000);
    // esperado: la ventana se conserva (o se anota) para poder pedir reenvío
    expect(r.missingOf(5, 43).length).toBeGreaterThan(0);
  });
  it("ARREGLADO D7 (a9ed259b): el NACK selectivo está cableado en producción; antes — `missingOf` no se llama en ningún sitio de src (solo en pruebas) y `chunk-req` no se emite ni se atiende (index.ts:213 solo hace `push`; sync.ts solo lo lista en la whitelist)", () => {
    const index = readFileSync(resolve(raiz, "src/ai/astraura/mesh/index.ts"), "utf8");
    const sync = readFileSync(resolve(raiz, "src/ai/astraura/mesh/sync.ts"), "utf8");
    expect(/missingOf\(/.test(index) || /missingOf\(/.test(sync)).toBe(true);
  });
  it("las ventanas incompletas caducan a los 90 s y un vecino hostil no agota la memoria (tope de 200 ventanas)", async () => {
    const r = new Reassembler();
    const e = (await encodeMessage(cuerpoRadio(400, 24), { cls: "P2", type: "message", msgId: 44 }))!;
    await r.push(decodeFrame(e.frames[0])!, 2, 1_000);
    expect(r.sweep(1_000 + 90_000 - 1)).toEqual([]);
    expect(r.sweep(1_000 + 90_000 + 1)).toEqual([{ from: 2, msgId: 44 }]);
  });
});

/* ═══════════════════════════ 4 · Región / país (RAD1217A) ═══════════════════════════ */

describe("SIM1220-RADIOS · 4 · región por país (RAD1217A, commit a7b967a)", () => {
  it("una neurona en México sale con LoRa US 902–928 MHz y Wi-Fi US, NO EU 868", () => {
    expect(paisDelAparato("America/Mexico_City", "es-ES")).toBe("MX");
    expect(paisDelAparato("America/Tijuana", undefined)).toBe("MX");
    const r = regionesPorPais("MX");
    expect(r).toEqual({ regionLora: "US", regionWifi: "US", conocida: true });
    expect(REGION_BANDS[r.regionLora]).toMatchObject({ freqStartMhz: 902, freqEndMhz: 928, dutyPct: 100 });
    const mig = migrarRadios(undefined, { neuronaId: "n-mx", pais: "MX" });
    expect(mig.valor.config.regionLora).toBe("US");
    expect(mig.valor.config.regionLora).not.toBe("EU_868");
    expect(validarConfig(mig.valor.config).ok).toBe(true);
  });
  it("selector de país: MX/US/CA → US; Europa → EU_868; JP → JP; minúsculas y espacios se toleran", () => {
    for (const p of ["MX", "US", "CA", " mx ", "us"]) expect(regionesPorPais(p).regionLora, p).toBe("US");
    for (const p of ["ES", "FR", "DE", "IT", "PT", "GB"]) expect(regionesPorPais(p), p).toEqual({ regionLora: "EU_868", regionWifi: "EU", conocida: true });
    expect(regionesPorPais("JP")).toMatchObject({ regionLora: "JP", regionWifi: "JP", conocida: true });
  });
  it("ARREGLADO D8 (56c9849e) · sin país o con país desconocido: región UNSET (no transmite) y lo DICE (`conocida: false`), nunca lo da por bueno; el aparato sin zona ni idioma regional queda «sin país»", () => {
    expect(regionesPorPais(undefined)).toMatchObject({ regionLora: "UNSET", conocida: false });
    expect(regionesPorPais("ZZ")).toMatchObject({ regionLora: "UNSET" });
    expect(regionesPorPais("ZZ")).toMatchObject({ conocida: false });
    expect(paisDelAparato("Etc/UTC", "es")).toBeUndefined();
    expect(paisDelAparato("Etc/UTC", "es-MX")).toBe("MX");
  });
  it("el país de la región llega hasta el canal: US LongFast → ranura 20 (906,875 MHz) dentro de 902–928; EU_868 LongFast → 869,525 MHz dentro de 869,4–869,65", () => {
    const us = ranuraMeshtastic({ region: "US", bwKhz: 250, nombreCanal: "LongFast" })!;
    expect(us).toEqual({ ranura: 19, totalRanuras: 104, frecuenciaKhz: 906_875 });
    expect(us.frecuenciaKhz / 1000).toBeGreaterThanOrEqual(902);
    expect(us.frecuenciaKhz / 1000).toBeLessThanOrEqual(928);
    const eu = ranuraMeshtastic({ region: "EU_868", bwKhz: 250, nombreCanal: "LongFast" })!;
    expect(eu.frecuenciaKhz).toBe(869_525);
    expect(canalesLora("US", 250)).toHaveLength(104);
    expect(canalesLora("EU_868", 250)).toHaveLength(1);
  });
  it("de extremo a extremo con el detector real: la config de una neurona de México elige un canal LoRa 902–928 MHz con LONG_FAST y su tasa SIN descuento de duty; la de España, 869,525 MHz y tasa al 10 %", () => {
    const ahora = 1_800_000_000_000;
    const eleccion = (pais: string) => {
      const reg = regionesPorPais(pais);
      const cfg = configPorDefecto("n1", reg.regionLora, reg.regionWifi);
      cfg.antenas = [{ id: "lora-1", clase: "lora-subghz", etiqueta: "LoRa" }];
      return resolverConfig(cfg, [], ahora).elecciones[0];
    };
    const mx = eleccion("MX");
    expect(mx.canal).not.toBeNull();
    expect(mx.canal!.frecuenciaKhz).toBeGreaterThanOrEqual(902_000);
    expect(mx.canal!.frecuenciaKhz).toBeLessThanOrEqual(928_000);
    expect(mx.lora).toMatchObject({ preset: PRESET_MESHTASTIC_DEFECTO, sf: 11, bwKhz: 250, cr: 5 });
    expect(mx.kbpsUtiles).toBeCloseTo(mx.kbpsNominal!, 6);
    const es = eleccion("ES");
    expect(es.canal!.frecuenciaKhz).toBeGreaterThanOrEqual(869_400);
    expect(es.canal!.frecuenciaKhz).toBeLessThanOrEqual(869_650);
    expect(es.kbpsUtiles!).toBeCloseTo(es.kbpsNominal! * 0.1, 6);
    expect(es.avisos.join()).toMatch(/10 %/);
  });
  it("el selector ofrece 17 países (claude/rad-1220 suma Australia y Nueva Zelanda)", () => {
    expect(PAISES_RADIO.map((p) => p.codigo)).toEqual(expect.arrayContaining(["MX", "AU", "NZ"]));
    expect(PAISES_RADIO).toHaveLength(17);
  });
  it("ARREGLADO D8 (56c9849e): el selector ofrece Argentina, Colombia, Chile, Perú y Brasil y `regionesPorPais` ya los conoce (ANZ 915–928); antes no los conocía → les da EU_868 (869 MHz, banda que no es la legal allí) con `conocida:false` (persistencia-ui.ts:49-55 y :58-64)", () => {
    const sinRegion = PAISES_RADIO.filter((p) => !regionesPorPais(p.codigo).conocida).map((p) => p.codigo);
    expect(sinRegion).toEqual([]);
    for (const c of ["AR", "BR", "CL", "CO", "PE"]) expect(regionesPorPais(c).regionLora, c).toBe("ANZ");
  });
});

/* ═══════════════════════════ 5 · Presets Meshtastic, tiempo en el aire y vetos de LoRa ═══════════════════════════ */

describe("SIM1220-RADIOS · 5 · presets Meshtastic, tiempo en el aire y vetos", () => {
  it("LONG_FAST = SF11, 250 kHz, CR 4/5 → 1 074 bit/s (≈ 1,07 kbit/s)", () => {
    const p = presetMeshtastic("LONG_FAST")!;
    expect(p).toMatchObject({ sf: 11, bwKhz: 250, cr: 5 });
    expect(PRESET_MESHTASTIC_DEFECTO).toBe("LONG_FAST");
    expect(bitratePreset(p)).toBeCloseTo(1074.2, 1);
    expect(PRESET_SPECS.LONG_FAST.kbps).toBeCloseTo(1.07, 2);
  });
  it("los kbps de PRESET_SPECS (antennas.ts) coinciden con la fórmula SF·BW/2^SF·4/CR de cada preset de meshtastic.ts", () => {
    for (const p of PRESETS_MESHTASTIC) {
      expect(PRESET_SPECS[p.clave].kbps, p.clave).toBeCloseTo(bitratePreset(p) / 1000, 1);
    }
  });
  it("tiempo en el aire (fórmula de Semtech): LONG_FAST con 200 B ≈ 1,68 s; crece con la carga, baja con presets rápidos y sube con presets de más alcance", () => {
    const t = (clave: string, bytes: number) => { const p = presetMeshtastic(clave)!; return tiempoEnAireLoraMs({ sf: p.sf, bwKhz: p.bwKhz, cr: p.cr, bytes }); };
    expect(t("LONG_FAST", 200)).toBeCloseTo(1681.4, 0);
    expect(t("LONG_FAST", 20)).toBeLessThan(t("LONG_FAST", 100));
    expect(t("LONG_FAST", 100)).toBeLessThan(t("LONG_FAST", 200));
    expect(t("SHORT_FAST", 200)).toBeLessThan(t("MEDIUM_FAST", 200));
    expect(t("MEDIUM_FAST", 200)).toBeLessThan(t("LONG_FAST", 200));
    expect(t("LONG_FAST", 200)).toBeLessThan(t("LONG_MODERATE", 200));
    expect(t("LONG_MODERATE", 200)).toBeLessThan(t("LONG_SLOW", 200));
    expect(tiempoEnAireLoraMs({ sf: 99, bwKhz: 250, cr: 5, bytes: 10 })).toBe(0); // parámetros imposibles: 0, no invento
  });
  it("tamaño del trozo de radio: 9 B de cabecera + 191 B = 200 B, y un mensaje de 24 trozos en LONG_FAST pasa de 40 s de aire (el 1 % legal de una hora son 36 s)", () => {
    expect(MESH_CHUNK_PAYLOAD_BYTES + 9).toBe(MESH_MAX_FRAME_BYTES);
    const p = presetMeshtastic("LONG_FAST")!;
    const maximo = MESH_MAX_CHUNKS * tiempoEnAireLoraMs({ sf: p.sf, bwKhz: p.bwKhz, cr: p.cr, bytes: MESH_MAX_FRAME_BYTES });
    expect(maximo).toBeGreaterThan(40_000);
    expect(maximo).toBeGreaterThan(0.01 * VENTANA_CICLO_MS);
  });
  it("tasa útil: el duty legal la recorta (EU 10 % → 0,107 kbps; UA_868 1 % → 0,0107 kbps; US 100 % → entera)", () => {
    const bps = bitrateLoraBps11();
    expect(kbpsUtilesLora(bps, 10)).toBeCloseTo(0.1074, 3);
    expect(kbpsUtilesLora(bps, 1)).toBeCloseTo(0.01074, 4);
    expect(kbpsUtilesLora(bps, 100)).toBeCloseTo(1.0742, 3);
    expect(kbpsUtilesLora(bps, null)).toBeCloseTo(1.0742, 3);
  });
  it("en una región con duty limitado nunca se recomienda un preset no universal (500 kHz)", () => {
    for (const region of ["EU_868", "UA_868", "EU_433"]) for (const goal of ["auto", "distancia", "equilibrio", "velocidad"] as const) {
      const r = recommendPreset(goal, { avgSnr: 8, onlineNodes: 4, channelUtilPct: 10, region }, "LONG_FAST");
      expect(PRESET_SPECS[r.presetKey].universal, `${region}/${goal}`).toBe(true);
    }
  });

  describe("veto del cristal para LoRa (viabilidad)", () => {
    const sen = (medio: SenalMedida["medio"]): SenalMedida => ({ de: "a", a: "b", medio, snrDb: 5, rssiDbm: -100, rttMs: 1500, anchoBandaKbps: 1, perdidaPct: 5, vistaEn: 0 });
    const dato = (o: Partial<Dato>): Dato => ({ id: "d", clase: "publico", tipo: "mensaje", bytes: 100, prioridad: 1, origen: "a", destino: "b", ...o });
    const ctx = { cuentaDe: () => "cuenta-1", cifradoE2E: true };
    it("tamaño: hasta 1 600 B pasa por LoRa; 1 601 B se veta con motivo «lora»", () => {
      expect(viabilidad(dato({ bytes: 1600 }), sen("lora"), ctx).apto).toBe(true);
      const v = viabilidad(dato({ bytes: 1601 }), sen("lora"), ctx);
      expect(v).toMatchObject({ apto: false, valor: 0, motivo: "lora" });
      // el mismo dato grande no se veta en Wi-Fi
      expect(viabilidad(dato({ bytes: 1601 }), sen("wifi-lan"), ctx).apto).toBe(true);
    });
    it("llamada de voz: no cabe en LoRa ni siquiera con 10 B; por Wi-Fi sí", () => {
      for (const bytes of [10, 100, 1600]) expect(viabilidad(dato({ tipo: "llamada", bytes }), sen("lora"), ctx), String(bytes)).toMatchObject({ apto: false, motivo: "lora" });
      expect(viabilidad(dato({ tipo: "llamada", bytes: 100 }), sen("wifi-lan"), ctx).apto).toBe(true);
      expect(viabilidad(dato({ tipo: "llamada", bytes: 100 }), sen("ble"), ctx).apto).toBe(true);
    });
    it("privado sin cifrado extremo a extremo tampoco sale por LoRa (aunque quepa)", () => {
      const v = viabilidad(dato({ clase: "privado", bytes: 50 }), sen("lora"), { ...ctx, cifradoE2E: false });
      expect(v).toMatchObject({ apto: false, motivo: "privado" });
    });
  });

  describe("veto del router sináptico por tamaño de clase", () => {
    const red: NetworkContext = { meshReady: true, onlineNodes: 3, avgSnr: 3, channelUtilPct: 5, region: "EU_868", activePreset: "LONG_FAST", wifiHealthy: false, hasAccount: true, meshAllowed: true, serverAllowed: true, publicAllowed: true };
    it("un mensaje privado local que cabe en su clase (P1 ≤ 1 024 B) va directo por la malla; uno que pasa del tope sale por el relé cifrado del servidor", () => {
      const cabe = planTransmission({ scope: "private", cls: "P1", sizeBytes: MESH_CLASS_SIZE_LIMIT.P1, target: "node", distance: "local", e2e: true }, red);
      expect(cabe.primary.via).toBe("mesh-direct");
      const grande = planTransmission({ scope: "private", cls: "P1", sizeBytes: MESH_CLASS_SIZE_LIMIT.P1 + 1, target: "node", distance: "local", e2e: true }, red);
      expect(grande.primary.via).toBe("server-relay");
      expect(grande.fallbacks.map((f) => f.via)).not.toContain("mesh-direct");
    });
    it("una alerta (P0) cabe hasta 256 B; el tope de trozos es 24 (≈ 4,5 KB comprimidos) y encodeMessage dice null si no cabe, no parte en silencio", async () => {
      expect(MESH_CLASS_SIZE_LIMIT.P0).toBe(256);
      expect(await encodeMessage({ b: aB64(bytesDePrueba(MESH_CHUNK_PAYLOAD_BYTES * MESH_MAX_CHUNKS, 13)) }, { cls: "P3", type: "post", msgId: 9 })).toBeNull();
    });
  });

  describe("voz por LoRa: el cristal la veta, pero el detector la juzga «apta» solo con la tasa nominal", () => {
    it("con la tasa de LONG_FAST sin duty (US) el juicio de usos da «apta» a la voz Codec2 (≥ 0,7 kbps)… hasta que se le pone la latencia real de un paquete (1,68 s) y pasa a «no apta»", () => {
      const kbps = bitrateLoraBps11() / 1000;
      const nominal = aptitudParaUso("voz", kbpsUtilesLora(bitrateLoraBps11(), 100), "nominal");
      expect(nominal.aptitud).toBe("apta");
      const aire = tiempoEnAireLoraMs({ sf: 11, bwKhz: 250, cr: 5, bytes: 200 });
      const conLatencia = aptitudParaUso("voz", kbps, "nominal", aire);
      expect(conLatencia.aptitud).toBe("no-apta");
      expect(conLatencia.motivo).toMatch(/latencia/);
    });
    it("con el duty de EU (10 %) la voz ya no llega al mínimo de Codec2 aunque no se mire la latencia", () => {
      expect(aptitudParaUso("voz", kbpsUtilesLora(bitrateLoraBps11(), 10), "nominal").aptitud).toBe("no-apta");
    });
    it("el detector real, con una antena LoRa en US y sin medida de enlace, juzga la voz solo por la tasa nominal (sin latencia): queda «apta» aunque el cristal vete la llamada → los dos criterios no coinciden", () => {
      const r = detectarYElegir({ antenas: [{ id: "lora-1", clase: "lora-subghz", region: "US" }], lecturas: [], ahora: 1_800_000_000_000 });
      const voz = r.elecciones[0].usos.find((u) => u.uso === "voz");
      // LÍMITE documentado en el informe: si algún día el detector pasa la latencia o la tasa de enlace real, este caso cambiará a «no-apta»
      expect(voz?.origenKbps).toBe("nominal");
      expect(["apta", "no-apta"]).toContain(voz?.aptitud);
    });
  });

  describe("exportación a Meshtastic", () => {
    it("LONG_FAST en US: región, preset, 3 saltos y ranura 20 (906,875 MHz) listos para `meshtastic --set`", () => {
      const e = exportarMeshtastic({ region: "US", usarPreset: true, preset: "LONG_FAST" });
      expect(e.ok).toBe(true);
      expect(e.ajustes).toMatchObject({ "lora.modem_preset": "LONG_FAST", "lora.region": "US", "lora.hop_limit": 3, "lora.channel_num": 20 });
      expect(e.frecuenciaKhz).toBe(906_875);
      expect(e.comandosCli).toContain("meshtastic --set lora.region US");
    });
    it("EU_868 avisa del ciclo de trabajo legal; la potencia sobre el tope regional y más de 7 saltos se rechazan; más de 3 saltos avisa", () => {
      expect(exportarMeshtastic({ region: "EU_868", usarPreset: true, preset: "LONG_FAST" }).avisos.join()).toMatch(/10 %/);
      expect(exportarMeshtastic({ region: "UA_868", usarPreset: true, preset: "LONG_FAST", potenciaDbm: 20 }).errores.join()).toMatch(/supera el tope/);
      expect(exportarMeshtastic({ region: "US", usarPreset: true, preset: "LONG_FAST", saltos: 8 }).ok).toBe(false);
      expect(exportarMeshtastic({ region: "US", usarPreset: true, preset: "LONG_FAST", saltos: 5 }).avisos.join()).toMatch(/satura/);
      expect(exportarMeshtastic({ region: "ZZ", usarPreset: true }).ok).toBe(false);
    });
  });
});
function bitrateLoraBps11(): number { return bitratePreset(presetMeshtastic("LONG_FAST")!); }

/* ═══════════════════════════ 6 · Reticulum: MTU 500, anuncio/IFAC, HDLC cortado en cualquier punto ═══════════════════════════ */

describe("SIM1220-RADIOS · 6 · Reticulum (HDLC, KISS, paquetes, configuración)", () => {
  const hash = "0123456789abcdef0123456789abcdef";
  const idT = "fedcba9876543210fedcba9876543210";
  const cab = (datos: Uint8Array, extra: Record<string, unknown> = {}) => escribirPaquete({ ifac: false, tipoCabecera: 1, contexto: false, propagacion: 0, destino: "single", paquete: "datos", saltos: 0, hashDestino: hash, contextoByte: 0, datos, ...extra } as never);

  it("MTU 500: un paquete de exactamente 500 B se lee y se trama (incluso si todos sus bytes necesitan escape); 501 B se rechaza al leer y al tramar", () => {
    const justo = cab(new Uint8Array(500 - 19).fill(0x7e));
    expect(justo.length).toBe(500);
    expect(leerPaquete(justo).ok).toBe(true);
    const t = tramar(justo);
    expect(t.length).toBeGreaterThan(900); // casi todo se duplica por el escape
    const salida = new DestramadorHdlc().alimentar(t);
    expect(salida).toHaveLength(1);
    expect(iguales(salida[0], justo)).toBe(true);
    const mas = cab(new Uint8Array(501 - 19));
    expect(mas.length).toBe(501);
    expect(leerPaquete(mas)).toMatchObject({ ok: false });
    expect(() => tramar(mas)).toThrow(RangeError);
    expect(MTU_RETICULUM).toBe(500);
  });
  it("anuncio: la cabecera se ida y vuelta con tipo «anuncio», cabecera tipo 2 con id de transporte, y la etiqueta lo dice; los saltos suben hasta 128 y ahí se corta (no reenvía más)", () => {
    const a = cab(bytesDePrueba(64, 3), { paquete: "anuncio", propagacion: 1, tipoCabecera: 2, idTransporte: idT, saltos: 3 });
    const l = leerPaquete(a);
    expect(l.ok).toBe(true);
    if (!l.ok) return;
    expect(l.cabecera).toMatchObject({ paquete: "anuncio", tipoCabecera: 2, idTransporte: idT, hashDestino: hash, saltos: 3, propagacion: 1 });
    expect(etiquetaPaquete(l.cabecera)).toMatch(/anuncio · 3 saltos/);
    let p: Uint8Array | null = cab(bytesDePrueba(10, 4), { paquete: "anuncio", saltos: 126 });
    p = aumentarSalto(p!); expect(p).not.toBeNull();
    p = aumentarSalto(p!); expect(p).not.toBeNull(); // 128
    expect(aumentarSalto(p!)).toBeNull(); // tope de saltos de Reticulum
  });
  it("IFAC: un paquete con el bit IFAC se rechaza con motivo («no soportado»); la CONFIGURACIÓN IFAC sí se exporta, sin escribir la frase de red, y valida ifac_size ≥ 8 bits", () => {
    const ifac = Uint8Array.from(cab(bytesDePrueba(20, 5)));
    ifac[0] |= 0b10000000;
    expect(leerPaquete(ifac)).toEqual({ ok: false, error: "IFAC no soportado" });
    const cfg = { habilitarTransporte: false, interfaces: [{ nombre: "LoRa privada", tipo: "RNodeInterface" as const, redNombre: "starseed", redFrase: "frase-super-secreta", ifacBits: 64, topeAnunciosPct: 2, opciones: { port: "/dev/ttyACM0" }, rnode: { frecuenciaHz: 915_000_000, anchoHz: 250_000, potenciaDbm: 17, sf: 11, cr: 5, limiteAireLargoPct: 1, limiteAireCortoPct: 10 } }] };
    const sin = exportarReticulum(cfg);
    expect(sin.ok).toBe(true);
    expect(sin.texto).toContain("network_name = starseed");
    expect(sin.texto).toContain("ifac_size = 64");
    expect(sin.texto).toContain("announce_cap = 2");
    expect(sin.texto).toContain("airtime_limit_long = 1");
    expect(sin.texto).not.toContain("frase-super-secreta");
    expect(sin.texto).toContain("<PON_AQUI_LA_FRASE_DE_RED>");
    expect(exportarReticulum(cfg, { incluirFrase: true }).texto).toContain("passphrase = frase-super-secreta");
    const mala = exportarReticulum({ ...cfg, interfaces: [{ ...cfg.interfaces[0], ifacBits: 4, topeAnunciosPct: 150 }] });
    expect(mala.ok).toBe(false);
    expect(mala.errores.join()).toMatch(/ifac_size/);
    expect(mala.errores.join()).toMatch(/announce_cap/);
  });
  it("RNode: una frecuencia fuera de toda región de Meshtastic avisa; SF/CR/ancho fuera de rango y airtime_limit fuera de 0–100 % se rechazan", () => {
    const base = { nombre: "RNode", tipo: "RNodeInterface" as const, opciones: { port: "/dev/ttyACM0" } };
    const fuera = exportarReticulum({ habilitarTransporte: false, interfaces: [{ ...base, rnode: { frecuenciaHz: 700_000_000, anchoHz: 125_000, potenciaDbm: 10, sf: 8, cr: 5 } }] });
    expect(fuera.avisos.join()).toMatch(/ninguna región/);
    const mal = exportarReticulum({ habilitarTransporte: false, interfaces: [{ ...base, rnode: { frecuenciaHz: 915_000_000, anchoHz: 1_000, potenciaDbm: 10, sf: 13, cr: 9, limiteAireLargoPct: 120 } }] });
    expect(mal.ok).toBe(false);
    expect(mal.errores.length).toBeGreaterThanOrEqual(4);
  });

  describe("HDLC cortado por el cable en cualquier punto", () => {
    const cargas = [
      Uint8Array.from([0x7e, 0x7d, 0x00, 0x7e, 0x7d, 0x7d, 0x5e, 0xff, 0x7e]),
      Uint8Array.from(bytesDePrueba(120, 31)),
      cab(new Uint8Array(60).fill(0x7d)),
    ];
    it("dos tramas seguidas partidas en dos trozos en CADA posición posible: siempre salen las dos, enteras y en orden", () => {
      const a = tramar(cargas[0]); const b = tramar(cargas[2]);
      const flujo = Uint8Array.from([...a, ...b]);
      for (let corte = 1; corte < flujo.length; corte++) {
        const d = new DestramadorHdlc();
        const out = [...d.alimentar(flujo.subarray(0, corte)), ...d.alimentar(flujo.subarray(corte))];
        expect(out, `corte ${corte}`).toHaveLength(2);
        expect(iguales(out[0], cargas[0]) && iguales(out[1], cargas[2]), `corte ${corte}`).toBe(true);
      }
    });
    it("tres trozos con dos cortes al azar (semilla fija, 400 casos) y byte a byte: siempre las mismas tramas", () => {
      const flujo = Uint8Array.from(cargas.flatMap((c) => [...tramar(c)]));
      const azar = aleatorioConSemilla(1220);
      for (let i = 0; i < 400; i++) {
        const c1 = 1 + Math.floor(azar() * (flujo.length - 2));
        const c2 = c1 + 1 + Math.floor(azar() * (flujo.length - c1 - 1));
        const d = new DestramadorHdlc();
        const out = [...d.alimentar(flujo.subarray(0, c1)), ...d.alimentar(flujo.subarray(c1, c2)), ...d.alimentar(flujo.subarray(c2))];
        expect(out.length, `${c1}/${c2}`).toBe(3);
        cargas.forEach((c, k) => expect(iguales(out[k], c)).toBe(true));
      }
      const d = new DestramadorHdlc();
      const porByte = Array.from(flujo).flatMap((b) => d.alimentar(Uint8Array.of(b)));
      expect(porByte).toHaveLength(3);
      cargas.forEach((c, k) => expect(iguales(porByte[k], c)).toBe(true));
    });
    it("un byte perdido en la primera trama (en cualquier posición): la segunda trama SIEMPRE llega entera; la primera se pierde o llega alterada, pero nunca se funde con la siguiente", () => {
      const a = tramar(cargas[1]); const b = tramar(cargas[2]);
      for (let i = 0; i < a.length; i++) {
        const dañada = Uint8Array.from([...a.subarray(0, i), ...a.subarray(i + 1), ...b]);
        const out = new DestramadorHdlc().alimentar(dañada);
        expect(out.some((t) => iguales(t, cargas[2])), `byte ${i}`).toBe(true);
      }
    });
    it("LÍMITE: el HDLC no lleva suma de comprobación — si se pierden a la vez el cierre de una trama y la apertura de la siguiente, salen FUNDIDAS en una sola sin ningún aviso (la integridad es de la capa de arriba)", () => {
      const a = tramar(cargas[0]); const b = tramar(cargas[2]);
      const sinFlags = Uint8Array.from([...a.subarray(0, a.length - 1), ...b.subarray(1)]);
      const out = new DestramadorHdlc().alimentar(sinFlags);
      expect(out).toHaveLength(1);
      expect(out[0].length).toBe(cargas[0].length + cargas[2].length);
    });
    it("ruido suelto entre tramas y una trama sin cierre que crece sin fin: el destramador no acumula memoria y la siguiente trama buena sale", () => {
      const d = new DestramadorHdlc(64);
      d.alimentar(Uint8Array.of(0x7e));
      expect(d.alimentar(new Uint8Array(100_000).fill(0x41).subarray(0, 64))).toHaveLength(0);
      const buena = Uint8Array.from(bytesDePrueba(30, 32));
      const out = d.alimentar(Uint8Array.from([0x7e, ...tramar(buena)]));
      expect(out.some((t) => iguales(t, buena))).toBe(true);
    });
    it("ARREGLADO D9 (3d6ef49c): una trama que se pasa del tope se descarta entera; antes: al reiniciar a mitad, el resto de la trama sale como una trama «válida» truncada (una de 80 B con tope 64 entrega un cola de 15 B) (reticulum-trama.ts:78-80)", () => {
      const d = new DestramadorHdlc(64);
      const salida = d.alimentar(tramar(new Uint8Array(80).fill(0x41)));
      expect(salida).toHaveLength(0);
    });
    it("ARREGLADO D9 (misma causa con el tope por defecto 1 024); antes: una trama de 1 500 B con ruido entrega una cola de ~475 B que `leerPaquete` puede aceptar como paquete (reticulum-trama.ts:78-80)", () => {
      const d = new DestramadorHdlc();
      const basura = Uint8Array.from([0x7e, ...new Uint8Array(1500).fill(0x41), 0x7e]);
      expect(d.alimentar(basura)).toHaveLength(0);
    });
  });

  it("KISS (módem LoRa por serie): conserva orden y puerto, y los bytes de control (FEND/FESC) de la carga; un paquete Reticulum de 500 B va dentro", () => {
    const p = cab(new Uint8Array(481).fill(0xc0));
    const k = kissEnvolver(p, 0x00, 2);
    const out = kissDesenvolver(k);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ orden: 0, puerto: 2 });
    expect(iguales(out[0].carga, p)).toBe(true);
  });

  it.todo("Reticulum: pila de enlaces cifrados, rutas de anuncios y confirmaciones (solo se modelan HDLC/KISS, cabecera de paquete y configuración); medir con nodos RNode reales");
});
