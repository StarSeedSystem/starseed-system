import { describe, expect, it } from "vitest";
import {
  leerPaquete,
  escribirPaquete,
  aumentarSalto,
  etiquetaPaquete,
  type TipoPaquete,
  type TipoDestino,
  type Cabecera,
} from "../reticulum-paquete";

function hex(bytes: number[]): string {
  return bytes.map((b) => b.toString(16).padStart(2, "0")).join("");
}

function u8(bytes: number[]): Uint8Array {
  return new Uint8Array(bytes);
}

describe("reticulum-paquete", () => {
  describe("TipoPaquete y TipoDestino", () => {
    it("TipoPaquete tiene los valores correctos", () => {
      const tipos: TipoPaquete[] = ["datos", "anuncio", "peticion-enlace", "prueba"];
      expect(tipos).toHaveLength(4);
    });

    it("TipoDestino tiene los valores correctos", () => {
      const tipos: TipoDestino[] = ["single", "group", "plain", "link"];
      expect(tipos).toHaveLength(4);
    });
  });

  describe("leerPaquete", () => {
    it("rechaza paquetes menores a 19 bytes (cabecera tipo 1)", () => {
      const corto = u8([0x00, 0x01, ...new Array(15).fill(0), 0x00]);
      expect(corto.length).toBeLessThan(19);
      const r = leerPaquete(corto);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toBeDefined();
    });

    it("rechaza paquetes menores a 35 bytes (cabecera tipo 2)", () => {
      const tipo2corto = u8([
        0x40, 0x01,
        ...new Array(15).fill(0), // idTransporte (15 en vez de 16)
        ...new Array(16).fill(0), // hashDestino
        0x00,
      ]);
      expect(tipo2corto.length).toBeLessThan(35);
      const r = leerPaquete(tipo2corto);
      expect(r.ok).toBe(false);
    });

    it("rechaza si bit IFAC está activo (bit 7)", () => {
      const conIfac = u8([
        0x80, 0x01, // IFAC=1
        ...new Array(16).fill(0), // hashDestino
        0x00, // contextoByte
      ]);
      const r = leerPaquete(conIfac);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toBe("IFAC no soportado");
    });

    it("rechaza si supera 500 bytes", () => {
      const grande = u8([0x00, 0x01, ...new Array(16).fill(0), 0x00, ...new Array(500).fill(0x42)]);
      expect(grande.length).toBeGreaterThan(500);
      const r = leerPaquete(grande);
      expect(r.ok).toBe(false);
    });

    it("lee cabecera tipo 1: datos, single, sin contexto, propagación 0", () => {
      // byte0: IFAC=0, tipoCabecera=0, contexto=0, propagación=0, destino=00(single), paquete=00(datos) = 0x00
      // byte1: saltos=1
      // 16 bytes hashDestino
      // 1 byte contextoByte
      // datos
      const hash = "aa".repeat(16);
      const bytes = u8([
        0x00, 0x01,
        ...Buffer.from(hash, "hex"),
        0x05,
        0x10, 0x20, 0x30,
      ]);
      const r = leerPaquete(bytes);
      expect(r.ok).toBe(true);
      if (r.ok) {
        const c = r.cabecera;
        expect(c.ifac).toBe(false);
        expect(c.tipoCabecera).toBe(1);
        expect(c.contexto).toBe(false);
        expect(c.propagacion).toBe(0);
        expect(c.destino).toBe("single");
        expect(c.paquete).toBe("datos");
        expect(c.saltos).toBe(1);
        expect(c.hashDestino).toBe(hash);
        expect(c.contextoByte).toBe(5);
        expect(c.datos).toEqual(u8([0x10, 0x20, 0x30]));
        expect(c.idTransporte).toBeUndefined();
      }
    });

    it("lee cabecera tipo 1: anuncio, group, con contexto, propagación 3", () => {
      // byte0: IFAC=0, tipoCabecera=0, contexto=1, propagación=3, destino=01(group), paquete=01(anuncio)
      // = 0b0011_0101 = 0x35
      const hash = "bb".repeat(16);
      const bytes = u8([
        0x35, 0x02,
        ...Buffer.from(hash, "hex"),
        0x0A,
        0xAA, 0xBB,
      ]);
      const r = leerPaquete(bytes);
      expect(r.ok).toBe(true);
      if (r.ok) {
        const c = r.cabecera;
        expect(c.ifac).toBe(false);
        expect(c.tipoCabecera).toBe(1);
        expect(c.contexto).toBe(true);
        expect(c.propagacion).toBe(3);
        expect(c.destino).toBe("group");
        expect(c.paquete).toBe("anuncio");
        expect(c.saltos).toBe(2);
        expect(c.hashDestino).toBe(hash);
        expect(c.contextoByte).toBe(0x0A);
      }
    });

    it("lee cabecera tipo 1: peticion-enlace, plain", () => {
      // byte0: IFAC=0, tipoCabecera=0, contexto=0, propagación=0, destino=10(plain), paquete=10(peticion-enlace)
      // = 0b0000_1010 = 0x0A
      const hash = "cc".repeat(16);
      const bytes = u8([0x0A, 0x03, ...Buffer.from(hash, "hex"), 0x00]);
      const r = leerPaquete(bytes);
      expect(r.ok).toBe(true);
      if (r.ok) {
        expect(r.cabecera.paquete).toBe("peticion-enlace");
        expect(r.cabecera.destino).toBe("plain");
        expect(r.cabecera.saltos).toBe(3);
      }
    });

    it("lee cabecera tipo 1: prueba, link", () => {
      // byte0: IFAC=0, tipoCabecera=0, contexto=0, propagación=0, destino=11(link), paquete=11(prueba)
      // = 0b0000_1111 = 0x0F
      const hash = "dd".repeat(16);
      const bytes = u8([0x0F, 0x04, ...Buffer.from(hash, "hex"), 0x00]);
      const r = leerPaquete(bytes);
      expect(r.ok).toBe(true);
      if (r.ok) {
        expect(r.cabecera.paquete).toBe("prueba");
        expect(r.cabecera.destino).toBe("link");
        expect(r.cabecera.saltos).toBe(4);
      }
    });

    it("lee cabecera tipo 2: con idTransporte", () => {
      // byte0: IFAC=0, tipoCabecera=1 (bit6=1), contexto=0, propagación=0, destino=00, paquete=00
      // = 0b0100_0000 = 0x40
      const idTransporte = "11".repeat(16);
      const hashDestino = "22".repeat(16);
      const bytes = u8([
        0x40, 0x05,
        ...Buffer.from(idTransporte, "hex"),
        ...Buffer.from(hashDestino, "hex"),
        0x0F,
        0xDE, 0xAD,
      ]);
      const r = leerPaquete(bytes);
      expect(r.ok).toBe(true);
      if (r.ok) {
        const c = r.cabecera;
        expect(c.tipoCabecera).toBe(2);
        expect(c.idTransporte).toBe(idTransporte);
        expect(c.hashDestino).toBe(hashDestino);
        expect(c.contextoByte).toBe(0x0F);
        expect(c.datos).toEqual(u8([0xDE, 0xAD]));
      }
    });

    it("normaliza hash con mayúsculas a minúsculas", () => {
      const hashMayus = "AA".repeat(16);
      const bytes = u8([0x00, 0x01, ...Buffer.from(hashMayus, "hex"), 0x00]);
      const r = leerPaquete(bytes);
      expect(r.ok).toBe(true);
      if (r.ok) {
        expect(r.cabecera.hashDestino).toBe(hashMayus.toLowerCase());
      }
    });

    it("normaliza idTransporte con mayúsculas a minúsculas", () => {
      const idMayus = "FF".repeat(16);
      const hash = "33".repeat(16);
      const bytes = u8([0x40, 0x01, ...Buffer.from(idMayus, "hex"), ...Buffer.from(hash, "hex"), 0x00]);
      const r = leerPaquete(bytes);
      expect(r.ok).toBe(true);
      if (r.ok) {
        expect(r.cabecera.idTransporte).toBe(idMayus.toLowerCase());
      }
    });
  });

  describe("escribirPaquete", () => {
    it("escribe cabecera tipo 1 inversa de leerPaquete", () => {
      const hash = "aa".repeat(16);
      const cabecera = {
        ifac: false,
        tipoCabecera: 1 as const,
        contexto: false,
        propagacion: 0,
        destino: "single" as const,
        paquete: "datos" as const,
        saltos: 1,
        hashDestino: hash,
        contextoByte: 5,
        datos: u8([0x10, 0x20, 0x30]),
      };
      const bytes = escribirPaquete(cabecera);
      const r = leerPaquete(bytes);
      expect(r.ok).toBe(true);
      if (r.ok) {
        expect(r.cabecera).toMatchObject({
          ifac: false,
          tipoCabecera: 1,
          contexto: false,
          propagacion: 0,
          destino: "single",
          paquete: "datos",
          saltos: 1,
          hashDestino: hash,
          contextoByte: 5,
        });
        expect(r.cabecera.datos).toEqual(u8([0x10, 0x20, 0x30]));
      }
    });

    it("escribe cabecera tipo 2 con idTransporte", () => {
      const idTransporte = "11".repeat(16);
      const hashDestino = "22".repeat(16);
      const cabecera = {
        ifac: false,
        tipoCabecera: 2 as const,
        contexto: true,
        propagacion: 2,
        destino: "group" as const,
        paquete: "anuncio" as const,
        saltos: 10,
        idTransporte,
        hashDestino,
        contextoByte: 0x0F,
        datos: u8([0xDE, 0xAD]),
      };
      const bytes = escribirPaquete(cabecera);
      const r = leerPaquete(bytes);
      expect(r.ok).toBe(true);
      if (r.ok) {
        expect(r.cabecera.tipoCabecera).toBe(2);
        expect(r.cabecera.idTransporte).toBe(idTransporte);
        expect(r.cabecera.hashDestino).toBe(hashDestino);
        expect(r.cabecera.contexto).toBe(true);
        expect(r.cabecera.propagacion).toBe(2);
        expect(r.cabecera.destino).toBe("group");
        expect(r.cabecera.paquete).toBe("anuncio");
        expect(r.cabecera.saltos).toBe(10);
      }
    });

    it("lanza RangeError si hashDestino no es hex de 32 chars", () => {
      const cabecera = {
        ifac: false,
        tipoCabecera: 1 as const,
        contexto: false,
        propagacion: 0,
        destino: "single" as const,
        paquete: "datos" as const,
        saltos: 1,
        hashDestino: "aa".repeat(15), // 30 chars
        contextoByte: 0,
        datos: u8([]),
      };
      expect(() => escribirPaquete(cabecera)).toThrow(RangeError);
    });

    it("lanza RangeError si hashDestino tiene caracteres no hex", () => {
      const cabecera = {
        ifac: false,
        tipoCabecera: 1 as const,
        contexto: false,
        propagacion: 0,
        destino: "single" as const,
        paquete: "datos" as const,
        saltos: 1,
        hashDestino: "gg".repeat(16),
        contextoByte: 0,
        datos: u8([]),
      };
      expect(() => escribirPaquete(cabecera)).toThrow(RangeError);
    });

    it("lanza RangeError si cabecera tipo 2 no trae idTransporte", () => {
      const cabecera = {
        ifac: false,
        tipoCabecera: 2 as const,
        contexto: false,
        propagacion: 0,
        destino: "single" as const,
        paquete: "datos" as const,
        saltos: 1,
        hashDestino: "aa".repeat(16),
        contextoByte: 0,
        datos: u8([]),
      };
      expect(() => escribirPaquete(cabecera)).toThrow(RangeError);
    });

    it("lanza RangeError si idTransporte no es hex de 32 chars", () => {
      const cabecera = {
        ifac: false,
        tipoCabecera: 2 as const,
        contexto: false,
        propagacion: 0,
        destino: "single" as const,
        paquete: "datos" as const,
        saltos: 1,
        idTransporte: "aa".repeat(15),
        hashDestino: "bb".repeat(16),
        contextoByte: 0,
        datos: u8([]),
      };
      expect(() => escribirPaquete(cabecera)).toThrow(RangeError);
    });
  });

  describe("aumentarSalto", () => {
    it("incrementa saltos en 1", () => {
      const hash = "aa".repeat(16);
      const original = u8([0x00, 0x05, ...Buffer.from(hash, "hex"), 0x00, 0x10, 0x20]);
      const modificada = aumentarSalto(original);
      expect(modificada).not.toBeNull();
      if (modificada) {
        const r = leerPaquete(modificada);
        expect(r.ok).toBe(true);
        if (r.ok) expect(r.cabecera.saltos).toBe(6);
      }
    });

    it("no muta la entrada", () => {
      const hash = "aa".repeat(16);
      const original = u8([0x00, 0x05, ...Buffer.from(hash, "hex"), 0x00, 0x10, 0x20]);
      const copia = new Uint8Array(original);
      aumentarSalto(original);
      expect(original).toEqual(copia);
    });

    it("devuelve null si saltos ya es 128", () => {
      const hash = "aa".repeat(16);
      const original = u8([0x00, 0x80, ...Buffer.from(hash, "hex"), 0x00]);
      const r = aumentarSalto(original);
      expect(r).toBeNull();
    });

    it("funciona con cabecera tipo 2", () => {
      const idTransporte = "11".repeat(16);
      const hashDestino = "22".repeat(16);
      const original = u8([
        0x40, 0x7F,
        ...Buffer.from(idTransporte, "hex"),
        ...Buffer.from(hashDestino, "hex"),
        0x00,
        0xAA,
      ]);
      const modificada = aumentarSalto(original);
      expect(modificada).not.toBeNull();
      if (modificada) {
        const r = leerPaquete(modificada);
        expect(r.ok).toBe(true);
        if (r.ok) expect(r.cabecera.saltos).toBe(128);
      }
    });
  });

  describe("etiquetaPaquete", () => {
    it("genera etiqueta legible", () => {
      const cabecera: Cabecera = {
        ifac: false,
        tipoCabecera: 1,
        contexto: false,
        propagacion: 0,
        destino: "single",
        paquete: "anuncio",
        saltos: 3,
        hashDestino: "aa".repeat(16),
        contextoByte: 0,
        datos: u8([]),
      };
      const etiqueta = etiquetaPaquete(cabecera);
      expect(etiqueta).toContain("anuncio");
      expect(etiqueta).toContain("3 saltos");
      expect(etiqueta).toContain("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
    });

    it("incluye idTransporte en tipo 2", () => {
      const cabecera: Cabecera = {
        ifac: false,
        tipoCabecera: 2,
        contexto: true,
        propagacion: 1,
        destino: "group",
        paquete: "datos",
        saltos: 5,
        idTransporte: "bb".repeat(16),
        hashDestino: "cc".repeat(16),
        contextoByte: 0x10,
        datos: u8([]),
      };
      const etiqueta = etiquetaPaquete(cabecera);
      expect(etiqueta).toContain("datos");
      expect(etiqueta).toContain("5 saltos");
      expect(etiqueta).toContain("bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb");
      expect(etiqueta).toContain("cccccccccccccccccccccccccccccccc");
    });
  });

  describe("ida y vuelta: 6 paquetes de ejemplo", () => {
    const casos = [
      { nombre: "tipo1 datos single", cabecera: { ifac: false, tipoCabecera: 1 as const, contexto: false, propagacion: 0, destino: "single" as const, paquete: "datos" as const, saltos: 1, hashDestino: "aa".repeat(16), contextoByte: 0, datos: u8([1,2,3]) } },
      { nombre: "tipo1 anuncio group", cabecera: { ifac: false, tipoCabecera: 1 as const, contexto: true, propagacion: 3, destino: "group" as const, paquete: "anuncio" as const, saltos: 2, hashDestino: "bb".repeat(16), contextoByte: 5, datos: u8([4,5]) } },
      { nombre: "tipo1 peticion-enlace plain", cabecera: { ifac: false, tipoCabecera: 1 as const, contexto: false, propagacion: 1, destino: "plain" as const, paquete: "peticion-enlace" as const, saltos: 3, hashDestino: "cc".repeat(16), contextoByte: 10, datos: u8([]) } },
      { nombre: "tipo1 prueba link", cabecera: { ifac: false, tipoCabecera: 1 as const, contexto: false, propagacion: 0, destino: "link" as const, paquete: "prueba" as const, saltos: 4, hashDestino: "dd".repeat(16), contextoByte: 0, datos: u8([6]) } },
      { nombre: "tipo2 datos single con idTransporte", cabecera: { ifac: false, tipoCabecera: 2 as const, contexto: false, propagacion: 0, destino: "single" as const, paquete: "datos" as const, saltos: 5, idTransporte: "ee".repeat(16), hashDestino: "ff".repeat(16), contextoByte: 0, datos: u8([7,8,9]) } },
      { nombre: "tipo2 anuncio group con idTransporte", cabecera: { ifac: false, tipoCabecera: 2 as const, contexto: true, propagacion: 2, destino: "group" as const, paquete: "anuncio" as const, saltos: 6, idTransporte: "11".repeat(16), hashDestino: "22".repeat(16), contextoByte: 0xFF, datos: u8([10]) } },
    ];

    for (const { nombre, cabecera } of casos) {
      it(`ida y vuelta: ${nombre}`, () => {
        const bytes = escribirPaquete(cabecera);
        const r = leerPaquete(bytes);
        expect(r.ok).toBe(true);
        if (r.ok) {
          const c = r.cabecera;
          expect(c.ifac).toBe(cabecera.ifac);
          expect(c.tipoCabecera).toBe(cabecera.tipoCabecera);
          expect(c.contexto).toBe(cabecera.contexto);
          expect(c.propagacion).toBe(cabecera.propagacion);
          expect(c.destino).toBe(cabecera.destino);
          expect(c.paquete).toBe(cabecera.paquete);
          expect(c.saltos).toBe(cabecera.saltos);
          expect(c.hashDestino).toBe(cabecera.hashDestino);
          expect(c.contextoByte).toBe(cabecera.contextoByte);
          expect(c.datos).toEqual(cabecera.datos);
          if (cabecera.tipoCabecera === 2) {
            expect(c.idTransporte).toBe(cabecera.idTransporte);
          }
        }
      });
    }
  });
});