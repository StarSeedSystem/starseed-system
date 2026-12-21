/**
 * relevo (REL1111I): la tabla de alcance y su caducidad, la elección de ruta con histéresis, la supresión de duplicados,
 * el sobre sellado y el motor de tres y cuatro neuronas sobre carriles en memoria (claves y firmas reales de WebCrypto).
 */
import { afterEach, describe, expect, it } from "vitest";
import { CADUCA_MS, crearAnuncio, leerAnuncio, leerClaveEc, TablaAlcance } from "@/lib/malla/relevo/tabla";
import { costeRuta, costeTramo, elegirRuta, HISTERESIS } from "@/lib/malla/relevo/ruta";
import { abrirMensaje, leerTramaDatos, MAX_SALTOS, sellarMensaje, T_DATOS, TECHO_RELEVOS, VistosAcotados, type TramaDatos } from "@/lib/malla/relevo/sobre";
import { crearEnviador, type DepsEnvio, type EnlaceDisponible } from "@/lib/malla/transporte-universal";
import { RedPrueba, sobreDe } from "./ayudas-relevo";

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function hasta(f: () => boolean, ms = 4000): Promise<boolean> {
  const fin = Date.now() + ms;
  while (!f() && Date.now() < fin) await espera(10);
  return f();
}

describe("tabla de alcance", () => {
  const anuncioDe = (n: string, vs: Array<{ n: string; r?: 0 | 1; h?: string }>, s = 1, rel = true) =>
    crearAnuncio({ yo: n, seq: s, ofrezco: rel, vecinas: vs.map((v) => ({ n: v.n, c: "ble", k: 100, l: 50, r: v.r ?? 1, ...(v.h ? { h: v.h } : {}) })) });

  it("solo acepta el anuncio de la neurona que probó el carril", () => {
    const t = new TablaAlcance();
    expect(t.registrar("B", anuncioDe("X", [{ n: "C" }]), 0)).toBe("rechazado");
    expect(t.registrar("B", anuncioDe("B", [{ n: "C" }]), 0)).toBe("nuevo");
    expect(t.relevosHacia("C", 10).map((r) => r.relevo)).toEqual(["B"]);
  });

  it("caduca, se olvida al caer el carril y un anuncio nuevo sustituye al viejo", () => {
    const t = new TablaAlcance();
    t.registrar("B", anuncioDe("B", [{ n: "C" }]), 0);
    expect(t.registrar("B", anuncioDe("B", [], 2), 1000)).toBe("cambio");
    expect(t.relevosHacia("C", 1000)).toEqual([]);
    t.registrar("B", anuncioDe("B", [{ n: "C" }], 3), 2000);
    expect(t.caducar(2000 + CADUCA_MS - 1)).toEqual([]);
    expect(t.caducar(2000 + CADUCA_MS + 1)).toEqual(["B"]);
    t.registrar("D", anuncioDe("D", [{ n: "C" }]), 0);
    expect(t.olvidar("D")).toBe(true);
    expect(t.relevosHacia("C", 0)).toEqual([]);
  });

  it("un destino que no habla relevo (app anterior) nunca es destino; un relevo que no ofrece se marca", () => {
    const t = new TablaAlcance();
    t.registrar("B", anuncioDe("B", [{ n: "VIEJA", r: 0 }, { n: "C" }], 1, false), 0);
    expect(t.relevosHacia("VIEJA", 0)).toEqual([]);
    expect(t.relevosHacia("C", 0)[0]?.ofrece).toBe(false);
    expect(t.destinos(0)).toEqual([]);
  });

  it("huellas y claves anunciadas: si dos vecinas no coinciden no se fía de ninguna", () => {
    const t = new TablaAlcance();
    t.registrar("B", anuncioDe("B", [{ n: "C", h: "id:uno" }]), 0);
    expect(t.huellaDe("C", 0)).toBe("id:uno");
    t.registrar("D", anuncioDe("D", [{ n: "C", h: "id:otra" }]), 0);
    expect(t.huellaDe("C", 0)).toBeNull();
    expect(leerClaveEc({ kty: "EC", crv: "P-256", x: "a", y: "b", d: "secreto" })).toBeNull();
    const a = leerAnuncio(JSON.parse(JSON.stringify(crearAnuncio({ yo: "B", seq: 1, ofrezco: true, clave: { kty: "EC", crv: "P-256", x: "a", y: "b" }, vecinas: [] }))));
    expect(a?.e).toEqual({ kty: "EC", crv: "P-256", x: "a", y: "b" });
  });
});

describe("elección de ruta", () => {
  const rapido = { carril: "nativo", kbps: 20_000, rttMs: 8 };
  const ble = { carril: "ble", kbps: 150, rttMs: 90 };
  it("el directo gana siempre", () => {
    const d = elegirRuta([{ relevo: "B", tramos: [rapido, rapido] }, { relevo: null, tramos: [ble] }], null);
    expect(d.ruta?.relevo).toBeNull();
    expect(d.motivo).toBe("directo");
  });
  it("histéresis: un relevo algo mejor no desplaza al actual; uno claramente mejor sí", () => {
    const b = { relevo: "B", tramos: [ble, ble] };
    const casi = { relevo: "D", tramos: [ble, { ...ble, kbps: 170 }] };
    expect(costeRuta(casi)).toBeGreaterThan(costeRuta(b) * (1 - HISTERESIS));
    expect(elegirRuta([b, casi], { relevo: "B" }).motivo).toBe("se-mantiene");
    const mucho = { relevo: "D", tramos: [rapido, rapido] };
    const d = elegirRuta([b, mucho], { relevo: "B" });
    expect(d.ruta?.relevo).toBe("D");
    expect(d.motivo).toBe("mejor");
  });
  it("vetado o caído: la siguiente; sin nada: sin ruta", () => {
    const b = { relevo: "B", tramos: [ble, ble] };
    const d = { relevo: "D", tramos: [ble, ble] };
    expect(elegirRuta([b, d], { relevo: "B" }, new Set(["B"])).motivo).toBe("vetada");
    expect(elegirRuta([d], { relevo: "B" }).motivo).toBe("caida");
    expect(elegirRuta([], { relevo: "B" }).motivo).toBe("sin-ruta");
    expect(costeTramo({ carril: "ble", kbps: null, rttMs: null })).toBeGreaterThan(costeTramo({ carril: "nativo", kbps: null, rttMs: null }));
  });
});

