import { afterEach, describe, expect, it } from "vitest";
import { AJUSTES_PUERTA_POR_DEFECTO, type AjustesPuerta, type EstadoPropio } from "@/lib/malla/puerta/politica";
import { TablaPuertas, crearAnuncioPropio, type AnuncioPuerta } from "@/lib/malla/puerta/tabla";
import { crearGestorPuerta, type GestorPuerta, type MetaVecino, type SocketSalida, type Trama, type TransportePuerta } from "@/lib/malla/puerta/tunel";
import { crearAduanaPublica } from "../aduana-publica";
import { aliasPublico, esIdPublico } from "../identidad-efimera";
import { componerTransporte } from "../transporte-publico";
import type { VinculoPublico } from "../vinculo-publico";

const vivos: GestorPuerta[] = [];
afterEach(() => vivos.splice(0).forEach((g) => g.detener()));
const pausa = (ms = 25) => new Promise((r) => setTimeout(r, ms));

/** Neuronas con el gestor REAL: las de la misma cuenta se unen por el transporte de siempre; las demás, por el público. */
function malla() {
  const privados = new Map<string, (v: string, t: Trama, m: MetaVecino) => void>();
  const publicos = new Map<string, { tramas: Set<(id: string, t: unknown) => void>; cambios: Set<(q: "llega" | "va" | "nombre", id: string) => void> }>();
  const unionPriv = new Map<string, Set<string>>();
  const unionPub = new Map<string, Set<string>>();
  /** Lo que se vería en el enlace público, sin los datos del túnel. */
  const aire: string[] = [];
  const pub = new Map<string, string>();
  const de = (m: Map<string, Set<string>>, k: string) => m.get(k) ?? m.set(k, new Set()).get(k)!;
  const unir = (m: Map<string, Set<string>>, a: string, b: string) => (de(m, a).add(b), de(m, b).add(a));
  const nodo = (id: string, cuenta: string, internet: boolean) => {
    pub.set(id, aliasPublico());
    publicos.set(id, { tramas: new Set(), cambios: new Set() });
    const sockets: Array<{ host: string; escrito: number }> = [];
    const base: TransportePuerta = {
      yo: () => id,
      vecinos: () => [...de(unionPriv, id)],
      enviar: async (v, t) => {
        if (!de(unionPriv, id).has(v)) return false;
        queueMicrotask(() => privados.get(v)?.(id, structuredClone(t), { mismaCuenta: true, tipoEnlace: "local", etiqueta: "local" }));
        return true;
      },
      alRecibir: (cb) => (privados.set(id, cb), () => privados.delete(id)),
    };
    const nombreDe = (p: string) => [...pub].find(([, x]) => x === p)?.[0];
    const vinculo = {
      miId: () => pub.get(id)!,
      vecinos: () => [...de(unionPub, id)].map((x) => ({ id: pub.get(x)!, tipo: "nativo" as const, ms: 1 })),
      enviar: async (p: string, t: unknown) => {
        const otro = nombreDe(p);
        if (!otro || !de(unionPub, id).has(otro)) return false;
        if ((t as Trama).k !== "dat") aire.push(JSON.stringify(t));
        queueMicrotask(() => publicos.get(otro)!.tramas.forEach((f) => f(pub.get(id)!, structuredClone(t))));
        return true;
      },
      alTrama: (cb: (i: string, t: unknown) => void) => (publicos.get(id)!.tramas.add(cb), () => publicos.get(id)!.tramas.delete(cb)),
      alCambio: (cb: (q: "llega" | "va" | "nombre", i: string) => void) => (publicos.get(id)!.cambios.add(cb), () => publicos.get(id)!.cambios.delete(cb)),
    } as unknown as VinculoPublico;
    const est: EstadoPropio = { conInternet: internet, bateria: 0.83, cargando: false, medida: false, prestaPublica: internet };
    const aj: AjustesPuerta = { ...AJUSTES_PUERTA_POR_DEFECTO, publica: { ...AJUSTES_PUERTA_POR_DEFECTO.publica, ofrecer: true, usar: true } };
    const tabla = new TablaPuertas(() => Date.now(), id);
    const transporte = componerTransporte(base, vinculo);
    const g = crearGestorPuerta({
      transporte,
      tabla,
      ajustes: () => aj,
      estado: () => est,
      miCuenta: () => cuenta,
      anuncioPropio: () => (est.conInternet ? crearAnuncioPropio({ id, uid: cuenta, capas: ["internet"], latenciaMs: 21, estado: est, op: true, ahora: Date.now() }) : null),
      abrirTcp: async (host): Promise<SocketSalida> => {
        const s = { host, escrito: 0 };
        sockets.push(s);
        let dar: ((b: Uint8Array) => Promise<void> | void) | null = null;
        return {
          escribir: async (b) => {
            s.escrito += b.length;
            await dar?.(b); // eco
          },
          alDatos: (cb) => void (dar = cb),
          alCerrar: () => undefined,
          cerrar: () => undefined,
        };
      },
      plazoAperturaMs: 400,
    });
    vivos.push(g);
    return { id, g, tabla, sockets, est, pub: () => pub.get(id)! };
  };
  const separar = (a: string, b: string) => {
    de(unionPub, a).delete(b);
    de(unionPub, b).delete(a);
    publicos.get(a)!.cambios.forEach((f) => f("va", pub.get(b)!));
    publicos.get(b)!.cambios.forEach((f) => f("va", pub.get(a)!));
  };
  return { nodo, mias: (a: string, b: string) => unir(unionPriv, a, b), extranas: (a: string, b: string) => unir(unionPub, a, b), separar, aire };
}

