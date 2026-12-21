/**
 * LAB1220E · modo testigo en el relevo A → B → C: B (relevo) y C (destino) anotan solo tamaño y huella de cada trozo
 * sellado; la orden comprueba que B no pudo abrir nada, que C recibió los mismos trozos con la misma huella, sin perdidos,
 * con los duplicados contados y sin nada en claro. Motor de relevo real, cifrado real (WebCrypto) y motor de archivos real.
 */
import { createHash } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { encryptEnvelopeFor } from "@/ai/astraura/mesh/recipient-crypto";
import { crearAlmacenEnMemoria, crearMotorArchivos, type ConfigMotorArchivos } from "@/lib/network/archivos-malla";
import { crearCanalSellado } from "@/lib/malla/canal-sellado";
import { abrirSobreCon } from "@/lib/malla/cifrado-archivo";
import { T_DATOS, MAX_SALTOS, type TramaDatos } from "@/lib/malla/relevo/sobre";
import { comprobarTestigos, crearTestigo, type Testigo } from "@/lib/malla/testigo-trozos";
import { RedPrueba, sobreDe, type NeuronaPrueba } from "./ayudas-relevo";
import { firmanteDePrueba, identidadEcdh } from "./ayudas-cifrado";
import { esperarHasta } from "./banco-simulacion-arnes";

/** Red con fallos dirigidos en el tramo B → C (duplicar o tragarse tramas). */
class RedTestigo extends RedPrueba {
  duplicarBC: ((texto: string) => boolean) | null = null;
  tragarBC: ((texto: string) => boolean) | null = null;
  override enviar(de: string, carrilId: string, texto: string): boolean {
    const otra = /^[a-z]+:.+>(.+)$/.exec(carrilId)?.[1];
    if (de === "B" && otra === "C") {
      if (this.tragarBC?.(texto)) return true;
      const ok = super.enviar(de, carrilId, texto);
      if (ok && this.duplicarBC?.(texto)) super.enviar(de, carrilId, texto);
      return ok;
    }
    return super.enviar(de, carrilId, texto);
  }
}

let red: RedTestigo;
afterEach(() => red?.parar());

async function tres() {
  red = new RedTestigo();
  const A = await red.neurona("A", "Mac");
  const B = await red.neurona("B", "Tableta");
  const C = await red.neurona("C", "Telefono");
  red.unir("A", "B", "ble");
  red.unir("B", "C", "ble");
  await red.asentar(150);
  const tB = crearTestigo();
  const tC = crearTestigo();
  red.testigos.set("B", tB);
  red.testigos.set("C", tC);
  return { A, B, C, tB, tC };
}

function armar(ts: Testigo[], orden: string): void {
  for (const t of ts) expect(t.armar({ orden, hastaMs: Date.now() + 60_000, privada: true, par: { origen: "A", destino: "C" } })).toBe(true);
}

const CFG: ConfigMotorArchivos = {
  esperaTrozosFaltantesMs: 400,
  intervaloLatidoMs: 150,
  esperaSinNoticiasMs: 8000,
  esperaVerificacionMs: () => 8000,
  reintento: { maxIntentos: 4, esperaBaseMs: 10, jitterMs: 1, esperaMaximaMs: 40 },
};
const sha = (d: Uint8Array | ArrayBuffer) => createHash("sha256").update(d instanceof Uint8Array ? d : new Uint8Array(d)).digest("hex");
const MARCA = "CLARO-DEL-ARCHIVO-STARSEED-";