describe("tramas y duplicados", () => {
  const base: TramaDatos = { t: T_DATOS, v: 1, id: "x", o: "A", d: "C", r: ["A"], ttl: MAX_SALTOS, k: "m", p: "{}" };
  it("rechaza rutas que no empiezan por el origen, ttl fuera de rango y rutas largas", () => {
    expect(leerTramaDatos(base)).not.toBeNull();
    expect(leerTramaDatos({ ...base, r: ["B"] })).toBeNull();
    expect(leerTramaDatos({ ...base, ttl: 9 })).toBeNull();
    expect(leerTramaDatos({ ...base, r: ["A", "B", "D", "E", "F", "G"] })).toBeNull(); // LAB1220C: más que el techo (4 relevos)
  });
  it("VistosAcotados: una vez, con tope y edad", () => {
    const v = new VistosAcotados(2, 1000);
    expect(v.visto("a", 0)).toBe(false);
    expect(v.visto("a", 10)).toBe(true);
    v.visto("b", 20);
    v.visto("c", 30);
    expect(v.tamano).toBe(2);
    expect(v.visto("c", 2000)).toBe(false);
  });
});

describe("motor: A → B → C (misma cuenta)", () => {
  let red: RedPrueba;
  afterEach(() => red?.parar());

  it("un mensaje llega a C por B, una sola vez, con acuse sellado; B no ve el texto", async () => {
    red = new RedPrueba();
    const A = await red.neurona("A", "Mac");
    const B = await red.neurona("B", "Tableta");
    const C = await red.neurona("C", "Teléfono");
    red.unir("A", "B");
    red.unir("B", "C");
    await red.asentar();
    expect(A.motor.alcanza("C")?.relevo).toBe("B");
    const r = await A.motor.enviarMensaje("C", sobreDe("m1", "SECRETO-1"));
    expect(r.ok && r.confirmado).toBe(true);
    expect(r.relevo).toBe("B");
    expect(r.nombreRelevo).toBe("Tableta");
    expect(C.recibidos).toHaveLength(1);
    expect(C.recibidos[0].relevo).toBe("B");
    expect(JSON.stringify(B.relevadas)).not.toContain("SECRETO-1");
    expect(B.relevadas.length).toBeGreaterThan(0);
    // reenvío del mismo id (otro intento): se acusa otra vez y no se entrega dos veces
    const r2 = await A.motor.enviarMensaje("C", sobreDe("m1", "SECRETO-1"));
    expect(r2.ok).toBe(true);
    expect(C.recibidos).toHaveLength(1);
    expect(A.lineas.some((l) => l.startsWith("ruta destino=C de=- a=Tableta motivo=inicial"))).toBe(true);
  });

  it("sin clave «en vivo», la clave anunciada por la cuenta basta; un firmante falso se rechaza", async () => {
    red = new RedPrueba();
    red.clavesEnVivo = false;
    const A = await red.neurona("A");
    await red.neurona("B");
    const C = await red.neurona("C");
    red.unir("A", "B");
    red.unir("B", "C");
    await red.asentar(200);
    const r = await A.motor.enviarMensaje("C", sobreDe("m2", "hola"));
    expect(r.ok).toBe(true);
    expect(C.recibidos).toHaveLength(1);
    red.huellas.set("A", "id:otra-cuenta");
    const r3 = await A.motor.enviarMensaje("C", sobreDe("m3", "falso"), { plazoMs: 1500, esperaAcuseMs: 500 });
    expect(r3.ok).toBe(false);
    expect(C.recibidos).toHaveLength(1);
    expect(C.lineas.some((l) => l.startsWith("rechazado"))).toBe(true);
  });

  it("dos relevos: el mejor; si cae, sigue por el otro; si vuelve el directo, va directo", async () => {
    red = new RedPrueba();
    const A = await red.neurona("A");
    await red.neurona("B");
    await red.neurona("D");
    const C = await red.neurona("C");
    red.unir("A", "B", "nativo", 20_000, 8);
    red.unir("B", "C", "nativo", 20_000, 8);
    red.unir("A", "D", "ble", 120, 80);
    red.unir("D", "C", "ble", 120, 80);
    await red.asentar(200);
    expect(A.motor.alcanza("C")?.relevo).toBe("B");
    expect((await A.motor.enviarMensaje("C", sobreDe("m4a", "x"))).relevo).toBe("B");
    red.cortar("A", "B");
    expect(A.motor.alcanza("C")?.relevo).toBe("D");
    const r = await A.motor.enviarMensaje("C", sobreDe("m4", "x"));
    expect(r.relevo).toBe("D");
    expect(A.lineas.some((l) => /a=D motivo=caida/.test(l))).toBe(true);
    red.unir("A", "C", "nativo", 20_000, 8);
    await red.asentar(100);
    expect(A.motor.alcanza("C")?.relevo).toBeNull();
    expect(A.lineas.some((l) => /a=directo motivo=directo/.test(l))).toBe(true);
    expect(C.recibidos).toHaveLength(2);
  });

  it("sin nadie: espera y reanuda cuando vuelve el relevo", async () => {
    red = new RedPrueba();
    const A = await red.neurona("A");
    await red.neurona("B");
    const C = await red.neurona("C");
    red.unir("A", "B");
    red.unir("B", "C");
    await red.asentar();
    red.cortar("B", "C");
    const p = A.motor.enviarMensaje("C", sobreDe("m5", "x"), { plazoMs: 5000 });
    await espera(600);
    red.unir("B", "C");
    const r = await p;
    if (!r.ok) console.log(A.lineas.join("\n"), "\n--B\n", red.neuronas.get("B")!.lineas.join("\n"), "\n--C\n", C.lineas.join("\n"));
    expect(r.ok).toBe(true);
    expect(C.recibidos).toHaveLength(1);
    expect(A.lineas.some((l) => l.startsWith("en-espera"))).toBe(true);
    expect(A.lineas.some((l) => l.startsWith("reanuda"))).toBe(true);
  });

  it("un relevo que dice que no: negativa, veto y el otro", async () => {
    red = new RedPrueba();
    const A = await red.neurona("A");
    const B = await red.neurona("B");
    await red.neurona("D");
    const C = await red.neurona("C");
    red.unir("A", "B", "nativo", 20_000, 8);
    red.unir("B", "C", "nativo", 20_000, 8);
    red.unir("A", "D", "ble", 120, 80);
    red.unir("D", "C", "ble", 120, 80);
    await red.asentar(200);
    B.releva = { ok: false, motivo: "batería por debajo del mínimo" }; // aún anunciaba que sí
    const r = await A.motor.enviarMensaje("C", sobreDe("m6", "x"));
    expect(r.ok).toBe(true);
    expect(r.relevo).toBe("D");
    expect(B.motor.estadisticas().negativasDadas).toBeGreaterThanOrEqual(1); // y otra al acuse de C si C también probó por B
    expect(A.lineas.some((l) => l.startsWith("veto destino=C relevo=B"))).toBe(true);
    expect(C.recibidos).toHaveLength(1);
  });

  it("no se forma un bucle: una trama que ya pasó por el relevo se corta y un relevo nunca reenvía a otro relevo", async () => {
    red = new RedPrueba();
    red.maxRelevos = 1; // LAB1220C: con tope 1 el motor se porta como en fase 1 (un solo relevo)
    const A = await red.neurona("A");
    const B = await red.neurona("B");
    const D = await red.neurona("D");
    await red.neurona("C");
    red.unir("A", "B");
    red.unir("B", "D");
    red.unir("D", "C");
    await red.asentar(200);
    // B no tiene carril con C (solo D lo tiene): A no tiene ruta (fase 1 = un relevo), B no reenvía a D.
    expect(A.motor.alcanza("C")).toBeNull();
    const t: TramaDatos = { t: T_DATOS, v: 1, id: "bucle", o: "A", d: "C", r: ["A", "B"], ttl: 1, k: "m", p: "{}" };
    red.enviar("D", "ble:D>B", JSON.stringify({ ...t, r: ["A", "B", "D"].slice(0, 2) }));
    await espera(50);
    expect(B.motor.estadisticas().bucles).toBe(1);
    const antes = red.tramas;
    const t2: TramaDatos = { t: T_DATOS, v: 1, id: "dos", o: "A", d: "C", r: ["A"], ttl: 2, k: "m", p: "{}" };
    red.enviar("A", "ble:A>B", JSON.stringify(t2));
    await espera(100);
    expect(B.motor.estadisticas().negativasDadas).toBe(1); // «no tengo carril directo con C»
    expect(D.motor.estadisticas().relevadas).toBe(0);
    expect(red.tramas - antes).toBeLessThanOrEqual(3);
  });
});

