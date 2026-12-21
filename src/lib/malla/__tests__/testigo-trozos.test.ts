/** LAB1220E · el módulo testigo: se enciende para una orden, caduca, memoria acotada, nunca guarda contenido. */
import { describe, expect, it } from "vitest";
import {
  GRACIA_INFORME_MS,
  VIDA_MAX_TESTIGO_MS,
  comprobarTestigos,
  crearLectorTls,
  crearTestigo,
  esSobreSellado,
  esTramaSesionCifrada,
  lineaTestigo,
  type InformeTestigo,
} from "@/lib/malla/testigo-trozos";

const reloj = () => {
  let t = 1_000_000;
  return { ahora: () => t, avanzar: (ms: number) => (t += ms) };
};
const SECRETO = "contenido-en-claro-que-no-debe-guardarse";

describe("LAB1220E · testigo-trozos", () => {
  it("solo se enciende con una orden válida y sin caducar; la vida se recorta", async () => {
    const r = reloj();
    const t = crearTestigo({ ahora: r.ahora });
    expect(t.armar({ orden: "", hastaMs: r.ahora() + 1000, privada: true })).toBe(false);
    expect(t.armar({ orden: "LAB-1", hastaMs: r.ahora() - 1, privada: true })).toBe(false);
    expect(t.orden()).toBeNull();
    expect(t.armar({ orden: "LAB-1", hastaMs: r.ahora() + 10 * VIDA_MAX_TESTIGO_MS, privada: true })).toBe(true);
    expect(t.orden()).toBe("LAB-1");
    r.avanzar(VIDA_MAX_TESTIGO_MS + 1);
    expect(t.orden()).toBeNull(); // caducó (recortado a la vida máxima)
  });

  it("anota tamaño y huella SHA-256 del texto sellado, nunca el texto; otra orden no ve el informe", async () => {
    const t = crearTestigo();
    t.armar({ orden: "LAB-2", hastaMs: Date.now() + 60_000, privada: true });
    t.anotar({ tramo: "B", tipo: "relevo", clase: "trozo", transferencia: "x", indice: 0, datos: SECRETO, sellado: null });
    const i = await t.informe("LAB-2");
    expect(i?.trozos[0]).toMatchObject({ bytes: SECRETO.length, indice: 0 });
    expect(i?.trozos[0].huella).toMatch(/^[0-9a-f]{64}$/);
    expect(t.volcado()).not.toContain(SECRETO);
    expect(t.volcado()).not.toContain(Buffer.from(SECRETO).toString("base64").slice(0, 20));
    expect(await t.informe("LAB-otra")).toBeNull();
  });

  it("caduca: después de `hasta` no anota; pasada la gracia se borra todo solo", async () => {
    const r = reloj();
    const t = crearTestigo({ ahora: r.ahora });
    t.armar({ orden: "LAB-3", hastaMs: r.ahora() + 1000, privada: true });
    t.anotar({ tramo: "B", tipo: "relevo", clase: "trozo", transferencia: "x", indice: 0, datos: "a", sellado: true });
    r.avanzar(1001);
    t.anotar({ tramo: "B", tipo: "relevo", clase: "trozo", transferencia: "x", indice: 1, datos: "b", sellado: true });
    expect((await t.informe("LAB-3"))?.trozos.length).toBe(1);
    r.avanzar(GRACIA_INFORME_MS);
    expect(await t.informe("LAB-3")).toBeNull();
    expect(t.volcado()).toBe("null");
  });

  it("memoria acotada: lo que pasa del tope se cuenta como desbordado y la comprobación queda «sin medir»", async () => {
    const t = crearTestigo({ maxTrozos: 3 });
    const d = crearTestigo();
    for (const x of [t, d]) x.armar({ orden: "LAB-4", hastaMs: Date.now() + 60_000, privada: true });
    for (let i = 0; i < 5; i++) {
      t.anotar({ tramo: "B", tipo: "relevo", clase: "trozo", transferencia: "x", indice: i, datos: `t${i}`, sellado: true });
      d.anotar({ tramo: "C", tipo: "destino", clase: "trozo", transferencia: "x", indice: i, datos: `t${i}`, sellado: true });
    }
    const i = await t.informe("LAB-4");
    expect(i).toMatchObject({ completo: false, desbordados: 2 });
    expect(i?.trozos.length).toBe(3);
    expect(comprobarTestigos({ privada: true, testigos: [i], destino: await d.informe("LAB-4") })).toMatchObject({ estado: "sin-medir", motivo: "testigo-desbordado" });
  });

  it("apagar borra todo al momento", async () => {
    const t = crearTestigo();
    t.armar({ orden: "LAB-5", hastaMs: Date.now() + 60_000, privada: true });
    t.anotar({ tramo: "B", tipo: "relevo", clase: "trozo", transferencia: "x", indice: 0, datos: "a", sellado: true });
    t.apagar();
    expect(t.orden()).toBeNull();
    expect(await t.informe("LAB-5")).toBeNull();
  });

  it("forma sellada: sobre v3, trama nl.cif y registros TLS; lo demás no", () => {
    expect(esSobreSellado({ v: 3, iv: "AAAA", ct: "A".repeat(40), epk: { kty: "EC" } })).toBe(true);
    expect(esSobreSellado({ v: 1, m: { texto: "hola" } })).toBe(false);
    expect(esTramaSesionCifrada(`{"t":"nl.cif","s":"x","n":1,"c":"${"Q".repeat(32)}"}`)).toBe(true);
    expect(esTramaSesionCifrada(`{"t":"tu.msg","b":"hola"}`)).toBe(false);
    const l = crearLectorTls();
    expect(l.comer(new Uint8Array([22, 3, 1, 0, 2, 9]))).toBe(true); // cabecera + 1 de 2 bytes
    expect(l.comer(new Uint8Array([9, 23, 3]))).toBe(true); // fin del registro y media cabecera
    expect(l.comer(new Uint8Array([3, 0, 1, 7]))).toBe(true);
    const m = crearLectorTls();
    expect(m.comer(new TextEncoder().encode("GET / HTTP/1.1"))).toBe(false);
    expect(m.valido()).toBe(false);
  });

  it("sin datos de testigo → «sin medir» y la línea lo dice", () => {
    const b = comprobarTestigos({ privada: true, testigos: [null], destino: null });
    expect(b).toMatchObject({ estado: "sin-medir", relevoSinClave: "sin medir" });
    expect(lineaTestigo(b)).toBe("testigo=sin-medir trozos=0 dup=0 perdidos=0 claro=0 relevo-sin-clave=sin-medir testigo-motivo=sin-testigo");
  });

  it("un trozo que llega al destino con otra huella que la vista en medio → fallo «trozo-alterado»", () => {
    const inf = (tipo: "relevo" | "destino", huella: string): InformeTestigo => ({
      orden: "o",
      privada: true,
      completo: true,
      desbordados: 0,
      aperturas: tipo === "relevo" ? [{ tramo: "B", transferencia: "x", abrio: false }] : [],
      trozos: [{ tramo: tipo === "relevo" ? "B" : "C", tipo, clase: "trozo", transferencia: "x", indice: 0, bytes: 10, huella, sellado: true }],
    });
    const b = comprobarTestigos({ privada: true, testigos: [inf("relevo", "a".repeat(64))], destino: inf("destino", "b".repeat(64)) });
    expect(b).toMatchObject({ estado: "fallo", motivo: "trozo-alterado" });
  });
});
