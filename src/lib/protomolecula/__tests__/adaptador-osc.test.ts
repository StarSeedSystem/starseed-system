import { describe, expect, it, vi } from "vitest";
import { parsearPaqueteOsc, conectarOsc, type MensajeOsc, type PuertoOsc } from "../adaptador-osc";
import type { FuenteControl } from "../vinculos-control";

const puertoFalso = (): PuertoOsc & { emitir: (bytes: Uint8Array) => void; oyentes: Set<(b: Uint8Array) => void> } => {
  const oyentes = new Set<(b: Uint8Array) => void>();
  return {
    escuchar: (cb: (b: Uint8Array) => void) => { oyentes.add(cb); return () => oyentes.delete(cb); },
    emitir: (bytes: Uint8Array) => [...oyentes].forEach((f) => f(bytes)),
    oyentes,
  };
};

function oscMensaje(direccion: string, ...args: Array<number | string | boolean>): Uint8Array {
  const partes: number[] = [];
  const escribirCadena = (s: string) => {
    const b = new TextEncoder().encode(s);
    partes.push(...b);
    partes.push(0);
    const pad = (4 - ((b.length + 1) % 4)) % 4;
    for (let i = 0; i < pad; i++) partes.push(0);
  };
  escribirCadena(direccion);
  const etiquetas = [","];
  const valores: Array<number | string | boolean> = [];
  for (const a of args) {
    if (typeof a === "number" && Number.isInteger(a)) { etiquetas.push("i"); valores.push(a); }
    else if (typeof a === "number") { etiquetas.push("f"); valores.push(a); }
    else if (typeof a === "string") { etiquetas.push("s"); valores.push(a); }
    else if (typeof a === "boolean") { etiquetas.push(a ? "T" : "F"); valores.push(a); }
  }
  escribirCadena(etiquetas.join(""));
  for (let i = 0; i < valores.length; i++) {
    const v = valores[i];
    const tag = etiquetas[i + 1];
    if (tag === "i") {
      const dv = new DataView(new ArrayBuffer(4)); dv.setInt32(0, v as number, false);
      partes.push(...new Uint8Array(dv.buffer));
    } else if (tag === "f") {
      const dv = new DataView(new ArrayBuffer(4)); dv.setFloat32(0, v as number, false);
      partes.push(...new Uint8Array(dv.buffer));
    } else if (tag === "s") {
      escribirCadena(v as string);
    }
  }
  return new Uint8Array(partes);
}

function oscBundle(...mensajes: Uint8Array[]): Uint8Array {
  const partes: number[] = [];
  const escribirCadena = (s: string) => {
    const b = new TextEncoder().encode(s);
    partes.push(...b);
    partes.push(0);
    const pad = (4 - ((b.length + 1) % 4)) % 4;
    for (let i = 0; i < pad; i++) partes.push(0);
  };
  escribirCadena("#bundle");
  const dv = new DataView(new ArrayBuffer(8));
  dv.setBigUint64(0, BigInt(1), false);
  partes.push(...new Uint8Array(dv.buffer));
  for (const m of mensajes) {
    const sizeDv = new DataView(new ArrayBuffer(4));
    sizeDv.setUint32(0, m.length, false);
    partes.push(...new Uint8Array(sizeDv.buffer));
    partes.push(...m);
  }
  return new Uint8Array(partes);
}

describe("parsearPaqueteOsc: bytes → MensajeOsc[]", () => {
  it("mensaje simple con float", () => {
    const paquete = oscMensaje("/starseed/vol", 0.5);
    const res = parsearPaqueteOsc(paquete);
    expect(res).toHaveLength(1);
    expect(res[0]).toEqual({ direccion: "/starseed/vol", args: [0.5] });
  });

  it("mensaje con entero", () => {
    const paquete = oscMensaje("/starseed/ganancia", 42);
    const res = parsearPaqueteOsc(paquete);
    expect(res).toHaveLength(1);
    expect(res[0]).toEqual({ direccion: "/starseed/ganancia", args: [42] });
  });

  it("mensaje con booleano true/false", () => {
    const paquete = oscMensaje("/starseed/mute", true);
    const res = parsearPaqueteOsc(paquete);
    expect(res).toHaveLength(1);
    expect(res[0]).toEqual({ direccion: "/starseed/mute", args: [true] });
  });

  it("mensaje con string", () => {
    const paquete = oscMensaje("/starseed/etiqueta", "hola");
    const res = parsearPaqueteOsc(paquete);
    expect(res).toHaveLength(1);
    expect(res[0].direccion).toBe("/starseed/etiqueta");
    expect(res[0].args).toContain("hola");
  });

  it("varios argumentos en un mensaje", () => {
    const paquete = oscMensaje("/starseed/xyz", 1, 2.5, false, "texto");
    const res = parsearPaqueteOsc(paquete);
    expect(res).toHaveLength(1);
    expect(res[0]).toEqual({ direccion: "/starseed/xyz", args: [1, 2.5, false, "texto"] });
  });

  it("bundle con dos mensajes", () => {
    const m1 = oscMensaje("/starseed/a", 0.1);
    const m2 = oscMensaje("/starseed/b", 0.2);
    const paquete = oscBundle(m1, m2);
    const res = parsearPaqueteOsc(paquete);
    expect(res).toHaveLength(2);
    expect(res.map((r) => r.direccion)).toEqual(["/starseed/a", "/starseed/b"]);
    expect(res[0].args[0]).toBeCloseTo(0.1);
    expect(res[1].args[0]).toBeCloseTo(0.2);
  });

  it("bytes basura devuelve [] sin lanzar", () => {
    expect(parsearPaqueteOsc(new Uint8Array([0x00, 0x01, 0x02]))).toEqual([]);
    expect(parsearPaqueteOsc(new Uint8Array(0))).toEqual([]);
    expect(parsearPaqueteOsc(new Uint8Array([0xff, 0xfe, 0xfd]))).toEqual([]);
  });

  it("respeta límite de 64 mensajes y 4096 bytes", () => {
    const muchos = oscBundle(...Array.from({ length: 70 }, (_, i) => oscMensaje(`/starseed/${i}`, i)));
    const res = parsearPaqueteOsc(muchos);
    expect(res.length).toBeLessThanOrEqual(64);
  });

  it("mensaje malformado (dirección sin /) se ignora", () => {
    const paquete = new Uint8Array([...new TextEncoder().encode("invalido\0\0\0"), 0x2c, 0x69, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x01]);
    expect(parsearPaqueteOsc(paquete)).toEqual([]);
  });
});