describe("transporte: crearEnviador con relevo", () => {
  const ble = (id: string, n: string): EnlaceDisponible => ({ id, tipo: "ble", etiqueta: n, alcanza: { neuronDeviceId: n }, abierto: true, sinInternet: true, admite: { mensaje: true, archivo: true, flujo: false } });
  function deps(lista: EnlaceDisponible[], relevo?: DepsEnvio["relevo"]): DepsEnvio {
    return {
      listar: async () => lista,
      enviarP2P: () => false,
      enviarRele: async () => ({ ok: false, detalle: "" }),
      enviarLora: async () => ({ ok: false, detalle: "" }),
      esperarAcuse: async () => false,
      nuevoId: () => "id-1",
      origen: () => ({}),
      enviarBle: async () => ({ ok: true, detalle: "acusado" }),
      ...(relevo ? { relevo } : {}),
    };
  }
  it("con carril directo no se toca el relevo", async () => {
    let llamado = false;
    const env = crearEnviador(deps([ble("ble:b1", "C")], async () => {
      llamado = true;
      return null;
    }));
    const r = await env({ neuronDeviceId: "C" }, "nota", { x: 1 });
    expect(r.enlace?.id).toBe("ble:b1");
    expect(llamado).toBe(false);
  });
  it("sin carril directo va por relevo y lo dice", async () => {
    const env = crearEnviador(
      deps([ble("ble:b1", "B")], async () => ({ ok: true, confirmado: true, enlace: { id: "relevo:B", tipo: "ble", etiqueta: "por relevo de Tableta" }, relevo: { neurona: "B", nombre: "Tableta" }, detalle: "ok" })),
    );
    const r = await env({ neuronDeviceId: "C" }, "nota", { x: 1 });
    expect(r.ok && r.confirmado).toBe(true);
    expect(r.enlace?.etiqueta).toBe("por relevo de Tableta");
    expect(r.relevo?.nombre).toBe("Tableta");
  });
  it("sin dependencia de relevo, como antes", async () => {
    const r = await crearEnviador(deps([ble("ble:b1", "B")]))({ neuronDeviceId: "C" }, "nota", {});
    expect(r.ok).toBe(false);
    expect(r.motivo).toBe("Ningún enlace abierto llega a ese destino.");
  });
});