async function eco(g: GestorPuerta, bytes = 20_000): Promise<number> {
  const t = await g.abrirTunel("ejemplo.org", 443);
  if ("error" in t) throw new Error(t.error);
  let n = 0;
  const fin = new Promise<void>((r) => t.alDatos((b) => void ((n += b.length) >= bytes && r())));
  await t.escribir(new Uint8Array(bytes));
  await Promise.race([fin, pausa(1500)]);
  t.cerrar();
  await pausa();
  return n;
}

describe("internet público entre cuentas, con el gestor real", () => {
  it("sin internet, sale por una desconocida que tiene; por el aire público no viaja nada de la cuenta", async () => {
    const m = malla();
    const a = m.nodo("neurona-ana", "cuenta-ana", false);
    const b = m.nodo("neurona-beto", "cuenta-beto", true);
    m.extranas(a.id, b.id);
    a.g.iniciar();
    b.g.iniciar();
    await pausa();
    expect(await eco(a.g)).toBe(20_000);
    expect(b.sockets.map((s) => s.host)).toEqual(["ejemplo.org"]);
    expect(b.g.auditoria().at(-1)?.grupo).toBe("publica");
    const todo = m.aire.join();
    for (const x of ["neurona-ana", "neurona-beto", "cuenta-", "0.83"]) expect(todo).not.toContain(x);
  });

  it("mi neurona sin antena pública sale por mí hacia una desconocida", async () => {
    const m = malla();
    const p = m.nodo("mi-reloj", "yo", false);
    const a = m.nodo("mi-telefono", "yo", false);
    const x = m.nodo("ajena", "otra", true);
    m.mias(p.id, a.id);
    m.extranas(a.id, x.id);
    [p, a, x].forEach((n) => n.g.iniciar());
    x.g.anunciar();
    await pausa();
    expect(await eco(p.g)).toBe(20_000);
    expect(x.sockets).toHaveLength(1);
    expect(m.aire.join()).not.toMatch(/mi-reloj|mi-telefono/);
  });

  it("una desconocida llega a internet por mi otra neurona, sin saber cuál es", async () => {
    const m = malla();
    const x = m.nodo("ajena", "otra", false);
    const a = m.nodo("mi-telefono", "yo", false);
    const p = m.nodo("mi-nodo", "yo", true);
    m.extranas(x.id, a.id);
    m.mias(a.id, p.id);
    [x, a, p].forEach((n) => n.g.iniciar());
    p.g.anunciar();
    await pausa();
    expect(await eco(x.g)).toBe(20_000);
    expect(p.g.auditoria().at(-1)?.grupo).toBe("publica");
    expect(m.aire.join()).not.toMatch(/mi-nodo|mi-telefono/);
    expect(x.tabla.candidatas().every((e) => esIdPublico(e.anuncio.id))).toBe(true);
  });

  it("si la desconocida se va, el túnel se cierra ya y la ruta se borra", async () => {
    const m = malla();
    const a = m.nodo("a", "a", false);
    const b = m.nodo("b", "b", true);
    m.extranas("a", "b");
    a.g.iniciar();
    b.g.iniciar();
    await pausa();
    const t = await a.g.abrirTunel("ejemplo.org", 443);
    if ("error" in t) throw new Error(t.error);
    const cierre = new Promise<string>((r) => t.alCerrar(r));
    m.separar("a", "b");
    expect(await Promise.race([cierre, pausa(200).then(() => "nada")])).toBe("puerta-perdida");
    expect(a.tabla.candidatas()).toHaveLength(0);
  });
});

