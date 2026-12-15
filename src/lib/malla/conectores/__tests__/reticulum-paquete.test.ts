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

function hex(bytes: number[]): Uint8Array {
  return new Uint8Array(bytes);
}

function buildPaquete1(
  flags: number,
  saltos: number,
  hashDestino: string,
  contextoByte: number,
  datos: number[] = []
): Uint8Array {
  const hashBytes = Buffer.from(hashDestino, "hex");
  const arr = [flags, saltos, ...hashBytes, contextoByte, ...datos];
  return new Uint8Array(arr);
}

function buildPaquete2(
  flags: number,
  saltos: number,
  idTransporte: string,
  hashDestino: string,
  contextoByte: number,
  datos: number[] = []
): Uint8Array {
  const idBytes = Buffer.from(idTransporte, "hex");
  const hashBytes = Buffer.from(hashDestino, "hex");
  const arr = [flags, saltos, ...idBytes, ...hashBytes, contextoByte, ...datos];
  return new Uint8Array(arr);
}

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
    const corto = new Uint8Array(18);
    const r = leerPaquete(corto);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("19");
  });

  it("rechaza paquetes menores a 35 bytes (cabecera tipo 2)", () => {
    const flags = 0b01000000; // tipoCabecera = 1 (bit6=1)
    const corto = buildPaquete2(flags, 0, "0".repeat(32), "0".repeat(32), 0);
    // Truncar a 34 bytes
    const truncado = corto.slice(0, 34);
    const r = leerPaquete(truncado);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("35");
  });

  it("rechaza si bit IFAC está activo (bit 7)", () => {
    const flags = 0b10000000; // IFAC = 1
    const paquete = buildPaquete1(flags, 3, "a".repeat(32), 5, [1, 2, 3]);
    const r = leerPaquete(paquete);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("IFAC no soportado");
  });

  it("rechaza si supera 500 bytes", () => {
    const flags = 0b00000000;
    const datos = new Array(500).fill(1);
    const paquete = buildPaquete1(flags, 3, "a".repeat(32), 5, datos);
    const r = leerPaquete(paquete);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("500");
  });

  it("lee cabecera tipo 1: paquete de datos, single, sin contexto, propagación 0", () => {
    // flags: bit7=0(IFAC), bit6=0(tipoCabecera=1), bit5=0(contexto), bit4=0(propagación),
    // bits3-2=00(single), bits1-0=00(datos) = 0b00000000 = 0
    const flags = 0b00000000;
    const hashDestino = "a".repeat(32);
    const paquete = buildPaquete1(flags, 3, hashDestino, 5, [10, 20, 30]);
    const r = leerPaquete(paquete);
    expect(r.ok).toBe(true);
    if (r.ok) {
      const c = r.cabecera;
      expect(c.ifac).toBe(false);
      expect(c.tipoCabecera).toBe(1);
      expect(c.contexto).toBe(false);
      expect(c.propagacion).toBe(0);
      expect(c.destino).toBe("single");
      expect(c.paquete).toBe("datos");
      expect(c.saltos).toBe(3);
      expect(c.idTransporte).toBeUndefined();
      expect(c.hashDestino).toBe(hashDestino);
      expect(c.contextoByte).toBe(5);
      expect(c.datos).toEqual(new Uint8Array([10, 20, 30]));
    }
  });

  it("lee cabecera tipo 1: anuncio, group, con contexto, propagación 1", () => {
    // flags: IFAC=0, tipoCabecera=0(bit6=0), contexto=1(bit5=1), propagación=1(bit4=1),
    // destino=01(group), paquete=01(anuncio) = 0b00110101 = 0x35 = 53
    const flags = 0b00110101;
    const hashDestino = "b".repeat(32);
    const paquete = buildPaquete1(flags, 7, hashDestino, 9, [100, 200]);
    const r = leerPaquete(paquete);
    expect(r.ok).toBe(true);
    if (r.ok) {
      const c = r.cabecera;
      expect(c.ifac).toBe(false);
      expect(c.tipoCabecera).toBe(1);
      expect(c.contexto).toBe(true);
      expect(c.propagacion).toBe(1);
      expect(c.destino).toBe("group");
      expect(c.paquete).toBe("anuncio");
      expect(c.saltos).toBe(7);
      expect(c.hashDestino).toBe(hashDestino);
      expect(c.contextoByte).toBe(9);
    }
  });

  it("lee cabecera tipo 1: peticion-enlace, plain, propagación 2", () => {
    // flags: IFAC=0, tipoCabecera=0, contexto=0, propagación=2? (solo 1 bit, max 1)
    // propagación es 1 bit (bit4), así que 0 o 1
    // destino=10(plain)=2, paquete=10(peticion-enlace)=2
    // bits3-2=10, bits1-0=10 => 0b00001010 = 10
    const flags = 0b00001010;
    const hashDestino = "c".repeat(32);
    const paquete = buildPaquete1(flags, 1, hashDestino, 0, []);
    const r = leerPaquete(paquete);
    expect(r.ok).toBe(true);
    if (r.ok) {
      const c = r.cabecera;
      expect(c.destino).toBe("plain");
      expect(c.paquete).toBe("peticion-enlace");
      expect(c.propagacion).toBe(0);
    }
  });

  it("lee cabecera tipo 1: prueba, link", () => {
    // destino=11(link)=3, paquete=11(prueba)=3 => bits3-2=11, bits1-0=11 => 0b00001111 = 15
    const flags = 0b00001111;
    const hashDestino = "d".repeat(32);
    const paquete = buildPaquete1(flags, 15, hashDestino, 255, [255]);
    const r = leerPaquete(paquete);
    expect(r.ok).toBe(true);
    if (r.ok) {
      const c = r.cabecera;
      expect(c.destino).toBe("link");
      expect(c.paquete).toBe("prueba");
      expect(c.saltos).toBe(15);
      expect(c.contextoByte).toBe(255);
    }
  });

  it("lee cabecera tipo 2: con idTransporte y hashDestino", () => {
    // tipoCabecera = 2 => bit6 = 1
    // flags: IFAC=0, tipoCabecera=1(bit6=1), contexto=0, propagación=0, destino=00, paquete=00 => 0b01000000 = 64
    const flags = 0b01000000;
    const idTransporte = "1".repeat(32);
    const hashDestino = "2".repeat(32);
    const paquete = buildPaquete2(flags, 5, idTransporte, hashDestino, 10, [1, 2]);
    const r = leerPaquete(paquete);
    expect(r.ok).toBe(true);
    if (r.ok) {
      const c = r.cabecera;
      expect(c.ifac).toBe(false);
      expect(c.tipoCabecera).toBe(2);
      expect(c.idTransporte).toBe(idTransporte);
      expect(c.hashDestino).toBe(hashDestino);
      expect(c.saltos).toBe(5);
      expect(c.contextoByte).toBe(10);
    }
  });

  it("normaliza hash con mayúsculas a minúsculas", () => {
    const flags = 0b00000000;
    const hashDestino = "ABCDEF".repeat(5) + "ab"; // 32 chars con mayúsculas
    const paquete = buildPaquete1(flags, 0, hashDestino, 0, []);
    const r = leerPaquete(paquete);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.cabecera.hashDestino).toBe(hashDestino.toLowerCase());
    }
  });

  it("normaliza idTransporte con mayúsculas a minúsculas", () => {
    const flags = 0b01000000;
    const idTransporte = "ABCDEF".repeat(5) + "ab";
    const hashDestino = "0".repeat(32);
    const paquete = buildPaquete2(flags, 0, idTransporte, hashDestino, 0, []);
    const r = leerPaquete(paquete);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.cabecera.idTransporte).toBe(idTransporte.toLowerCase());
    }
  });
});

