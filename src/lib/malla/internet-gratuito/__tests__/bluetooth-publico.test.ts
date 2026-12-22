import { describe, expect, it } from "vitest";
import type { EnlaceBleNativo, EstadoBleNativo, VecinoBleNativo } from "@/lib/malla/bluetooth-directo";
import { leerEstadoBle } from "@/lib/malla/bluetooth-directo";
import { ESPERA_PRIVADO_MS, crearRegistroBlePublico, planBlePublico } from "../bluetooth-publico";

const T0 = 1_000_000;
const vecino = (x: Partial<VecinoBleNativo> & { id: string }): VecinoBleNativo =>
  ({ nombre: null, propia: false, servidor: true, rssi: -60, neurona: null, enlace: null, visto_hace_ms: 1_000, ...x }) as VecinoBleNativo;
const enlace = (x: Partial<EnlaceBleNativo> & { id: string }): EnlaceBleNativo =>
  ({ rol: "central", vecino: null, neurona: null, abierto_hace_ms: 1_000, ...x }) as EnlaceBleNativo;
const estado = (x: Partial<EstadoBleNativo>): EstadoBleNativo => {
  const base = leerEstadoBle({ disponible: true, activo: true, radio: "encendida", roles: ["central", "periferico"], vecinos: [], enlaces: [] });
  if (!base) throw new Error("estado base ilegible");
  return { ...base, ...x };
};
const plan = (p: Partial<Parameters<typeof planBlePublico>[0]>) =>
  planBlePublico({ estado: estado({}), registro: crearRegistroBlePublico(), activo: true, necesita: true, contesta: () => false, fracasos: 0, ultimoIntento: -Infinity, ahora: T0, ...p });

describe("cuándo conectar por Bluetooth para internet público", () => {
  it("conecta con la ajena que mejor se oye, solo si este aparato lo necesita", () => {
    const e = estado({ vecinos: [vecino({ id: "lejos", rssi: -80 }), vecino({ id: "cerca", rssi: -50 }), vecino({ id: "mia", propia: true, rssi: -30 })] });
    expect(plan({ estado: e }).abrir).toBe("cerca");
    expect(plan({ estado: e, necesita: false }).abrir).toBeNull();
    expect(plan({ estado: e, activo: false }).abrir).toBeNull();
    expect(plan({ estado: { ...e, radio: "apagada" as EstadoBleNativo["radio"] } }).abrir).toBeNull();
    expect(plan({ estado: { ...e, roles: ["periferico"] as EstadoBleNativo["roles"] } }).abrir).toBeNull();
  });

  it("no insiste con quien ya probó ni con quien se oye mal, está ligada o hace rato que calla", () => {
    const registro = crearRegistroBlePublico();
    registro.abriendo("ya", T0 - 60_000);
    const e = estado({
      vecinos: [vecino({ id: "ya" }), vecino({ id: "debil", rssi: -95 }), vecino({ id: "vieja", visto_hace_ms: 60_000 }), vecino({ id: "cuenta", neurona: "n1" }), vecino({ id: "abierta", enlace: "e1" })],
    });
    expect(plan({ estado: e, registro }).abrir).toBeNull();
    expect(plan({ estado: e, registro, ahora: T0 + 31 * 60_000 }).abrir).toBe("ya");
  });

  it("espera cada vez más si nadie contesta", () => {
    const e = estado({ vecinos: [vecino({ id: "a" })] });
    expect(plan({ estado: e, ultimoIntento: T0 - 61_000 }).abrir).toBe("a");
    expect(plan({ estado: e, fracasos: 3, ultimoIntento: T0 - 61_000 }).abrir).toBeNull();
    expect(plan({ estado: e, fracasos: 30, ultimoIntento: T0 - 16 * 60_000 }).abrir).toBe("a");
  });

  it("deja sitio a las neuronas de la cuenta y cierra solo lo que abrió este aparato", () => {
    const registro = crearRegistroBlePublico();
    registro.abriendo("ajena", T0);
    const mia = enlace({ id: "e-mio", vecino: "ajena" });
    const suya = enlace({ id: "e-suyo", rol: "periferico" });
    registro.marcar("e-suyo");
    const privados = (n: number) => Array.from({ length: n }, (_, i) => enlace({ id: `p${i}`, neurona: `n${i}` }));
    expect(plan({ registro, estado: estado({ enlaces: [mia, suya] }), contesta: () => true }).cerrar).toEqual([]);
    expect(plan({ registro, estado: estado({ enlaces: [mia, suya, ...privados(3)] }), contesta: () => true }).cerrar).toEqual(["e-mio"]);
    expect(plan({ registro, estado: estado({ enlaces: [mia, suya] }), activo: false }).cerrar).toEqual(["e-mio"]);
    expect(plan({ registro, estado: estado({ enlaces: [{ ...mia, abierto_hace_ms: 50_000 }, suya] }) }).cerrar).toEqual(["e-mio"]);
    expect(plan({ estado: estado({ vecinos: [vecino({ id: "a" })], enlaces: privados(4) }) }).abrir).toBeNull();
  });
});

describe("en un enlace público el motor privado calla", () => {
  it("calla en lo que abrió este aparato y en lo marcado; con el internet gratuito apagado, nada cambia", () => {
    const r = crearRegistroBlePublico();
    r.abriendo("ajena", T0);
    r.marcar("e2");
    expect(r.reservado(enlace({ id: "e1", vecino: "ajena" }), true, T0)).toBe(true);
    expect(r.reservado(enlace({ id: "e2", rol: "periferico", abierto_hace_ms: 60_000 }), true, T0)).toBe(true);
    expect(r.reservado(enlace({ id: "e1", vecino: "ajena" }), false, T0)).toBe(false);
    expect(r.reservado(enlace({ id: "e3", vecino: "otra" }), true, T0)).toBe(false);
  });

  it("a quien se conecta le da un momento para decir si viene por internet público", () => {
    const r = crearRegistroBlePublico();
    const e = enlace({ id: "e1", rol: "periferico", abierto_hace_ms: 500 });
    expect(r.reservado(e, true, T0)).toBe(true);
    // La misma foto de la app, ya vieja: cuenta el tiempo de verdad.
    expect(r.reservado(e, true, T0 + ESPERA_PRIVADO_MS)).toBe(false);
  });

  it("si resulta ser de la cuenta, vuelve al motor privado", () => {
    const r = crearRegistroBlePublico();
    r.abriendo("v1", T0);
    r.marcar("e1");
    const e = enlace({ id: "e1", vecino: "v1" });
    r.podar(estado({ enlaces: [e], vecinos: [vecino({ id: "v1", propia: true, enlace: "e1" })] }), T0);
    expect(r.reservado(e, true, T0)).toBe(false);
    r.marcar("e9");
    r.podar(estado({}), T0);
    expect(r.esPublico(enlace({ id: "e9" }))).toBe(false);
  });
});
