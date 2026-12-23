import { describe, expect, it } from "vitest";
import { crearEnlace, ordenesEnlace } from "../../../../../deploy/internet-gratuito/enlace.mjs";
import { DE_NADIE, leerPregunta, respuestaPropia } from "../../../../../deploy/internet-gratuito/nombres.mjs";

describe("INT1222-U · el enlace por Bluetooth no se llena", () => {
  it("frena cuando las respuestas tardan, y no por una suelta", () => {
    const e = crearEnlace();
    const inicio = e.tope();
    e.anotar(70, 20, 0);
    e.anotar(1400, 250, 100);
    expect(e.tope()).toBe(inicio);
    e.anotar(1400, 250, 100);
    expect(e.tope()).toBeLessThan(inicio);
  });
  it("sube solo si hace falta, y nunca se queda sin nada", () => {
    const e = crearEnlace();
    const inicio = e.tope();
    for (let i = 0; i < 20; i++) e.anotar(70, 10, 0);
    expect(e.tope()).toBe(inicio);
    for (let i = 0; i < 40; i++) e.anotar(70, e.tope(), e.tope());
    expect(e.tope()).toBe(2000);
    for (let i = 0; i < 40; i++) e.anotar(null, 0, 0);
    const suelo = e.tope();
    expect(suelo).toBeGreaterThan(50);
    for (let i = 0; i < 40; i++) e.anotar(70, 0, 0);
    expect(e.tope()).toBeGreaterThanOrEqual(inicio);
  });
  it("a los invitados, lo que el nodo no usa y nunca menos de la mitad", () => {
    const e = crearEnlace();
    e.anotar(70, 100, 100);
    expect(e.ofrece(6000)).toBe(e.tope());
    e.anotar(70, 1000, 0);
    expect(e.ofrece(6000)).toBe(Math.round(e.tope() / 2));
    expect(e.ofrece(50)).toBe(50);
  });
  it("las partes suman el total y los dos sentidos hacen la misma fila", () => {
    const o = ordenesEnlace.poner("bnep0", 200, "pfifo limit 20");
    const partes = o.filter((x) => /classid 1:[123]0 /.test(x)).map((x) => Number(/rate (\d+)kbit/.exec(x)?.[1]));
    expect(partes.reduce((a, b) => a + b)).toBe(200);
    expect(o.filter((x) => x.includes("redirect dev ssg-tel"))).toHaveLength(2);
  });
});

describe("INT1222-U · nombres para quien aún no ha aceptado", () => {
  const pregunta = (nombre: string, tipo: number) =>
    Buffer.concat([Buffer.from([0xab, 0xcd, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0]), ...nombre.split(".").map((x) => Buffer.concat([Buffer.from([x.length]), Buffer.from(x)])), Buffer.from([0, 0, tipo, 0, 1])]);
  it("sin internet da una dirección que no es de nadie, y sin que se recuerde", () => {
    const m = pregunta("connectivitycheck.gstatic.com", 1);
    const r = respuestaPropia(m)!;
    expect([...r.subarray(0, 2)]).toEqual([0xab, 0xcd]);
    expect(r[2] & 0x80).toBe(0x80);
    expect(r[3] & 15).toBe(0);
    expect(r.readUInt16BE(6)).toBe(1);
    expect(r.readUInt32BE(r.length - 10)).toBe(0); // cuánto se recuerda
    expect([...r.subarray(-4)].join(".")).toBe(DE_NADIE);
  });
  it("a lo que no sea IPv4 dice que no hay, no que falla", () => {
    const r = respuestaPropia(pregunta("starseed-os.vercel.app", 28))!;
    expect([r[3] & 15, r.readUInt16BE(6)]).toEqual([0, 0]);
  });
  it("no contesta a lo que no es una pregunta", () => {
    expect(leerPregunta(Buffer.alloc(5))).toBeNull();
    expect(leerPregunta(Buffer.concat([Buffer.from([0, 1, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0]), Buffer.from([0xc0, 12, 0, 1, 0, 1])]))).toBeNull();
    const respuesta = pregunta("a.b", 1);
    respuesta[2] |= 0x80;
    expect(leerPregunta(respuesta)).toBeNull();
  });
});