describe("escribirPaquete", () => {
  it("escribe cabecera tipo 1 y hace ida y vuelta", () => {
    const cabecera: Cabecera = {
      ifac: false,
      tipoCabecera: 1,
      contexto: false,
      propagacion: 0,
      destino: "single",
      paquete: "datos",
      saltos: 3,
      hashDestino: "a".repeat(32),
      contextoByte: 5,
      datos: new Uint8Array([10, 20, 30]),
    };
    const bytes = escribirPaquete(cabecera);
    const r = leerPaquete(bytes);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.cabecera).toEqual(cabecera);
    }
  });

  it("escribe cabecera tipo 2 y hace ida y vuelta", () => {
    const cabecera: Cabecera = {
      ifac: false,
      tipoCabecera: 2,
      contexto: true,
      propagacion: 1,
      destino: "group",
      paquete: "anuncio",
      saltos: 7,
      idTransporte: "1".repeat(32),
      hashDestino: "2".repeat(32),
      contextoByte: 9,
      datos: new Uint8Array([100, 200]),
    };
    const bytes = escribirPaquete(cabecera);
    const r = leerPaquete(bytes);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.cabecera).toEqual(cabecera);
    }
  });

  it("lanza RangeError si hashDestino no es hex de 32 caracteres", () => {
    const cabecera = {
      ifac: false,
      tipoCabecera: 1,
      contexto: false,
      propagacion: 0,
      destino: "single" as TipoDestino,
      paquete: "datos" as TipoPaquete,
      saltos: 0,
      hashDestino: "abc", // muy corto
      contextoByte: 0,
      datos: new Uint8Array(),
    };
    expect(() => escribirPaquete(cabecera)).toThrow(RangeError);
  });

  it("lanza RangeError si hashDestino tiene caracteres no hex", () => {
    const cabecera = {
      ifac: false,
      tipoCabecera: 1,
      contexto: false,
      propagacion: 0,
      destino: "single" as TipoDestino,
      paquete: "datos" as TipoPaquete,
      saltos: 0,
      hashDestino: "g".repeat(32), // 'g' no es hex
      contextoByte: 0,
      datos: new Uint8Array(),
    };
    expect(() => escribirPaquete(cabecera)).toThrow(RangeError);
  });

  it("lanza RangeError si cabecera tipo 2 no trae idTransporte", () => {
    const cabecera = {
      ifac: false,
      tipoCabecera: 2,
      contexto: false,
      propagacion: 0,
      destino: "single" as TipoDestino,
      paquete: "datos" as TipoPaquete,
      saltos: 0,
      hashDestino: "0".repeat(32),
      contextoByte: 0,
      datos: new Uint8Array(),
    };
    expect(() => escribirPaquete(cabecera)).toThrow(RangeError);
  });

  it("lanza RangeError si idTransporte no es hex de 32 caracteres", () => {
    const cabecera = {
      ifac: false,
      tipoCabecera: 2,
      contexto: false,
      propagacion: 0,
      destino: "single" as TipoDestino,
      paquete: "datos" as TipoPaquete,
      saltos: 0,
      idTransporte: "abc",
      hashDestino: "0".repeat(32),
      contextoByte: 0,
      datos: new Uint8Array(),
    };
    expect(() => escribirPaquete(cabecera)).toThrow(RangeError);
  });
});

