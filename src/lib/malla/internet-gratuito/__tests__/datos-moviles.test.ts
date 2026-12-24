import { describe, expect, it } from "vitest";
import { avisosDatos } from "../avisos-datos";
import { anotarLectura, barras, contarCompartido, gastado, inicioPeriodo, podar, registroVacio, sanearRegistro, textoDatos, type LecturaMoviles } from "../datos-moviles";
import { CLAVE_DATOS_MOVILES, crearMedidorDatos } from "../medidor-datos";

const HORA = 3_600_000;
const MB = 1024 ** 2;
const mediodia = new Date(2026, 11, 24, 12, 0).getTime();
const lectura = (x: Partial<LecturaMoviles>): LecturaMoviles => ({ movil: true, encendidos: true, en: mediodia, arranque: mediodia - 50 * HORA, aparato: 0, tramos: null, ...x });

describe("lo gastado, hora a hora", () => {
  it("lo del teléfono entero se cuenta desde la primera lectura y sigue tras un reinicio", () => {
    const r = registroVacio();
    anotarLectura(r, lectura({ aparato: 900 * MB }));
    expect(gastado(r, "aparato", "dia", mediodia)).toBe(0);
    anotarLectura(r, lectura({ en: mediodia + HORA, aparato: 910 * MB }));
    expect(gastado(r, "aparato", "dia", mediodia + HORA)).toBe(10 * MB);
    // Reinicio: el total de Android vuelve a cero.
    anotarLectura(r, lectura({ en: mediodia + 2 * HORA, arranque: mediodia + 1.5 * HORA, aparato: 3 * MB }));
    expect(gastado(r, "aparato", "dia", mediodia + 2 * HORA)).toBe(13 * MB);
  });
  it("la misma lectura dos veces no suma dos veces", () => {
    const r = registroVacio();
    anotarLectura(r, lectura({ aparato: 0 }));
    const l = lectura({ en: mediodia + HORA, aparato: 5 * MB, tramos: [[mediodia - HORA, mediodia + HORA, 4 * MB]] });
    expect(anotarLectura(r, l)).toBe(true);
    expect(anotarLectura(r, l)).toBe(false);
    anotarLectura(r, { ...l, en: mediodia + HORA + 60_000 });
    expect(gastado(r, "aparato", "dia", mediodia + 2 * HORA)).toBe(5 * MB);
    expect(gastado(r, "starseed", "dia", mediodia + 2 * HORA)).toBe(4 * MB);
  });
  it("lo que Android ya olvidó no se borra", () => {
    const r = registroVacio();
    const viejo = mediodia - 9 * 24 * HORA;
    anotarLectura(r, lectura({ en: viejo + HORA, tramos: [[viejo, viejo + HORA, 7 * MB]] }));
    anotarLectura(r, lectura({ en: mediodia, tramos: [] }));
    expect(barras(r, "mes", mediodia).reduce((a, b) => a + b.starseed, 0)).toBe(7 * MB);
  });
  it("cada cuenta incluye a la anterior y las barras dan las partes que se suman", () => {
    const r = registroVacio();
    contarCompartido(r, 3 * MB, mediodia);
    anotarLectura(r, lectura({ aparato: 0 }));
    // Android va por detrás: aún no ha visto lo compartido.
    expect(gastado(r, "aparato", "dia", mediodia)).toBe(3 * MB);
    anotarLectura(r, lectura({ en: mediodia + HORA, aparato: 20 * MB, tramos: [[mediodia, mediodia + HORA, 8 * MB]] }));
    const hoy = barras(r, "hoy", mediodia + HORA);
    expect(hoy).toHaveLength(12);
    expect(hoy[6]).toMatchObject({ compartido: 3 * MB, starseed: 5 * MB, aparato: 12 * MB });
  });
  it("el día empieza a medianoche y el mes, el día 1", () => {
    const r = registroVacio();
    contarCompartido(r, 2 * MB, inicioPeriodo("dia", mediodia) - HORA);
    contarCompartido(r, 1 * MB, mediodia);
    contarCompartido(r, 9 * MB, inicioPeriodo("mes", mediodia) - HORA);
    expect(gastado(r, "compartido", "dia", mediodia)).toBe(1 * MB);
    expect(gastado(r, "compartido", "mes", mediodia)).toBe(3 * MB);
    podar(r, mediodia + 40 * 24 * HORA);
    expect(Object.keys(r.horas)).toHaveLength(0);
  });
  it("lo guardado que no se entiende no rompe nada", () => {
    for (const x of [null, 3, { v: 2 }, { v: 1, horas: { a: [1, 2, 3], 5: [1, -2, 3], 6: "x" }, ultima: { en: "x" } }]) expect(sanearRegistro(x)).toEqual(registroVacio());
    expect(textoDatos(0)).toBe("0 MB");
    expect(textoDatos(1500 * MB)).toBe("1,5 GB");
  });
});

describe("el medidor", () => {
  it("guarda sin esperar cuando ya hay bastante, y al cerrar la vuelta", () => {
    const m = new Map<string, string>();
    const almacen = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
    const a = crearMedidorDatos({ almacen, ahora: () => mediodia });
    expect(a.cerrarVuelta()).not.toBeNull();
    expect(a.cerrarVuelta()).toBeNull();
    a.contar(MB / 2);
    expect(crearMedidorDatos({ almacen, ahora: () => mediodia }).mb("compartido", "dia")).toBe(0);
    a.contar(MB / 2);
    expect(crearMedidorDatos({ almacen, ahora: () => mediodia }).mb("compartido", "dia")).toBe(1);
    expect(m.has(CLAVE_DATOS_MOVILES)).toBe(true);
  });
});

describe("los avisos", () => {
  const medidor = () => crearMedidorDatos({ almacen: { getItem: () => null, setItem: () => undefined }, ahora: () => mediodia });
  const permiso = { kbps: 500, mb: 100, cada: "dia", cuenta: "compartido", alLlegar: "parar" } as const;
  const base = { avisar: true, movil: true, comparte: false, tope: false, permiso: null, ahora: mediodia };
  it("dice una vez al día que se usan datos móviles y que no se comparten", () => {
    const { porPrimeraVez } = medidor();
    expect(avisosDatos({ ...base, porPrimeraVez })).toMatchObject([{ id: "en-uso", texto: expect.stringContaining("no los comparte") }]);
    expect(avisosDatos({ ...base, porPrimeraVez })).toEqual([]);
    expect(avisosDatos({ ...base, ahora: mediodia + 24 * HORA, porPrimeraVez })).toHaveLength(1);
    expect(avisosDatos({ ...base, avisar: false, ahora: mediodia + 48 * HORA, porPrimeraVez })).toEqual([]);
  });
  it("al llegar al límite avisa una vez, y otra si se sube y se vuelve a llegar", () => {
    const { porPrimeraVez } = medidor();
    const e = { ...base, avisar: false, tope: true, permiso, porPrimeraVez };
    expect(avisosDatos(e)).toMatchObject([{ id: "tope", texto: expect.stringContaining("mañana") }]);
    expect(avisosDatos(e)).toEqual([]);
    expect(avisosDatos({ ...e, permiso: { ...permiso, mb: 200, alLlegar: "apagar" } })).toMatchObject([{ id: "tope", texto: expect.stringContaining("se apagó") }]);
  });
});
