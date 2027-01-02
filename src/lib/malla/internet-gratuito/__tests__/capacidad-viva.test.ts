import { describe, expect, it } from "vitest";
import { crearCapacidadViva } from "../capacidad-viva";
import { crearEnlaceGratuito } from "../enlace-puerta";
import { GRATUITO_APAGADO } from "../ajustes";
import { limiteAntena, type Antena } from "../limites-antena";

const KB = 1000 / 8;

/**
 * Una casa con una conexión de `casaKbps` y una sola cola, como la de un router: lo que no cabe espera y retrasa a todos.
 * La malla pide siempre todo lo que su límite le deja; la casa, lo que diga `casaPide`.
 */
function casa(o: { casaKbps: number; antena?: Antena; ruido?: () => number; manualKbps?: number; pideMalla?: () => number; retrasoBase?: number; conInternet?: boolean; tarde?: () => number; aLaVista?: () => boolean }) {
  let t = 0;
  let cola = 0;
  let casaPide = 0;
  let base = o.retrasoBase ?? 30;
  let mallaKb = 0;
  let casaKb = 0;
  const limite = (antena: Antena) => limiteAntena({ antena, capacidadKbps: viva.kbps(antena), manualKbps: o.manualKbps, gama: "baja", bateria: null, cargando: true, bateriaMin: 0.3 });
  const antena = o.antena ?? "wifi";
  const pasar = (ms: number): void => {
    for (let i = 0; i < ms; i += 50) {
      const malla = Math.min(limite(antena).mallaKbps, o.pideMalla?.() ?? Infinity) * 0.05;
      const suma = malla + casaPide * 0.05;
      const cabe = o.casaKbps * 0.05;
      cola = Math.min(o.casaKbps * 0.3, Math.max(0, cola + suma - cabe)); // hasta 300 ms de cola, y lo demás se pierde
      const parte = Math.min(1, cabe / Math.max(suma, 1e-9));
      mallaKb += malla * parte;
      casaKb += casaPide * 0.05 * parte;
      if (malla > 0) viva.contar(antena, "ofrecido", malla * KB);
      t += 50;
    }
  };
  const viva = crearCapacidadViva({
    limite,
    retraso: async () => (o.conInternet === false ? null : (o.ruido?.() ?? base) + (cola / o.casaKbps) * 1000),
    aLaVista: o.aLaVista,
    ahora: () => t,
    esperar: async (ms) => {
      pasar(ms + (o.tarde?.() ?? 0));
      await new Promise((r) => setImmediate(r));
      if (t > hasta) await new Promise<void>((r) => (seguir = r));
    },
  });
  let hasta = 0;
  let seguir: (() => void) | null = null;
  return {
    viva,
    limite: () => limite(antena).mallaKbps,
    casa: (kbps: number) => void (casaPide = kbps),
    otroRetraso: (ms: number) => void (base = ms),
    /** Deja pasar `s` segundos y dice qué se llevó cada una, en kb/s de media. */
    async pasan(s: number) {
      const t0 = t;
      hasta = t + s * 1000;
      mallaKb = casaKb = 0;
      if (seguir) {
        const x = seguir;
        seguir = null;
        x();
      } else viva.contar(antena, "ofrecido", 1);
      while (!seguir && t <= hasta) await new Promise((r) => setImmediate(r));
      return { malla: mallaKb / ((t - t0) / 1000), casa: casaKb / ((t - t0) / 1000) };
    },
  };
}

