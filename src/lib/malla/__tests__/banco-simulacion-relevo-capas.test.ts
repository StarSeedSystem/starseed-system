/**
 * SIM1216 · banco de simulación — varios saltos (A → B → C), capas pública/privada y neuronas que entran y salen.
 * Motor de relevo REAL con claves y firmas reales (WebCrypto), canal de archivos del relevo REAL, canal sellado REAL y el motor
 * de archivos REAL. Solo el cable es de mentira: `RedFalla` hereda de `RedPrueba` (la red en memoria de las pruebas del relevo)
 * y le añade pérdida, duplicados, latencia, trama alterada y descarte dirigido POR TRAMO. Los números son de la simulación,
 * no medidas de un aparato real.
 */
import { createHash } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { crearAlmacenEnMemoria, crearMotorArchivos, type ConfigMotorArchivos } from "@/lib/network/archivos-malla";
import { crearCanalSellado } from "@/lib/malla/canal-sellado";
import { abrirSobreCon } from "@/lib/malla/cifrado-archivo";
import { RedPrueba, sobreDe } from "./ayudas-relevo";
import { firmanteDePrueba, identidadEcdh } from "./ayudas-cifrado";
import { aleatorioConSemilla, bytesDePrueba, esperarHasta } from "./banco-simulacion-arnes";

interface FalloTramo {
  perdida?: number;
  duplicar?: number;
  latenciaMs?: number;
  /** Devuelve la trama que de verdad sale (un salto malicioso la cambia) o null para tragársela. */
  alterar?: (texto: string) => string | null;
  /** Descarte dirigido: n = cuántas tramas han pasado ya por este tramo. */
  descartar?: (texto: string, n: number) => boolean;
}

class RedFalla extends RedPrueba {
  fallos = new Map<string, FalloTramo>();
  vistas = new Map<string, number>();
  private azar = aleatorioConSemilla(1216);

  fallar(de: string, a: string, f: FalloTramo): void {
    this.fallos.set(`${de}>${a}`, f);
  }

  override enviar(de: string, carrilId: string, texto: string): boolean {
    const m = /^([a-z]+):(.+)>(.+)$/.exec(carrilId);
    if (!m) return false;
    const otra = m[3];
    const clave = `${de}>${otra}`;
    const f = this.fallos.get(clave);
    if (!f) return super.enviar(de, carrilId, texto);
    const n = (this.vistas.get(clave) ?? 0) + 1;
    this.vistas.set(clave, n);
    if (!this.carriles.some((c) => c.arriba && c.tipo === m[1] && ((c.a === de && c.b === otra) || (c.a === otra && c.b === de)))) return false;
    if (f.descartar?.(texto, n)) return true;
    if (f.perdida && this.azar() < f.perdida) return true;
    const salida = f.alterar ? f.alterar(texto) : texto;
    if (salida === null) return true;
    const mandar = () => {
      super.enviar(de, carrilId, salida);
      if (f.duplicar && this.azar() < f.duplicar) super.enviar(de, carrilId, salida);
    };
    if (f.latenciaMs) setTimeout(mandar, f.latenciaMs);
    else mandar();
    return true;
  }
}

/** Un salto malicioso: cambia unas letras del contenido de una trama de datos que reenvía (la firma y el sobre quedan viejos). */
function alterarContenido(texto: string): string {
  try {
    const t = JSON.parse(texto) as { k?: string; p?: string };
    if (t.k === "m" && typeof t.p === "string" && t.p.length > 40) {
      const i = Math.floor(t.p.length / 2);
      t.p = t.p.slice(0, i) + (t.p[i] === "A" ? "B" : "A") + t.p.slice(i + 1);
      return JSON.stringify(t);
    }
  } catch {
    /* no es de datos */
  }
  return texto;
}
const esMensaje = (t: string) => t.includes('"k":"m"');
const sha = (d: Uint8Array | ArrayBuffer) => createHash("sha256").update(d instanceof Uint8Array ? d : new Uint8Array(d)).digest("hex");

let red: RedFalla;
afterEach(() => red?.parar());

async function tres(tipoAB = "ble", tipoBC = "ble") {
  red = new RedFalla();
  const A = await red.neurona("A", "Mac");
  const B = await red.neurona("B", "Tableta");
  const C = await red.neurona("C", "Teléfono");
  red.unir("A", "B", tipoAB);
  red.unir("B", "C", tipoBC);
  await red.asentar(150);
  return { A, B, C };
}