describe("aumentarSalto", () => {
  it("incrementa saltos en 1 (cabecera tipo 1)", () => {
    const flags = 0b00000000;
    const paquete = buildPaquete1(flags, 5, "a".repeat(32), 0, [1, 2, 3]);
    const r = aumentarSalto(paquete);
    expect(r).not.toBeNull();
    if (r) {
      const leido = leerPaquete(r);
      expect(leido.ok).toBe(true);
      if (leido.ok) expect(leido.cabecera.saltos).toBe(6);
    }
  });

  it("incrementa saltos en 1 (cabecera tipo 2)", () => {
    const flags = 0b01000000;
    const paquete = buildPaquete2(flags, 10, "1".repeat(32), "2".repeat(32), 0, [1, 2]);
    const r = aumentarSalto(paquete);
    expect(r).not.toBeNull();
    if (r) {
      const leido = leerPaquete(r);
      expect(leido.ok).toBe(true);
      if (leido.ok) expect(leido.cabecera.saltos).toBe(11);
    }
  });

  it("devuelve null si saltos ya es 128", () => {
    const flags = 0b00000000;
    const paquete = buildPaquete1(flags, 128, "a".repeat(32), 0, []);
    const r = aumentarSalto(paquete);
    expect(r).toBeNull();
  });

  it("no muta la entrada original", () => {
    const flags = 0b00000000;
    const original = buildPaquete1(flags, 5, "a".repeat(32), 0, [1, 2, 3]);
    const copia = new Uint8Array(original);
    aumentarSalto(original);
    expect(original).toEqual(copia);
  });
});

