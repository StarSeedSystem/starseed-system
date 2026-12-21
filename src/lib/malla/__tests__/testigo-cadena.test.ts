/**
 * INT1221 (LAB1220C + LAB1220E) · modo testigo en una CADENA de relevos A → B → C → D: cada relevo de la cadena (B y C)
 * anota tamaño y huella de lo que reenvía (al siguiente relevo o al destino), intenta abrirlo con su clave y no puede;
 * D, el destino, recibe lo mismo con la misma huella. Motor de relevo real, cifrado real y motor de archivos real.
 */
import { createHash } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { crearAlmacenEnMemoria, crearMotorArchivos, type ConfigMotorArchivos } from "@/lib/network/archivos-malla";
import { crearCanalSellado } from "@/lib/malla/canal-sellado";
import { abrirSobreCon } from "@/lib/malla/cifrado-archivo";
import { comprobarTestigos, crearTestigo, type Testigo } from "@/lib/malla/testigo-trozos";
import { RedPrueba, sobreDe, type NeuronaPrueba } from "./ayudas-relevo";
import { firmanteDePrueba, identidadEcdh } from "./ayudas-cifrado";
import { esperarHasta } from "./banco-simulacion-arnes";

let red: RedPrueba;
afterEach(() => red?.parar());

async function cadena() {
  red = new RedPrueba();
  const A = await red.neurona("A", "Mac");
  const B = await red.neurona("B", "Caja");
  const C = await red.neurona("C", "Tableta");
  const D = await red.neurona("D", "Telefono");
  red.unir("A", "B", "ble", 200, 40);
  red.unir("B", "C", "nativo", 20_000, 8);
  red.unir("C", "D", "ble", 200, 40);
  await red.asentar(250);
  const tB = crearTestigo();
  const tC = crearTestigo();
  const tD = crearTestigo();
  red.testigos.set("B", tB);
  red.testigos.set("C", tC);
  red.testigos.set("D", tD);
  return { A, B, C, D, tB, tC, tD };
}

function armar(ts: Testigo[], orden: string): void {
  for (const t of ts) expect(t.armar({ orden, hastaMs: Date.now() + 60_000, privada: true, par: { origen: "A", destino: "D" } })).toBe(true);
}

const CFG: ConfigMotorArchivos = {
  esperaTrozosFaltantesMs: 400,
  intervaloLatidoMs: 150,
  esperaSinNoticiasMs: 8000,
  esperaVerificacionMs: () => 8000,
  reintento: { maxIntentos: 4, esperaBaseMs: 10, jitterMs: 1, esperaMaximaMs: 40 },
};
const sha = (d: Uint8Array | ArrayBuffer) => createHash("sha256").update(d instanceof Uint8Array ? d : new Uint8Array(d)).digest("hex");
const MARCA = "CLARO-DE-LA-CADENA-STARSEED-";

async function archivoSellado(A: NeuronaPrueba, D: NeuronaPrueba, kib: number) {
  const rx = await identidadEcdh();
  const firma = await firmanteDePrueba();
  const canalA = crearCanalSellado(A.motor.canalHacia("D"), { destinatarios: () => [{ pub: rx.pub }], parCifra: () => true, firmar: firma.firmar, verificar: firma.verificar });
  const canalD = crearCanalSellado(D.motor.canalHacia("A"), { abrirSobre: abrirSobreCon(rx.priv), verificar: firma.verificar });
  const recibidos = new Map<string, Blob>();
  const motorA = crearMotorArchivos({ almacen: crearAlmacenEnMemoria(), ...CFG });
  const motorD = crearMotorArchivos({ almacen: crearAlmacenEnMemoria(), ...CFG, onOfertaEntrante: (o) => motorD.aceptarOferta(o.id), onCompletado: (e, b) => recibidos.set(e.id, b) });
  canalA.alMensaje((d) => motorA.manejarMensaje(canalA, d, { mismaCuenta: true }));
  canalD.alMensaje((d) => motorD.manejarMensaje(canalD, d, { mismaCuenta: true }));
  const datos = new Uint8Array(kib * 1024).map((_, i) => MARCA.charCodeAt(i % MARCA.length));
  const r = await motorA.enviarArchivo(canalA, new Blob([datos]), "cadena.bin", { tipo: "dispositivo", id: "D" });
  await esperarHasta(() => ["completada", "error", "rechazada", "cancelada"].includes(motorA.estadoDe(r.id)?.fase ?? "") && (motorA.estadoDe(r.id)?.fase !== "completada" || recibidos.has(r.id)), 25_000);
  const blob = recibidos.get(r.id);
  return { id: r.id, fase: motorA.estadoDe(r.id)?.fase, igual: !!blob && sha(await blob.arrayBuffer()) === sha(datos) };
}

