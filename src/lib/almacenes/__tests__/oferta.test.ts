import { describe, it, expect } from "vitest";
import {
  crearOfertaAlmacen,
  normalizarOfertaAlmacen,
  ofertaVigente,
  disponibleBytes,
  puedeServirOferta,
  etiquetaAmbito,
<<<<<<< HEAD
  type AmbitoOferta,
  type CuandoOferta,
  type OfertaCapacidadAlmacen,
} from "../oferta";
=======
  type OfertaCapacidadAlmacen,
} from "../oferta";
import { crearFichaNodo, fichaCompacta, resumenRed } from "@/lib/network/capacidades-nodo";
import { capacidadesNodoToOfertaNeurona } from "@/lib/recursos/adaptadores";
>>>>>>> 10c34d118 (salvavidas · ALC1125Fb-d1: trabajo del agente antes de las puertas (tsc / vitest))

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

<<<<<<< HEAD
describe("oferta · normalización desde el exterior", () => {
  it("sanea y rechaza lo que no es oferta válida", () => {
    expect(normalizarOfertaAlmacen(null)).toBeUndefined();
    expect(normalizarOfertaAlmacen({})).toBeUndefined();
    expect(normalizarOfertaAlmacen({ activa: true, cuentaId: "c", ambito: "inventado", bytesOfrecidos: 5 })).toBeUndefined();
    expect(normalizarOfertaAlmacen({ activa: true, cuentaId: "c", ambito: "publica", bytesOfrecidos: -1 })).toBeUndefined();
  });

  it("rechaza valores truthy no booleanos para activa (1, 'true')", () => {
    expect(normalizarOfertaAlmacen({ activa: 1, cuentaId: "c", ambito: "publica", bytesOfrecidos: 100 })).toBeUndefined();
    expect(normalizarOfertaAlmacen({ activa: "true", cuentaId: "c", ambito: "publica", bytesOfrecidos: 100 })).toBeUndefined();
    expect(normalizarOfertaAlmacen({ activa: [], cuentaId: "c", ambito: "publica", bytesOfrecidos: 100 })).toBeUndefined();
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

  it("normaliza oferta con grupo y comunidad válidos", () => {
    const grupo = normalizarOfertaAlmacen({ activa: true, cuentaId: "c1", ambito: "grupo", grupoId: "g1", bytesOfrecidos: 100, cuando: "siempre" });
    expect(grupo?.ambito).toBe("grupo");
    expect(grupo?.grupoId).toBe("g1");
    const comunidad = normalizarOfertaAlmacen({ activa: true, cuentaId: "c1", ambito: "comunidad", comunidadId: "c1", bytesOfrecidos: 100, cuando: "siempre" });
    expect(comunidad?.ambito).toBe("comunidad");
    expect(comunidad?.comunidadId).toBe("c1");
  });

  it("grupo/comunidad sin identificador correspondiente caen a privada (no se rechazan)", () => {
    const g = normalizarOfertaAlmacen({ activa: true, cuentaId: "c1", ambito: "grupo", bytesOfrecidos: 100, cuando: "siempre" });
    expect(g?.ambito).toBe("privada");
    const c = normalizarOfertaAlmacen({ activa: true, cuentaId: "c1", ambito: "comunidad", bytesOfrecidos: 100, cuando: "siempre" });
    expect(c?.ambito).toBe("privada");
  });
});

describe("oferta · cuándo: a-mano y casos frontera", () => {
  it("a-mano vale mientras esté activa (sin ventana de tiempo)", () => {
    const o = of({ cuando: "a-mano", activa: true });
    expect(ofertaVigente(o, AHORA)).toBe(true);
    expect(ofertaVigente(of({ cuando: "a-mano", activa: false }), AHORA)).toBe(false);
  });

  it("ofertaVigente rechaza bytesOfrecidos <= 0 aunque la ventana sea válida", () => {
    const o = of({ bytesOfrecidos: 0, topeBytes: 0, cuando: "ventana", desdeMs: 100, hastaMs: 200, activa: true });
    expect(ofertaVigente(o, 150)).toBe(false);
    const o2 = of({ bytesOfrecidos: -5, topeBytes: 100, cuando: "ventana", desdeMs: 100, hastaMs: 200, activa: true });
    expect(ofertaVigente(o2, 150)).toBe(false);
  });

  it("ventana con fechas inválidas (desdeMs <= 0 o hastaMs <= desdeMs) no vale", () => {
    expect(ofertaVigente(of({ cuando: "ventana", desdeMs: 0, hastaMs: 200 }), 100)).toBe(false);
    expect(ofertaVigente(of({ cuando: "ventana", desdeMs: 200, hastaMs: 100 }), 150)).toBe(false);
    expect(ofertaVigente(of({ cuando: "ventana", desdeMs: -10, hastaMs: 200 }), 100)).toBe(false);
  });

  it("sin fechas en ventana no vale", () => {
    expect(ofertaVigente(of({ cuando: "ventana" }), AHORA)).toBe(false);
    expect(ofertaVigente(of({ cuando: "ventana", desdeMs: 100 }), AHORA)).toBe(false);
    expect(ofertaVigente(of({ cuando: "ventana", hastaMs: 200 }), AHORA)).toBe(false);
  });
});

describe("oferta · disponibleBytes casos frontera", () => {
  it("devuelve 0 si la oferta está inactiva", () => {
    expect(disponibleBytes(of({ activa: false, bytesOfrecidos: 100 }))).toBe(0);
  });

  it("usa topeBytes como límite efectivo", () => {
    const o = of({ bytesOfrecidos: 200, topeBytes: 150 });
    expect(disponibleBytes(o)).toBe(150);
    expect(disponibleBytes(o, 50)).toBe(100);
    expect(disponibleBytes(o, 200)).toBe(0);
  });

  it("sanea usoBytes negativo o no numérico", () => {
    const o = of({ bytesOfrecidos: 100, topeBytes: 100 });
    expect(disponibleBytes(o, -50)).toBe(100);
    expect(disponibleBytes(o, NaN)).toBe(100);
    expect(disponibleBytes(o, "abc" as unknown as number)).toBe(100);
  });
});

describe("oferta · puedeServirOferta con ahoraMs y usoBytes", () => {
  it("respeta ahoraMs fuera de ventana (oferta pública)", () => {
    const o = of({ ambito: "publica", cuando: "ventana", desdeMs: 100, hastaMs: 200, bytesOfrecidos: 100 });
    expect(puedeServirOferta(o, { cuentaId: "x" }, { ahoraMs: 50 })).toBe(false);
    expect(puedeServirOferta(o, { cuentaId: "x" }, { ahoraMs: 150 })).toBe(true);
    expect(puedeServirOferta(o, { cuentaId: "x" }, { ahoraMs: 250 })).toBe(false);
  });

  it("respeta usoBytes que agota la capacidad (oferta pública)", () => {
    const o = of({ ambito: "publica", bytesOfrecidos: 100, topeBytes: 100 });
    expect(puedeServirOferta(o, { cuentaId: "x" }, { usoBytes: 99 })).toBe(true);
    expect(puedeServirOferta(o, { cuentaId: "x" }, { usoBytes: 100 })).toBe(false);
    expect(puedeServirOferta(o, { cuentaId: "x" }, { usoBytes: 101 })).toBe(false);
  });

  it("oferta privada: capacidad no importa, solo dueño sirve", () => {
    const o = of({ bytesOfrecidos: 100, topeBytes: 100 }); // privada por defecto, cuentaId: "cuenta-1"
    expect(puedeServirOferta(o, { cuentaId: "x" }, { usoBytes: 0 })).toBe(false);
    expect(puedeServirOferta(o, { cuentaId: "cuenta-1" }, { usoBytes: 0 })).toBe(true);
    expect(puedeServirOferta(o, { cuentaId: "cuenta-1" }, { usoBytes: 100 })).toBe(false);
  });

  it("capacidad se verifica ANTES que propiedad: dueño tampoco sirve si agotada", () => {
    const o = of({ ambito: "publica", bytesOfrecidos: 10, topeBytes: 10, cuentaId: "dueno" });
    expect(puedeServirOferta(o, { cuentaId: "otro" }, { usoBytes: 10 })).toBe(false);
    expect(puedeServirOferta(o, { cuentaId: "dueno" }, { usoBytes: 10 })).toBe(false);
    expect(puedeServirOferta(o, { cuentaId: "dueno" }, { usoBytes: 9 })).toBe(true);
  });

  it("oferta privada: solo dueño sirve (si hay capacidad)", () => {
    const o = of({ ambito: "privada", bytesOfrecidos: 100, cuentaId: "dueno" });
    expect(puedeServirOferta(o, { cuentaId: "otro" })).toBe(false);
    expect(puedeServirOferta(o, { cuentaId: "dueno" })).toBe(true);
    expect(puedeServirOferta(o, { cuentaId: "dueno" }, { usoBytes: 100 })).toBe(false);
  });

  it("grupo y comunidad exigen pertenencia exacta", () => {
    const g = of({ ambito: "grupo", grupoId: "g1", bytesOfrecidos: 100 });
    expect(puedeServirOferta(g, { cuentaId: "x", grupos: ["g1"] })).toBe(true);
    expect(puedeServirOferta(g, { cuentaId: "x", grupos: ["g1", "g2"] })).toBe(true);
    expect(puedeServirOferta(g, { cuentaId: "x", grupos: ["g2"] })).toBe(false);
    expect(puedeServirOferta(g, { cuentaId: "x" })).toBe(false);

    const c = of({ ambito: "comunidad", comunidadId: "c1", bytesOfrecidos: 100 });
    expect(puedeServirOferta(c, { cuentaId: "x", comunidades: ["c1"] })).toBe(true);
    expect(puedeServirOferta(c, { cuentaId: "x", comunidades: ["c1", "c2"] })).toBe(true);
    expect(puedeServirOferta(c, { cuentaId: "x", comunidades: ["c2"] })).toBe(false);
    expect(puedeServirOferta(c, { cuentaId: "x" })).toBe(false);
  });

  it("pública sirve a cualquiera con capacidad disponible", () => {
    const p = of({ ambito: "publica", bytesOfrecidos: 100, topeBytes: 100 });
    expect(puedeServirOferta(p, { cuentaId: "quien-sea" })).toBe(true);
    expect(puedeServirOferta(p, { cuentaId: "otro" }, { usoBytes: 50 })).toBe(true);
    expect(puedeServirOferta(p, { cuentaId: "otro" }, { usoBytes: 100 })).toBe(false);
  });
});

describe("oferta · creación: apagada por defecto y validaciones", () => {
  it("nace apagada aunque se pasen bytes y dueño sin activa:true", () => {
    const o = crearOfertaAlmacen({ cuentaId: "c1", bytesOfrecidos: 1000 });
    expect(o.activa).toBe(false);
  });

  it("activa:true sin cuentaId ni bytes queda apagada", () => {
    expect(crearOfertaAlmacen({ activa: true }).activa).toBe(false);
    expect(crearOfertaAlmacen({ activa: true, cuentaId: "c1" }).activa).toBe(false);
    expect(crearOfertaAlmacen({ activa: true, bytesOfrecidos: 100 }).activa).toBe(false);
  });

  it("sanea ambito inválido a privada", () => {
    expect(crearOfertaAlmacen({ ambito: "inventado" as AmbitoOferta }).ambito).toBe("privada");
    expect(crearOfertaAlmacen({ ambito: "" as AmbitoOferta }).ambito).toBe("privada");
  });

  it("sanea cuando inválido a siempre", () => {
    expect(crearOfertaAlmacen({ cuando: "inventado" as CuandoOferta }).cuando).toBe("siempre");
    expect(crearOfertaAlmacen({ cuando: "" as CuandoOferta }).cuando).toBe("siempre");
  });

  it("recorta bytesOfrecidos a topeBytes y sanea negativos/NaN", () => {
    const o = crearOfertaAlmacen({ bytesOfrecidos: 100, topeBytes: 60 });
    expect([o.bytesOfrecidos, o.topeBytes]).toEqual([60, 60]);
    const raro = crearOfertaAlmacen({ bytesOfrecidos: -5, topeBytes: Number.NaN });
    expect([raro.bytesOfrecidos, raro.topeBytes, raro.activa]).toEqual([0, 0, false]);
  });

  it("grupo sin grupoId y comunidad sin comunidadId caen a privada", () => {
    expect(crearOfertaAlmacen({ ambito: "grupo", cuentaId: "c1", bytesOfrecidos: 100, activa: true }).ambito).toBe("privada");
    expect(crearOfertaAlmacen({ ambito: "comunidad", cuentaId: "c1", bytesOfrecidos: 100, activa: true }).ambito).toBe("privada");
  });

  it("ventana solo incluye desdeMs/hastaMs cuando cuando==='ventana'", () => {
    const siempre = crearOfertaAlmacen({ cuando: "siempre", desdeMs: 100, hastaMs: 200 });
    expect("desdeMs" in siempre).toBe(false);
    expect("hastaMs" in siempre).toBe(false);
    const aMano = crearOfertaAlmacen({ cuando: "a-mano", desdeMs: 100, hastaMs: 200 });
    expect("desdeMs" in aMano).toBe(false);
    expect("hastaMs" in aMano).toBe(false);
    const ventana = crearOfertaAlmacen({ cuando: "ventana", desdeMs: 100, hastaMs: 200 });
    expect(ventana.desdeMs).toBe(100);
    expect(ventana.hastaMs).toBe(200);
  });
});

describe("oferta · etiquetas en español para la interfaz", () => {
  it("devuelve etiquetas correctas para todos los ámbitos", () => {
    expect(etiquetaAmbito("privada")).toBe("Privada (solo mi cuenta)");
    expect(etiquetaAmbito("grupo")).toBe("Grupo");
    expect(etiquetaAmbito("comunidad")).toBe("Comunidad");
    expect(etiquetaAmbito("publica")).toBe("Pública");
  });

  it("ámbito desconocido cae a etiqueta privada", () => {
    expect(etiquetaAmbito("inventado" as AmbitoOferta)).toBe("Privada (solo mi cuenta)");
  });
});

describe("oferta · patrón de anuncio como capacidad de neurona (integración capacidades-nodo)", () => {
  it("la oferta se serializa como parte de la ficha del nodo (capacidad por malla)", () => {
    const o = of({ ambito: "publica", bytesOfrecidos: 50_000_000_000, topeBytes: 50_000_000_000 });
    expect(o.activa).toBe(true);
    expect(o.ambito).toBe("publica");
    expect(o.bytesOfrecidos).toBeGreaterThan(0);
    expect(o.topeBytes).toBeGreaterThan(0);
  });

  it("oferta privada no se anuncia públicamente (solo cuenta)", () => {
    const o = of({ ambito: "privada" });
    expect(o.ambito).toBe("privada");
    expect(puedeServirOferta(o, { cuentaId: "otra" })).toBe(false);
    expect(puedeServirOferta(o, { cuentaId: "cuenta-1" })).toBe(true);
  });

  it("oferta de grupo/comunidad requiere pertenencia verificable", () => {
    const g = of({ ambito: "grupo", grupoId: "g1" });
    expect(puedeServirOferta(g, { cuentaId: "x", grupos: ["g1"] })).toBe(true);
    expect(puedeServirOferta(g, { cuentaId: "x", grupos: [] })).toBe(false);
  });

  it("patrón internet-compartido: pública con tope sirve a cualquiera hasta agotar", () => {
    const p = of({ ambito: "publica", bytesOfrecidos: 100, topeBytes: 50 });
    expect(puedeServirOferta(p, { cuentaId: "cualquiera" })).toBe(true);
    expect(puedeServirOferta(p, { cuentaId: "cualquiera" }, { usoBytes: 49 })).toBe(true);
    expect(puedeServirOferta(p, { cuentaId: "cualquiera" }, { usoBytes: 50 })).toBe(false);
  });
});
=======
describe("oferta · se anuncia como las demás capacidades", () => {
  it("sin oferta activa no hay campo; con ella viaja normalizada", () => {
    expect("ofertaAlmacen" in crearFichaNodo({ nodoId: "n1", medio: "mac" })).toBe(false);
    const ficha = crearFichaNodo({ nodoId: "n1", medio: "mac", ofertaAlmacen: of({ ambito: "publica" }) });
    expect([ficha.ofertaAlmacen?.ambito, ficha.ofertaAlmacen?.activa]).toEqual(["publica", true]);
    expect(normalizarOfertaAlmacen(ficha.ofertaAlmacen)?.bytesOfrecidos).toBe(50_000_000_000);
    expect(resumenRed([ficha]).conAlmacen).toBe(1);
  });

  it("la apagada o la basura no se anuncia", () => {
    expect("ofertaAlmacen" in crearFichaNodo({ nodoId: "n2", medio: "linux", ofertaAlmacen: crearOfertaAlmacen() })).toBe(false);
    expect(normalizarOfertaAlmacen({ activa: true, cuentaId: "c", ambito: "inventado", bytesOfrecidos: 5 })).toBeUndefined();
  });

  it("la línea LoRa lleva la oferta activa sin pasar de 200 bytes", () => {
    const linea = fichaCompacta(crearFichaNodo({ nodoId: "nodo-mac", medio: "mac", ofertaAlmacen: of({ ambito: "grupo", grupoId: "g1" }) }));
    expect(linea).toContain("|og");
    expect(new TextEncoder().encode(linea).length).toBeLessThanOrEqual(200);
  });

  it("no anuncia ni cuenta una oferta fuera de su ventana", () => {
    const vencida = crearFichaNodo({
      nodoId: "nodo-vencido",
      medio: "linux",
      ofertaAlmacen: of({ cuando: "ventana", desdeMs: 100, hastaMs: 200 }),
    });
    expect(fichaCompacta(vencida, 201)).not.toContain("|o");
    expect(resumenRed([vencida], 201).conAlmacen).toBe(0);
    expect(capacidadesNodoToOfertaNeurona(vencida, 201).almacen.prestaMb).toBe(0);
    expect(fichaCompacta(vencida, 150)).toContain("|op50");
    expect(resumenRed([vencida], 150).conAlmacen).toBe(1);
  });

  it("traduce la oferta a la bolsa de recursos con su público y sus bytes", () => {
    const ficha = crearFichaNodo({
      nodoId: "nodo-grupo",
      medio: "mac",
      almacen: ["/datos"],
      ofertaAlmacen: of({
        ambito: "grupo",
        grupoId: "g1",
        bytesOfrecidos: 2_000_000_000,
        topeBytes: 2_000_000_000,
      }),
    });
    const oferta = capacidadesNodoToOfertaNeurona(ficha, AHORA);
    expect(oferta.cuentaId).toBe("cuenta-1");
    expect(oferta.almacen.prestaMb).toBe(1907);
    expect(oferta.almacen.volumenes).toEqual(["/datos"]);
    expect([oferta.presta.cuenta, oferta.presta.publico, oferta.presta.grupos])
      .toEqual([true, false, ["g1"]]);
    expect(oferta.presta.topes.discoMb).toBe(1907);
  });
});
>>>>>>> 10c34d118 (salvavidas · ALC1125Fb-d1: trabajo del agente antes de las puertas (tsc / vitest))