async function archivoSellado(A: NeuronaPrueba, C: NeuronaPrueba, kib: number, esperarFin = true) {
  const rx = await identidadEcdh();
  const firma = await firmanteDePrueba();
  const canalA = crearCanalSellado(A.motor.canalHacia("C"), { destinatarios: () => [{ pub: rx.pub }], parCifra: () => true, firmar: firma.firmar, verificar: firma.verificar });
  const canalC = crearCanalSellado(C.motor.canalHacia("A"), { abrirSobre: abrirSobreCon(rx.priv), verificar: firma.verificar });
  const recibidos = new Map<string, Blob>();
  const motorA = crearMotorArchivos({ almacen: crearAlmacenEnMemoria(), ...CFG });
  const motorC = crearMotorArchivos({ almacen: crearAlmacenEnMemoria(), ...CFG, onOfertaEntrante: (o) => motorC.aceptarOferta(o.id), onCompletado: (e, b) => recibidos.set(e.id, b) });
  canalA.alMensaje((d) => motorA.manejarMensaje(canalA, d, { mismaCuenta: true }));
  canalC.alMensaje((d) => motorC.manejarMensaje(canalC, d, { mismaCuenta: true }));
  const datos = new Uint8Array(kib * 1024).map((_, i) => MARCA.charCodeAt(i % MARCA.length));
  const r = await motorA.enviarArchivo(canalA, new Blob([datos]), "testigo.bin", { tipo: "dispositivo", id: "C" });
  if (esperarFin) await esperarHasta(() => ["completada", "error", "rechazada", "cancelada"].includes(motorA.estadoDe(r.id)?.fase ?? "") && (motorA.estadoDe(r.id)?.fase !== "completada" || recibidos.has(r.id)), 25_000);
  const blob = recibidos.get(r.id);
  return { id: r.id, fase: motorA.estadoDe(r.id)?.fase, igual: !!blob && sha(await blob.arrayBuffer()) === sha(datos), datos };
}