describe("INT1221 · testigo en la cadena A → B → C → D", () => {
  it("mensaje sellado: B y C (los dos relevos) anotan la misma huella que D recibe y ninguno lo abre", async () => {
    const { A, tB, tC, tD } = await cadena();
    expect(A.motor.alcanza("D")).toMatchObject({ relevo: "B", cadena: ["B", "C"] });
    armar([tB, tC, tD], "LAB-INT-m1");
    const r = await A.motor.enviarMensaje("D", sobreDe("m-cadena-1", "hola secreto en cadena"), { plazoMs: 8000, esperaAcuseMs: 800 });
    expect(r.ok).toBe(true);
    expect(r.cadena).toEqual(["B", "C"]);
    const [iB, iC, iD] = await Promise.all([tB.informe("LAB-INT-m1"), tC.informe("LAB-INT-m1"), tD.informe("LAB-INT-m1")]);
    for (const [i, tramo] of [[iB, "Caja"], [iC, "Tableta"]] as const) {
      expect(i?.trozos[0]).toMatchObject({ tramo, tipo: "relevo", clase: "mensaje", sellado: true });
      expect(i?.aperturas.length).toBeGreaterThanOrEqual(1);
      expect(i?.aperturas.every((a) => a.abrio === false)).toBe(true);
    }
    expect(iD?.trozos[0]).toMatchObject({ tramo: "Telefono", tipo: "destino" });
    expect(iC?.trozos[0].huella).toBe(iB?.trozos[0].huella);
    expect(iD?.trozos[0].huella).toBe(iB?.trozos[0].huella);
    const b = comprobarTestigos({ privada: true, testigos: [iB, iC], destino: iD });
    expect(b).toMatchObject({ estado: "ok", relevoSinClave: true, perdidos: 0, claro: 0 });
    expect(tB.volcado() + tC.volcado()).not.toContain("hola secreto en cadena");
  }, 20_000);

  it("archivo sellado de 30 KiB: los dos relevos ven los mismos trozos sellados (huellas), no abren la oferta; D los recompone", async () => {
    const { A, D, tB, tC, tD } = await cadena();
    armar([tB, tC, tD], "LAB-INT-f1");
    const r = await archivoSellado(A, D, 30);
    expect(r.fase).toBe("completada");
    expect(r.igual).toBe(true);
    const [iB, iC, iD] = await Promise.all([tB.informe("LAB-INT-f1"), tC.informe("LAB-INT-f1"), tD.informe("LAB-INT-f1")]);
    const huellas = (i: typeof iB) => new Set(i!.trozos.filter((t) => t.clase === "trozo" && t.transferencia === r.id).map((t) => `${t.indice}:${t.huella}`));
    expect(huellas(iB).size).toBeGreaterThanOrEqual(4);
    expect([...huellas(iB)].every((h) => huellas(iC).has(h))).toBe(true);
    for (const i of [iB, iC]) {
      expect(i!.trozos.filter((t) => t.clase === "trozo").every((t) => t.sellado === true)).toBe(true);
      expect(i!.aperturas.some((a) => a.transferencia === r.id && a.abrio === false)).toBe(true);
    }
    const b = comprobarTestigos({ privada: true, testigos: [iB, iC], destino: iD, huellaArchivoIgual: r.igual });
    expect(b).toMatchObject({ estado: "ok", relevoSinClave: true, perdidos: 0, claro: 0 });
    expect(tB.volcado() + tC.volcado()).not.toContain(MARCA.slice(0, 12));
  }, 40_000);
});