describe("sellarMensaje / abrirMensaje", () => {
  it("un relevo con su propia clave no lo abre", async () => {
    const red = new RedPrueba();
    const A = await red.neurona("A");
    await red.neurona("B");
    await red.neurona("C");
    red.unir("A", "B");
    red.unir("B", "C");
    await red.asentar();
    const B = red.neuronas.get("B")!;
    const r = await A.motor.enviarMensaje("C", sobreDe("m7", "PRIVADO"));
    expect(r.ok).toBe(true);
    const t = B.relevadas.find((x) => x.k === "m")!;
    // B intenta abrirlo como si fuera para ella: no puede.
    const criptoB = { cifrar: async () => null, abrir: async () => null, firmar: async () => null, verificar: async () => false };
    expect(await abrirMensaje(criptoB, { ...t, d: "B" }, "B")).toBeNull();
    expect(await sellarMensaje(criptoB, A.pub, "A", "C", sobreDe("m8", "x"))).toBeNull();
    red.parar();
  });
});

/* ══════════════ LAB1220A · relevo forzado por una orden de prueba (directo vetado, relevo elegido) ══════════════ */

describe("motor: relevo forzado (LAB1220A)", () => {
  let red: RedPrueba;
  afterEach(() => red?.parar());
  const futuro = () => Date.now() + 60_000;

  async function topologia() {
    red = new RedPrueba();
    const A = await red.neurona("A", "Mac");
    const B = await red.neurona("B", "Tableta");
    const D = await red.neurona("D", "Caja");
    const C = await red.neurona("C", "Teléfono");
    red.unir("A", "C", "ble", 120, 80); // hay camino directo A–C
    red.unir("A", "B", "ble", 200, 40);
    red.unir("B", "C", "nativo", 20_000, 8);
    red.unir("A", "D", "nativo", 20_000, 8); // D no llega a C
    await red.asentar(200);
    return { A, B, C, D };
  }

  it("rele por B con el directo vetado: llega por B y el resultado dice relevo y tramos", async () => {
    const { A, B, C } = await topologia();
    expect(A.motor.alcanza("C")?.relevo).toBeNull(); // sin forzar iría directo
    const r = await A.motor.enviarMensaje("C", sobreDe("f1", "hola"), { forzado: { relevo: "B", vetarDirecto: true, hasta: futuro() } });
    expect(r.ok && r.confirmado).toBe(true);
    expect(r.relevo).toBe("B");
    expect(r.carril).toBe("ble");
    // LAB1220C: el segundo tramo ya no es lo anunciado sino lo que declaró B al reenviar y C firmó en su acuse, con los ms medidos.
    expect(r.tramos).toEqual([
      { de: "A", a: "B", carril: "ble", fuente: "propio", ms: 40 },
      { de: "B", a: "C", carril: "nativo", fuente: "declarado", ms: 8 },
    ]);
    expect(C.recibidos).toHaveLength(1);
    expect(C.recibidos[0].relevo).toBe("B");
    expect(B.motor.estadisticas().relevadas).toBeGreaterThanOrEqual(1);
    expect(A.lineas.some((l) => l.startsWith("ruta-forzada destino=Teléfono por=Tableta vetado=directo"))).toBe(true);
    // el forzado no cambia la ruta normal
    expect(A.motor.alcanza("C")?.relevo).toBeNull();
  });

  it("directo vetado sin relevo elegido: el mejor relevo que llega, nunca el directo", async () => {
    const { A } = await topologia();
    const r = await A.motor.enviarMensaje("C", sobreDe("f2", "x"), { forzado: { vetarDirecto: true, hasta: futuro() } });
    expect(r.ok).toBe(true);
    expect(r.relevo).toBe("B");
  });

  it("relevo pedido sin alcance al destino: falla con motivo y no usa otro", async () => {
    const { A, B, C, D } = await topologia();
    const r = await A.motor.enviarMensaje("C", sobreDe("f3", "x"), { forzado: { relevo: "D", vetarDirecto: true, hasta: futuro() } });
    expect(r.ok).toBe(false);
    expect(r.motivo).toBe("relevo-sin-alcance");
    expect(C.recibidos).toHaveLength(0);
    expect(B.motor.estadisticas().relevadas).toBe(0);
    expect(D.motor.estadisticas().relevadas).toBe(0);
    expect(A.motor.alcanzaForzado("C", { relevo: "D", vetarDirecto: true, hasta: futuro() })).toMatchObject({ ok: false, motivo: "relevo-sin-alcance" });
    expect(A.motor.alcanzaForzado("C", { relevo: "B", vetarDirecto: true, hasta: futuro() })).toMatchObject({ ok: true, relevo: "B" });
  });

  it("un relevo de otra cuenta no se puede forzar", async () => {
    const { A, C } = await topologia();
    red.ajenas.add("B");
    red.refrescar();
    const r = await A.motor.enviarMensaje("C", sobreDe("f4", "x"), { forzado: { relevo: "B", vetarDirecto: true, hasta: futuro() } });
    expect(r.ok).toBe(false);
    expect(r.motivo).toBe("relevo-sin-alcance");
    expect(C.recibidos).toHaveLength(0);
  });

  it("orden caducada: rechazada sin mandar nada", async () => {
    const { A, C } = await topologia();
    const antes = red.tramas;
    const r = await A.motor.enviarMensaje("C", sobreDe("f5", "x"), { forzado: { relevo: "B", vetarDirecto: true, hasta: Date.now() - 1 } });
    expect(r).toMatchObject({ ok: false, motivo: "orden-caducada" });
    expect(C.recibidos).toHaveLength(0);
    expect(red.tramas).toBe(antes);
  });
});