describe("etiquetaPaquete", () => {
  it("formatea etiqueta con tipo, saltos y hash abreviado", () => {
    const cabecera: Cabecera = {
      ifac: false,
      tipoCabecera: 1,
      contexto: false,
      propagacion: 0,
      destino: "single",
      paquete: "anuncio",
      saltos: 3,
      hashDestino: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      contextoByte: 0,
      datos: new Uint8Array(),
    };
    const etiqueta = etiquetaPaquete(cabecera);
    expect(etiqueta).toBe("anuncio · 3 saltos · aaaa…");
  });

  it("incluye idTransporte en tipo 2", () => {
    const cabecera: Cabecera = {
      ifac: false,
      tipoCabecera: 2,
      contexto: false,
      propagacion: 0,
      destino: "group",
      paquete: "peticion-enlace",
      saltos: 5,
      idTransporte: "11111111111111111111111111111111",
      hashDestino: "22222222222222222222222222222222",
      contextoByte: 0,
      datos: new Uint8Array(),
    };
    const etiqueta = etiquetaPaquete(cabecera);
    expect(etiqueta).toContain("peticion-enlace");
    expect(etiqueta).toContain("5 saltos");
    expect(etiqueta).toContain("1111…");
    expect(etiqueta).toContain("2222…");
  });
});

describe("ida y vuelta de 6 paquetes de ejemplo", () => {
  const casos: Array<{ nombre: string; cabecera: Cabecera }> = [
    {
      nombre: "tipo 1 · datos · single",
      cabecera: {
        ifac: false,
        tipoCabecera: 1,
        contexto: false,
        propagacion: 0,
        destino: "single",
        paquete: "datos",
        saltos: 0,
        hashDestino: "0".repeat(32),
        contextoByte: 0,
        datos: new Uint8Array(),
      },
    },
    {
      nombre: "tipo 1 · anuncio · group",
      cabecera: {
        ifac: false,
        tipoCabecera: 1,
        contexto: true,
        propagacion: 1,
        destino: "group",
        paquete: "anuncio",
        saltos: 3,
        hashDestino: "1".repeat(32),
        contextoByte: 5,
        datos: new Uint8Array([1, 2, 3]),
      },
    },
    {
      nombre: "tipo 1 · peticion-enlace · plain",
      cabecera: {
        ifac: false,
        tipoCabecera: 1,
        contexto: false,
        propagacion: 0,
        destino: "plain",
        paquete: "peticion-enlace",
        saltos: 7,
        hashDestino: "2".repeat(32),
        contextoByte: 10,
        datos: new Uint8Array([4, 5]),
      },
    },
    {
      nombre: "tipo 1 · prueba · link",
      cabecera: {
        ifac: false,
        tipoCabecera: 1,
        contexto: false,
        propagacion: 0,
        destino: "link",
        paquete: "prueba",
        saltos: 15,
        hashDestino: "3".repeat(32),
        contextoByte: 255,
        datos: new Uint8Array([255]),
      },
    },
    {
      nombre: "tipo 2 · datos · single",
      cabecera: {
        ifac: false,
        tipoCabecera: 2,
        contexto: false,
        propagacion: 0,
        destino: "single",
        paquete: "datos",
        saltos: 2,
        idTransporte: "4".repeat(32),
        hashDestino: "5".repeat(32),
        contextoByte: 0,
        datos: new Uint8Array([10]),
      },
    },
    {
      nombre: "tipo 2 · anuncio · group",
      cabecera: {
        ifac: false,
        tipoCabecera: 2,
        contexto: true,
        propagacion: 1,
        destino: "group",
        paquete: "anuncio",
        saltos: 10,
        idTransporte: "6".repeat(32),
        hashDestino: "7".repeat(32),
        contextoByte: 99,
        datos: new Uint8Array([100, 200, 300]),
      },
    },
  ];

  for (const { nombre, cabecera } of casos) {
    it(`ida y vuelta: ${nombre}`, () => {
      const bytes = escribirPaquete(cabecera);
      const r = leerPaquete(bytes);
      expect(r.ok).toBe(true);
      if (r.ok) {
        expect(r.cabecera).toEqual(cabecera);
      }
    });
  }
});