describe("capacidad viva de cada antena (INT1222-X)", () => {
  it("empieza en lo que se supone sin medir y sube mientras hay sitio", async () => {
    const c = casa({ casaKbps: 100_000 });
    c.viva.anotar(30);
    expect(c.viva.kbps("wifi")).toBeNull();
    expect(c.limite()).toBe(4_000);
    await c.pasan(30);
    expect(c.limite()).toBeGreaterThan(20_000);
  });

  it("no pasa de lo que da la casa, y no se queda llenándola", async () => {
    const c = casa({ casaKbps: 12_000 });
    c.viva.anotar(30);
    await c.pasan(60);
    const { malla } = await c.pasan(300);
    expect(malla).toBeGreaterThan(6_000);
    expect(malla).toBeLessThan(11_000);
  });

  it("primero la casa: cede en segundos, nunca se queda en cero, y vuelve cuando se despeja", async () => {
    const c = casa({ casaKbps: 20_000 });
    c.viva.anotar(30);
    await c.pasan(60);
    const antes = c.limite();
    c.casa(20_000);
    await c.pasan(30);
    const con = await c.pasan(60);
    expect(con.casa).toBeGreaterThan(18_000);
    expect(con.malla).toBeLessThan(2_000);
    expect(c.limite()).toBeGreaterThanOrEqual(250);
    c.casa(0);
    await c.pasan(60);
    expect(c.limite()).toBeGreaterThan(antes / 2);
  });

  it("si nadie llena el límite, no sube: no se sabe si cabría más", async () => {
    const c = casa({ casaKbps: 100_000, pideMalla: () => 1_500 });
    c.viva.anotar(30);
    await c.pasan(60);
    expect(c.limite()).toBe(4_000);
  });

  it("un tope escrito a mano manda, y mientras tanto no se inventa capacidad", async () => {
    const c = casa({ casaKbps: 100_000, manualKbps: 1_000 });
    c.viva.anotar(30);
    await c.pasan(60);
    expect(c.limite()).toBe(1_000);
    expect(c.viva.kbps("wifi")).toBeNull();
  });

  it("sin internet propio también aprende: si llega por la antena, es que cabe", async () => {
    const c = casa({ casaKbps: 100_000, conInternet: false });
    await c.pasan(30);
    expect(c.limite()).toBeGreaterThan(20_000);
  });

  it("un aparato que va justo baja, aunque la conexión esté libre; escondido, sus relojes no cuentan", async () => {
    const justo = casa({ casaKbps: 100_000, tarde: () => 900 });
    justo.viva.anotar(30);
    await justo.pasan(40);
    expect(justo.limite()).toBeLessThan(1_000);
    const escondido = casa({ casaKbps: 100_000, tarde: () => 900, aLaVista: () => false });
    escondido.viva.anotar(30);
    await escondido.pasan(40);
    expect(escondido.limite()).toBeGreaterThan(4_000);
  });

  // INT1222-AE · Medido el 2-1-2027: una casa que contesta a destiempo hundió el Bluetooth de 60 a 3 kb/s, y la descarga con él.
  const CASA_REAL = [213, 790, 150, 1285, 320, 96, 640, 21, 410, 980, 180, 260];
  const aDestiempo = () => {
    let n = 0;
    return () => CASA_REAL[n++ % CASA_REAL.length];
  };
  it("lo poco que cabe por Bluetooth no llena una casa: que internet conteste a destiempo no lo frena", async () => {
    const c = casa({ casaKbps: 20_000, antena: "bluetooth", ruido: aDestiempo(), pideMalla: () => 180 });
    c.viva.anotar(21);
    expect(c.limite()).toBe(60);
    await c.pasan(60);
    expect(c.limite()).toBeGreaterThan(180);
    const { malla } = await c.pasan(300);
    expect(malla).toBeGreaterThan(170);
  });

  it("pero si el que va justo es el aparato, el Bluetooth también baja", async () => {
    const c = casa({ casaKbps: 20_000, antena: "bluetooth", tarde: () => 900 });
    c.viva.anotar(30);
    await c.pasan(40);
    expect(c.limite()).toBeLessThan(10);
  });

  it("y una antena que sí puede llenar la casa sigue cediendo igual con esa misma casa", async () => {
    const c = casa({ casaKbps: 20_000, ruido: aDestiempo() });
    c.viva.anotar(21);
    await c.pasan(120);
    expect(c.limite()).toBeLessThan(1_000);
  });

  it("una respuesta lenta suelta no baja nada", async () => {
    let n = 0;
    let t = 0;
    const viva = crearCapacidadViva({ limite: () => ({ propioKbps: 4_000, motivo: "ok" }), retraso: async () => (++n % 3 ? 30 : 400), ahora: () => t, esperar: async (ms) => { t += ms; if (n < 30) viva.contar("wifi", "ofrecido", 1_000); } });
    viva.anotar(30);
    viva.contar("wifi", "ofrecido", 1_000);
    for (let i = 0; i < 300; i++) await Promise.resolve();
    expect(n).toBeGreaterThan(20);
    expect(viva.kbps("wifi")).toBeNull();
  });

  it("en otra red se empieza de nuevo", async () => {
    const c = casa({ casaKbps: 100_000 });
    c.viva.anotar(30);
    await c.pasan(30);
    c.viva.olvidar();
    expect(c.limite()).toBe(4_000);
  });

  it("si esta red tarda más que antes, a los diez minutos eso es lo normal y vuelve a subir", async () => {
    const c = casa({ casaKbps: 100_000 });
    c.viva.anotar(30);
    await c.pasan(12);
    c.otroRetraso(120);
    await c.pasan(120);
    expect(c.limite()).toBeLessThan(1_000);
    await c.pasan(900);
    expect(c.limite()).toBeGreaterThan(4_000);
  });

  it("sin tráfico deja de medir", async () => {
    let t = 0;
    let medidas = 0;
    const viva = crearCapacidadViva({ limite: () => ({ propioKbps: 4_000, motivo: "ok" }), retraso: async () => (medidas++, 30), ahora: () => t, esperar: async (ms) => void (t += ms) });
    viva.contar("wifi", "ofrecido", 100);
    for (let i = 0; i < 200; i++) await Promise.resolve();
    expect(medidas).toBeLessThanOrEqual(4);
  });

  it("vale para los dos sentidos: lo que se aprende al dar sube también lo que se puede usar", async () => {
    // Reloj de mentira con dos que esperan a la vez: el ritmo de los envíos y las medidas.
    let t = 0;
    const duermen: { en: number; seguir: () => void }[] = [];
    const e = crearEnlaceGratuito({
      ajustes: () => ({ ...GRATUITO_APAGADO, terminos: { version: 1, en: 1 } }),
      declarada: () => false, fisico: () => ({ bateria: null, cargando: true }), conInternet: () => true,
      mbGastados: () => 0, antenaDe: () => "wifi", entorno: () => ({}),
      retraso: async () => 30, ahora: () => t, esperar: (ms) => new Promise((seguir) => void duermen.push({ en: t + ms, seguir })),
    });
    e.anotarRetraso(30);
    void (async () => { while (t < 30_000) await e.ritmo("v", "ofrecido", 8_192); })();
    while (t < 30_000) {
      await new Promise((r) => setImmediate(r));
      const x = duermen.splice(duermen.reduce((a, d, i) => (d.en < duermen[a].en ? i : a), 0), 1)[0];
      t = Math.max(t, x.en);
      x.seguir();
    }
    const [l] = e.limites(["wifi"]);
    expect(l.mallaKbps).toBeGreaterThan(4_000);
    expect(l.propioKbps).toBe(l.mallaKbps);
    e.otraRed();
    expect(e.limites(["wifi"])[0].mallaKbps).toBe(4_000);
  });
});
