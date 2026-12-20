import { describe, expect, it } from "vitest";
import { fragmentar, leerFragmento, armarFragmento, FragmentoVideo } from "../paquete";
import { hashCrc32, validarHashFragmento, HASH_LENGTH } from "../hash-fragmento";

function bytes(n: number, relleno = 7): Uint8Array {
  const b = new Uint8Array(n);
  for (let i = 0; i < n; i++) b[i] = (i * 31 + relleno) & 255;
  return b;
}

function frame(n: number, clave: boolean): { clave: boolean; bytes: Uint8Array; ts: number; w: number; h: number } {
  return { clave, bytes: bytes(n, clave ? 1 : 2), ts: 100, w: 160, h: 120 };
}

describe("hash de fragmento 1217", () => {
  describe("hashCrc32", () => {
    it("devuelve un hash de 4 bytes para datos", () => {
      const datos = bytes(100, 5);
      const hash = hashCrc32(datos);
      expect(hash.length).toBe(4);
    });

    it("genera hash diferente para datos diferentes", () => {
      const datos1 = bytes(100, 5);
      const datos2 = bytes(100, 6);
      const h1 = hashCrc32(datos1);
      const h2 = hashCrc32(datos2);
      expect(h1).not.toEqual(h2);
    });

    it("genera el mismo hash para datos idénticos", () => {
      const datos = bytes(100, 5);
      const h1 = hashCrc32(datos);
      const h2 = hashCrc32(datos);
      expect(h1).toEqual(h2);
    });
  });

  describe("validarHashFragmento", () => {
    it("devuelve false para datos demasiado cortos", () => {
      const corto = bytes(HASH_LENGTH - 1);
      expect(validarHashFragmento(corto)).toBe(false);
    });

    it("detecta alteración en datos", () => {
      const datos = bytes(200, 7);
      const hash = hashCrc32(datos);
      const conHash = new Uint8Array(datos.length + HASH_LENGTH);
      conHash.set(datos, 0);
      conHash.set(hash, datos.length);
      expect(validarHashFragmento(conHash)).toBe(true);
      conHash[50] = (conHash[50] + 1) & 255;
      expect(validarHashFragmento(conHash)).toBe(false);
    });
  });
});

describe("fragmento con hash - compatibilidad", () => {
  it("un receptor antiguo ignora el hash al reensamblar", () => {
    const f = frame(3000, true);
    const frags = fragmentar("s1", 0, "vp8", f, 1200)!;
    const conHash = frags.map((frag) => {
      const h = hashCrc32(frag.datos);
      return { ...frag, hash: h };
    });
    const leidos = conHash.map((frag) => leerFragmento(armarFragmento(frag)));
    expect(leidos.every((l) => l !== null)).toBe(true);
  });

  it("el hash viaja dentro del JSON y un receptor antiguo lo ignora", () => {
    const f = frame(3000, true);
    const frags = fragmentar("s1", 0, "vp8", f, 1200)!;
    const frag = frags[0];
    const h = hashCrc32(frag.datos);
    const texto = armarFragmento({ ...frag, hash: h });
    expect(texto).toContain('"hash":');
    const leido = leerFragmento(texto);
    expect(leido).not.toBeNull();
    expect(leido!.hash).toEqual(h);
  });

  it("valida el hash recibido", () => {
    const f = frame(3000, true);
    const frags = fragmentar("s1", 0, "vp8", f, 1200)!;
    const frag = frags[0];
    const h = hashCrc32(frag.datos);
    const texto = armarFragmento({ ...frag, hash: h });
    const leido = leerFragmento(texto);
    expect(leido).not.toBeNull();
    expect(leido!.hash).toEqual(h);
    const datosConHash = new Uint8Array([...frag.datos, ...h]);
    expect(validarHashFragmento(datosConHash)).toBe(true);
  });
});