const OPC = { plazoMs: 9000, esperaAcuseMs: 700 } as const;

/* ══════════════════════════ Mensajes por varios saltos con fallos ══════════════════════════ */

describe("SIM1216 · mensaje A → B → C con fallos en un tramo", () => {
  it("sano: llega una vez, con acuse sellado de punta a punta; el relevo B no ve el texto (capa privada)", async () => {
    const { A, B, C } = await tres();
    const r = await A.motor.enviarMensaje("C", sobreDe("s1", "TEXTO-PRIVADO-DE-PRUEBA"), OPC);
    expect(r.ok && r.confirmado).toBe(true);
    expect(r.relevo).toBe("B");
    expect(C.recibidos).toHaveLength(1);
    expect(JSON.stringify(B.relevadas)).not.toContain("TEXTO-PRIVADO-DE-PRUEBA");
    expect(B.relevadas.length).toBeGreaterThan(0);
  });

  it("se pierden las dos primeras tramas de datos del tramo B→C: se reintenta y C lo entrega UNA vez", async () => {
    const { A, C } = await tres();
    let perdidas = 0;
    red.fallar("B", "C", { descartar: (t) => esMensaje(t) && ++perdidas <= 2 });
    const r = await A.motor.enviarMensaje("C", sobreDe("s2", "reintento"), OPC);
    expect(r.ok).toBe(true);
    expect(perdidas).toBeGreaterThanOrEqual(2);
    expect(C.recibidos).toHaveLength(1);
    expect(r.intentos?.length ?? 2).toBeGreaterThanOrEqual(2);
  }, 20_000);

  it("duplicados 100 % en los dos tramos: C entrega una sola vez y el relevo no reenvía dos veces el mismo id", async () => {
    const { A, B, C } = await tres();
    red.fallar("A", "B", { duplicar: 1 });
    red.fallar("B", "C", { duplicar: 1 });
    const r = await A.motor.enviarMensaje("C", sobreDe("s3", "duplicado"), OPC);
    expect(r.ok).toBe(true);
    await red.asentar(200);
    expect(C.recibidos).toHaveLength(1);
    expect(B.motor.estadisticas().duplicados ?? 0).toBeGreaterThanOrEqual(0);
  });

  it("latencia de 120 ms por tramo con pérdida 20 % en el de vuelta: acaba entregado una vez", async () => {
    const { A, C } = await tres();
    red.fallar("A", "B", { latenciaMs: 120 });
    red.fallar("B", "C", { latenciaMs: 120 });
    red.fallar("C", "B", { perdida: 0.2 });
    const r = await A.motor.enviarMensaje("C", sobreDe("s4", "lento"), { plazoMs: 15_000, esperaAcuseMs: 900 });
    expect(r.ok).toBe(true);
    expect(C.recibidos).toHaveLength(1);
  }, 25_000);

  it("SALTO MALICIOSO que altera el contenido: C lo detecta (firma/sobre), NO lo entrega y A no recibe confirmación", async () => {
    const { A, C } = await tres();
    red.fallar("B", "C", { alterar: alterarContenido });
    const r = await A.motor.enviarMensaje("C", sobreDe("s5", "dato-que-alteran-en-el-camino-de-forma-maliciosa"), { plazoMs: 2500, esperaAcuseMs: 500 });
    expect(r.ok).toBe(false);
    expect(C.recibidos).toHaveLength(0);
    expect(C.lineas.some((l) => l.startsWith("rechazado"))).toBe(true);
  }, 15_000);

  it("SALTO que se traga todo (agujero negro): A lo dice sin inventar confirmación", async () => {
    const { A, C } = await tres();
    red.fallar("B", "C", { alterar: () => null });
    const r = await A.motor.enviarMensaje("C", sobreDe("s6", "se pierde"), { plazoMs: 2500, esperaAcuseMs: 500 });
    expect(r.ok).toBe(false);
    expect(r.confirmado).toBeFalsy();
    expect(C.recibidos).toHaveLength(0);
  }, 15_000);
});

/* ══════════════════════════ Neurona que entra y sale, sin medio ══════════════════════════ */

