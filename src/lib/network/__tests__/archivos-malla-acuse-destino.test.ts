/**
 * LAB1220B · Acuse con métricas desde el destino.
 * ═══════════════════════════════════════════════════════════════════════════════
 * El aparato que RECIBE calcula el SHA-256 del archivo recompuesto y lo devuelve en `archivo.ok`, con la vía por la
 * que llegaron los trozos, los milisegundos del primer trozo al último y los bytes. El remitente lo guarda
 * (`acuseDestinoDe`). Un receptor viejo (ok sin esos campos) deja la huella «sin medir»: nunca se copia la de origen.
 */
import { describe, expect, it } from "vitest";
import {
  crearAlmacenEnMemoria,
  crearMotorArchivos,
  esperarAcuseArchivo,
  type CanalArchivos,
  type MotorArchivos,
} from "@/lib/network/archivos-malla";
import { calcularSha256, leerAcuseDestino } from "@/lib/malla/huella-archivo";

function contenidoNoTrivial(tamano: number): Uint8Array<ArrayBuffer> {
  const d = new Uint8Array(tamano);
  let x = 0x9e3779b9;
  for (let i = 0; i < tamano; i++) {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    d[i] = x & 0xff;
  }
  return d;
}

async function shaReal(d: Uint8Array<ArrayBuffer>): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", d);
  return Array.from(new Uint8Array(h), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Dos motores unidos por un enlace en memoria. `tocarOk` permite reescribir el `archivo.ok` (receptor viejo). */
function lados(o: { tocarOk?: (t: string) => string; viaReceptor?: string } = {}): { a: MotorArchivos; b: MotorArchivos; canalA: CanalArchivos } {
  const oyentes = { a: new Set<(d: string | ArrayBuffer) => void>(), b: new Set<(d: string | ArrayBuffer) => void>() };
  const extremo = (yo: "a" | "b"): CanalArchivos => {
    const otro = yo === "a" ? "b" : "a";
    return {
      enviar: (t) => {
        setTimeout(() => {
          for (const l of Array.from(oyentes[otro])) l(t);
        }, 0);
        return true;
      },
      bufferedAmount: () => 0,
      tamanoTrozo: () => 4096,
      alMensaje: (cb) => {
        oyentes[yo].add(cb);
        return () => oyentes[yo].delete(cb);
      },
    };
  };
  const canalA = extremo("a");
  const canalB = extremo("b");
  const a = crearMotorArchivos({ almacen: crearAlmacenEnMemoria(), esperaVerificacionMs: () => 2_000 });
  const b: MotorArchivos = crearMotorArchivos({ almacen: crearAlmacenEnMemoria(), onOfertaEntrante: (x) => b.aceptarOferta(x.id) });
  canalA.alMensaje((d) => {
    if (typeof d !== "string") return;
    a.manejarMensaje(canalA, d.startsWith('{"t":"archivo.ok"') && o.tocarOk ? o.tocarOk(d) : d);
  });
  canalB.alMensaje((d) => b.manejarMensaje(canalB, d, { mismaCuenta: true, via: o.viaReceptor ?? "Malla de tu cuenta (WebRTC)" }));
  return { a, b, canalA };
}

describe("LAB1220B · el receptor devuelve la huella del archivo recompuesto", () => {
  it("huella = SHA-256 real de los bytes recompuestos, con bytes, ms del primer al último trozo y vía", async () => {
    const datos = contenidoNoTrivial(50_000); // 13 trozos de 4 KiB, nada de ceros
    const { a, canalA } = lados();
    const r = await a.enviarArchivo(canalA, new Blob([datos]), "prueba.bin", { tipo: "dispositivo" }, { idTransferencia: "arch_lab_1" });
    expect(r.ok).toBe(true);
    const fin = await esperarAcuseArchivo(a, "arch_lab_1", 10_000);
    expect(fin.fase).toBe("completada");
    expect(fin.acuse.huella).toBe(await shaReal(datos));
    expect(fin.acuse.bytes).toBe(50_000);
    expect(typeof fin.acuse.msTrozos).toBe("number");
    expect(fin.acuse.msTrozos!).toBeGreaterThanOrEqual(0);
    expect(fin.acuse.via).toBe("malla-de-tu-cuenta-webrtc");
    expect(fin.acuse.relevo).toBe(false);
    expect(a.acuseDestinoDe?.("arch_lab_1")?.huella).toBe(fin.acuse.huella);
  });

  it("trozos llegados por el relevo de otra neurona → relevo=true", async () => {
    const datos = contenidoNoTrivial(9_000);
    const { a, canalA } = lados({ viaReceptor: "Relé por otra neurona de tu cuenta" });
    await a.enviarArchivo(canalA, new Blob([datos]), "p.bin", { tipo: "dispositivo" }, { idTransferencia: "arch_lab_rel" });
    const fin = await esperarAcuseArchivo(a, "arch_lab_rel", 10_000);
    expect(fin.fase).toBe("completada");
    expect(fin.acuse.relevo).toBe(true);
    expect(fin.acuse.via).toBe("rele-por-otra-neurona-de-tu-cuenta");
  });

  it("receptor viejo (ok sin campos) → el archivo llega pero la huella de destino queda sin medir (no la de origen)", async () => {
    const datos = contenidoNoTrivial(10_000);
    const { a, canalA } = lados({ tocarOk: (t) => JSON.stringify({ t: "archivo.ok", id: (JSON.parse(t) as { id: string }).id }) });
    await a.enviarArchivo(canalA, new Blob([datos]), "v.bin", { tipo: "dispositivo" }, { idTransferencia: "arch_lab_viejo" });
    const fin = await esperarAcuseArchivo(a, "arch_lab_viejo", 10_000);
    expect(fin.fase).toBe("completada");
    expect(fin.acuse.huella).toBeNull();
    expect(fin.acuse.bytes).toBeNull();
    expect(fin.acuse.msTrozos).toBeNull();
  });

  it("sin acuse dentro del tope → tiempo-agotado y nada medido", async () => {
    const a = crearMotorArchivos({ almacen: crearAlmacenEnMemoria() });
    const fin = await esperarAcuseArchivo(a, "arch_que_no_existe", 50);
    expect(fin.fase).toBe("tiempo-agotado");
    expect(fin.acuse.huella).toBeNull();
  });
});

describe("LAB1220B · huella sobre los bytes recompuestos y lectura defensiva del acuse", () => {
  it("un trozo corrompido al recomponer cambia la huella", async () => {
    const datos = contenidoNoTrivial(3 * 4096);
    const trozos = [datos.slice(0, 4096), datos.slice(4096, 8192), datos.slice(8192)];
    const buena = await calcularSha256(new Blob(trozos));
    expect(buena).toBe(await shaReal(datos));
    const roto = trozos[1].slice();
    roto[100] ^= 0x01;
    const mala = await calcularSha256(new Blob([trozos[0], roto, trozos[2]]));
    expect(mala).toMatch(/^[0-9a-f]{64}$/);
    expect(mala).not.toBe(buena);
  });

  it("calcularSha256 acepta ArrayBuffer, vistas y Blob y da lo mismo", async () => {
    const d = contenidoNoTrivial(777);
    const h = await shaReal(d);
    expect(await calcularSha256(d)).toBe(h);
    expect(await calcularSha256(d.buffer)).toBe(h);
    expect(await calcularSha256(new Blob([d]))).toBe(h);
  });

  it("leerAcuseDestino: campos ausentes o con mala forma quedan sin medir (null)", () => {
    expect(leerAcuseDestino({ t: "archivo.ok", id: "x" })).toEqual({ huella: null, bytes: null, msTrozos: null, via: null, relevo: null });
    expect(leerAcuseDestino({ t: "archivo.ok", id: "x", huella: "zz", bytes: -1, msTrozos: "5", via: "Con Espacios", relevo: "si" })).toEqual({
      huella: null,
      bytes: null,
      msTrozos: null,
      via: null,
      relevo: null,
    });
    const h = "a".repeat(64);
    expect(leerAcuseDestino({ huella: h.toUpperCase(), bytes: 10, msTrozos: 3, via: "misma-red-local", relevo: false })).toEqual({
      huella: h,
      bytes: 10,
      msTrozos: 3,
      via: "misma-red-local",
      relevo: false,
    });
  });
});