describe("LAB1220E · testigo en el relevo A → B → C", () => {
  it("mensaje sellado: B anota tamaño y huella, intenta abrir con su privada y NO puede; C recibe la misma huella", async () => {
    const { A, tB, tC } = await tres();
    armar([tB, tC], "LAB-E-m1");
    const r = await A.motor.enviarMensaje("C", sobreDe("m-testigo-1", "hola secreto"), { plazoMs: 8000, esperaAcuseMs: 800 });
    expect(r.ok).toBe(true);
    const iB = await tB.informe("LAB-E-m1");
    const iC = await tC.informe("LAB-E-m1");
    expect(iB?.trozos.length).toBeGreaterThanOrEqual(1);
    expect(iB?.trozos[0]).toMatchObject({ tipo: "relevo", clase: "mensaje", sellado: true });
    expect(iB?.trozos[0].huella).toMatch(/^[0-9a-f]{64}$/);
    expect(iB?.aperturas.length).toBeGreaterThanOrEqual(1);
    expect(iB?.aperturas.every((a) => a.abrio === false)).toBe(true);
    expect(iC?.trozos[0].huella).toBe(iB?.trozos[0].huella);
    const b = comprobarTestigos({ privada: true, testigos: [iB], destino: iC });
    expect(b).toMatchObject({ estado: "ok", relevoSinClave: true, perdidos: 0, claro: 0 });
    // Ni el texto del mensaje está en lo guardado.
    expect(tB.volcado()).not.toContain("hola secreto");
  }, 20_000);

  it("si el sobre lo pudiera abrir el relevo (sellado para B por error), el testigo lo demuestra: relevoSinClave=false → fallo", async () => {
    const { B, tB, tC } = await tres();
    armar([tB, tC], "LAB-E-m2");
    const p = JSON.stringify(await encryptEnvelopeFor(B.pub, { v: 1, o: "A", d: "C", m: sobreDe("m-x", "para B") }));
    const t: TramaDatos = { t: T_DATOS, v: 1, id: "m-x", o: "A", d: "C", r: ["A"], ttl: MAX_SALTOS, k: "m", p };
    B.motor.recibir(JSON.stringify(t), "ble:B>A");
    await new Promise((r) => setTimeout(r, 200));
    const b = comprobarTestigos({ privada: true, testigos: [await tB.informe("LAB-E-m2")], destino: await tC.informe("LAB-E-m2") });
    expect(b.relevoSinClave).toBe(false);
    expect(b.estado).toBe("fallo");
    expect(b.motivo).toBe("relevo-con-clave");
  }, 20_000);

  it("archivo sellado de 40 KiB: B ve la oferta cifrada y los trozos (huellas), no abre la oferta; C los recompone con la misma huella", async () => {
    const { A, C, tB, tC } = await tres();
    armar([tB, tC], "LAB-E-f1");
    const r = await archivoSellado(A, C, 40);
    expect(r.fase).toBe("completada");
    expect(r.igual).toBe(true);
    const iB = await tB.informe("LAB-E-f1");
    const iC = await tC.informe("LAB-E-f1");
    const trozosB = iB!.trozos.filter((t) => t.clase === "trozo");
    expect(trozosB.length).toBeGreaterThanOrEqual(6);
    expect(trozosB.every((t) => t.sellado === true && /^[0-9a-f]{64}$/.test(t.huella ?? ""))).toBe(true);
    expect(iB!.trozos.some((t) => t.clase === "oferta" && t.sellado === true)).toBe(true);
    expect(iB!.aperturas.some((a) => a.transferencia === r.id && a.abrio === false)).toBe(true);
    const b = comprobarTestigos({ privada: true, testigos: [iB], destino: iC, huellaArchivoIgual: r.igual });
    expect(b).toMatchObject({ estado: "ok", relevoSinClave: true, perdidos: 0, claro: 0, duplicados: 0 });
    expect(b.trozos).toBeGreaterThanOrEqual(trozosB.length);
    // Lo guardado no lleva ningún byte del claro (ni en texto ni en base64).
    const v = tB.volcado() + tC.volcado();
    expect(v).not.toContain(MARCA.slice(0, 12));
    expect(v).not.toContain(Buffer.from(MARCA.repeat(3)).toString("base64").slice(4, 24));
    expect(v).not.toContain("testigo.bin");
  }, 40_000);

  it("trozo duplicado en B → C: el destino lo descarta y se cuenta como duplicado visto, no como error", async () => {
    const { A, C, tB, tC } = await tres();
    armar([tB, tC], "LAB-E-f2");
    let n = 0;
    red.duplicarBC = (t) => t.includes('"k":"f"') && t.includes("archivo.chunk") && ++n === 2;
    const r = await archivoSellado(A, C, 30);
    expect(r.fase).toBe("completada");
    const b = comprobarTestigos({ privada: true, testigos: [await tB.informe("LAB-E-f2")], destino: await tC.informe("LAB-E-f2"), huellaArchivoIgual: r.igual });
    expect(b.duplicados).toBeGreaterThanOrEqual(1);
    expect(b.estado).toBe("ok");
  }, 40_000);

  it("trozo perdido para siempre en B → C: el testigo de B lo vio y C no → perdidos ≥ 1 y fallo", async () => {
    const { A, C, tB, tC } = await tres();
    armar([tB, tC], "LAB-E-f3");
    red.tragarBC = (t) => t.includes('"k":"f"') && /\\"index\\":2[,}]/.test(t);
    const r = archivoSellado(A, C, 30, false);
    await r;
    await esperarHasta(() => false, 3500);
    const b = comprobarTestigos({ privada: true, testigos: [await tB.informe("LAB-E-f3")], destino: await tC.informe("LAB-E-f3") });
    expect(b.perdidos).toBeGreaterThanOrEqual(1);
    expect(b.estado).toBe("fallo");
  }, 40_000);

  it("transferencia privada con una trama en claro (oferta y trozo sin sellar) → claro ≥ 1 y fallo", async () => {
    const { B, tB, tC } = await tres();
    armar([tB, tC], "LAB-E-c1");
    const enviar = (id: string, p: string) => B.motor.recibir(JSON.stringify({ t: T_DATOS, v: 1, id, o: "A", d: "C", r: ["A"], ttl: MAX_SALTOS, k: "f", p } satisfies TramaDatos), "ble:B>A");
    enviar("f:1", JSON.stringify({ t: "archivo.oferta", id: "x1", nombre: "a.txt", tamano: 3, trozos: 1 }));
    enviar("f:2", JSON.stringify({ t: "archivo.chunk", id: "x1", index: 0, datosB64: Buffer.from("abc").toString("base64") }));
    await new Promise((r) => setTimeout(r, 300));
    const b = comprobarTestigos({ privada: true, testigos: [await tB.informe("LAB-E-c1")], destino: await tC.informe("LAB-E-c1") });
    expect(b.claro).toBeGreaterThanOrEqual(2);
    expect(b.estado).toBe("fallo");
    expect(b.motivo).toBe("en-claro");
  }, 20_000);
});
