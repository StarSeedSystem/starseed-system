import { describe, it, expect } from "vitest";
import {
  crearOfertaAlmacen,
  normalizarOfertaAlmacen,
  ofertaVigente,
  disponibleBytes,
  puedeServirOferta,
  etiquetaAmbito,
  type OfertaCapacidadAlmacen,
} from "../oferta";

const AHORA = 1_000_000;
const base = { cuentaId: "cuenta-1", activa: true, bytesOfrecidos: 50_000_000_000 };
const of = (p: Partial<OfertaCapacidadAlmacen> = {}) => crearOfertaAlmacen({ ...base, ...p });

describe("oferta de almacenamiento · apagada por defecto", () => {
  it("nace apagada, privada y sin capacidad", () => {
    const o = crearOfertaAlmacen();
    expect(o.activa).toBe(false);
    expect(o.ambito).toBe("privada");
    expect(o.bytesOfrecidos).toBe(0);
    expect(o.topeBytes).toBe(0);
    expect(o.cuando).toBe("siempre");
  });

  it("no se enciende sin dueño ni sin bytes", () => {
    expect(crearOfertaAlmacen({ activa: true, bytesOfrecidos: 10 }).activa).toBe(false);
    expect(crearOfertaAlmacen({ activa: true, cuentaId: "c1" }).activa).toBe(false);
    expect(of().activa).toBe(true);
  });

  it("recorta lo ofrecido al tope y sanea números", () => {
    const o = of({ bytesOfrecidos: 100, topeBytes: 60 });
    expect([o.bytesOfrecidos, o.topeBytes]).toEqual([60, 60]);
    const raro = of({ bytesOfrecidos: -5, topeBytes: Number.NaN });
    expect([raro.bytesOfrecidos, raro.topeBytes, raro.activa]).toEqual([0, 0, false]);
  });

  it("nunca amplía el público sin identificador", () => {
    expect(of({ ambito: "grupo" }).ambito).toBe("privada");
    expect(of({ ambito: "comunidad" }).ambito).toBe("privada");
    expect(of({ ambito: "grupo", grupoId: "g1" }).ambito).toBe("grupo");
  });
});

describe("oferta · cuándo vale y cuánto queda", () => {
  it("siempre vale mientras esté activa", () => {
    expect(ofertaVigente(of(), AHORA)).toBe(true);
    expect(ofertaVigente(of({ activa: false }), AHORA)).toBe(false);
  });

  it("la ventana respeta sus límites y sin fechas no vale", () => {
    const o = of({ cuando: "ventana", desdeMs: 100, hastaMs: 200 });
    expect([ofertaVigente(o, 99), ofertaVigente(o, 100), ofertaVigente(o, 200), ofertaVigente(o, 201)])
      .toEqual([false, true, true, false]);
    expect(ofertaVigente(of({ cuando: "ventana" }), AHORA)).toBe(false);
  });

  it("el disponible descuenta lo usado y nunca es negativo", () => {
    const o = of({ bytesOfrecidos: 100, topeBytes: 80 });
    expect([disponibleBytes(o), disponibleBytes(o, 30), disponibleBytes(o, 999)]).toEqual([80, 50, 0]);
    expect(disponibleBytes(of({ activa: false }))).toBe(0);
  });
});

describe("oferta · a quién sirve", () => {
  it("el dueño siempre puede usar la suya", () => {
    expect(puedeServirOferta(of({ ambito: "publica" }), { cuentaId: "cuenta-1" })).toBe(true);
  });

  it("privada solo a la misma cuenta", () => {
    expect(puedeServirOferta(of(), { cuentaId: "otra" })).toBe(false);
    expect(puedeServirOferta(of(), { cuentaId: "cuenta-1" })).toBe(true);
  });

  it("grupo y comunidad exigen pertenencia", () => {
    const g = of({ ambito: "grupo", grupoId: "g1" });
    expect([puedeServirOferta(g, { cuentaId: "x", grupos: ["g1"] }), puedeServirOferta(g, { cuentaId: "x", grupos: ["g2"] })])
      .toEqual([true, false]);
    const c = of({ ambito: "comunidad", comunidadId: "c1" });
    expect([puedeServirOferta(c, { cuentaId: "x", comunidades: ["c1"] }), puedeServirOferta(c, { cuentaId: "x" })])
      .toEqual([true, false]);
  });

  it("pública sirve a cualquiera, salvo agotada", () => {
    const p = of({ ambito: "publica", bytesOfrecidos: 10, topeBytes: 10 });
    expect(puedeServirOferta(p, { cuentaId: "quien-sea" })).toBe(true);
    expect(puedeServirOferta(p, { cuentaId: "quien-sea" }, { usoBytes: 10 })).toBe(false);
  });

  it("etiqueta en español para la interfaz", () => {
    expect(etiquetaAmbito("privada")).toContain("Privada");
    expect([etiquetaAmbito("grupo"), etiquetaAmbito("comunidad"), etiquetaAmbito("publica")])
      .toEqual(["Grupo", "Comunidad", "Pública"]);
  });
});

describe("oferta · normalización desde el exterior", () => {
  it("sanea y rechaza lo que no es oferta válida", () => {
    expect(normalizarOfertaAlmacen(null)).toBeUndefined();
    expect(normalizarOfertaAlmacen({})).toBeUndefined();
    expect(normalizarOfertaAlmacen({ activa: true, cuentaId: "c", ambito: "inventado", bytesOfrecidos: 5 })).toBeUndefined();
    expect(normalizarOfertaAlmacen({ activa: true, cuentaId: "c", ambito: "publica", bytesOfrecidos: -1 })).toBeUndefined();
  });

  it("devuelve la oferta normalizada si es válida y activa", () => {
    const valida = { activa: true, cuentaId: "c1", ambito: "publica", bytesOfrecidos: 1_000_000_000, topeBytes: 500_000_000, cuando: "siempre" };
    const res = normalizarOfertaAlmacen(valida);
    expect(res).toBeDefined();
    expect(res?.bytesOfrecidos).toBe(500_000_000);
    expect(res?.topeBytes).toBe(500_000_000);
    expect(res?.activa).toBe(true);
  });

  it("la apagada o sin dueño devuelve undefined", () => {
    expect(normalizarOfertaAlmacen({ activa: false, cuentaId: "c", ambito: "publica", bytesOfrecidos: 100 })).toBeUndefined();
    expect(normalizarOfertaAlmacen({ activa: true, cuentaId: "", ambito: "publica", bytesOfrecidos: 100 })).toBeUndefined();
  });
});