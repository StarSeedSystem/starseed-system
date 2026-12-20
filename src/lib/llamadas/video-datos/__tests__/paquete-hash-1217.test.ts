/** SIM1217D · cada fragmento de vídeo lleva su hash: lo alterado se descarta y lo antiguo sigue valiendo. */
import { describe, expect, it } from "vitest";
import { aBase64 } from "@/lib/llamadas/voz-datos/paquete";
import { armarFragmento, hashFragmento, leerFragmento, type FragmentoVideo } from "../paquete";

const frag = (datos: Uint8Array): FragmentoVideo => ({
  s: "ll-1",
  q: 3,
  clave: true,
  i: 0,
  n: 1,
  c: "h264" as FragmentoVideo["c"],
  w: 320,
  h: 240,
  ts: 10,
  datos,
});
const bytes = Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8]);
const objeto = (): Record<string, unknown> => JSON.parse(armarFragmento(frag(bytes))) as Record<string, unknown>;

describe("hash por fragmento de vídeo", () => {
  it("ida y vuelta: el fragmento íntegro se lee", () => {
    const t = armarFragmento(frag(bytes));
    expect(objeto().x).toBe(hashFragmento(bytes));
    expect(Array.from(leerFragmento(t)?.datos ?? [])).toEqual(Array.from(bytes));
  });

  it("un byte alterado dentro del fragmento se descarta", () => {
    const o = objeto();
    const mal = Uint8Array.from(bytes);
    mal[3] ^= 0x40;
    o.d = aBase64(mal);
    expect(leerFragmento(JSON.stringify(o))).toBeNull();
  });

  it("un hash manipulado también se descarta", () => {
    const o = objeto();
    o.x = "00000000";
    expect(leerFragmento(JSON.stringify(o))).toBeNull();
  });

  it("compatibilidad: un fragmento de una versión vieja (sin hash) se acepta", () => {
    const o = objeto();
    delete o.x;
    expect(leerFragmento(JSON.stringify(o))?.datos.length).toBe(8);
  });

  it("compatibilidad: el campo nuevo se añade sin quitar ninguno de los antiguos", () => {
    expect(Object.keys(objeto()).sort()).toEqual(["c", "d", "h", "i", "k", "n", "q", "s", "t", "ts", "w", "x"]);
  });
});
