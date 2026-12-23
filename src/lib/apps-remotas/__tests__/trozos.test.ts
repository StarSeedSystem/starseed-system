import { describe, expect, it } from "vitest";
import { crearRearmador, esTrozo, partirMensaje, TROZO_MAX, TROZOS_MAX, type TrozoVentana } from "../trozos";

const leer = (s: string) => JSON.parse(s) as TrozoVentana;

describe("trozos de un mensaje grande", () => {
  it("lo que cabe va entero", () => {
    expect(partirMensaje("{}", "s", 1)).toEqual(["{}"]);
  });

  it("ida y vuelta: se rearma igual y ningún trozo pasa de 64 KB", () => {
    const json = JSON.stringify({ d: "abc\"ñ".repeat(30_000) });
    const partes = partirMensaje(json, "s", 1);
    expect(partes.length).toBeGreaterThan(1);
    const rearmar = crearRearmador();
    const salidas = partes.map((p) => { expect(esTrozo(leer(p))).toBe(true); return rearmar(leer(p)); });
    expect(salidas.slice(0, -1).every((x) => x === null)).toBe(true);
    expect(salidas.at(-1)).toBe(json);
    const imagen = partirMensaje("A".repeat(TROZO_MAX * 2), "s", 2);
    expect(Math.max(...imagen.map((p) => new TextEncoder().encode(p).length))).toBeLessThan(65_536);
  });

  it("si falta un trozo se descarta ese mensaje y el siguiente llega bien", () => {
    const a = partirMensaje("a".repeat(TROZO_MAX * 3), "s", 1).map(leer);
    const b = partirMensaje("b".repeat(TROZO_MAX * 2), "s", 2).map(leer);
    const rearmar = crearRearmador();
    expect([a[0], a[2], b[0]].map(rearmar)).toEqual([null, null, null]);
    expect(rearmar(b[1])).toBe("b".repeat(TROZO_MAX * 2));
  });

  it("no se aceptan mensajes desmedidos ni trozos mal hechos", () => {
    expect(partirMensaje("a".repeat(TROZO_MAX * TROZOS_MAX + 1), "s", 1)).toEqual([]);
    expect(esTrozo({ t: "ventana.trozo", sesion: "s", id: 1, i: 0, n: 1e9, d: "" })).toBe(false);
    expect(esTrozo({ t: "ventana.trozo", sesion: "s", id: 1, i: 2, n: 2, d: "" })).toBe(false);
  });
});