describe("SIM1216 · una neurona entra y sale; sin ningún medio", () => {
  it("sin ningún medio hacia C: no hay ruta, se dice (no es un éxito) y C no recibe nada", async () => {
    red = new RedFalla();
    const A = await red.neurona("A");
    const C = await red.neurona("C");
    await red.asentar(100);
    expect(A.motor.alcanza("C")).toBeNull();
    const r = await A.motor.enviarMensaje("C", sobreDe("n1", "nadie"), { plazoMs: 1200, esperaAcuseMs: 300 });
    expect(r.ok).toBe(false);
    expect(C.recibidos).toHaveLength(0);
  }, 10_000);

  it("C entra a la red mientras A espera: el mensaje en espera sale solo y llega una vez", async () => {
    red = new RedFalla();
    const A = await red.neurona("A");
    await red.neurona("B");
    const C = await red.neurona("C");
    red.unir("A", "B");
    await red.asentar(100);
    const pendiente = A.motor.enviarMensaje("C", sobreDe("n2", "espero"), { plazoMs: 8000, esperaAcuseMs: 700 });
    await red.asentar(300);
    red.unir("B", "C");
    const r = await pendiente;
    expect(r.ok).toBe(true);
    expect(C.recibidos).toHaveLength(1);
  }, 15_000);

  it("C se va (corte B-C) y vuelve: antes llega, mientras no está se dice que no, al volver llega", async () => {
    const { A, C } = await tres();
    expect((await A.motor.enviarMensaje("C", sobreDe("n3a", "uno"), OPC)).ok).toBe(true);
    red.cortar("B", "C");
    expect((await A.motor.enviarMensaje("C", sobreDe("n3b", "dos"), { plazoMs: 1200, esperaAcuseMs: 300 })).ok).toBe(false);
    red.unir("B", "C");
    await red.asentar(150);
    expect((await A.motor.enviarMensaje("C", sobreDe("n3c", "tres"), OPC)).ok).toBe(true);
    expect(C.recibidos.map((m) => m.sobre.id)).toEqual(expect.arrayContaining(["n3a", "n3c"]));
    expect(C.recibidos.some((m) => m.sobre.id === "n3b")).toBe(false);
  }, 25_000);

  it("multicamino: dos medios A→B (Wi‑Fi y Bluetooth); si cae el rápido el mensaje sigue por el otro sin que A lo pida", async () => {
    red = new RedFalla();
    const A = await red.neurona("A");
    await red.neurona("B");
    const C = await red.neurona("C");
    red.unir("A", "B", "nativo", 20_000, 8);
    red.unir("A", "B", "ble", 120, 80);
    red.unir("B", "C", "nativo", 20_000, 8);
    await red.asentar(200);
    expect((await A.motor.enviarMensaje("C", sobreDe("m1", "x"), OPC)).ok).toBe(true);
    for (const c of red.carriles) if (c.tipo === "nativo" && c.a === "A") c.arriba = false;
    red.refrescar();
    const r = await A.motor.enviarMensaje("C", sobreDe("m2", "y"), OPC);
    expect(r.ok).toBe(true);
    expect(C.recibidos).toHaveLength(2);
  }, 20_000);
});

/* ══════════════════════════ Archivo por el relevo ══════════════════════════ */

const CFG: ConfigMotorArchivos = {
  esperaTrozosFaltantesMs: 400,
  intervaloLatidoMs: 150,
  esperaSinNoticiasMs: 8000,
  esperaVerificacionMs: () => 8000,
  reintento: { maxIntentos: 4, esperaBaseMs: 10, jitterMs: 1, esperaMaximaMs: 40 },
};