describe("transporte: crearEnviador con relevo forzado (LAB1220A)", () => {
  const ble = (id: string, n: string): EnlaceDisponible => ({ id, tipo: "ble", etiqueta: n, alcanza: { neuronDeviceId: n }, abierto: true, sinInternet: true, admite: { mensaje: true, archivo: true, flujo: false } });
  function deps(relevo: DepsEnvio["relevo"], usados: string[]): DepsEnvio {
    return {
      listar: async () => [ble("ble:c1", "C")],
      enviarP2P: () => false,
      enviarRele: async () => ({ ok: false, detalle: "" }),
      enviarLora: async () => ({ ok: false, detalle: "" }),
      esperarAcuse: async () => false,
      nuevoId: () => "id-f",
      origen: () => ({}),
      enviarBle: async (e) => {
        usados.push(e.id);
        return { ok: true, detalle: "acusado" };
      },
      relevo,
    };
  }
  const forzado = { relevo: "B", vetarDirecto: true, hasta: Date.now() + 60_000 };

  it("con carril directo vivo NO lo usa: va solo por el relevo y le pasa el forzado", async () => {
    const usados: string[] = [];
    let recibido: unknown = null;
    const env = crearEnviador(
      deps(async (_d, _s, o) => {
        recibido = o.forzado;
        return {
          ok: true,
          confirmado: true,
          enlace: { id: "relevo:B", tipo: "ble", etiqueta: "por relevo de B" },
          relevo: { neurona: "B", nombre: "B" },
          tramos: [{ de: "A", a: "B", carril: "ble", fuente: "propio" }, { de: "B", a: "C", carril: "nativo", fuente: "anunciado" }],
          detalle: "ok",
        };
      }, usados),
    );
    const r = await env({ neuronDeviceId: "C" }, "nota", {}, { relevoForzado: forzado });
    expect(usados).toEqual([]);
    expect(recibido).toEqual(forzado);
    expect(r.ok && r.confirmado).toBe(true);
    expect(r.relevo?.neurona).toBe("B");
    expect(r.tramos?.[1]).toMatchObject({ carril: "nativo", fuente: "anunciado" });
  });

  it("si el relevo forzado no entrega, falla con su motivo y no cae al directo", async () => {
    const usados: string[] = [];
    const env = crearEnviador(deps(async () => ({ ok: false, confirmado: false, enlace: null, relevo: null, detalle: "relevo-sin-alcance" }), usados));
    const r = await env({ neuronDeviceId: "C" }, "nota", {}, { relevoForzado: forzado });
    expect(r.ok).toBe(false);
    expect(r.motivo).toBe("relevo-sin-alcance");
    expect(usados).toEqual([]);
  });
});

/* ══════════════ LAB1220C · relevo multisalto: cadenas de N relevos con la ruta entera en el resultado ══════════════ */

describe("LAB1220C · tabla: alcance de grado k y horizonte dividido", () => {
  const vecina = (n: string, extra: Partial<{ c: string; k: number; l: number; m: 0 | 1 }> = {}) => ({ n, c: extra.c ?? "ble", k: extra.k ?? 100, l: extra.l ?? 50, r: 1 as const, ...((extra.m ?? 1) === 1 ? { m: 1 as const } : {}) });

  it("un anuncio con alcance lejano (vk) se lee, se aprende como cadena y caduca con el anuncio", () => {
    const t = new TablaAlcance();
    const a = crearAnuncio({ yo: "B", seq: 1, ofrezco: true, multisalto: true, vecinas: [vecina("A"), vecina("C")], lejanas: [{ n: "D", p: ["C"], ts: [{ c: "nativo", k: 20_000, l: 8 }, { c: "ble", k: 150, l: 90 }] }] });
    const leido = leerAnuncio(JSON.parse(JSON.stringify(a)));
    expect(leido?.vk).toEqual([{ n: "D", p: ["C"], ts: [{ c: "nativo", k: 20_000, l: 8 }, { c: "ble", k: 150, l: 90 }] }]);
    expect(leido?.x).toBe(2);
    t.registrar("B", leido!, 0);
    const rutas = t.rutasHacia("D", 10, { yo: "A", maxRelevos: 2 });
    expect(rutas.map((r) => r.cadena)).toEqual([["B", "C"]]);
    expect(rutas[0].tramos.map((x) => x.carril)).toEqual(["nativo", "ble"]);
    // con tope 1 (fase 1) no se usa la cadena
    expect(t.rutasHacia("D", 10, { yo: "A", maxRelevos: 1 })).toEqual([]);
    // una cadena que pasa por mí no vale
    expect(t.rutasHacia("D", 10, { yo: "C", maxRelevos: 4 })).toEqual([]);
    expect(t.destinos(10)).toContain("D");
    expect(t.caducar(CADUCA_MS + 1)).toEqual(["B"]);
    expect(t.rutasHacia("D", CADUCA_MS + 1, { yo: "A", maxRelevos: 2 })).toEqual([]);
  });

  it("un anuncio malformado en vk se descarta (bucle, repetidos, tramos que no cuadran, más largo que el techo)", () => {
    const base = crearAnuncio({ yo: "B", seq: 1, ofrezco: true, multisalto: true, vecinas: [] });
    const con = (vk: unknown) => leerAnuncio({ ...JSON.parse(JSON.stringify(base)), vk })?.vk ?? [];
    expect(con([{ n: "D", p: ["C", "C"], ts: [{ c: "ble" }, { c: "ble" }, { c: "ble" }] }])).toEqual([]);
    expect(con([{ n: "D", p: ["B"], ts: [{ c: "ble" }, { c: "ble" }] }])).toEqual([]);
    expect(con([{ n: "D", p: ["D"], ts: [{ c: "ble" }, { c: "ble" }] }])).toEqual([]);
    expect(con([{ n: "D", p: ["C"], ts: [{ c: "ble" }] }])).toEqual([]);
    expect(con([{ n: "D", p: ["C", "E", "F", "G"], ts: [{ c: "ble" }, { c: "ble" }, { c: "ble" }, { c: "ble" }, { c: "ble" }] }])).toEqual([]);
    expect(con([{ n: "D", p: ["C"], ts: [{ c: "rele" }, { c: "ble" }] }])).toEqual([]);
  });

  it("horizonte dividido: a una vecina no se le anuncian rutas aprendidas de ella ni que pasen por ella", () => {
    const t = new TablaAlcance();
    // C (multisalto) dice que llega directo a D; E dice que llega a D por F.
    t.registrar("C", crearAnuncio({ yo: "C", seq: 1, ofrezco: true, multisalto: true, vecinas: [vecina("B"), vecina("D")] }), 0);
    t.registrar("E", crearAnuncio({ yo: "E", seq: 1, ofrezco: true, multisalto: true, vecinas: [vecina("B"), vecina("F")], lejanas: [{ n: "D", p: ["F"], ts: [{ c: "ble", k: 100, l: 50 }, { c: "ble", k: 100, l: 50 }] }] }), 0);
    const tb = { c: "ble", k: 100, l: 50 };
    const directas = new Map([["A", tb], ["C", tb], ["E", tb]]);
    const paraA = t.alcanceParaAnunciar({ yo: "B", para: "A", ahora: 1, maxRelevos: 3, directas });
    expect(paraA.find((v) => v.n === "D")?.p).toEqual(["C"]); // la mejor (más corta)
    const paraC = t.alcanceParaAnunciar({ yo: "B", para: "C", ahora: 1, maxRelevos: 3, directas });
    expect(paraC.find((v) => v.n === "D")?.p).toEqual(["E", "F"]); // la de C no se le devuelve a C
    const paraE = t.alcanceParaAnunciar({ yo: "B", para: "E", ahora: 1, maxRelevos: 3, directas });
    expect(paraE.find((v) => v.n === "D")?.p).toEqual(["C"]);
    // nunca se anuncia a una vecina directa como lejana, ni a quien recibe
    expect(paraA.some((v) => directas.has(v.n) || v.n === "A")).toBe(false);
    // una vecina que no entiende cadenas (fase 1) no entra en las cadenas que anuncio
    const t1 = new TablaAlcance();
    t1.registrar("C", crearAnuncio({ yo: "C", seq: 1, ofrezco: true, vecinas: [vecina("B"), vecina("D")] }), 0);
    expect(t1.alcanceParaAnunciar({ yo: "B", para: "A", ahora: 1, maxRelevos: 3, directas: new Map([["A", tb], ["C", tb]]) })).toEqual([]);
    // con tope 1 no se anuncia nada lejano
    expect(t.alcanceParaAnunciar({ yo: "B", para: "A", ahora: 1, maxRelevos: 1, directas })).toEqual([]);
  });
});