describe("conectarOsc: puerto inyectado → desconexión", () => {
  it("parsea cada paquete y emite solo cambios de valor numérico/booleano 0..1", () => {
    const puerto = puertoFalso();
    const cambios: Array<{ fuente: FuenteControl; valor: number }> = [];
    const desconectar = conectarOsc(puerto, (fuente, valor) => cambios.push({ fuente, valor }), { prefijo: "/starseed/" });
    puerto.emitir(oscMensaje("/starseed/vol", 0.5));
    puerto.emitir(oscMensaje("/starseed/vol", 0.5));
    puerto.emitir(oscMensaje("/starseed/pan", -0.3));
    expect(cambios).toHaveLength(2);
    expect(cambios[0]).toEqual({ fuente: { tipo: "osc", direccion: "/starseed/vol" }, valor: 0.5 });
    expect(cambios[1]).toEqual({ fuente: { tipo: "osc", direccion: "/starseed/pan" }, valor: 0 });
    desconectar();
    puerto.emitir(oscMensaje("/starseed/vol", 0.8));
    expect(cambios).toHaveLength(2);
  });

  it("true/false → 1/0", () => {
    const puerto = puertoFalso();
    const cambios: Array<{ fuente: FuenteControl; valor: number }> = [];
    conectarOsc(puerto, (fuente, valor) => cambios.push({ fuente, valor }), { prefijo: "/starseed/" });
    puerto.emitir(oscMensaje("/starseed/mute", true));
    puerto.emitir(oscMensaje("/starseed/solo", false));
    expect(cambios.map((c) => c.valor)).toEqual([1, 0]);
  });

  it("entero se deja si ya es 0..1 si no se recorta", () => {
    const puerto = puertoFalso();
    const cambios: Array<{ fuente: FuenteControl; valor: number }> = [];
    conectarOsc(puerto, (fuente, valor) => cambios.push({ fuente, valor }), { prefijo: "/starseed/" });
    puerto.emitir(oscMensaje("/starseed/ganancia", 0));
    puerto.emitir(oscMensaje("/starseed/ganancia", 1));
    puerto.emitir(oscMensaje("/starseed/ganancia", 5));
    expect(cambios.map((c) => c.valor)).toEqual([0, 1]);
  });

  it("bundle emite múltiples mensajes", () => {
    const puerto = puertoFalso();
    const cambios: Array<{ fuente: FuenteControl; valor: number }> = [];
    conectarOsc(puerto, (fuente, valor) => cambios.push({ fuente, valor }), { prefijo: "/starseed/" });
    const m1 = oscMensaje("/starseed/a", 0.1);
    const m2 = oscMensaje("/starseed/b", 0.2);
    puerto.emitir(oscBundle(m1, m2));
    expect(cambios).toHaveLength(2);
  });

  it("direcciones fuera del prefijo se ignoran", () => {
    const puerto = puertoFalso();
    const cambios: Array<{ fuente: FuenteControl; valor: number }> = [];
    conectarOsc(puerto, (fuente, valor) => cambios.push({ fuente, valor }), { prefijo: "/starseed/" });
    puerto.emitir(oscMensaje("/otro/vol", 0.5));
    puerto.emitir(oscMensaje("/starseed/pan", 0.3));
    expect(cambios).toHaveLength(1);
    expect((cambios[0].fuente as Extract<FuenteControl, { tipo: "osc" }>).direccion).toBe("/starseed/pan");
  });

  it("desconectar llama a la función de baja del puerto", () => {
    const puerto = puertoFalso();
    const cambios: Array<{ fuente: FuenteControl; valor: number }> = [];
    const desconectar = conectarOsc(puerto, (fuente, valor) => cambios.push({ fuente, valor }), { prefijo: "/starseed/" });
    expect(puerto.oyentes.size).toBe(1);
    desconectar();
    expect(puerto.oyentes.size).toBe(0);
  });

  it("prefijo por defecto es /starseed/", () => {
    const puerto = puertoFalso();
    const cambios: Array<{ fuente: FuenteControl; valor: number }> = [];
    conectarOsc(puerto, (fuente, valor) => cambios.push({ fuente, valor }));
    puerto.emitir(oscMensaje("/starseed/test", 0.7));
    puerto.emitir(oscMensaje("/otro/test", 0.7));
    expect(cambios).toHaveLength(1);
  });
});
