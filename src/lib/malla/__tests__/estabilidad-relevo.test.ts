import { afterEach, describe, expect, it } from "vitest";
import { ASENTAR_MS, CLAVE_ESTABILIDAD, PROBADA_MS, RegistroEstabilidad, VIDA_MEDIA_MS } from "@/lib/malla/relevo/estabilidad";
import { elegirRuta } from "@/lib/malla/relevo/ruta";
import { RedPrueba, sobreDe } from "./ayudas-relevo";

const PASO = 2_000;
/** Reloj de mentira: mira las vecinas cada 2 s, como la app. */
function reloj(r: RegistroEstabilidad) {
  let t = 1_000_000;
  return {
    ahora: () => t,
    saltar: (ms: number) => void (t += ms),
    mirar(vecinas: string[], ms: number): string[] {
      const cortes: string[] = [];
      for (const fin = t + ms; t < fin; ) cortes.push(...r.observar(new Set(vecinas), (t += PASO)));
      return cortes;
    },
  };
}
function almacen(inicial?: string) {
  const m = new Map<string, string>(inicial === undefined ? [] : [[CLAVE_ESTABILIDAD, inicial]]);
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
}

describe("RegistroEstabilidad", () => {
  it("una vecina que se corta pesa más que otra que aguanta, y el corte se va olvidando", () => {
    const r = new RegistroEstabilidad();
    const c = reloj(r);
    c.mirar(["fija", "movil"], PROBADA_MS + PASO); // la primera mirada no suma tiempo
    expect(r.peso("fija", c.ahora())).toBe(1);
    expect(c.mirar(["fija"], 30_000)).toEqual(["movil"]);
    const recien = r.peso("movil", c.ahora());
    expect(recien).toBeGreaterThan(1.2);
    expect(r.peso("movil", c.ahora() + VIDA_MEDIA_MS) - 1).toBeCloseTo((recien - 1) / 2, 5);
    expect(r.peso("fija", c.ahora())).toBe(1);
  });

  it("una vecina nueva pesa algo más que una probada, y el peso tiene tope", () => {
    const r = new RegistroEstabilidad();
    const c = reloj(r);
    expect(r.peso("nueva", c.ahora())).toBeCloseTo(1.15);
    for (let i = 0; i < 20; i++) {
      c.mirar(["fija", "movil"], 10_000);
      c.mirar(["fija"], 20_000);
    }
    expect(r.peso("movil", c.ahora())).toBe(3);
  });

  it("no culpa a nadie si caen varias a la vez, aunque no en el mismo instante", () => {
    const r = new RegistroEstabilidad();
    const c = reloj(r);
    c.mirar(["a", "b", "cable"], 60_000);
    expect([...c.mirar(["b", "cable"], 6_000), ...c.mirar(["cable"], 60_000)]).toEqual([]);
  });

  it("no culpa a nadie si me quedo sin red, si estuve suspendida o si vuelve enseguida", () => {
    const r = new RegistroEstabilidad();
    const c = reloj(r);
    c.mirar(["a"], 60_000);
    expect(c.mirar([], 60_000)).toEqual([]);
    c.mirar(["a", "b"], 60_000);
    c.saltar(10 * 60_000);
    expect(c.mirar(["b"], 60_000)).toEqual([]);
    c.mirar(["a", "b"], 60_000);
    expect([...c.mirar(["b"], ASENTAR_MS - 4_000), ...c.mirar(["a", "b"], 60_000)]).toEqual([]);
  });

  it("recuerda los cortes al volver a abrir y no se rompe con un historial dañado", () => {
    const g = almacen();
    const r = new RegistroEstabilidad(g);
    const c = reloj(r);
    c.mirar(["a", "b"], 60_000);
    c.mirar(["b"], 30_000);
    expect(new RegistroEstabilidad(g).peso("a", c.ahora())).toBeCloseTo(r.peso("a", c.ahora()), 5);
    for (const malo of ["{", "null", '{"a":null,"b":{"cortes":"x"}}']) expect(new RegistroEstabilidad(almacen(malo)).peso("a", 1)).toBeCloseTo(1.15);
  });
});

describe("el puente se elige también por estabilidad", () => {
  const tramo = (ms: number) => [{ carril: "cuenta", kbps: 100_000, rttMs: ms }];
  it("con costes parecidos gana el estable; uno inestable mucho más rápido, o el único, se usa", () => {
    const estable = { relevo: "B", tramos: tramo(120), peso: 1 };
    const inestable = { relevo: "D", tramos: tramo(100), peso: 2 };
    expect(elegirRuta([inestable, estable], null).ruta?.relevo).toBe("B");
    expect(elegirRuta([{ ...inestable, tramos: tramo(5) }, estable], null).ruta?.relevo).toBe("D");
    expect(elegirRuta([inestable], null).ruta?.relevo).toBe("D");
    // El coste que se enseña y marca las esperas sigue siendo el tiempo real.
    expect(elegirRuta([inestable], null).ruta?.costeMs).toBeLessThan(130);
  });
  it("si el puente en uso se vuelve inestable, se cambia al otro; el directo gana siempre", () => {
    const b = { relevo: "B", tramos: tramo(100), peso: 2 };
    const d = { relevo: "D", tramos: tramo(110), peso: 1 };
    expect(elegirRuta([b, d], { relevo: "B" })).toMatchObject({ motivo: "mejor", ruta: { relevo: "D" } });
    expect(elegirRuta([d, { relevo: null, tramos: tramo(900) }], null).ruta?.relevo).toBeNull();
  });

  let red: RedPrueba;
  afterEach(() => red?.parar());
  it("con el motor real: va por el estable y, si ese se cae, por el otro, sin perder el mensaje", async () => {
    red = new RedPrueba();
    const A = await red.neurona("A", "Mac");
    await red.neurona("B", "Teléfono");
    await red.neurona("D", "Maggabox");
    const C = await red.neurona("C", "Tableta");
    red.estabilidad.set("B", 2.5);
    for (const [x, ms] of [["B", 20], ["D", 30]] as const) {
      red.unir("A", x, "cuenta", 50_000, ms);
      red.unir(x, "C", "cuenta", 50_000, ms);
    }
    await red.asentar();
    expect((await A.motor.enviarMensaje("C", sobreDe("e1", "uno"))).relevo).toBe("D");
    red.cortar("A", "D");
    expect((await A.motor.enviarMensaje("C", sobreDe("e2", "dos"))).relevo).toBe("B");
    expect(C.recibidos.map((m) => m.sobre.id)).toEqual(["e1", "e2"]);
  });
});