describe("LAB1220C · tramas de cadena y elección entre cadenas", () => {
  const base: TramaDatos = { t: T_DATOS, v: 1, id: "x", o: "A", d: "E", r: ["A"], ttl: 2, k: "m", p: "{}" };
  it("acepta cadenas hasta el techo y rechaza cadenas con repetidos, que contienen al origen o al destino, o más largas", () => {
    expect(TECHO_RELEVOS).toBe(4);
    expect(leerTramaDatos({ ...base, c: ["B", "C", "D"], s: 4, r: ["A", "B", "C", "D"], ttl: 0 })).not.toBeNull();
    expect(leerTramaDatos({ ...base, c: ["B", "C", "B"], s: 4 })).toBeNull();
    expect(leerTramaDatos({ ...base, c: ["A", "C"], s: 3 })).toBeNull();
    expect(leerTramaDatos({ ...base, c: ["B", "E"], s: 3 })).toBeNull();
    expect(leerTramaDatos({ ...base, c: ["B", "C", "D", "F", "G"], s: 6 })).toBeNull();
    expect(leerTramaDatos({ ...base, s: 9 })).toBeNull();
  });
  it("elegirRuta compara directo, un relevo y cadenas por coste, con la cadena como identidad", () => {
    const rapido = { carril: "nativo", kbps: 20_000, rttMs: 8 };
    const ble = { carril: "ble", kbps: 150, rttMs: 90 };
    const uno = { relevo: "B", cadena: ["B"], tramos: [ble, ble] };
    const dos = { relevo: "C", cadena: ["C", "D"], tramos: [rapido, rapido, rapido] };
    expect(costeRuta(dos)).toBeLessThan(costeRuta(uno));
    const d = elegirRuta([uno, dos], null);
    expect(d.ruta?.cadena).toEqual(["C", "D"]);
    // misma primera vecina, otra cadena: es otra ruta (cambia)
    const otra = { relevo: "C", cadena: ["C", "F"], tramos: [rapido, ble, ble] };
    expect(elegirRuta([otra], { relevo: "C", cadena: ["C", "D"] }).motivo).toBe("caida");
    expect(elegirRuta([dos, otra], { relevo: "C", cadena: ["C", "D"] }).motivo).toBe("se-mantiene");
    // vetada por su clave de cadena
    expect(elegirRuta([dos, otra], { relevo: "C", cadena: ["C", "D"] }, new Set(["C>D"])).ruta?.cadena).toEqual(["C", "F"]);
  });
});