describe("aduana pública", () => {
  const VEC = aliasPublico();
  const OTRA = aliasPublico();
  const YO = aliasPublico();
  const nueva = () => crearAduanaPublica({ yo: "yo", miPublico: () => YO });
  const anuncio = (o: Partial<AnuncioPuerta> = {}): AnuncioPuerta => ({
    v: 1, id: VEC, capas: ["internet"], latenciaMs: 10, anchoKbps: null, medida: false, bateria: null, cargando: true, op: true, saltos: 0, via: [VEC], ts: 5, ...o,
  });

  it("hacia fuera: solo internet ofrecido a todos, sin cuenta, capas ni batería exacta", () => {
    const d = nueva();
    const mio = anuncio({ id: "yo", via: ["yo"], uid: "cuenta", capas: ["internet", "lan"], detalle: [{} as never], bateria: 0.12, cargando: false, f: ["cap", "bin"], publica: true, latenciaMs: 23 });
    expect(d.salida(VEC, { k: "anuncio", a: mio })).toEqual({
      k: "anuncio",
      a: { v: 1, id: YO, capas: ["internet"], latenciaMs: 20, anchoKbps: null, medida: false, bateria: 0.2, cargando: false, op: true, f: ["cap"], saltos: 0, via: [YO], ts: 5 },
    });
    expect(d.salida(VEC, { k: "anuncio", a: { ...mio, op: undefined } })).toBeNull();
    expect(d.salida(VEC, { k: "anuncio", a: { ...mio, capas: ["lan"] } })).toBeNull();
  });

  it("mis otras neuronas salen siempre con el mismo alias, y retirarlas usa ese alias", () => {
    const d = nueva();
    const uno = d.salida(VEC, { k: "anuncio", a: anuncio({ id: "mi-nodo", via: ["mi-nodo", "yo"], saltos: 1 }) }) as { a: AnuncioPuerta };
    expect(esIdPublico(uno.a.id)).toBe(true);
    expect(uno.a.via).toEqual([uno.a.id, YO]);
    expect(d.salida(VEC, { k: "retira", id: "mi-nodo" })).toEqual({ k: "retira", id: uno.a.id });
    expect(d.salida(VEC, { k: "retira", id: "nunca-nombrada" })).toBeNull();
    // Nadie de fuera puede retirar ni hacerse pasar por ella.
    expect(d.entrada(VEC, { k: "retira", id: uno.a.id })).toBeNull();
    expect(d.entrada(VEC, { k: "anuncio", a: anuncio({ id: uno.a.id, via: [uno.a.id, VEC], saltos: 1 }) })).toBeNull();
    expect(d.entrada(VEC, { k: "abrir", s: "1", host: "e.org", port: 443, ttl: 2, via: [uno.a.id, VEC], de: uno.a.id })).toBeNull();
  });

  it("hacia dentro: no puede hablar por otro, ni decirse mío, ni pedir capas privadas o grupos", () => {
    const d = nueva();
    const e = d.entrada(VEC, { k: "anuncio", a: { ...anuncio(), uid: "cuenta", capas: ["internet", "lan", "servidor-propio"], detalle: [1], publica: true, sorpresa: 1 } }) as { a: AnuncioPuerta };
    expect(e.a).toEqual({ ...anuncio(), bateria: null });
    for (const mal of [
      anuncio({ id: OTRA, via: [OTRA] }),
      anuncio({ saltos: 1 }),
      anuncio({ via: [VEC, YO, VEC], saltos: 2 }),
      anuncio({ op: undefined }),
      anuncio({ id: "mi-nodo", via: ["mi-nodo", VEC], saltos: 1 }),
      { ...anuncio(), via: Array(9).fill(VEC), saltos: 8 },
    ]) expect(d.entrada(VEC, { k: "anuncio", a: mal })).toBeNull();

    const abrir = { k: "abrir", s: "1", host: "e.org", port: 443, ttl: 2, via: [VEC], de: VEC, mc: true, am: "mias", g: "grupo", f: ["bin", "cap"] };
    expect(d.entrada(VEC, abrir)).toEqual({ k: "abrir", s: "1", host: "e.org", port: 443, ttl: 2, via: [VEC], de: VEC, mc: false, am: "publica", f: ["cap"] });
    expect(d.entrada(VEC, { ...abrir, de: OTRA })).toBeNull();
    expect(d.entrada(VEC, { ...abrir, de: "mi-nodo", via: ["mi-nodo", VEC] })).toBeNull();
    // Mi nombre a mitad de la cadena vuelve a ser el de dentro: así el gestor ve el bucle.
    expect((d.entrada(VEC, { ...abrir, de: OTRA, via: [OTRA, YO, VEC] }) as { via: string[] }).via).toEqual([OTRA, "yo", VEC]);
  });

  it("lo que no conoce no cruza en ningún sentido", () => {
    const d = nueva();
    for (const x of [null, 7, {}, { k: "msg", s: "1" }, { k: "dat", s: "1", n: -1, b: "" }, { k: "dat", s: "1", n: 0, b: 5 }, { k: "ack", s: "1" }, { k: "fin" }]) {
      expect(d.entrada(VEC, x)).toBeNull();
      if (x && typeof x === "object") expect(d.salida(VEC, x as Trama)).toBeNull();
    }
    expect(d.entrada(VEC, { k: "err", s: "1", m: "x".repeat(99), extra: 1 })).toEqual({ k: "err", s: "1", m: "x".repeat(40) });
  });

  it("al perder a un vecino se retira todo lo que se alcanzaba por él, y no puede llenar la memoria", () => {
    const d = nueva();
    for (let i = 0; i < 50; i++) {
      const id = aliasPublico();
      d.entrada(VEC, { k: "anuncio", a: anuncio({ id, via: [id, VEC], saltos: 1 }) });
    }
    expect(d.perdido(VEC)).toHaveLength(32);
    expect(d.perdido(VEC)).toHaveLength(0);
  });
});