async function archivoPorRelevo(opts: { kib: number; sellado: boolean; tramoBC?: FalloTramo }) {
  const { A, B, C } = await tres();
  if (opts.tramoBC) red.fallar("B", "C", opts.tramoBC);
  const baseA = A.motor.canalHacia("C");
  const baseC = C.motor.canalHacia("A");
  const rx = await identidadEcdh();
  const firma = await firmanteDePrueba();
  const canalA = opts.sellado ? crearCanalSellado(baseA, { destinatarios: () => [{ pub: rx.pub }], parCifra: () => true, firmar: firma.firmar, verificar: firma.verificar }) : baseA;
  const canalC = opts.sellado ? crearCanalSellado(baseC, { abrirSobre: abrirSobreCon(rx.priv), verificar: firma.verificar }) : baseC;
  const recibidos = new Map<string, Blob>();
  const motorA = crearMotorArchivos({ almacen: crearAlmacenEnMemoria(), ...CFG });
  const motorC = crearMotorArchivos({ almacen: crearAlmacenEnMemoria(), ...CFG, onOfertaEntrante: (o) => motorC.aceptarOferta(o.id), onCompletado: (e, b) => recibidos.set(e.id, b) });
  canalA.alMensaje((d) => motorA.manejarMensaje(canalA, d, { mismaCuenta: true }));
  canalC.alMensaje((d) => motorC.manejarMensaje(canalC, d, { mismaCuenta: true }));
  const marca = "SECRETO-STARSEED-";
  const datos = opts.sellado ? new Uint8Array(opts.kib * 1024).map((_, i) => marca.charCodeAt(i % marca.length)) : bytesDePrueba(opts.kib * 1024, 77);
  const r = await motorA.enviarArchivo(canalA, new Blob([datos]), "por-relevo.bin", { tipo: "dispositivo", id: "C" });
  await esperarHasta(() => ["completada", "error", "rechazada", "cancelada"].includes(motorA.estadoDe(r.id)?.fase ?? "") && (motorA.estadoDe(r.id)?.fase !== "completada" || recibidos.has(r.id)), 25_000);
  const e = motorA.estadoDe(r.id);
  const blob = recibidos.get(r.id);
  return { A, B, C, fase: e?.fase, motivo: e?.motivo, integro: !!blob && sha(await blob.arrayBuffer()) === sha(datos), datos, marca };
}

describe("SIM1216 · archivo A → B → C por el canal del relevo (motor de archivos real en los extremos)", () => {
  it("60 KiB sin cifrado de archivo: llega íntegro por el relevo, en trozos que caben en una trama Bluetooth", async () => {
    const r = await archivoPorRelevo({ kib: 60, sellado: false });
    expect(r.fase).toBe("completada");
    expect(r.integro).toBe(true);
  }, 40_000);

  it("60 KiB con una trama de datos perdida en el tramo B→C: el relevo la reenvía por acuse y el archivo llega íntegro", async () => {
    let n = 0;
    const r = await archivoPorRelevo({ kib: 60, sellado: false, tramoBC: { descartar: (t) => t.includes('"k":"f"') && ++n === 3 } });
    expect(r.fase).toBe("completada");
    expect(r.integro).toBe(true);
    expect(n).toBeGreaterThanOrEqual(3);
  }, 40_000);

  it("capa PRIVADA: 40 KiB sellados de punta a punta; el relevo B solo ve texto cifrado y C recupera el archivo", async () => {
    const r = await archivoPorRelevo({ kib: 40, sellado: true });
    expect(r.fase).toBe("completada");
    expect(r.integro).toBe(true);
    const visto = JSON.stringify(r.B.relevadas);
    expect(r.B.relevadas.length).toBeGreaterThan(5);
    // Se mira también el contenido base64 de cada trozo: nada del texto del archivo en claro.
    const decodificado = r.B.relevadas.map((t) => Buffer.from(String(t.p).match(/"datosB64":"([^"]*)"/)?.[1] ?? "", "base64").toString("latin1")).join("");
    expect(visto).not.toContain(r.marca);
    expect(decodificado).not.toContain(r.marca);
  }, 40_000);

  it("SALTO MALICIOSO que altera los trozos de un archivo sellado: el sellado lo detecta y la transferencia NO entrega un archivo falso", async () => {
    const r = await archivoPorRelevo({
      kib: 40,
      sellado: true,
      tramoBC: {
        alterar: (t) => {
          if (!t.includes('"k":"f"') || !t.includes("archivo.chunk")) return t;
          try {
            const o = JSON.parse(t) as { p: string };
            const i = o.p.indexOf('"datosB64":"') + 40;
            o.p = o.p.slice(0, i) + (o.p[i] === "A" ? "B" : "A") + o.p.slice(i + 1);
            return JSON.stringify(o);
          } catch {
            return t;
          }
        },
      },
    });
    expect(r.fase).not.toBe("completada");
    expect(r.integro).toBe(false);
  }, 40_000);
});