describe("LAB1220C · motor: cadenas de relevos", () => {
  let red: RedPrueba;
  afterEach(() => red?.parar());
  const futuro = () => Date.now() + 60_000;

  async function linea(ids: string[], tipos: string[] = []) {
    const ns = [];
    for (const id of ids) ns.push(await red.neurona(id, `N-${id}`));
    for (let i = 0; i + 1 < ids.length; i++) {
      const tipo = tipos[i] ?? "ble";
      red.unir(ids[i], ids[i + 1], tipo, tipo === "ble" ? 200 : 20_000, tipo === "ble" ? 40 : 8);
    }
    await red.asentar(250);
    return ns;
  }

  it("A-B-C-D en línea: llega con 2 relevos, una vez; los relevos no ven el texto; la ruta entera con tramos y ms", async () => {
    red = new RedPrueba();
    const [A, B, C, D] = await linea(["A", "B", "C", "D"], ["ble", "nativo", "ble"]);
    expect(A.motor.alcanza("D")).toMatchObject({ relevo: "B", cadena: ["B", "C"] });
    const r = await A.motor.enviarMensaje("D", sobreDe("c1", "SECRETO-CADENA"));
    expect(r.ok && r.confirmado).toBe(true);
    expect(r.relevo).toBe("B");
    expect(r.cadena).toEqual(["B", "C"]);
    expect(r.tramos).toEqual([
      { de: "A", a: "B", carril: "ble", fuente: "propio", ms: 40 },
      { de: "B", a: "C", carril: "nativo", fuente: "declarado", ms: 8 },
      { de: "C", a: "D", carril: "ble", fuente: "declarado", ms: 40 },
    ]);
    expect(D.recibidos).toHaveLength(1);
    expect(D.recibidos[0].relevo).toBe("B");
    expect(D.recibidos[0].cadena).toEqual(["B", "C"]);
    expect(B.motor.estadisticas().relevadas).toBeGreaterThanOrEqual(1);
    expect(C.motor.estadisticas().relevadas).toBeGreaterThanOrEqual(1);
    expect(JSON.stringify([...B.relevadas, ...C.relevadas])).not.toContain("SECRETO-CADENA");
    // el mismo id otra vez: acuse otra vez, sin entregar dos veces
    expect((await A.motor.enviarMensaje("D", sobreDe("c1", "SECRETO-CADENA"))).ok).toBe(true);
    expect(D.recibidos).toHaveLength(1);
    expect(A.lineas.some((l) => /^ruta destino=D de=- a=N-B>C motivo=inicial carril=ble\+nativo\+ble/.test(l))).toBe(true);
  });

  it("A-B-C-D-E con tope 3: llega con 3 relevos; con tope 2 en el origen falla ya con su motivo", async () => {
    red = new RedPrueba();
    red.maxRelevos = 3;
    red.topes.set("A", 2);
    const [A, , , , E] = await linea(["A", "B", "C", "D", "E"]);
    expect(A.motor.alcanza("E")).toBeNull();
    const inicio = Date.now();
    const r = await A.motor.enviarMensaje("E", sobreDe("c2", "x"), { plazoMs: 5000 });
    expect(r.ok).toBe(false);
    expect(r.motivo).toBe("demasiados-relevos");
    expect(Date.now() - inicio).toBeLessThan(1500);
    expect(E.recibidos).toHaveLength(0);
    // forzar una cadena más larga que el tope tampoco vale
    const rf = await A.motor.enviarMensaje("E", sobreDe("c2b", "x"), { forzado: { relevos: ["B", "C", "D"], vetarDirecto: true, hasta: futuro() } });
    expect(rf).toMatchObject({ ok: false, motivo: "demasiados-relevos" });
  });

  it("A-B-C-D-E con tope 3 en todas: llega con 3 relevos y la ruta entera", async () => {
    red = new RedPrueba();
    red.maxRelevos = 3;
    const [A, , , , E] = await linea(["A", "B", "C", "D", "E"]);
    const r = await A.motor.enviarMensaje("E", sobreDe("c3", "x"));
    expect(r.ok && r.confirmado).toBe(true);
    expect(r.cadena).toEqual(["B", "C", "D"]);
    expect(r.tramos?.map((t) => `${t.de}>${t.a}`)).toEqual(["A>B", "B>C", "C>D", "D>E"]);
    expect(r.tramos?.slice(1).every((t) => t.fuente === "declarado")).toBe(true);
    expect(E.recibidos).toHaveLength(1);
  });

  it("anillo A-B-C-A: los anuncios se asientan (sin tormenta) y una trama que vuelve a pasar por un relevo se corta", async () => {
    red = new RedPrueba();
    red.maxRelevos = 4;
    const A = await red.neurona("A");
    const B = await red.neurona("B");
    await red.neurona("C");
    red.unir("A", "B");
    red.unir("B", "C");
    red.unir("C", "A");
    await red.asentar(300);
    const antes = red.tramas;
    await espera(400);
    expect(red.tramas - antes).toBeLessThanOrEqual(2);
    expect(A.motor.alcanza("C")).toMatchObject({ relevo: null, cadena: [] });
    const t: TramaDatos = { t: T_DATOS, v: 1, id: "anillo", o: "A", d: "X", r: ["A", "B", "C"], ttl: 0, s: 2, c: ["B", "C", "Y"], k: "m", p: "{}" };
    red.enviar("C", "ble:C>B", JSON.stringify(t));
    await espera(80);
    expect(B.motor.estadisticas().bucles).toBe(1);
    expect(B.motor.estadisticas().relevadas).toBe(0);
  });

  it("un relevo de la cadena cae: reruta por otra cadena (motivo caida) y llega", async () => {
    red = new RedPrueba();
    const A = await red.neurona("A");
    for (const n of ["B", "C", "E", "F"]) await red.neurona(n);
    const D = await red.neurona("D");
    red.unir("A", "B", "nativo", 20_000, 8);
    red.unir("B", "C", "nativo", 20_000, 8);
    red.unir("C", "D", "nativo", 20_000, 8);
    red.unir("A", "E", "ble", 120, 80);
    red.unir("E", "F", "ble", 120, 80);
    red.unir("F", "D", "ble", 120, 80);
    await red.asentar(300);
    expect(A.motor.alcanza("D")?.cadena).toEqual(["B", "C"]);
    expect((await A.motor.enviarMensaje("D", sobreDe("c4a", "x"))).cadena).toEqual(["B", "C"]);
    red.cortar("B", "C");
    red.cortar("C", "D");
    expect(await hasta(() => JSON.stringify(A.motor.alcanza("D")?.cadena) === JSON.stringify(["E", "F"]), 2000)).toBe(true);
    const r = await A.motor.enviarMensaje("D", sobreDe("c4b", "x"));
    expect(r.ok).toBe(true);
    expect(r.cadena).toEqual(["E", "F"]);
    expect(A.lineas.some((l) => /a=E>F motivo=caida/.test(l))).toBe(true);
    expect(D.recibidos).toHaveLength(2);
  });

  it("lo aprendido de segundo grado se olvida en cuanto cae el tramo lejano", async () => {
    red = new RedPrueba();
    const [A] = await linea(["A", "B", "C", "D"]);
    expect(A.motor.alcanza("D")?.cadena).toEqual(["B", "C"]);
    expect(A.motor.destinos()).toContain("D");
    red.cortar("C", "D");
    expect(await hasta(() => A.motor.alcanza("D") === null, 2000)).toBe(true);
    expect(A.motor.destinos()).not.toContain("D");
  });

  it("horizonte dividido en el cable: B nunca le anuncia a C una cadena que pase por C", async () => {
    red = new RedPrueba();
    const vistos: Array<{ de: string; a: string; texto: string }> = [];
    const original = red.enviar.bind(red);
    red.enviar = (de, carrilId, texto) => {
      vistos.push({ de, a: carrilId.split(">")[1], texto });
      return original(de, carrilId, texto);
    };
    await linea(["A", "B", "C", "D"]);
    const anunciosBaC = vistos.filter((v) => v.de === "B" && v.a === "C" && v.texto.startsWith('{"t":"tu.rva"')).map((v) => JSON.parse(v.texto));
    const anunciosBaA = vistos.filter((v) => v.de === "B" && v.a === "A" && v.texto.startsWith('{"t":"tu.rva"')).map((v) => JSON.parse(v.texto));
    expect(anunciosBaC.length).toBeGreaterThan(0);
    expect(anunciosBaC.every((a) => (a.vk ?? []).every((x: { p: string[]; n: string }) => !x.p.includes("C") && x.n !== "C"))).toBe(true);
    expect(anunciosBaA.some((a) => (a.vk ?? []).some((x: { p: string[]; n: string }) => x.n === "D" && x.p.join(">") === "C"))).toBe(true);
  });

  it("cadena forzada: va por la pedida aunque haya otra mejor y directo; si la pedida no alcanza, falla sin elegir otra", async () => {
    red = new RedPrueba();
    const A = await red.neurona("A");
    const B = await red.neurona("B");
    const C = await red.neurona("C");
    const E = await red.neurona("E");
    const F = await red.neurona("F");
    const D = await red.neurona("D");
    red.unir("A", "D", "nativo", 20_000, 8); // directo
    red.unir("A", "E", "nativo", 20_000, 8);
    red.unir("E", "D", "nativo", 20_000, 8); // un relevo, rápido
    red.unir("A", "B");
    red.unir("B", "C");
    red.unir("C", "D");
    red.unir("E", "F");
    await red.asentar(300);
    expect(A.motor.alcanza("D")?.relevo).toBeNull();
    const r = await A.motor.enviarMensaje("D", sobreDe("c5", "x"), { forzado: { relevos: ["B", "C"], vetarDirecto: true, hasta: futuro() } });
    expect(r.ok && r.confirmado).toBe(true);
    expect(r.cadena).toEqual(["B", "C"]);
    expect(r.tramos?.map((t) => t.a)).toEqual(["B", "C", "D"]);
    expect(A.motor.alcanzaForzado("D", { relevos: ["B", "C"], vetarDirecto: true, hasta: futuro() })).toMatchObject({ ok: true, relevo: "B", cadena: ["B", "C"] });
    // E→F no llega a D: la cadena pedida no alcanza; nadie releva nada
    const antes = [B, C, E, F].map((n) => n.motor.estadisticas().relevadas);
    const r2 = await A.motor.enviarMensaje("D", sobreDe("c6", "x"), { forzado: { relevos: ["E", "F"], vetarDirecto: true, hasta: futuro() } });
    expect(r2).toMatchObject({ ok: false, motivo: "relevo-sin-alcance" });
    expect([B, C, E, F].map((n) => n.motor.estadisticas().relevadas)).toEqual(antes);
    expect(D.recibidos).toHaveLength(1);
    // un relevo repetido o el destino dentro de la cadena: rechazado
    expect(A.motor.alcanzaForzado("D", { relevos: ["B", "B"], hasta: futuro() })).toMatchObject({ ok: false });
    expect(A.motor.alcanzaForzado("D", { relevos: ["B", "D"], hasta: futuro() })).toMatchObject({ ok: false, motivo: "relevo-es-el-destino" });
  });

  it("compatibilidad: un relevo de fase 1 (tope 1) sigue haciendo de relevo simple, no anuncia cadenas y dice que no a una trama de cadena", async () => {
    red = new RedPrueba();
    red.topes.set("B", 1);
    const A = await red.neurona("A");
    const B = await red.neurona("B");
    await red.neurona("C");
    await red.neurona("E");
    await red.neurona("F");
    const D = await red.neurona("D");
    red.unir("A", "B");
    red.unir("B", "C");
    red.unir("C", "D");
    red.unir("A", "E");
    red.unir("E", "F");
    red.unir("F", "D");
    await red.asentar(300);
    expect(A.motor.alcanza("C")).toMatchObject({ relevo: "B", cadena: ["B"] });
    expect(A.motor.alcanza("D")?.cadena).toEqual(["E", "F"]); // por B no se aprende la cadena
    const t: TramaDatos = { t: T_DATOS, v: 1, id: "vieja", o: "A", d: "D", r: ["A"], ttl: 2, s: 3, c: ["B", "C"], k: "m", p: "{}" };
    red.enviar("A", "ble:A>B", JSON.stringify(t));
    await espera(80);
    expect(B.motor.estadisticas().negativasDadas).toBe(1);
    expect(B.motor.estadisticas().relevadas).toBe(0);
    expect(B.lineas.some((l) => l.includes("motivo=demasiados-saltos"))).toBe(true);
    const r = await A.motor.enviarMensaje("D", sobreDe("c7", "x"));
    expect(r.ok).toBe(true);
    expect(r.cadena).toEqual(["E", "F"]);
    expect(D.recibidos).toHaveLength(1);
  });
});
